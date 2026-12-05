package app;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.URI;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class EnergyMixController {
    private static final Logger LOGGER = LoggerFactory.getLogger(EnergyMixController.class);
    private static final DateTimeFormatter API_DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm'Z'");
    private static final List<String> FUELS = List.of(
            "gas", "coal", "biomass", "nuclear", "hydro", "imports", "other", "wind", "solar"
    );
    private static final List<String> CLEAN_FUELS = List.of("biomass", "nuclear", "hydro", "wind", "solar");

    private final RestClient restClient;
    private final String apiUrl;

    public EnergyMixController(
            RestClient.Builder restClientBuilder,
            @Value("${carbon-intensity.api-url:https://api.carbonintensity.org.uk}") String apiUrl
    ) {
        this.restClient = restClientBuilder.build();
        this.apiUrl = apiUrl.replaceAll("/+$", "");
    }

    @GetMapping("/api/energy-mix")
    public EnergyMixResponse energyMix() {
        // The source API uses UTC timestamps, so day boundaries and grouping use UTC too.
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate dayAfterTomorrow = today.plusDays(2);
        String from = today.atStartOfDay().atOffset(ZoneOffset.UTC).format(API_DATE_TIME);
        String to = dayAfterTomorrow.atTime(23, 30).atOffset(ZoneOffset.UTC).format(API_DATE_TIME);

        JsonNode response;
        try {
            response = restClient.get()
                    // Keep the colons in the timestamps literal, as required by the source API path.
                    .uri(URI.create(apiUrl + "/generation/" + from + "/" + to))
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientException exception) {
            LOGGER.warn("Carbon Intensity API request failed", exception);
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Dane miksu energetycznego są chwilowo niedostępne.", exception);
        }

        JsonNode intervals = response == null ? null : response.get("data");
        if (intervals == null || !intervals.isArray()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "API źródłowe zwróciło niepoprawną odpowiedź.");
        }

        Map<LocalDate, DayAccumulator> accumulators = new LinkedHashMap<>();
        for (int day = 0; day < 3; day++) {
            accumulators.put(today.plusDays(day), new DayAccumulator());
        }

        try {
            for (JsonNode interval : intervals) {
                JsonNode fromNode = interval.get("from");
                JsonNode mixNode = interval.get("generationmix");
                if (fromNode == null || !fromNode.isTextual() || mixNode == null || !mixNode.isArray()) {
                    throw new IllegalArgumentException("Missing interval fields");
                }

                LocalDate intervalDate = java.time.OffsetDateTime.parse(fromNode.asText())
                        .withOffsetSameInstant(ZoneOffset.UTC).toLocalDate();
                DayAccumulator accumulator = accumulators.get(intervalDate);
                if (accumulator == null) {
                    continue;
                }

                Map<String, Double> intervalMix = new LinkedHashMap<>();
                for (JsonNode fuelEntry : mixNode) {
                    JsonNode fuelNode = fuelEntry.get("fuel");
                    JsonNode percentageNode = fuelEntry.get("perc");
                    if (fuelNode == null || !fuelNode.isTextual() || percentageNode == null
                            || !percentageNode.isNumber() || !Double.isFinite(percentageNode.asDouble())
                            || percentageNode.asDouble() < 0 || percentageNode.asDouble() > 100) {
                        throw new IllegalArgumentException("Invalid generation mix entry");
                    }
                    intervalMix.put(fuelNode.asText(), percentageNode.asDouble());
                }
                for (String fuel : FUELS) {
                    if (!intervalMix.containsKey(fuel)) {
                        throw new IllegalArgumentException("Missing fuel: " + fuel);
                    }
                    accumulator.totals.merge(fuel, intervalMix.get(fuel), Double::sum);
                }
                accumulator.intervalCount++;
            }
        } catch (RuntimeException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "API źródłowe zwróciło niepoprawną odpowiedź.", exception);
        }

        List<DayMix> days = new ArrayList<>();
        int index = 0;
        for (Map.Entry<LocalDate, DayAccumulator> entry : accumulators.entrySet()) {
            DayAccumulator accumulator = entry.getValue();
            String label = switch (index++) {
                case 0 -> "today";
                case 1 -> "tomorrow";
                default -> "day-after-tomorrow";
            };
            if (accumulator.intervalCount == 0) {
                days.add(new DayMix(label, "UNAVAILABLE", List.of(), null));
                continue;
            }

            List<FuelPercentage> averageMix = FUELS.stream()
                    .map(fuel -> new FuelPercentage(fuel,
                            roundOneDecimal(accumulator.totals.get(fuel) / accumulator.intervalCount)))
                    .toList();
            double cleanEnergy = CLEAN_FUELS.stream()
                    .mapToDouble(fuel -> accumulator.totals.get(fuel) / accumulator.intervalCount)
                    .sum();
            String status = accumulator.intervalCount >= 48 ? "COMPLETE" : "PARTIAL";
            days.add(new DayMix(label, status, averageMix, roundOneDecimal(cleanEnergy)));
        }
        return new EnergyMixResponse(days);
    }

    private static double roundOneDecimal(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    private static class DayAccumulator {
        private final Map<String, Double> totals = new LinkedHashMap<>();
        private int intervalCount;

        private DayAccumulator() {
            FUELS.forEach(fuel -> totals.put(fuel, 0.0));
        }
    }

    public record EnergyMixResponse(List<DayMix> days) { }
    public record DayMix(String date, String status, List<FuelPercentage> averageMix,
                         Double averageCleanEnergyPercentage) { }
    public record FuelPercentage(String fuel, double percentage) { }
}

@RestControllerAdvice(assignableTypes = EnergyMixController.class)
class EnergyMixErrorHandler {
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<UpstreamError> handleUpstreamError(ResponseStatusException exception) {
        HttpStatus status = HttpStatus.valueOf(exception.getStatusCode().value());
        String code = status == HttpStatus.BAD_GATEWAY
                ? "UPSTREAM_INVALID_RESPONSE"
                : "UPSTREAM_UNAVAILABLE";
        String message = status == HttpStatus.BAD_GATEWAY
                ? "API źródłowe zwróciło niepoprawną odpowiedź."
                : "Dane miksu energetycznego są chwilowo niedostępne.";
        return ResponseEntity.status(status).body(new UpstreamError(code, message));
    }

    record UpstreamError(String code, String message) { }
}
