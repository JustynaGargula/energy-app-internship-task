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

## Rezerwacje ładowarek

Wszystkie czasy w żądaniach i odpowiedziach są znacznikami ISO 8601 ze strefą czasową, np. `2030-01-15T10:00:00Z`. Rezerwacje dotyczą konkretnej ładowarki i są zapisywane w bazie.

### `GET /api/chargers`

Zwraca ładowarki posortowane rosnąco według identyfikatora.

Odpowiedź `200 OK`:

```json
{
  "chargers": [
    { "id": 1, "name": "ECH-001 — Northstar", "location": "London — King’s Cross" }
  ]
}
```

### `POST /api/reservations`

Tworzy rezerwację.

Żądanie:

```json
{
  "chargerId": 2,
  "startsAt": "2030-01-15T10:00:00Z",
  "endsAt": "2030-01-15T12:00:00Z"
}
```

Zasady walidacji:

- ładowarka o podanym `chargerId` musi istnieć;
- termin musi rozpoczynać się w przyszłości;
- czas trwania musi wynosić od 1 do 6 pełnych godzin;
- aktywna rezerwacja tej samej ładowarki nie może nachodzić na inną aktywną rezerwację. Rezerwacje różnych ładowarek mogą odbywać się równocześnie.

Przy utworzeniu rezerwacji backend ponownie sprawdza dostępność i zapisuje ją atomowo. Wynik endpointu dostępności nie gwarantuje, że termin pozostanie wolny do chwili wysłania tego żądania.

Odpowiedź `201 Created`:

```json
{
  "id": 87,
  "chargerId": 2,
  "startsAt": "2030-01-15T10:00:00Z",
  "endsAt": "2030-01-15T12:00:00Z",
  "status": "ACTIVE",
  "createdAt": "2030-01-01T09:30:00Z"
}
```

Błędy:

- `400 Bad Request` — brakujące lub nieprawidłowe dane, termin w przeszłości albo czas trwania poza zakresem.
- `404 Not Found` — ładowarka nie istnieje.
- `409 Conflict` — termin nachodzi na aktywną rezerwację tej samej ładowarki.

### `GET /api/chargers/availability`

Zwraca dostępność jednej ładowarki w kolejnych półgodzinnych interwałach wskazanego zakresu czasu.

Wymagane parametry query:

- `chargerId` — identyfikator ładowarki;
- `from` — początek zakresu, znacznik ISO 8601 ze strefą czasową;
- `to` — koniec zakresu, znacznik ISO 8601 ze strefą czasową; jest granicą wyłączną.

`from` i `to` muszą przypadać na granice półgodzinnych interwałów, `from` musi być wcześniejsze niż `to`, a zakres nie może przekraczać 30 dni.

Przykład: `/api/chargers/availability?chargerId=2&from=2030-01-15T10%3A00%3A00Z&to=2030-01-15T11%3A30%3A00Z`

Odpowiedź `200 OK`:

```json
{
  "chargerId": 2,
  "from": "2030-01-15T10:00:00Z",
  "to": "2030-01-15T11:30:00Z",
  "intervals": [
    {
      "startsAt": "2030-01-15T10:00:00Z",
      "endsAt": "2030-01-15T10:30:00Z",
      "available": true
    },
    {
      "startsAt": "2030-01-15T10:30:00Z",
      "endsAt": "2030-01-15T11:00:00Z",
      "available": false
    },
    {
      "startsAt": "2030-01-15T11:00:00Z",
      "endsAt": "2030-01-15T11:30:00Z",
      "available": true
    }
  ]
}
```

Interwały są uporządkowane chronologicznie, mają długość 30 minut i obejmują zakres od `from` włącznie do `to` wyłącznie. Wszystkie czasy w odpowiedzi są zwracane w UTC. `available` ma wartość `false`, jeśli dany interwał nachodzi na aktywną rezerwację tej ładowarki. Przed utworzeniem rezerwacji backend ponownie sprawdza konflikt, ponieważ dostępność może się zmienić po odczycie.

Błędy:

- `400 Bad Request` — brakujący lub nieprawidłowy parametr albo granice zakresu nie wypadają na półgodzinnych interwałach.
- `404 Not Found` — ładowarka o podanym `chargerId` nie istnieje.
- `400 Bad Request` — zakres przekracza 30 dni.
### `GET /api/reservations`

Zwraca rezerwacje wraz z ich statusem, posortowane rosnąco według `startsAt`. Przed zwróceniem listy backend zmienia status `ACTIVE` na `PAST` dla rezerwacji, których `endsAt` już minął.

Pole `status` ma jedną z wartości:

- `ACTIVE` — rezerwacja jeszcze się nie zakończyła;
- `CANCELLED` — rezerwacja została anulowana;
- `PAST` — rezerwacja zakończyła się i nie jest już aktywna.

Odpowiedź `200 OK`:

```json
{
  "reservations": [
    {
      "id": 87,
      "chargerId": 2,
      "chargerName": "Ładowarka B",
      "location": "Kraków",
      "startsAt": "2030-01-15T10:00:00Z",
      "endsAt": "2030-01-15T12:00:00Z",
      "status": "ACTIVE",
      "createdAt": "2030-01-01T09:30:00Z"
    }
  ]
}
```

Ponieważ obecny zakres zadania nie obejmuje logowania ani kont użytkowników, w MVP endpoint zwraca rezerwacje zapisane w aplikacji. Po dodaniu uwierzytelniania powinien zwracać wyłącznie rezerwacje zalogowanego użytkownika.

### `DELETE /api/reservations/{id}`

Anuluje rezerwację o podanym identyfikatorze. Rekord pozostaje w bazie, a jego status zmienia się z `ACTIVE` na `CANCELLED`; zwolniony termin można ponownie zarezerwować. Rezerwacje o statusie `PAST` nie są anulowane.

Przykład: `DELETE /api/reservations/87`

- `204 No Content` — rezerwacja została anulowana.
- `404 Not Found` — rezerwacja o podanym identyfikatorze nie istnieje.

Przykładowy format błędu używany przez endpointy rezerwacji:

```json
{
  "code": "RESERVATION_CONFLICT",
  "message": "Ten termin został już zarezerwowany. Wybierz inny dostępny termin."
}
```
