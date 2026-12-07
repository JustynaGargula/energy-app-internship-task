package app.energydata;

import java.time.Instant;
import java.util.Map;

public record GenerationInterval(Instant from, Map<String, Double> percentages) { }
