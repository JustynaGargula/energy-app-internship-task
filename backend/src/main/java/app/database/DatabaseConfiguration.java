package app.database;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

import javax.sql.DataSource;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

@Configuration
public class DatabaseConfiguration {
    @Bean
    public DataSource dataSource(Environment environment) {
        String connectionString = environment.getProperty("DATABASE_URL_POOLED");
        if (connectionString == null || connectionString.isBlank()) {
            connectionString = environment.getProperty("DATABASE_URL");
        }
        if (connectionString == null || connectionString.isBlank()) {
            throw new IllegalStateException("Set DATABASE_URL_POOLED or DATABASE_URL to connect to PostgreSQL.");
        }

        ConnectionDetails details = parseConnectionString(stripWrappingQuotes(connectionString.trim()));
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(details.jdbcUrl());
        if (details.username() != null) {
            config.setUsername(details.username());
        }
        if (details.password() != null) {
            config.setPassword(details.password());
        }
        config.setPoolName("neon-postgres-pool");
        config.setMaximumPoolSize(5);
        config.setMinimumIdle(0);
        config.setConnectionTimeout(15_000);
        return new HikariDataSource(config);
    }

    private static ConnectionDetails parseConnectionString(String value) {
        if (value.startsWith("jdbc:postgresql://")) {
            return new ConnectionDetails(value, null, null);
        }

        try {
            URI uri = URI.create(value);
            String scheme = uri.getScheme();
            if (!"postgresql".equalsIgnoreCase(scheme) && !"postgres".equalsIgnoreCase(scheme)) {
                throw new IllegalArgumentException("Unsupported PostgreSQL connection URL scheme.");
            }
            if (uri.getHost() == null || uri.getRawPath() == null || uri.getRawPath().length() < 2) {
                throw new IllegalArgumentException("The PostgreSQL connection URL is incomplete.");
            }

            StringBuilder jdbcUrl = new StringBuilder("jdbc:postgresql://").append(uri.getHost());
            if (uri.getPort() >= 0) {
                jdbcUrl.append(':').append(uri.getPort());
            }
            jdbcUrl.append(uri.getRawPath());
            if (uri.getRawQuery() != null) {
                jdbcUrl.append('?').append(uri.getRawQuery());
            }

            String rawUserInfo = uri.getRawUserInfo();
            if (rawUserInfo == null) {
                return new ConnectionDetails(jdbcUrl.toString(), null, null);
            }
            int separator = rawUserInfo.indexOf(':');
            String username = decodeUriComponent(separator < 0 ? rawUserInfo : rawUserInfo.substring(0, separator));
            String password = separator < 0 ? null : decodeUriComponent(rawUserInfo.substring(separator + 1));
            return new ConnectionDetails(jdbcUrl.toString(), username, password);
        } catch (IllegalArgumentException exception) {
            throw new IllegalStateException("DATABASE_URL is not a valid PostgreSQL connection URL.");
        }
    }

    private static String decodeUriComponent(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }

    private static String stripWrappingQuotes(String value) {
        if (value.length() >= 2) {
            char first = value.charAt(0);
            char last = value.charAt(value.length() - 1);
            if ((first == '"' && last == '"') || (first == '\'' && last == '\'')) {
                return value.substring(1, value.length() - 1);
            }
        }
        return value;
    }

    private record ConnectionDetails(String jdbcUrl, String username, String password) { }
}
