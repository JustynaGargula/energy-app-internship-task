package app.reservations;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class ReservationRepository {
    private static final UUID MVP_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");

    private final JdbcTemplate jdbcTemplate;

    public ReservationRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public List<Reservation> findAll() {
        return jdbcTemplate.query("""
                SELECT r.id, r.charger_id, c.name AS charger_name, c.location,
                       r.start_at, r.end_at, r.status, r.created_at
                FROM reservations r
                JOIN chargers c ON c.id = r.charger_id
                ORDER BY r.start_at, r.id
                """, (result, rowNumber) -> new Reservation(
                result.getLong("id"),
                result.getLong("charger_id"),
                result.getString("charger_name"),
                result.getString("location"),
                result.getTimestamp("start_at").toInstant(),
                result.getTimestamp("end_at").toInstant(),
                result.getString("status"),
                result.getTimestamp("created_at").toInstant()));
    }

    public int markPastReservations() {
        return jdbcTemplate.update("""
                UPDATE reservations
                SET status = 'PAST'
                WHERE status = 'ACTIVE' AND end_at <= CURRENT_TIMESTAMP
                """);
    }

    public boolean existsActiveOverlap(long chargerId, Instant startsAt, Instant endsAt) {
        Boolean exists = jdbcTemplate.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM reservations
                    WHERE charger_id = ?
                      AND status = 'ACTIVE'
                      AND start_at < ?
                      AND end_at > ?
                )
                """, Boolean.class, chargerId, Timestamp.from(endsAt), Timestamp.from(startsAt));
        return Boolean.TRUE.equals(exists);
    }

    public Reservation create(long chargerId, Instant startsAt, Instant endsAt) {
        try {
            return jdbcTemplate.queryForObject("""
                    INSERT INTO reservations (charger_id, user_id, start_at, end_at, status)
                    VALUES (?, ?, ?, ?, 'ACTIVE')
                    RETURNING id, charger_id, start_at, end_at, status, created_at
                    """, (result, rowNumber) -> new Reservation(
                    result.getLong("id"),
                    result.getLong("charger_id"),
                    null,
                    null,
                    result.getTimestamp("start_at").toInstant(),
                    result.getTimestamp("end_at").toInstant(),
                    result.getString("status"),
                    result.getTimestamp("created_at").toInstant()),
                    chargerId,
                    MVP_USER_ID,
                    Timestamp.from(startsAt),
                    Timestamp.from(endsAt));
        } catch (DataIntegrityViolationException exception) {
            if (isExclusionViolation(exception)) {
                throw new ReservationConflictException(exception);
            }
            throw exception;
        }
    }

    public boolean existsById(long reservationId) {
        Boolean exists = jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM reservations WHERE id = ?)",
                Boolean.class,
                reservationId);
        return Boolean.TRUE.equals(exists);
    }

    public boolean cancel(long reservationId) {
        if (jdbcTemplate.update("""
                UPDATE reservations
                SET status = 'CANCELLED'
                WHERE id = ? AND status = 'ACTIVE'
                """, reservationId) > 0) {
            return true;
        }
        return existsById(reservationId);
    }

    private static boolean isExclusionViolation(Throwable throwable) {
        for (Throwable current = throwable; current != null; current = current.getCause()) {
            if (current instanceof SQLException sqlException && "23P01".equals(sqlException.getSQLState())) {
                return true;
            }
        }
        return false;
    }

    public record Reservation(long id, long chargerId, String chargerName, String location,
                              Instant startsAt, Instant endsAt, String status, Instant createdAt) { }

    public static class ReservationConflictException extends RuntimeException {
        public ReservationConflictException(Throwable cause) {
            super(cause);
        }
    }
}
