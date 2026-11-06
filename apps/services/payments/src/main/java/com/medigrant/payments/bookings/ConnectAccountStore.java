package com.medigrant.payments.bookings;

import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Each hospital's Stripe account, and whether Stripe lets it take card payments yet.
@Component
public class ConnectAccountStore {

    // A hospital's Stripe Express account, and whether it can take payments yet.
    public record ConnectAccount(String hospitalId, String stripeAccountId, boolean chargesEnabled,
                                 boolean detailsSubmitted, long version) {}

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public ConnectAccountStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // The hospital's connected account, if it has one.
    public Optional<ConnectAccount> findByHospital(String hospitalId) {
        return jdbc.sql("SELECT * FROM connect_accounts WHERE hospital_id = :h")
                .param("h", hospitalId)
                .query(ConnectAccountStore::map)
                .optional();
    }

    // The row for a Stripe account ID, if there is one.
    public Optional<ConnectAccount> findByStripeAccount(String accountId) {
        return jdbc.sql("SELECT * FROM connect_accounts WHERE stripe_account_id = :a")
                .param("a", accountId)
                .query(ConnectAccountStore::map)
                .optional();
    }

    // Links a Stripe account to the hospital. Does nothing if the row already exists.
    public void insert(String hospitalId, String stripeAccountId) {
        jdbc.sql("INSERT INTO connect_accounts (hospital_id, stripe_account_id) VALUES (:h, :a) ON CONFLICT DO NOTHING")
                .param("h", hospitalId)
                .param("a", stripeAccountId)
                .update();
    }

    // Records Stripe's view of the account. Returns the new row when something changed, so the caller can tell the API.
    public Optional<ConnectAccount> updateStatus(String stripeAccountId, boolean chargesEnabled, boolean detailsSubmitted) {
        return jdbc.sql("""
                        UPDATE connect_accounts
                        SET charges_enabled = :c, details_submitted = :d, version = version + 1, updated_at = now()
                        WHERE stripe_account_id = :a AND (charges_enabled <> :c OR details_submitted <> :d)
                        RETURNING *""")
                .param("a", stripeAccountId)
                .param("c", chargesEnabled)
                .param("d", detailsSubmitted)
                .query(ConnectAccountStore::map)
                .optional();
    }

    // Turns one database row into a ConnectAccount.
    private static ConnectAccount map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new ConnectAccount(
                rs.getString("hospital_id"),
                rs.getString("stripe_account_id"),
                rs.getBoolean("charges_enabled"),
                rs.getBoolean("details_submitted"),
                rs.getLong("version"));
    }
}
