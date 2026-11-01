-- Who may act here, and which hospitals may use it. Filled from the access queue the API publishes to.
-- not_before ends every session issued before it, so a removed or deactivated person is refused at once.
CREATE TABLE staff_access (
    staff_id   TEXT PRIMARY KEY,
    not_before TIMESTAMPTZ NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE hospital_status (
    hospital_id TEXT PRIMARY KEY,
    status      TEXT NOT NULL,
    changed_at  TIMESTAMPTZ NOT NULL
);

-- The admin email the hospital signed up with. Stripe sends the receipts and invoices to it.
ALTER TABLE subscriptions ADD COLUMN admin_email TEXT;
