package app.chargers;

import app.chargers.ChargerRepository.Charger;
import app.chargers.ChargerRepository.ReservationRange;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/chargers")
public class ChargerController {
    private static final Duration AVAILABILITY_INTERVAL = Duration.ofMinutes(30);
    private static final Duration MAX_AVAILABILITY_RANGE = Duration.ofDays(30);

    private final ChargerRepository chargerRepository;

    public ChargerController(ChargerRepository chargerRepository) {
        this.chargerRepository = chargerRepository;
    }

    @GetMapping
    public ChargersResponse getChargers() {
        return new ChargersResponse(chargerRepository.findAll());
    }

    @GetMapping("/availability")
    public AvailabilityResponse getAvailability(
            @RequestParam long chargerId,
            @RequestParam Instant from,
            @RequestParam Instant to
    ) {
        if (chargerId <= 0) {
            throw badRequest("INVALID_CHARGER_ID", "chargerId musi być dodatnią liczbą całkowitą.");
        }
        if (!from.isBefore(to)) {
            throw badRequest("INVALID_TIME_RANGE", "Parametr from musi być wcześniejszy niż to.");
        }
        if (Duration.between(from, to).compareTo(MAX_AVAILABILITY_RANGE) > 0) {
            throw badRequest("TIME_RANGE_TOO_LARGE", "Zakres dostępności nie może przekraczać 30 dni.");
        }
        if (!isIntervalBoundary(from) || !isIntervalBoundary(to)) {
            throw badRequest("INVALID_INTERVAL_BOUNDARY",
                    "Parametry from i to muszą wskazywać granice półgodzinnych interwałów.");
        }
        if (!chargerRepository.existsById(chargerId)) {
            throw new ChargerApiException(HttpStatus.NOT_FOUND, "CHARGER_NOT_FOUND",
                    "Nie znaleziono ładowarki o podanym identyfikatorze.");
        }

        List<ReservationRange> reservations = chargerRepository.findActiveReservationsOverlapping(
                chargerId, from, to);
        List<AvailabilityInterval> intervals = buildIntervals(from, to, reservations);
        return new AvailabilityResponse(
                chargerId,
                DateTimeFormatter.ISO_INSTANT.format(from),
                DateTimeFormatter.ISO_INSTANT.format(to),
                intervals);
    }

    private static List<AvailabilityInterval> buildIntervals(
            Instant from,
            Instant to,
            List<ReservationRange> reservations
    ) {
        long intervalCount = Duration.between(from, to).dividedBy(AVAILABILITY_INTERVAL);
        ArrayList<AvailabilityInterval> intervals = new ArrayList<>((int) intervalCount);
        for (Instant start = from; start.isBefore(to); start = start.plus(AVAILABILITY_INTERVAL)) {
            Instant intervalStart = start;
            Instant end = intervalStart.plus(AVAILABILITY_INTERVAL);
            boolean available = reservations.stream().noneMatch(reservation ->
                    reservation.startAt().isBefore(end) && reservation.endAt().isAfter(intervalStart));
            intervals.add(new AvailabilityInterval(
                    DateTimeFormatter.ISO_INSTANT.format(intervalStart),
                    DateTimeFormatter.ISO_INSTANT.format(end),
                    available));
        }
        return List.copyOf(intervals);
    }

    private static boolean isIntervalBoundary(Instant instant) {
        return instant.getNano() == 0
                && Math.floorMod(instant.getEpochSecond(), AVAILABILITY_INTERVAL.toSeconds()) == 0;
    }

    private static ChargerApiException badRequest(String code, String message) {
        return new ChargerApiException(HttpStatus.BAD_REQUEST, code, message);
    }

    public record ChargersResponse(List<Charger> chargers) { }

    public record AvailabilityResponse(long chargerId, String from, String to,
                                       List<AvailabilityInterval> intervals) { }

    public record AvailabilityInterval(String startsAt, String endsAt, boolean available) { }
}
