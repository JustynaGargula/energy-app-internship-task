# `database`

Pakiet konfiguruje połączenie backendu Spring Boot z PostgreSQL w Neon na podstawie zmiennej środowiskowej `DATABASE_URL_POOLED` albo zapasowej `DATABASE_URL`.

- `DatabaseConfiguration.java` — zamienia standardowy adres PostgreSQL z Neon na konfigurację JDBC i tworzy pulę połączeń HikariCP.
