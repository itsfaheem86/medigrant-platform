package com.medigrant.payments.auth;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Access changes from the API. A staff member's row says that sessions issued before a moment are no longer valid. A hospital
// row says whether the hospital may use payments at all.
@Component
public class AccessStore {

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public AccessStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // Keeps the latest moment. A late, older message never widens access again.
    public void revokeSessionsBefore(String staffId, Instant at, String eventId) {
        jdbc.sql("""
                        INSERT INTO staff_access (staff_id, not_before, changed_at) VALUES (:id, :at, :at)
                        ON CONFLICT (staff_id) DO UPDATE SET
                          not_before = GREATEST(staff_access.not_before, EXCLUDED.not_before),
                          changed_at = GREATEST(staff_access.changed_at, EXCLUDED.changed_at)""")
                .param("id", staffId)
                .param("at", Timestamp.from(at))
                .update();
    }

    // Keeps the newest change, so an older status message that arrives late is ignored.
    public void setHospitalStatus(String hospitalId, String status, Instant at) {
        jdbc.sql("""
                        INSERT INTO hospital_status (hospital_id, status, changed_at) VALUES (:id, :status, :at)
                        ON CONFLICT (hospital_id) DO UPDATE SET status = EXCLUDED.status, changed_at = EXCLUDED.changed_at
                        WHERE hospital_status.changed_at <= EXCLUDED.changed_at""")
                .param("id", hospitalId)
                .param("status", status)
                .param("at", Timestamp.from(at))
                .update();
    }

    // The moment this staff member's access was removed, if it ever was.
    public Optional<Instant> notBefore(String staffId) {
        return jdbc.sql("SELECT not_before FROM staff_access WHERE staff_id = :id")
                .param("id", staffId)
                .query((rs, n) -> rs.getTimestamp("not_before").toInstant())
                .optional();
    }

    // The hospital's status, or empty when we have not been told about it. An unknown hospital is not locked out here:
    // the API decides who may sign in, and only a suspension or a deactivation is sent to us.
    public Optional<String> hospitalStatus(String hospitalId) {
        return jdbc.sql("SELECT status FROM hospital_status WHERE hospital_id = :id")
                .param("id", hospitalId)
                .query(String.class)
                .optional();
    }
}
