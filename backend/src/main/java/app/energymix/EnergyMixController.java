package app.energymix;

import app.energydata.EnergyMixForecastService;
import app.energydata.EnergyMixRules;
import app.energydata.GenerationInterval;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.Duration;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class EnergyMixController {
    private static final ZoneId LONDON = ZoneId.of("Europe/London");
    private final EnergyMixForecastService forecastService;

    public EnergyMixController(EnergyMixForecastService forecastService) {
        this.forecastService = forecastService;
    }

    @GetMapping("/api/energy-mix")
    public EnergyMixResponse energyMix() {
        EnergyMixForecastService.ForecastSnapshot forecast = forecastService.getCurrentForecast();
        Map<LocalDate, DayAccumulator> accumulators = new LinkedHashMap<>();
        for (int day = 0; day < 3; day++) {
            accumulators.put(forecast.londonToday().plusDays(day), new DayAccumulator());
        }

        for (GenerationInterval interval : forecast.intervals()) {
            LocalDate intervalDate = interval.from().atZone(LONDON).toLocalDate();
            DayAccumulator accumulator = accumulators.get(intervalDate);
            if (accumulator == null) {
                continue;
            }
            EnergyMixRules.FUELS.forEach(fuel ->
                    accumulator.totals.merge(fuel, interval.percentages().get(fuel), Double::sum));
            accumulator.intervalCount++;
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

            List<FuelPercentage> averageMix = EnergyMixRules.FUELS.stream()
                    .map(fuel -> new FuelPercentage(fuel,
                            EnergyMixRules.roundOneDecimal(accumulator.totals.get(fuel) / accumulator.intervalCount)))
                    .toList();
            double cleanEnergy = EnergyMixRules.cleanEnergyShare(accumulator.totals) / accumulator.intervalCount;
            long expectedIntervalCount = Duration.between(
                    entry.getKey().atStartOfDay(LONDON).toInstant(),
                    entry.getKey().plusDays(1).atStartOfDay(LONDON).toInstant())
                    .dividedBy(EnergyMixRules.INTERVAL);
            String status = accumulator.intervalCount >= expectedIntervalCount ? "COMPLETE" : "PARTIAL";
            days.add(new DayMix(label, status, averageMix, EnergyMixRules.roundOneDecimal(cleanEnergy)));
        }
        return new EnergyMixResponse(days);
    }

    private static class DayAccumulator {
        private final Map<String, Double> totals = new LinkedHashMap<>();
        private int intervalCount;

        private DayAccumulator() {
            EnergyMixRules.FUELS.forEach(fuel -> totals.put(fuel, 0.0));
        }
    }

    public record EnergyMixResponse(List<DayMix> days) { }
    public record DayMix(String date, String status, List<FuelPercentage> averageMix,
                         Double averageCleanEnergyPercentage) { }
    public record FuelPercentage(String fuel, double percentage) { }
}
