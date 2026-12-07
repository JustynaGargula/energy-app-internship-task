package app;

import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

@RestController
public class ChargingWindowController {
    private static final Logger LOGGER = LoggerFactory.getLogger(ChargingWindowController.class);
    private static final ZoneId LONDON = ZoneId.of("Europe/London");
    private static final DateTimeFormatter API_DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm'Z'");
    private static final List<String> CLEAN_FUELS = List.of("biomass", "nuclear", "hydro", "wind", "solar");
    private static final Duration INTERVAL = Duration.ofMinutes(30);

    private final RestClient restClient;
    private final String apiUrl;

    public ChargingWindowController(
            RestClient.Builder restClientBuilder,
            @Value("${carbon-intensity.api-url:https://api.carbonintensity.org.uk}") String apiUrl) {
        this.restClient = restClientBuilder.build();
        this.apiUrl = apiUrl.replaceAll("/+$", "");
    }

    @GetMapping("/api/charging-window")
    public ResponseEntity<?> chargingWindow(@RequestParam(required = false) String durationHours) {
        Integer parsedDuration = null;
        if (durationHours != null && durationHours.matches("\\d+")) {
            try {
                parsedDuration = Integer.parseInt(durationHours);
            } catch (NumberFormatException ignored) {
                // Values outside the integer range are invalid query values too.
            }
        }
        if (parsedDuration == null || parsedDuration < 1 || parsedDuration > 6) {
            return ResponseEntity.badRequest().body(new ApiError(
                    "INVALID_DURATION",
                    "Parametr durationHours musi być pełną liczbą z zakresu 1-6."));
        }

        int hours = parsedDuration;
        LocalDate firstForecastDate = LocalDate.now(LONDON).plusDays(1);
        Instant rangeStart = firstForecastDate.atStartOfDay(LONDON).toInstant();
        Instant rangeEndExclusive = firstForecastDate.plusDays(2).atStartOfDay(LONDON).toInstant();
        Instant requestEnd = rangeEndExclusive.minus(INTERVAL);
        String from = API_DATE_TIME.format(rangeStart.atOffset(ZoneOffset.UTC));
        String to = API_DATE_TIME.format(requestEnd.atOffset(ZoneOffset.UTC));

        JsonNode response;
        try {
            URI sourceUri = URI.create(apiUrl + "/generation/" + from + "/" + to);
            response = restClient.get()
                    .uri(sourceUri)
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientException exception) {
            LOGGER.warn("Carbon Intensity API request for charging window failed", exception);
            throw new ChargingWindowException(HttpStatus.SERVICE_UNAVAILABLE,
                    "UPSTREAM_UNAVAILABLE", "Prognoza miksu energetycznego jest chwilowo niedostępna.");
        }

        JsonNode data = response == null ? null : response.get("data");
        if (data == null || !data.isArray()) {
            throw new ChargingWindowException(HttpStatus.BAD_GATEWAY,
                    "UPSTREAM_INVALID_RESPONSE", "API źródłowe zwróciło niepoprawną odpowiedź.");
        }

        TreeMap<Instant, Double> cleanShareByInterval = new TreeMap<>();
        try {
            for (JsonNode interval : data) {
                JsonNode fromNode = interval.get("from");
                JsonNode generationMix = interval.get("generationmix");
                if (fromNode == null || !fromNode.isTextual() || generationMix == null || !generationMix.isArray()) {
                    throw new IllegalArgumentException("Missing interval fields");
                }

                Instant intervalStart = OffsetDateTime.parse(fromNode.asText()).toInstant();
                if (intervalStart.isBefore(rangeStart) || !intervalStart.isBefore(rangeEndExclusive)) {
                    continue;
                }
                if (intervalStart.getEpochSecond() % INTERVAL.toSeconds() != 0 || intervalStart.getNano() != 0) {
                    throw new IllegalArgumentException("Interval is not aligned to a half-hour boundary");
                }

                Map<String, Double> mix = new TreeMap<>();
                for (JsonNode fuelEntry : generationMix) {
                    JsonNode fuelNode = fuelEntry.get("fuel");
                    JsonNode percentageNode = fuelEntry.get("perc");
                    if (fuelNode == null || !fuelNode.isTextual() || percentageNode == null
                            || !percentageNode.isNumber() || !Double.isFinite(percentageNode.asDouble())
                            || percentageNode.asDouble() < 0 || percentageNode.asDouble() > 100) {
                        throw new IllegalArgumentException("Invalid generation mix entry");
                    }
                    mix.put(fuelNode.asText(), percentageNode.asDouble());
                }

                double cleanShare = 0;
                for (String fuel : CLEAN_FUELS) {
                    Double percentage = mix.get(fuel);
                    if (percentage == null) {
                        throw new IllegalArgumentException("Missing clean fuel: " + fuel);
                    }
                    cleanShare += percentage;
                }
                if (cleanShareByInterval.putIfAbsent(intervalStart, cleanShare) != null) {
                    throw new IllegalArgumentException("Duplicate generation interval");
                }
            }
        } catch (RuntimeException exception) {
            throw new ChargingWindowException(HttpStatus.BAD_GATEWAY,
                    "UPSTREAM_INVALID_RESPONSE", "API źródłowe zwróciło niepoprawną odpowiedź.", exception);
        }

        int intervalsPerWindow = hours * 2;
        List<Map.Entry<Instant, Double>> availableIntervals = new ArrayList<>(cleanShareByInterval.entrySet());
        Instant bestStart = null;
        double bestSum = -1;
        for (int startIndex = 0; startIndex + intervalsPerWindow <= availableIntervals.size(); startIndex++) {
            double sum = 0;
            boolean continuous = true;
            for (int offset = 0; offset < intervalsPerWindow; offset++) {
                Map.Entry<Instant, Double> current = availableIntervals.get(startIndex + offset);
                if (offset > 0) {
                    Instant expectedStart = availableIntervals.get(startIndex + offset - 1).getKey().plus(INTERVAL);
                    if (!current.getKey().equals(expectedStart)) {
                        continuous = false;
                        break;
                    }
                }
                sum += current.getValue();
            }
            if (continuous && sum > bestSum) {
                bestSum = sum;
                bestStart = availableIntervals.get(startIndex).getKey();
            }
        }

        if (bestStart == null) {
            throw new ChargingWindowException(HttpStatus.SERVICE_UNAVAILABLE,
                    "INSUFFICIENT_FORECAST_DATA",
                    "Nie można wyznaczyć okna dla podanej długości na podstawie dostępnych prognoz.");
        }

        long expectedIntervalCount = Duration.between(rangeStart, rangeEndExclusive).toSeconds() / INTERVAL.toSeconds();
        boolean completeForecast = cleanShareByInterval.size() == expectedIntervalCount
                && cleanShareByInterval.firstKey().equals(rangeStart)
                && cleanShareByInterval.lastKey().plus(INTERVAL).equals(rangeEndExclusive);
        for (Instant intervalStart = rangeStart; completeForecast
                && intervalStart.isBefore(rangeEndExclusive); intervalStart = intervalStart.plus(INTERVAL)) {
            completeForecast = cleanShareByInterval.containsKey(intervalStart);
        }

        Instant bestEnd = bestStart.plus(Duration.ofHours(hours));
        Window window = new Window(
                DateTimeFormatter.ISO_INSTANT.format(bestStart),
                DateTimeFormatter.ISO_INSTANT.format(bestEnd),
                roundOneDecimal(bestSum / intervalsPerWindow));
        return ResponseEntity.ok(new ChargingWindowResponse(
                hours, LONDON.getId(), completeForecast ? "COMPLETE" : "PARTIAL", window));
    }

    private static double roundOneDecimal(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    public record ChargingWindowResponse(int durationHours, String timezone, String status, Window window) {
    }

    public record Window(String startAt, String endAt, double averageCleanEnergyPercentage) {
    }

    public record ApiError(String code, String message) {
    }
}

class ChargingWindowException extends RuntimeException {
    private final HttpStatus status;
    private final String code;

    ChargingWindowException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    ChargingWindowException(HttpStatus status, String code, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
        this.code = code;
    }

    HttpStatus status() {
        return status;
    }

    String code() {
        return code;
    }
}

@RestControllerAdvice(assignableTypes = ChargingWindowController.class)
class ChargingWindowErrorHandler {
    @ExceptionHandler(ChargingWindowException.class)
    ResponseEntity<ChargingWindowController.ApiError> handleChargingWindowError(ChargingWindowException exception) {
        return ResponseEntity.status(exception.status())
                .body(new ChargingWindowController.ApiError(exception.code(), exception.getMessage()));
    }
}
