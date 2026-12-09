-- ============================================================================
-- Aurelia Grand Hotel & Bistro — PostgreSQL 15+ Relational Schema
-- Normalized schema for QR Table/Room Ordering, KDS, Service Alerts & Billing
-- ============================================================================

CREATE TABLE IF NOT EXISTS staff_users (
    id              BIGSERIAL PRIMARY KEY,
    uid             VARCHAR(128) UNIQUE,
    name            VARCHAR(120) NOT NULL,
    email           VARCHAR(160) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20)  NOT NULL CHECK (role IN ('ADMIN', 'KITCHEN', 'WAITER', 'CASHIER')),
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_users_role ON staff_users (role);

CREATE TABLE IF NOT EXISTS tables_rooms (
    id              BIGSERIAL PRIMARY KEY,
    code            VARCHAR(20)  NOT NULL UNIQUE,
    type            VARCHAR(10)  NOT NULL CHECK (type IN ('TABLE', 'ROOM')),
    label           VARCHAR(120) NOT NULL,
    capacity        INT          NOT NULL DEFAULT 4 CHECK (capacity > 0),
    qr_token        VARCHAR(128) NOT NULL UNIQUE,
    status          VARCHAR(20)  NOT NULL DEFAULT 'AVAILABLE'
                    CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'BILL_REQUESTED')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tables_rooms_type ON tables_rooms (type);
CREATE INDEX IF NOT EXISTS idx_tables_rooms_status ON tables_rooms (status);

CREATE TABLE IF NOT EXISTS guest_sessions (
    id              BIGSERIAL PRIMARY KEY,
    table_room_id   BIGINT       NOT NULL REFERENCES tables_rooms(id) ON DELETE CASCADE,
    session_token   VARCHAR(128) NOT NULL UNIQUE,
    status          VARCHAR(15)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED')),
    started_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    closed_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_table_room ON guest_sessions (table_room_id);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_status ON guest_sessions (status);

CREATE TABLE IF NOT EXISTS menu_categories (
    id              BIGSERIAL PRIMARY KEY,
    name            VARCHAR(80)  NOT NULL UNIQUE,
    display_order   INT          NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_items (
    id                  BIGSERIAL PRIMARY KEY,
    category_id         BIGINT        NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
    name                VARCHAR(140)  NOT NULL,
    description         TEXT          NOT NULL,
    price               NUMERIC(10,2) NOT NULL CHECK (price > 0),
    prep_time_minutes   INT           NOT NULL DEFAULT 15 CHECK (prep_time_minutes > 0),
    dietary_type        VARCHAR(15)   NOT NULL DEFAULT 'VEG' CHECK (dietary_type IN ('VEG', 'NON_VEG', 'VEGAN')),
    is_available        BOOLEAN       NOT NULL DEFAULT TRUE,
    image_url           TEXT,
    is_featured         BOOLEAN       NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items (category_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_available ON menu_items (is_available);

CREATE TABLE IF NOT EXISTS orders (
    id                  BIGSERIAL PRIMARY KEY,
    guest_session_id    BIGINT        NOT NULL REFERENCES guest_sessions(id) ON DELETE CASCADE,
    status              VARCHAR(20)   NOT NULL DEFAULT 'PLACED'
                        CHECK (status IN ('PLACED', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED')),
    subtotal_amount     NUMERIC(10,2) NOT NULL,
    tax_amount          NUMERIC(10,2) NOT NULL,
    total_amount        NUMERIC(10,2) NOT NULL,
    estimated_ready_at  TIMESTAMPTZ   NOT NULL,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders (guest_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders (created_at);

CREATE TABLE IF NOT EXISTS order_items (
    id                      BIGSERIAL PRIMARY KEY,
    order_id                BIGINT        NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id            BIGINT        NOT NULL REFERENCES menu_items(id) ON DELETE RESTRICT,
    quantity                INT           NOT NULL CHECK (quantity > 0),
    unit_price              NUMERIC(10,2) NOT NULL,
    special_instructions    TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);

CREATE TABLE IF NOT EXISTS payments (
    id                  BIGSERIAL PRIMARY KEY,
    order_id            BIGINT        REFERENCES orders(id) ON DELETE SET NULL,
    guest_session_id    BIGINT        NOT NULL REFERENCES guest_sessions(id) ON DELETE CASCADE,
    payment_mode        VARCHAR(20)   NOT NULL CHECK (payment_mode IN ('ONLINE', 'OFFLINE_CASH', 'OFFLINE_CARD', 'ROOM_CHARGE')),
    payment_status      VARCHAR(15)   NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED')),
    amount              NUMERIC(10,2) NOT NULL,
    tax_amount          NUMERIC(10,2) NOT NULL,
    transaction_ref     VARCHAR(80)   NOT NULL,
    receipt_number      VARCHAR(40)   NOT NULL,
    paid_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_session ON payments (guest_session_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (payment_status);

CREATE TABLE IF NOT EXISTS service_alerts (
    id                  BIGSERIAL PRIMARY KEY,
    guest_session_id    BIGINT       NOT NULL REFERENCES guest_sessions(id) ON DELETE CASCADE,
    table_room_id       BIGINT       NOT NULL REFERENCES tables_rooms(id) ON DELETE CASCADE,
    alert_type          VARCHAR(20)  NOT NULL CHECK (alert_type IN ('CALL_WAITER', 'REQUEST_BILL')),
    message             TEXT         NOT NULL,
    status              VARCHAR(20)  NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    resolved_at         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_service_alerts_status ON service_alerts (status);
