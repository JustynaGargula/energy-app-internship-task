# `reservations`

Pakiet udostępnia rezerwacje ładowarek, waliduje terminy i współpracuje z bazowym ograniczeniem konfliktów.

- `ReservationController.java` — obsługuje `GET /api/reservations`, `POST /api/reservations` i `DELETE /api/reservations/{id}`.
- `ReservationRepository.java` — wykonuje zapytania SQL do tabeli `reservations`.
- `ReservationApiException.java` — przenosi status i kod błędu rezerwacji do wspólnego handlera.
