package app.chargingwindow;

import app.common.ApiExceptionHandler;
import app.energydata.CarbonIntensityApiClient;
import app.energydata.EnergyMixForecastService;
import app.energymix.EnergyMixController;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.function.IntToDoubleFunction;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.assertj.core.api.Assertions.assertThat;

class ChargingWindowControllerTest {
    private static final ZoneId LONDON = ZoneId.of("Europe/London");
    private static final DateTimeFormatter SOURCE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm'Z'");
    private static final List<String> CLEAN_FUELS = List.of("biomass", "nuclear", "hydro", "wind", "solar");
    private static final String API_URL = "https://api.carbonintensity.org.uk";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private MockRestServiceServer upstream;
    private MockMvc mockMvc;
    private MockMvc energyMixMockMvc;

    @BeforeEach
    void setUp() {
        RestClient.Builder restClientBuilder = RestClient.builder();
        upstream = MockRestServiceServer.bindTo(restClientBuilder).build();
        EnergyMixForecastService forecastService = new EnergyMixForecastService(
                new CarbonIntensityApiClient(restClientBuilder, API_URL));
        ChargingWindowController controller = new ChargingWindowController(forecastService);
        EnergyMixController energyMixController = new EnergyMixController(forecastService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
        energyMixMockMvc = MockMvcBuilders.standaloneSetup(energyMixController)
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    @Test
    void fetchesOneSharedThreeDayForecastForBothEndpoints() throws Exception {
        upstream.expect(requestTo(sourceUrl()))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(forecastJson(index -> 50), MediaType.APPLICATION_JSON));

        energyMixMockMvc.perform(get("/api/energy-mix"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/charging-window").param("durationHours", "3"))
                .andExpect(status().isOk());

        upstream.verify();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "abc", "1.5", "0", "7", "-1", "99999999999999999999999"})
    void rejectsMissingNonIntegerAndOutOfRangeDurations(String durationHours) throws Exception {
        MockHttpServletRequestBuilder request = get("/api/charging-window");
        if (durationHours != null) {
            request.param("durationHours", durationHours);
        }

        mockMvc.perform(request)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_DURATION"))
                .andExpect(jsonPath("$.message").isString());

        upstream.verify();
    }

    @Test
    void returnsTheWindowInTheDocumentedResponseFormat() throws Exception {
        Instant expectedStart = rangeStart();
        Instant expectedEnd = expectedStart.plus(Duration.ofHours(3));
        upstream.expect(requestTo(sourceUrl()))
                .andRespond(withSuccess(forecastJson(index -> 50), MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/api/charging-window").param("durationHours", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.durationHours").value(3))
                .andExpect(jsonPath("$.timezone").value("Europe/London"))
                .andExpect(jsonPath("$.status").value("COMPLETE"))
                .andExpect(jsonPath("$.window.startAt").value(DateTimeFormatter.ISO_INSTANT.format(expectedStart)))
                .andExpect(jsonPath("$.window.endAt").value(DateTimeFormatter.ISO_INSTANT.format(expectedEnd)))
                .andExpect(jsonPath("$.window.averageCleanEnergyPercentage").value(50.0));

        upstream.verify();
    }

    @Test
    void returnsAContinuousFiveHourWindowWithTheHighestAverageCleanShare() throws Exception {
        upstream.expect(requestTo(sourceUrl()))
                .andRespond(withSuccess(forecastJson(index -> {
                    if (index >= 10 && index < 26) return 80;
                    if (index < 10) return 30;
                    return 40;
                }), MediaType.APPLICATION_JSON));

        String response = mockMvc.perform(get("/api/charging-window").param("durationHours", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.durationHours").value(5))
                .andExpect(jsonPath("$.window.averageCleanEnergyPercentage").value(80.0))
                .andReturn().getResponse().getContentAsString();

        ObjectNode result = (ObjectNode) objectMapper.readTree(response);
        Instant start = Instant.parse(result.path("window").path("startAt").asText());
        Instant end = Instant.parse(result.path("window").path("endAt").asText());
        assertThat(Duration.between(start, end)).isEqualTo(Duration.ofHours(5));
        assertThat(start).isEqualTo(rangeStart().plus(Duration.ofHours(5)));
        upstream.verify();
    }

    private String sourceUrl() {
        Instant sourceStart = LocalDate.now(LONDON).atStartOfDay(LONDON).toInstant();
        Instant sourceEnd = LocalDate.now(LONDON).plusDays(3).atStartOfDay(LONDON).toInstant()
                .minus(Duration.ofMinutes(30));
        return API_URL + "/generation/" + SOURCE_FORMAT.format(sourceStart.atOffset(ZoneOffset.UTC))
                + "/" + SOURCE_FORMAT.format(sourceEnd.atOffset(ZoneOffset.UTC));
    }

    private Instant rangeStart() {
        return LocalDate.now(LONDON).plusDays(1).atStartOfDay(LONDON).toInstant();
    }

    private String forecastJson(IntToDoubleFunction cleanShareAtIndex) throws Exception {
        ObjectNode root = objectMapper.createObjectNode();
        ArrayNode intervals = root.putArray("data");
        Instant sourceStart = LocalDate.now(LONDON).atStartOfDay(LONDON).toInstant();
        Instant sourceEnd = LocalDate.now(LONDON).plusDays(3).atStartOfDay(LONDON).toInstant();
        for (Instant start = sourceStart; start.isBefore(sourceEnd); start = start.plus(Duration.ofMinutes(30))) {
            int index = (int) (Duration.between(rangeStart(), start).toMinutes() / 30);
            double cleanShare = cleanShareAtIndex.applyAsDouble(index);
            ObjectNode interval = intervals.addObject();
            interval.put("from", DateTimeFormatter.ISO_INSTANT.format(start));
            ArrayNode mix = interval.putArray("generationmix");
            for (String fuel : CLEAN_FUELS) {
                mix.addObject().put("fuel", fuel).put("perc", cleanShare / CLEAN_FUELS.size());
            }
            mix.addObject().put("fuel", "gas").put("perc", 100 - cleanShare);
            mix.addObject().put("fuel", "coal").put("perc", 0);
            mix.addObject().put("fuel", "imports").put("perc", 0);
            mix.addObject().put("fuel", "other").put("perc", 0);
        }
        return objectMapper.writeValueAsString(root);
    }
}
