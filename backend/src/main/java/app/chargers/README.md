# `chargers`

Pakiet udostępnia listę ładowarek oraz wylicza dostępność w półgodzinnych interwałach na podstawie aktywnych rezerwacji.

- `ChargerController.java` — obsługuje `GET /api/chargers` i `GET /api/chargers/availability`.
- `ChargerRepository.java` — wykonuje zapytania SQL do tabeli `chargers` oraz odczytuje nakładające się aktywne rezerwacje.
- `ChargerApiException.java` — przenosi status i kod błędu endpointów ładowarek do wspólnego handlera.
