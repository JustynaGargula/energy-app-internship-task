package app.energydata;

import java.time.Duration;
import java.util.List;
import java.util.Map;

/** Shared domain rules for generation-mix intervals. */
public final class EnergyMixRules {
    public static final Duration INTERVAL = Duration.ofMinutes(30);
    public static final List<String> FUELS = List.of(
            "gas", "coal", "biomass", "nuclear", "hydro", "imports", "other", "wind", "solar"
    );
    public static final List<String> CLEAN_FUELS = List.of("biomass", "nuclear", "hydro", "wind", "solar");

    private EnergyMixRules() { }

    public static double cleanEnergyShare(Map<String, Double> percentages) {
        return CLEAN_FUELS.stream().mapToDouble(fuel -> {
            Double percentage = percentages.get(fuel);
            if (percentage == null) {
                throw new IllegalArgumentException("Missing clean fuel: " + fuel);
            }
            return percentage;
        }).sum();
    }

    public static double roundOneDecimal(double value) {
        return Math.round(value * 10.0) / 10.0;
    }
}
