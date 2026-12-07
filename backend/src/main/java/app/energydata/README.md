# `energydata`

Pakiet pobiera, przechowuje i udostępnia wspólne dane o miksie energetycznym oraz reguły ich interpretacji.

- `CarbonIntensityApiClient.java` — pobiera dane z Carbon Intensity API i waliduje interwały oraz paliwa.
- `CarbonIntensityApiException.java` — reprezentuje błędy odpowiedzi lub dostępności zewnętrznego API.
- `EnergyMixForecastService.java` — pobiera i krótko cache'uje prognozę dla trzech dni londyńskich.
- `EnergyMixRules.java` — udostępnia wspólne stałe paliw i obliczenia udziału czystej energii.
- `GenerationInterval.java` — przechowuje chwilę interwału UTC oraz udziały paliw.
