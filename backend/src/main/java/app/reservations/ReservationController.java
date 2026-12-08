package app.reservations;

import app.chargers.ChargerApiException;
import app.chargers.ChargerRepository;
import app.reservations.ReservationRepository.Reservation;
import app.reservations.ReservationRepository.ReservationConflictException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.List;

@RestController
@RequestMapping("/api/reservations")
public class ReservationController {
    private final ChargerRepository chargerRepository;
    private final ReservationRepository reservationRepository;

    public ReservationController(ChargerRepository chargerRepository, ReservationRepository reservationRepository) {
        this.chargerRepository = chargerRepository;
        this.reservationRepository = reservationRepository;
    }

    @GetMapping
    public ReservationsResponse getReservations() {
        reservationRepository.markPastReservations();
        return new ReservationsResponse(reservationRepository.findAll().stream()
                .map(ReservationView::from)
                .toList());
    }

    @PostMapping
    @Transactional
    public ResponseEntity<CreatedReservationResponse> createReservation(@RequestBody ReservationRequest request) {
        if (request == null || request.chargerId() <= 0 || request.startsAt() == null || request.endsAt() == null) {
            throw badRequest("INVALID_RESERVATION", "Rezerwacja zawiera nieprawidłowe lub brakujące dane.");
        }
        if (!request.startsAt().isAfter(Instant.now())) {
            throw badRequest("RESERVATION_IN_PAST", "Rezerwacja musi rozpoczynać się w przyszłości.");
        }

        Duration duration = Duration.between(request.startsAt(), request.endsAt());
        if (duration.isNegative() || duration.isZero()
                || duration.getNano() != 0
                || duration.getSeconds() % Duration.ofHours(1).toSeconds() != 0
                || duration.compareTo(Duration.ofHours(1)) < 0
                || duration.compareTo(Duration.ofHours(6)) > 0) {
            throw badRequest("INVALID_RESERVATION_DURATION",
                    "Czas rezerwacji musi wynosić od 1 do 6 pełnych godzin.");
        }
        if (!chargerRepository.existsById(request.chargerId())) {
            throw new ChargerApiException(HttpStatus.NOT_FOUND, "CHARGER_NOT_FOUND",
                    "Nie znaleziono ładowarki o podanym identyfikatorze.");
        }
        if (reservationRepository.existsActiveOverlap(request.chargerId(), request.startsAt(), request.endsAt())) {
            throw conflict();
        }

        try {
            Reservation reservation = reservationRepository.create(
                    request.chargerId(), request.startsAt(), request.endsAt());
            return ResponseEntity.status(HttpStatus.CREATED).body(CreatedReservationResponse.from(reservation));
        } catch (ReservationConflictException exception) {
            throw conflict();
        }
    }

    @DeleteMapping("/{id}")
    @Transactional
    public ResponseEntity<Void> cancelReservation(@PathVariable long id) {
        if (id <= 0 || !reservationRepository.cancel(id)) {
            throw new ReservationApiException(HttpStatus.NOT_FOUND, "RESERVATION_NOT_FOUND",
                    "Nie znaleziono rezerwacji o podanym identyfikatorze.");
        }
        return ResponseEntity.noContent().build();
    }

    private static ChargerApiException badRequest(String code, String message) {
        return new ChargerApiException(HttpStatus.BAD_REQUEST, code, message);
    }

    private static ReservationApiException conflict() {
        return new ReservationApiException(HttpStatus.CONFLICT, "RESERVATION_CONFLICT",
                "Ten termin został już zarezerwowany. Wybierz inny dostępny termin.");
    }

    public record ReservationRequest(long chargerId, Instant startsAt, Instant endsAt) { }

    public record ReservationsResponse(List<ReservationView> reservations) { }

    public record CreatedReservationResponse(long id, long chargerId, String startsAt,
                                             String endsAt, String status, String createdAt) {
        private static CreatedReservationResponse from(Reservation reservation) {
            return new CreatedReservationResponse(
                    reservation.id(),
                    reservation.chargerId(),
                    DateTimeFormatter.ISO_INSTANT.format(reservation.startsAt()),
                    DateTimeFormatter.ISO_INSTANT.format(reservation.endsAt()),
                    reservation.status(),
                    DateTimeFormatter.ISO_INSTANT.format(reservation.createdAt()));
        }
    }

    public record ReservationView(long id, long chargerId, String chargerName, String location,
                                  String startsAt, String endsAt, String status, String createdAt) {
        private static ReservationView from(Reservation reservation) {
            return new ReservationView(
                    reservation.id(),
                    reservation.chargerId(),
                    reservation.chargerName(),
                    reservation.location(),
                    DateTimeFormatter.ISO_INSTANT.format(reservation.startsAt()),
                    DateTimeFormatter.ISO_INSTANT.format(reservation.endsAt()),
                    reservation.status(),
                    DateTimeFormatter.ISO_INSTANT.format(reservation.createdAt()));
        }
    }
}
