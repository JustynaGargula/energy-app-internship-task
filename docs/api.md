# Kontrakty API

## `GET /api/energy-mix`

Zwraca średni miks energetyczny Wielkiej Brytanii dla dziś, jutro i pojutrze. Dane źródłowe pochodzą z [Carbon Intensity API — Generation Mix](https://carbon-intensity.github.io/api-definitions/?shell#get-generation-from-to), które udostępnia udział poszczególnych paliw w półgodzinnych interwałach.

### Żądanie

- Metoda: `GET`
- Ścieżka: `/api/energy-mix`
- Parametry i body: brak

Backend pobiera z Carbon Intensity API dane z endpointu `GET /generation/{from}/{to}` dla zakresu obejmującego te trzy dni. Daty w żądaniu do API źródłowego są przekazywane w formacie ISO 8601 UTC.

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
- `status` ma wartość `COMPLETE`, gdy dostępne są dane dla całego dnia, `PARTIAL`, gdy dostępne są tylko niektóre dane, albo `UNAVAILABLE`, gdy nie ma użytecznych danych. Przy danych częściowych średnia jest liczona tylko z dostępnych interwałów; braków nie traktuje się jako zera. Dla statusu `UNAVAILABLE` `averageMix` jest pustą tablicą, a `averageCleanEnergyPercentage` ma wartość `null`.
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

