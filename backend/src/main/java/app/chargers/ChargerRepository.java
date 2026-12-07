package app.chargers;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.sql.Timestamp;
import java.util.List;

@Repository
public class ChargerRepository {
    private final JdbcTemplate jdbcTemplate;

    public ChargerRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public List<Charger> findAll() {
        return jdbcTemplate.query("""
                SELECT id, name, location
                FROM chargers
                ORDER BY id
                """, (result, rowNumber) -> new Charger(
                result.getLong("id"),
                result.getString("name"),
                result.getString("location")));
    }

    public boolean existsById(long chargerId) {
        Boolean exists = jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM chargers WHERE id = ?)",
                Boolean.class,
                chargerId);
        return Boolean.TRUE.equals(exists);
    }

    public List<ReservationRange> findActiveReservationsOverlapping(
            long chargerId,
            Instant fromInclusive,
            Instant toExclusive
    ) {
        return jdbcTemplate.query("""
                SELECT start_at, end_at
                FROM reservations
                WHERE charger_id = ?
                  AND status = 'ACTIVE'
                  AND start_at < ?
                  AND end_at > ?
                ORDER BY start_at
                """, (result, rowNumber) -> new ReservationRange(
                result.getTimestamp("start_at").toInstant(),
                result.getTimestamp("end_at").toInstant()),
                chargerId,
                Timestamp.from(toExclusive),
                Timestamp.from(fromInclusive));
    }

    public record Charger(long id, String name, String location) { }

    public record ReservationRange(Instant startAt, Instant endAt) { }
}
