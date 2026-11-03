-- Patients pay for bookings. Card payments go through Stripe Connect: each hospital has its own Stripe account, the
-- patient pays the hospital, and Stripe moves the platform's fee to Medigrant on the way. Cash is paid at the desk and
-- recorded here; the platform's fee on cash bookings is billed to the hospital once a month.

-- One Stripe account per hospital. charges_enabled is Stripe's word that the account can take card payments.
-- version goes up on every change, so the API can skip an older copy that arrives late.
CREATE TABLE connect_accounts (
    hospital_id       TEXT PRIMARY KEY,
    stripe_account_id TEXT NOT NULL UNIQUE,
    charges_enabled   BOOLEAN NOT NULL DEFAULT FALSE,
    details_submitted BOOLEAN NOT NULL DEFAULT FALSE,
    version           BIGINT NOT NULL DEFAULT 1,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per booking that has a fee. The amount comes from the payment token the API signed. platform_fee_cents is
-- the platform's cut, worked out from the hospital's plan at the time (plan records which).
CREATE TABLE booking_payments (
    booking_id          TEXT PRIMARY KEY,
    hospital_id         TEXT NOT NULL,
    method              TEXT NOT NULL CHECK (method IN ('card', 'cash')),
    status              TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'refunded', 'expired')),
    amount_cents        INTEGER NOT NULL CHECK (amount_cents > 0),
    currency            TEXT NOT NULL,
    platform_fee_cents  INTEGER NOT NULL CHECK (platform_fee_cents >= 0),
    plan                TEXT NOT NULL,
    checkout_session_id TEXT UNIQUE,
    checkout_url        TEXT,
    checkout_expires_at TIMESTAMPTZ,
    payment_intent_id   TEXT UNIQUE,
    -- Who recorded it: 'stripe:webhook' for card payments, the staff id for cash.
    recorded_by         TEXT NOT NULL,
    paid_at             TIMESTAMPTZ,
    -- The Stripe invoice that billed this cash fee to the hospital. Null until the monthly invoice goes out.
    fee_invoice_id      TEXT,
    event_id            TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX booking_payments_hospital_idx ON booking_payments (hospital_id, created_at);
CREATE INDEX booking_payments_uninvoiced_cash_idx ON booking_payments (hospital_id)
    WHERE method = 'cash' AND status = 'paid' AND fee_invoice_id IS NULL;

-- The monthly invoices for platform fees on cash bookings, one per hospital, month and currency.
CREATE TABLE fee_invoices (
    stripe_invoice_id TEXT PRIMARY KEY,
    hospital_id       TEXT NOT NULL,
    period            TEXT NOT NULL,
    currency          TEXT NOT NULL,
    amount_cents      INTEGER NOT NULL,
    booking_count     INTEGER NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (hospital_id, period, currency)
);
