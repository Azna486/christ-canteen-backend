-- =====================================================================
-- CHRIST Campus Smart Canteen Pre-Ordering System
-- Migration 001: Core schema (PostgreSQL 15+)
-- Owner: Backend Task 1 (Architecture & Database Design)
--
-- Conventions
--   * Money is stored as INTEGER paise (Rs 45.50 -> 4550). Never floats.
--   * All timestamps are TIMESTAMPTZ (store UTC, display Asia/Kolkata).
--   * Every canteen-owned row carries canteen_id so queries can be scoped.
--   * Orders use an immutable UUID as the real reference; the token is
--     only a human-readable collection code.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- ENUM types (shared vocabulary with Frontend / Testing)
-- ---------------------------------------------------------------------
CREATE TYPE account_status   AS ENUM ('ACTIVE', 'SUSPENDED', 'DEACTIVATED');
CREATE TYPE menu_item_status AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE stock_mode       AS ENUM ('AVAILABILITY', 'QUANTITY');
CREATE TYPE order_status     AS ENUM (
    'PENDING_PAYMENT',  -- order intent created, stock reserved
    'CONFIRMED',        -- payment verified, token issued
    'PREPARING',
    'READY',
    'COLLECTED',
    'CANCELLED',
    'EXPIRED',          -- payment window ran out, stock released
    'UNCOLLECTED'       -- per approved uncollected-order policy
);
CREATE TYPE payment_status   AS ENUM ('CREATED', 'PENDING', 'CAPTURED', 'FAILED');
CREATE TYPE refund_status    AS ENUM ('REQUESTED', 'APPROVED', 'PROCESSING', 'COMPLETED', 'REJECTED', 'FAILED');

-- ---------------------------------------------------------------------
-- USERS & ROLES
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email             TEXT NOT NULL,
    full_name         TEXT NOT NULL,
    register_number   TEXT,                       -- students only
    auth_provider     TEXT NOT NULL DEFAULT 'UNIVERSITY_SSO',
    auth_subject      TEXT,                       -- SSO subject id, if SSO is used
    password_hash     TEXT,                       -- only if email/password is approved
    status            account_status NOT NULL DEFAULT 'ACTIVE',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX users_email_uq           ON users (lower(email));
CREATE UNIQUE INDEX users_register_number_uq ON users (register_number) WHERE register_number IS NOT NULL;
CREATE UNIQUE INDEX users_auth_subject_uq    ON users (auth_provider, auth_subject) WHERE auth_subject IS NOT NULL;

CREATE TABLE roles (
    id                 SMALLSERIAL PRIMARY KEY,
    code               TEXT NOT NULL UNIQUE,      -- STUDENT, SUPER_ADMIN, CANTEEN_ADMIN, CANTEEN_STAFF
    is_canteen_scoped  BOOLEAN NOT NULL           -- TRUE => must be bound to a canteen
);

-- ---------------------------------------------------------------------
-- CANTEENS
-- ---------------------------------------------------------------------
CREATE TABLE canteens (
    id                   SMALLSERIAL PRIMARY KEY,
    code                 TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{3}$'),  -- SOU, NOR, KNS, MBA (token prefix)
    name                 TEXT NOT NULL UNIQUE,
    location_note        TEXT,
    opens_at             TIME NOT NULL,
    closes_at            TIME NOT NULL,
    uncollected_policy   TEXT,                    -- shown on Frontend; from Research
    accepting_orders     BOOLEAN NOT NULL DEFAULT TRUE,  -- temporary pause of the whole canteen
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per role assignment. Global roles have canteen_id NULL;
-- canteen roles must have a canteen_id (enforced by trigger below).
CREATE TABLE canteen_user_roles (
    id           BIGSERIAL PRIMARY KEY,
    user_id      UUID     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id      SMALLINT NOT NULL REFERENCES roles(id),
    canteen_id   SMALLINT REFERENCES canteens(id),
    granted_by   UUID REFERENCES users(id),
    granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (user_id, role_id, canteen_id)
);
CREATE INDEX cur_user_idx    ON canteen_user_roles (user_id);
CREATE INDEX cur_canteen_idx ON canteen_user_roles (canteen_id);

CREATE FUNCTION check_role_scope() RETURNS trigger AS $$
DECLARE scoped BOOLEAN;
BEGIN
    SELECT is_canteen_scoped INTO scoped FROM roles WHERE id = NEW.role_id;
    IF scoped AND NEW.canteen_id IS NULL THEN
        RAISE EXCEPTION 'Role % must be bound to a canteen', NEW.role_id;
    ELSIF NOT scoped AND NEW.canteen_id IS NOT NULL THEN
        RAISE EXCEPTION 'Role % must not be bound to a canteen', NEW.role_id;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER canteen_user_roles_scope
BEFORE INSERT OR UPDATE ON canteen_user_roles
FOR EACH ROW EXECUTE FUNCTION check_role_scope();

-- ---------------------------------------------------------------------
-- MENU & INVENTORY
-- ---------------------------------------------------------------------
CREATE TABLE menu_categories (
    id           SERIAL PRIMARY KEY,
    canteen_id   SMALLINT NOT NULL REFERENCES canteens(id),
    name         TEXT NOT NULL,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    UNIQUE (canteen_id, name),
    UNIQUE (id, canteen_id)          -- lets menu_items enforce same-canteen category
);

CREATE TABLE menu_items (
    id                 SERIAL PRIMARY KEY,
    canteen_id         SMALLINT NOT NULL REFERENCES canteens(id),
    category_id        INTEGER,
    name               TEXT NOT NULL,
    description        TEXT,
    image_url          TEXT,
    price_paise        INTEGER NOT NULL CHECK (price_paise > 0),
    is_veg             BOOLEAN,
    status             menu_item_status NOT NULL DEFAULT 'DRAFT',
    stock_mode         stock_mode NOT NULL DEFAULT 'AVAILABILITY',
    available_from     TIME,            -- optional schedule window (e.g. breakfast)
    available_until    TIME,
    created_by         UUID REFERENCES users(id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (id, canteen_id),
    FOREIGN KEY (category_id, canteen_id) REFERENCES menu_categories (id, canteen_id),
    CHECK ((available_from IS NULL) = (available_until IS NULL))
);
CREATE INDEX menu_items_canteen_status_idx ON menu_items (canteen_id, status);

-- One inventory row per menu item.
-- AVAILABILITY mode: only is_available matters.
-- QUANTITY mode: qty_on_hand is what is left to sell; qty_reserved is held
-- for unpaid checkouts. Sellable = qty_on_hand - qty_reserved.
CREATE TABLE inventory (
    menu_item_id         INTEGER PRIMARY KEY,
    canteen_id           SMALLINT NOT NULL,
    is_available         BOOLEAN NOT NULL DEFAULT TRUE,
    is_paused            BOOLEAN NOT NULL DEFAULT FALSE,   -- temporary pause
    qty_on_hand          INTEGER NOT NULL DEFAULT 0 CHECK (qty_on_hand  >= 0),
    qty_reserved         INTEGER NOT NULL DEFAULT 0 CHECK (qty_reserved >= 0),
    low_stock_threshold  INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
    updated_by           UUID REFERENCES users(id),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (menu_item_id, canteen_id) REFERENCES menu_items (id, canteen_id) ON DELETE CASCADE,
    CHECK (qty_reserved <= qty_on_hand)              -- can never oversell
);

-- ---------------------------------------------------------------------
-- ORDERS
-- ---------------------------------------------------------------------
CREATE TABLE orders (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    canteen_id              SMALLINT NOT NULL REFERENCES canteens(id),
    student_id              UUID NOT NULL REFERENCES users(id),
    status                  order_status NOT NULL DEFAULT 'PENDING_PAYMENT',
    total_paise             INTEGER NOT NULL CHECK (total_paise > 0),
    currency                CHAR(3) NOT NULL DEFAULT 'INR',
    idempotency_key         TEXT NOT NULL,      -- sent by client per checkout attempt
    reservation_expires_at  TIMESTAMPTZ,        -- end of payment window
    confirmed_at            TIMESTAMPTZ,
    collected_at            TIMESTAMPTZ,
    collected_by            UUID REFERENCES users(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (student_id, idempotency_key),        -- double-click = same order
    UNIQUE (id, canteen_id),
    CHECK ((status = 'COLLECTED') = (collected_at IS NOT NULL))
);
CREATE INDEX orders_canteen_status_idx ON orders (canteen_id, status, created_at DESC);
CREATE INDEX orders_student_idx        ON orders (student_id, created_at DESC);
CREATE INDEX orders_pending_expiry_idx ON orders (reservation_expires_at) WHERE status = 'PENDING_PAYMENT';

-- Snapshot of what was bought, frozen at purchase time.
CREATE TABLE order_items (
    id                BIGSERIAL PRIMARY KEY,
    order_id          UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id      INTEGER NOT NULL REFERENCES menu_items(id),
    item_name         TEXT NOT NULL,                       -- snapshot
    unit_price_paise  INTEGER NOT NULL CHECK (unit_price_paise > 0),  -- snapshot
    quantity          INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    line_total_paise  INTEGER GENERATED ALWAYS AS (unit_price_paise * quantity) STORED,
    UNIQUE (order_id, menu_item_id)
);

CREATE TABLE order_status_history (
    id             BIGSERIAL PRIMARY KEY,
    order_id       UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status    order_status,
    to_status      order_status NOT NULL,
    actor_user_id  UUID REFERENCES users(id),   -- NULL = system (webhook, expiry job)
    note           TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX osh_order_idx ON order_status_history (order_id, created_at);

-- ---------------------------------------------------------------------
-- PAYMENTS & REFUNDS
-- ---------------------------------------------------------------------
CREATE TABLE payments (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID NOT NULL REFERENCES orders(id),
    gateway              TEXT NOT NULL,              -- e.g. 'RAZORPAY'
    gateway_order_id     TEXT NOT NULL,
    gateway_payment_id   TEXT,
    amount_paise         INTEGER NOT NULL CHECK (amount_paise > 0),
    currency             CHAR(3) NOT NULL DEFAULT 'INR',
    status               payment_status NOT NULL DEFAULT 'CREATED',
    method               TEXT,                       -- upi / card / netbanking (never store card data)
    failure_reason       TEXT,
    verified_at          TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (gateway, gateway_order_id),
    UNIQUE (gateway, gateway_payment_id)
);
CREATE INDEX payments_order_idx ON payments (order_id);
-- At most one successful payment per order
CREATE UNIQUE INDEX payments_one_captured_per_order ON payments (order_id) WHERE status = 'CAPTURED';

-- Every webhook event received, stored once. Makes webhook handling idempotent.
CREATE TABLE payment_webhook_events (
    id                BIGSERIAL PRIMARY KEY,
    gateway           TEXT NOT NULL,
    gateway_event_id  TEXT NOT NULL,
    event_type        TEXT NOT NULL,
    signature_valid   BOOLEAN NOT NULL,
    payload           JSONB NOT NULL,
    processed_at      TIMESTAMPTZ,
    processing_error  TEXT,
    received_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (gateway, gateway_event_id)
);

CREATE TABLE refunds (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id         UUID NOT NULL REFERENCES payments(id),
    order_id           UUID NOT NULL REFERENCES orders(id),
    amount_paise       INTEGER NOT NULL CHECK (amount_paise > 0),
    status             refund_status NOT NULL DEFAULT 'REQUESTED',
    reason             TEXT NOT NULL,
    gateway_refund_id  TEXT UNIQUE,
    requested_by       UUID REFERENCES users(id),
    approved_by        UUID REFERENCES users(id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refunds_order_idx ON refunds (order_id);

-- ---------------------------------------------------------------------
-- TOKENS
-- Token code = <canteen code>-<daily sequence>, e.g. SOU-0042.
-- Uniqueness scope: (canteen, business_date). The date is shown on the
-- token page so yesterday's SOU-0042 cannot be confused with today's.
-- ---------------------------------------------------------------------
CREATE TABLE token_counters (
    canteen_id     SMALLINT NOT NULL REFERENCES canteens(id),
    business_date  DATE NOT NULL,
    last_seq       INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (canteen_id, business_date)
);

CREATE TABLE tokens (
    id             BIGSERIAL PRIMARY KEY,
    order_id       UUID NOT NULL UNIQUE,         -- one token per order
    canteen_id     SMALLINT NOT NULL,
    business_date  DATE NOT NULL,
    seq            INTEGER NOT NULL CHECK (seq > 0),
    token_code     TEXT NOT NULL,
    qr_secret      TEXT NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'), -- QR holds this, not the order id
    issued_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (order_id, canteen_id) REFERENCES orders (id, canteen_id),
    UNIQUE (canteen_id, business_date, seq),
    UNIQUE (canteen_id, business_date, token_code),
    UNIQUE (qr_secret)
);

-- Concurrency-safe token allocation. Call ONLY inside the transaction that
-- confirms a verified-payment order. The row lock on token_counters
-- serialises concurrent callers for the same canteen/day.
CREATE FUNCTION allocate_token(p_order_id UUID) RETURNS tokens AS $$
DECLARE
    v_canteen  SMALLINT;
    v_code     TEXT;
    v_date     DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_seq      INTEGER;
    v_token    tokens;
BEGIN
    SELECT * INTO v_token FROM tokens WHERE order_id = p_order_id;
    IF FOUND THEN RETURN v_token; END IF;            -- idempotent

    SELECT o.canteen_id, c.code INTO v_canteen, v_code
    FROM orders o JOIN canteens c ON c.id = o.canteen_id
    WHERE o.id = p_order_id AND o.status = 'CONFIRMED';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order % is not CONFIRMED; token refused', p_order_id;
    END IF;

    INSERT INTO token_counters (canteen_id, business_date, last_seq)
    VALUES (v_canteen, v_date, 1)
    ON CONFLICT (canteen_id, business_date)
    DO UPDATE SET last_seq = token_counters.last_seq + 1
    RETURNING last_seq INTO v_seq;

    INSERT INTO tokens (order_id, canteen_id, business_date, seq, token_code)
    VALUES (p_order_id, v_canteen, v_date, v_seq, v_code || '-' || lpad(v_seq::text, 4, '0'))
    RETURNING * INTO v_token;
    RETURN v_token;
END $$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- NOTIFICATIONS & AUDIT
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
    id           BIGSERIAL PRIMARY KEY,
    user_id      UUID REFERENCES users(id),        -- NULL = broadcast announcement
    canteen_id   SMALLINT REFERENCES canteens(id),
    order_id     UUID REFERENCES orders(id),
    type         TEXT NOT NULL,                    -- ORDER_READY, ANNOUNCEMENT, REFUND_UPDATE ...
    title        TEXT NOT NULL,
    body         TEXT,
    read_at      TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE audit_logs (
    id             BIGSERIAL PRIMARY KEY,
    actor_user_id  UUID REFERENCES users(id),
    canteen_id     SMALLINT REFERENCES canteens(id),
    entity_type    TEXT NOT NULL,      -- MENU_ITEM, INVENTORY, ORDER, ROLE, REFUND, CANTEEN
    entity_id      TEXT NOT NULL,
    action         TEXT NOT NULL,      -- CREATE, UPDATE_PRICE, STATUS_CHANGE, GRANT_ROLE ...
    before_data    JSONB,
    after_data     JSONB,
    ip_address     INET,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_entity_idx  ON audit_logs (entity_type, entity_id);
CREATE INDEX audit_logs_canteen_idx ON audit_logs (canteen_id, created_at DESC);

-- Audit logs are append-only.
CREATE FUNCTION block_audit_changes() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END $$ LANGUAGE plpgsql;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION block_audit_changes();