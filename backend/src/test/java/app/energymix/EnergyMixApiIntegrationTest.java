package app.energymix;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EnergyMixApiIntegrationTest {
    private static final List<String> EXPECTED_DAYS = List.of("today", "tomorrow", "day-after-tomorrow");
    private static final List<String> EXPECTED_FUELS = List.of(
            "gas", "coal", "biomass", "nuclear", "hydro", "imports", "other", "wind", "solar"
    );
    private static final List<String> EXPECTED_STATUSES = List.of("COMPLETE", "PARTIAL", "UNAVAILABLE");

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void connectsToCarbonIntensityApiAndReturnsThreeDaysInTheExpectedFormat() {
        ResponseEntity<EnergyMixResponse> response = restTemplate.getForEntity(
                "/api/energy-mix", EnergyMixResponse.class);

        assertThat(response.getStatusCode())
                .as("backend should successfully reach Carbon Intensity API")
                .isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        List<EnergyMixController.DayMix> days = response.getBody().days();
        assertThat(days).hasSize(3);
        assertThat(days).extracting(EnergyMixController.DayMix::date).containsExactlyElementsOf(EXPECTED_DAYS);
        assertThat(days).extracting(EnergyMixController.DayMix::status).allMatch(EXPECTED_STATUSES::contains);
        assertThat(days).anyMatch(day -> !"UNAVAILABLE".equals(day.status()));

        for (EnergyMixController.DayMix day : days) {
            if ("UNAVAILABLE".equals(day.status())) {
                assertThat(day.averageMix()).isEmpty();
                assertThat(day.averageCleanEnergyPercentage()).isNull();
                continue;
            }

            assertThat(day.averageMix()).hasSize(EXPECTED_FUELS.size());
            assertThat(day.averageMix()).extracting(EnergyMixController.FuelPercentage::fuel)
                    .containsExactlyElementsOf(EXPECTED_FUELS);
            assertThat(day.averageMix()).allSatisfy(fuel -> {
                assertThat(fuel.percentage()).isBetween(0.0, 100.0);
            });
            assertThat(day.averageCleanEnergyPercentage()).isNotNull()
                    .isBetween(0.0, 100.0);
        }
    }

    public record EnergyMixResponse(List<EnergyMixController.DayMix> days) { }
}
