package app.energydata;

import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/** Shares one recent three-day source forecast between all energy features. */
@Service
public class EnergyMixForecastService {
    private static final Duration CACHE_TTL = Duration.ofMinutes(5);
    private static final ZoneId LONDON = ZoneId.of("Europe/London");

    private final CarbonIntensityApiClient apiClient;
    private CachedForecast cachedForecast;

    public EnergyMixForecastService(CarbonIntensityApiClient apiClient) {
        this.apiClient = apiClient;
    }

    public synchronized ForecastSnapshot getCurrentForecast() {
        LocalDate londonToday = LocalDate.now(LONDON);
        Instant now = Instant.now();
        if (cachedForecast != null
                && cachedForecast.snapshot().londonToday().equals(londonToday)
                && now.isBefore(cachedForecast.expiresAt())) {
            return cachedForecast.snapshot();
        }

        Instant rangeStart = londonToday.atStartOfDay(LONDON).toInstant();
        Instant rangeEndExclusive = londonToday.plusDays(3).atStartOfDay(LONDON).toInstant();
        List<GenerationInterval> intervals = apiClient.fetchGeneration(
                rangeStart, rangeEndExclusive.minus(EnergyMixRules.INTERVAL));
        ForecastSnapshot snapshot = new ForecastSnapshot(londonToday, rangeStart, rangeEndExclusive, intervals);
        cachedForecast = new CachedForecast(snapshot, now.plus(CACHE_TTL));
        return snapshot;
    }

    public record ForecastSnapshot(
            LocalDate londonToday,
            Instant rangeStart,
            Instant rangeEndExclusive,
            List<GenerationInterval> intervals
    ) {
        public ForecastSnapshot {
            intervals = List.copyOf(intervals);
        }
    }

    private record CachedForecast(ForecastSnapshot snapshot, Instant expiresAt) { }
}
