-- The payments service's own database. It is the source of truth for Stripe-derived billing state. The API keeps a
-- read copy, updated from the billing events this service publishes.

-- One row per hospital. version goes up on every change, so a consumer can ignore an older event that arrives late.
CREATE TABLE subscriptions (
    hospital_id            TEXT PRIMARY KEY,
    plan                   TEXT NOT NULL CHECK (plan IN ('free', 'pro')),
    status                 TEXT NOT NULL CHECK (status IN ('incomplete', 'active', 'past_due', 'canceled')),
    stripe_customer_id     TEXT UNIQUE,
    stripe_subscription_id TEXT UNIQUE,
    current_period_end     TIMESTAMPTZ,
    cancel_at_period_end   BOOLEAN NOT NULL DEFAULT FALSE,
    version                BIGINT NOT NULL DEFAULT 1,
    event_id               TEXT,
    updated_by             TEXT NOT NULL DEFAULT 'system',
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per Stripe invoice.
CREATE TABLE payments (
    stripe_invoice_id        TEXT PRIMARY KEY,
    hospital_id              TEXT NOT NULL REFERENCES subscriptions (hospital_id),
    stripe_payment_intent_id TEXT,
    amount_cents             INTEGER NOT NULL,
    currency                 TEXT NOT NULL,
    status                   TEXT NOT NULL CHECK (status IN ('paid', 'failed', 'refunded')),
    paid_at                  TIMESTAMPTZ,
    version                  BIGINT NOT NULL DEFAULT 1,
    event_id                 TEXT,
    updated_by               TEXT NOT NULL DEFAULT 'system',
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_hospital_created_idx ON payments (hospital_id, created_at);

-- Audit trail. Every change to a subscription or payment writes a row here in the same transaction.
CREATE TABLE subscription_history (
    id                     BIGSERIAL PRIMARY KEY,
    hospital_id            TEXT NOT NULL,
    plan                   TEXT NOT NULL,
    status                 TEXT NOT NULL,
    cancel_at_period_end   BOOLEAN NOT NULL,
    current_period_end     TIMESTAMPTZ,
    stripe_subscription_id TEXT,
    event_id               TEXT,
    updated_by             TEXT NOT NULL,
    recorded_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payment_history (
    id                BIGSERIAL PRIMARY KEY,
    stripe_invoice_id TEXT NOT NULL,
    status            TEXT NOT NULL,
    amount_cents      INTEGER NOT NULL,
    event_id          TEXT,
    updated_by        TEXT NOT NULL,
    recorded_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every Stripe event received, with its outcome and payload. Stripe retries show up as the same row.
CREATE TABLE webhook_events (
    stripe_event_id TEXT PRIMARY KEY,
    event_type      TEXT NOT NULL,
    status          TEXT NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    error           TEXT,
    payload         JSONB NOT NULL,
    received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at    TIMESTAMPTZ,
    resolved_at     TIMESTAMPTZ,
    resolved_by     TEXT
);
CREATE INDEX webhook_events_status_idx ON webhook_events (status);

-- Messages waiting to be published. Written in the same transaction as the change that caused them. destination is
-- the queue they go to: 'notifications' for email, 'billing' for the subscription and payment copy in the API.
CREATE TABLE outbox (
    id              TEXT PRIMARY KEY,
    destination     TEXT NOT NULL CHECK (destination IN ('notifications', 'billing')),
    body            JSONB NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
    attempts        INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_error      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at         TIMESTAMPTZ
);
CREATE INDEX outbox_pending_idx ON outbox (status, next_attempt_at);
