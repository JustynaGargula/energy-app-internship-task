# Kontrakty API

## `GET /api/energy-mix`

Zwraca średni miks energetyczny Wielkiej Brytanii dla dziś, jutro i pojutrze. Dane źródłowe pochodzą z [Carbon Intensity API — Generation Mix](https://carbon-intensity.github.io/api-definitions/?shell#get-generation-from-to), które udostępnia udział poszczególnych paliw w półgodzinnych interwałach.

### Żądanie

- Metoda: `GET`
- Ścieżka: `/api/energy-mix`
- Parametry i body: brak

Backend wyznacza dziś, jutro i pojutrze według kalendarza `Europe/London`. Pobiera z Carbon Intensity API dane z endpointu `GET /generation/{from}/{to}` dla tego zakresu. Granice londyńskich dni są chwilami czasu, które klient przekazuje do API źródłowego jako znaczniki ISO 8601 w UTC. Odpowiedź grupuje interwały według daty w Londynie.

### Odpowiedź `200 OK`

`days` zawiera trzy elementy w kolejności: `today`, `tomorrow`, `day-after-tomorrow`. Pole `date` przyjmuje jedną z tych etykiet. Poniżej pokazano przykładowy element:

```json
{
  "days": [
    {
      "date": "today",
      "status": "PARTIAL",
      "averageMix": [
        { "fuel": "gas", "percentage": 43.6 },
        { "fuel": "coal", "percentage": 0.7 },
        { "fuel": "biomass", "percentage": 4.2 },
        { "fuel": "nuclear", "percentage": 17.6 },
        { "fuel": "hydro", "percentage": 2.2 },
        { "fuel": "imports", "percentage": 6.5 },
        { "fuel": "other", "percentage": 0.3 },
        { "fuel": "wind", "percentage": 6.8 },
        { "fuel": "solar", "percentage": 18.1 }
      ],
      "averageCleanEnergyPercentage": 48.9
    }
  ]
}
```

### Reguły

- Backend oblicza średnie z dostępnych półgodzinnych interwałów dla danego dnia. Interwały nie są zwracane w odpowiedzi.
- `percentage` oraz `averageCleanEnergyPercentage` to wartości procentowe z zakresu 0–100.
- `averageCleanEnergyPercentage` jest sumą średnich udziałów źródeł `biomass`, `nuclear`, `hydro`, `wind` i `solar`, zgodnie z zadaniem. Pozostałe źródła, np. `imports` i `other`, są uwzględnione w `averageMix`, ale nie w sumie czystej energii.
- `status` ma wartość `COMPLETE`, gdy dostępne są dane dla całego londyńskiego dnia, `PARTIAL`, gdy dostępne są tylko niektóre dane, albo `UNAVAILABLE`, gdy nie ma użytecznych danych. Liczba półgodzinnych interwałów pełnego dnia zależy od zmiany czasu w Londynie i może wynosić 46, 48 albo 50. Przy danych częściowych średnia jest liczona tylko z dostępnych interwałów; braków nie traktuje się jako zera. Dla statusu `UNAVAILABLE` `averageMix` jest pustą tablicą, a `averageCleanEnergyPercentage` ma wartość `null`.
- Niepełne dane dla jednego lub kilku dni nie przerywają całego żądania — endpoint zwraca `200 OK` i odpowiedni status przy każdym dniu.

### Błędy

- `502 Bad Gateway` — API źródłowe zwróciło niepoprawną odpowiedź.
- `503 Service Unavailable` — API źródłowe jest niedostępne i nie ma użytecznych danych.

```json
{
  "code": "UPSTREAM_UNAVAILABLE",
  "message": "Dane miksu energetycznego są chwilowo niedostępne."
}
```


## `GET /api/charging-window`

Zwraca najczystsze dostępne okno ładowania o wybranej długości, na podstawie prognoz miksu energetycznego dla jutra i pojutrza. Dane źródłowe są pobierane z [Carbon Intensity API — Generation Mix](https://carbon-intensity.github.io/api-definitions/?shell#get-generation-from-to).

### Żądanie

- Metoda: `GET`
- Ścieżka: `/api/charging-window`
- Wymagany parametr query `durationHours`: pełna liczba godzin od `1` do `6`, np. `/api/charging-window?durationHours=3`.
- Body: brak

### Odpowiedź `200 OK`

```json
{
  "durationHours": 3,
  "timezone": "Europe/London",
  "status": "COMPLETE",
  "window": {
    "startAt": "2026-12-08T22:30:00Z",
    "endAt": "2026-12-09T01:30:00Z",
    "averageCleanEnergyPercentage": 72.4
  }
}
```

- `startAt` i `endAt` to znaczniki ISO 8601 w UTC. Frontend wyświetla je w strefie `Europe/London`.
- `averageCleanEnergyPercentage` to średni udział czystej energii w całym wybranym oknie, liczony z równych półgodzinnych interwałów. Za czyste źródła uznaje się `biomass`, `nuclear`, `hydro`, `wind` i `solar`.
- `status` ma wartość `COMPLETE`, gdy prognoza obejmuje cały zakres wyszukiwania, albo `PARTIAL`, gdy dostępna jest tylko część danych. Przy statusie `PARTIAL` endpoint wybiera najlepsze okno spośród kompletnych, ciągłych okien możliwych do obliczenia z dostępnych danych.

### Reguły wyszukiwania

- Zakres prognozy obejmuje dziś, jutro i pojutrze według strefy `Europe/London`; zakres wyszukiwania okna obejmuje jutro i pojutrze. Wszystkie granice zakresów i chwile interwałów są reprezentowane w backendzie jako UTC, a API źródłowe otrzymuje je w formacie UTC.
- Kandydat na okno może rozpocząć się na granicy dowolnego półgodzinnego interwału. Długość `n` godzin wymaga `2 × n` kolejnych interwałów.
- Okno może przechodzić przez północ i obejmować część obu dni.
- Brakującego interwału nie wolno traktować jako udziału `0%` ani łączyć przez lukę.
- Jeśli kilka okien ma taki sam średni udział czystej energii, wybierane jest to, które zaczyna się najwcześniej.

### Błędy

- `400 Bad Request` — brak parametru `durationHours`, wartość nie jest pełną liczbą albo jest poza zakresem `1–6`.
- `502 Bad Gateway` — API źródłowe zwróciło niepoprawną odpowiedź.
- `503 Service Unavailable` — API źródłowe jest niedostępne albo nie ma wystarczających ciągłych danych do wyznaczenia okna.

```json
{
  "code": "INSUFFICIENT_FORECAST_DATA",
  "message": "Nie można wyznaczyć okna dla podanej długości na podstawie dostępnych prognoz."
}
```
