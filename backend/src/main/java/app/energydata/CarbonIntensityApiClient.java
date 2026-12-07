package app.energydata;

import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.URI;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

/** Owns all HTTP communication with the external Carbon Intensity API. */
@Component
public class CarbonIntensityApiClient {
    private static final Logger LOGGER = LoggerFactory.getLogger(CarbonIntensityApiClient.class);
    private static final DateTimeFormatter API_DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm'Z'");

    private final RestClient restClient;
    private final String apiUrl;

    public CarbonIntensityApiClient(
            RestClient.Builder restClientBuilder,
            @Value("${carbon-intensity.api-url:https://api.carbonintensity.org.uk}") String apiUrl
    ) {
        this.restClient = restClientBuilder.build();
        this.apiUrl = apiUrl.replaceAll("/+$", "");
    }

    public List<GenerationInterval> fetchGeneration(Instant fromInclusive, Instant toInclusive) {
        String from = API_DATE_TIME.format(fromInclusive.atOffset(ZoneOffset.UTC));
        String to = API_DATE_TIME.format(toInclusive.atOffset(ZoneOffset.UTC));
        JsonNode response;
        try {
            URI sourceUri = URI.create(apiUrl + "/generation/" + from + "/" + to);
            response = restClient.get()
                    .uri(sourceUri)
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientException exception) {
            LOGGER.warn("Carbon Intensity API request failed", exception);
            throw new CarbonIntensityApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "UPSTREAM_UNAVAILABLE", "Prognoza miksu energetycznego jest chwilowo niedostępna.", exception);
        }

        JsonNode data = response == null ? null : response.get("data");
        if (data == null || !data.isArray()) {
            throw invalidResponse();
        }

        try {
            List<GenerationInterval> intervals = new ArrayList<>();
            HashSet<Instant> intervalStarts = new HashSet<>();
            for (JsonNode interval : data) {
                JsonNode fromNode = interval.get("from");
                JsonNode generationMix = interval.get("generationmix");
                if (fromNode == null || !fromNode.isTextual() || generationMix == null || !generationMix.isArray()) {
                    throw new IllegalArgumentException("Missing interval fields");
                }

                Instant intervalStart = OffsetDateTime.parse(fromNode.asText()).toInstant();
                if (intervalStart.isBefore(fromInclusive) || intervalStart.isAfter(toInclusive)) {
                    continue;
                }
                if (intervalStart.getEpochSecond() % EnergyMixRules.INTERVAL.toSeconds() != 0
                        || intervalStart.getNano() != 0) {
                    throw new IllegalArgumentException("Interval is not aligned to a half-hour boundary");
                }
                if (!intervalStarts.add(intervalStart)) {
                    throw new IllegalArgumentException("Duplicate generation interval");
                }

                Map<String, Double> percentages = new HashMap<>();
                for (JsonNode fuelEntry : generationMix) {
                    JsonNode fuelNode = fuelEntry.get("fuel");
                    JsonNode percentageNode = fuelEntry.get("perc");
                    if (fuelNode == null || !fuelNode.isTextual() || percentageNode == null
                            || !percentageNode.isNumber() || !Double.isFinite(percentageNode.asDouble())
                            || percentageNode.asDouble() < 0 || percentageNode.asDouble() > 100) {
                        throw new IllegalArgumentException("Invalid generation mix entry");
                    }
                    if (percentages.putIfAbsent(fuelNode.asText(), percentageNode.asDouble()) != null) {
                        throw new IllegalArgumentException("Duplicate fuel entry");
                    }
                }
                if (!percentages.keySet().containsAll(EnergyMixRules.FUELS)) {
                    throw new IllegalArgumentException("Generation mix is missing a fuel");
                }
                intervals.add(new GenerationInterval(intervalStart, Map.copyOf(percentages)));
            }
            return List.copyOf(intervals);
        } catch (RuntimeException exception) {
            throw new CarbonIntensityApiException(HttpStatus.BAD_GATEWAY,
                    "UPSTREAM_INVALID_RESPONSE", "API źródłowe zwróciło niepoprawną odpowiedź.", exception);
        }
    }

    private static CarbonIntensityApiException invalidResponse() {
        return new CarbonIntensityApiException(HttpStatus.BAD_GATEWAY,
                "UPSTREAM_INVALID_RESPONSE", "API źródłowe zwróciło niepoprawną odpowiedź.");
    }
}
