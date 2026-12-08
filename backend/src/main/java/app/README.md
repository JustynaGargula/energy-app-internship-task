# Pakiet `app`

Pakiet główny uruchamia aplikację Spring Boot. Funkcjonalności oraz wspólna obsługa danych są opisane w podpakietach.

- `ElectricCarHelperApplication.java` — punkt startowy aplikacji Spring Boot.
- `energymix/` — prognoza miksu energetycznego; szczegóły w `energymix/README.md`.
- `chargingwindow/` — wyszukiwanie najlepszego okna ładowania; szczegóły w `chargingwindow/README.md`.
- `chargers/` — endpointy listy ładowarek i dostępności; szczegóły w `chargers/README.md`.
- `reservations/` — endpointy tworzenia, listowania i anulowania rezerwacji.
- `energydata/` — pobieranie i wspólne przetwarzanie danych o energii; szczegóły w `energydata/README.md`.
- `database/` — konfiguracja połączenia z PostgreSQL.
- `common/` — wspólne odpowiedzi i mapowanie błędów; szczegóły w `common/README.md`.
