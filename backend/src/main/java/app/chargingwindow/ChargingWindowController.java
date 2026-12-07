package app.chargingwindow;

import app.common.ApiErrorResponse;
import app.energydata.EnergyMixForecastService;
import app.energydata.EnergyMixRules;
import app.energydata.GenerationInterval;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

@RestController
public class ChargingWindowController {
    private static final ZoneId LONDON = ZoneId.of("Europe/London");

    private final EnergyMixForecastService forecastService;

    public ChargingWindowController(EnergyMixForecastService forecastService) {
        this.forecastService = forecastService;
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
            return ResponseEntity.badRequest().body(new ApiErrorResponse(
                    "INVALID_DURATION",
                    "Parametr durationHours musi być pełną liczbą z zakresu 1-6."));
        }

        int hours = parsedDuration;
        EnergyMixForecastService.ForecastSnapshot forecast = forecastService.getCurrentForecast();
        LocalDate firstForecastDate = forecast.londonToday().plusDays(1);
        Instant rangeStart = firstForecastDate.atStartOfDay(LONDON).toInstant();
        Instant rangeEndExclusive = firstForecastDate.plusDays(2).atStartOfDay(LONDON).toInstant();

        TreeMap<Instant, Double> cleanShareByInterval = new TreeMap<>();
        for (GenerationInterval interval : forecast.intervals()) {
            Instant intervalStart = interval.from();
            if (intervalStart.isBefore(rangeStart) || !intervalStart.isBefore(rangeEndExclusive)) {
                continue;
            }
            double cleanShare = EnergyMixRules.cleanEnergyShare(interval.percentages());
            cleanShareByInterval.put(intervalStart, cleanShare);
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
                    Instant expectedStart = availableIntervals.get(startIndex + offset - 1).getKey()
                            .plus(EnergyMixRules.INTERVAL);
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

        long expectedIntervalCount = Duration.between(rangeStart, rangeEndExclusive).toSeconds()
                / EnergyMixRules.INTERVAL.toSeconds();
        boolean completeForecast = cleanShareByInterval.size() == expectedIntervalCount
                && cleanShareByInterval.firstKey().equals(rangeStart)
                && cleanShareByInterval.lastKey().plus(EnergyMixRules.INTERVAL).equals(rangeEndExclusive);
        for (Instant intervalStart = rangeStart; completeForecast
                && intervalStart.isBefore(rangeEndExclusive); intervalStart = intervalStart.plus(EnergyMixRules.INTERVAL)) {
            completeForecast = cleanShareByInterval.containsKey(intervalStart);
        }

        Instant bestEnd = bestStart.plus(Duration.ofHours(hours));
        Window window = new Window(
                DateTimeFormatter.ISO_INSTANT.format(bestStart),
                DateTimeFormatter.ISO_INSTANT.format(bestEnd),
                EnergyMixRules.roundOneDecimal(bestSum / intervalsPerWindow));
        return ResponseEntity.ok(new ChargingWindowResponse(
                hours, LONDON.getId(), completeForecast ? "COMPLETE" : "PARTIAL", window));
    }

    public record ChargingWindowResponse(int durationHours, String timezone, String status, Window window) {
    }

    public record Window(String startAt, String endAt, double averageCleanEnergyPercentage) {
    }

}
