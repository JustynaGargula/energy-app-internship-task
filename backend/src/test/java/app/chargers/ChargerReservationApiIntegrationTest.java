package app.chargers;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ChargerReservationApiIntegrationTest {
    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void listsChargersAndReturnsHalfHourAvailabilityInUtc() {
        ResponseEntity<ChargersResponse> chargersResponse = restTemplate.getForEntity(
                "/api/chargers", ChargersResponse.class);

        assertThat(chargersResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(chargersResponse.getBody()).isNotNull();
        assertThat(chargersResponse.getBody().chargers()).isNotEmpty();
        ChargerView charger = chargersResponse.getBody().chargers().get(0);
        assertThat(charger.name()).isNotBlank();
        assertThat(charger.location()).isNotBlank();

        Instant from = Instant.now().plus(Duration.ofDays(30)).truncatedTo(ChronoUnit.DAYS);
        Instant to = from.plus(Duration.ofHours(2));
        ResponseEntity<AvailabilityResponse> availabilityResponse = restTemplate.getForEntity(
                availabilityUrl(charger.id(), from, to), AvailabilityResponse.class);

        assertThat(availabilityResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(availabilityResponse.getBody()).isNotNull();
        assertThat(availabilityResponse.getBody().chargerId()).isEqualTo(charger.id());
        assertThat(availabilityResponse.getBody().from()).endsWith("Z");
        assertThat(availabilityResponse.getBody().to()).endsWith("Z");
        assertThat(availabilityResponse.getBody().intervals()).hasSize(4);
        assertThat(availabilityResponse.getBody().intervals())
                .allSatisfy(interval -> assertThat(Duration.between(
                        Instant.parse(interval.startsAt()), Instant.parse(interval.endsAt())))
                        .isEqualTo(Duration.ofMinutes(30)));
    }

    @Test
    void createsAndCancelsAReservationAndCleansUpIfAnAssertionFails() {
        ChargersResponse chargers = restTemplate.getForObject("/api/chargers", ChargersResponse.class);
        assertThat(chargers).isNotNull();
        assertThat(chargers.chargers()).isNotEmpty();
        long chargerId = chargers.chargers().get(0).id();

        Instant testDay = Instant.parse("2090-01-15T00:00:00Z");
        Instant availabilityEnd = testDay.plus(Duration.ofHours(24));
        AvailabilityResponse initialAvailability = restTemplate.getForObject(
                availabilityUrl(chargerId, testDay, availabilityEnd), AvailabilityResponse.class);
        assertThat(initialAvailability).isNotNull();

        int freeSlot = findTwoHourSlot(initialAvailability.intervals());
        Instant startsAt = Instant.parse(initialAvailability.intervals().get(freeSlot).startsAt());
        Instant endsAt = startsAt.plus(Duration.ofHours(2));
        long createdId = -1;

        try {
            ResponseEntity<JsonNode> createResponse = restTemplate.postForEntity(
                    "/api/reservations",
                    Map.of("chargerId", chargerId, "startsAt", startsAt.toString(), "endsAt", endsAt.toString()),
                    JsonNode.class);
            if (createResponse.getBody() != null && createResponse.getBody().hasNonNull("id")) {
                createdId = createResponse.getBody().path("id").asLong();
            }

            assertThat(createResponse.getStatusCode()).isEqualTo(HttpStatus.CREATED);
            assertThat(createdId).isPositive();
            assertThat(createResponse.getBody().path("status").asText()).isEqualTo("ACTIVE");
            assertThat(createResponse.getBody().path("chargerId").asLong()).isEqualTo(chargerId);
            assertThat(Instant.parse(createResponse.getBody().path("startsAt").asText())).isEqualTo(startsAt);
            assertThat(Instant.parse(createResponse.getBody().path("endsAt").asText())).isEqualTo(endsAt);

            AvailabilityResponse bookedAvailability = restTemplate.getForObject(
                    availabilityUrl(chargerId, testDay, availabilityEnd), AvailabilityResponse.class);
            assertThat(bookedAvailability).isNotNull();
            assertThat(bookedAvailability.intervals().subList(freeSlot, freeSlot + 4))
                    .allSatisfy(interval -> assertThat(interval.available()).isFalse());

            ResponseEntity<Void> deleteResponse = restTemplate.exchange(
                    "/api/reservations/{id}", HttpMethod.DELETE, HttpEntity.EMPTY, Void.class, createdId);
            assertThat(deleteResponse.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

            AvailabilityResponse releasedAvailability = restTemplate.getForObject(
                    availabilityUrl(chargerId, testDay, availabilityEnd), AvailabilityResponse.class);
            assertThat(releasedAvailability).isNotNull();
            assertThat(releasedAvailability.intervals().subList(freeSlot, freeSlot + 4))
                    .allSatisfy(interval -> assertThat(interval.available()).isTrue());

            ReservationsResponse reservations = restTemplate.getForObject(
                    "/api/reservations", ReservationsResponse.class);
            assertThat(reservations).isNotNull();
            long expectedReservationId = createdId;
            assertThat(reservations.reservations())
                    .anySatisfy(reservation -> {
                        assertThat(reservation.id()).isEqualTo(expectedReservationId);
                        assertThat(reservation.status()).isEqualTo("CANCELLED");
                    });
        } finally {
            try {
                if (createdId > 0) {
                    restTemplate.exchange("/api/reservations/{id}", HttpMethod.DELETE,
                            HttpEntity.EMPTY, Void.class, createdId);
                }
            } finally {
                jdbcTemplate.update("""
                        UPDATE reservations
                        SET status = 'CANCELLED'
                        WHERE charger_id = ? AND start_at = ? AND status = 'ACTIVE'
                        """, chargerId, Timestamp.from(startsAt));
                Integer remainingActive = jdbcTemplate.queryForObject("""
                        SELECT COUNT(*)
                        FROM reservations
                        WHERE charger_id = ? AND start_at = ? AND status = 'ACTIVE'
                        """, Integer.class, chargerId, Timestamp.from(startsAt));
                assertThat(remainingActive).isZero();
            }
        }
    }

    private static int findTwoHourSlot(List<AvailabilityInterval> intervals) {
        for (int start = 0; start + 4 <= intervals.size(); start++) {
            boolean available = intervals.subList(start, start + 4).stream()
                    .allMatch(AvailabilityInterval::available);
            if (available) {
                return start;
            }
        }
        throw new AssertionError("No free two-hour interval was found for the test.");
    }

    private static String availabilityUrl(long chargerId, Instant from, Instant to) {
        return UriComponentsBuilder.fromPath("/api/chargers/availability")
                .queryParam("chargerId", chargerId)
                .queryParam("from", from)
                .queryParam("to", to)
                .build()
                .encode()
                .toUriString();
    }

    public record ChargerView(long id, String name, String location) { }
    public record ChargersResponse(List<ChargerView> chargers) { }
    public record AvailabilityInterval(String startsAt, String endsAt, boolean available) { }
    public record AvailabilityResponse(long chargerId, String from, String to,
                                       List<AvailabilityInterval> intervals) { }
    public record ReservationView(long id, long chargerId, String status) { }
    public record ReservationsResponse(List<ReservationView> reservations) { }
}
