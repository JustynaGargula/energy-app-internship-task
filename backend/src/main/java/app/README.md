# Pakiet `app`

Pakiet główny uruchamia aplikację Spring Boot i zawiera prosty endpoint powitalny. Funkcjonalności oraz wspólna obsługa danych są opisane w podpakietach.

- `ElectricCarHelperApplication.java` — punkt startowy aplikacji Spring Boot.
- `HelloController.java` — udostępnia prosty endpoint `GET /api/hello`.
- `energymix/` — prognoza miksu energetycznego; szczegóły w `energymix/README.md`.
- `chargingwindow/` — wyszukiwanie najlepszego okna ładowania; szczegóły w `chargingwindow/README.md`.
- `energydata/` — pobieranie i wspólne przetwarzanie danych o energii; szczegóły w `energydata/README.md`.
- `common/` — wspólne odpowiedzi i mapowanie błędów; szczegóły w `common/README.md`.
