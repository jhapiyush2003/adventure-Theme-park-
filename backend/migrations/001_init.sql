-- Adventure World: initial schema.
-- Money is stored as whole Indian rupees (INTEGER). No card data is ever stored.

CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  phone          TEXT,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  token_version  INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id           SERIAL PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE attractions (
  id                   SERIAL PRIMARY KEY,
  slug                 TEXT NOT NULL UNIQUE,
  name                 TEXT NOT NULL,
  category_id          INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  short_description    TEXT NOT NULL,
  description          TEXT NOT NULL,
  thrill_level         INTEGER NOT NULL CHECK (thrill_level BETWEEN 1 AND 5),
  duration_minutes     INTEGER NOT NULL CHECK (duration_minutes > 0),
  min_height_cm        INTEGER CHECK (min_height_cm IS NULL OR min_height_cm > 0),
  age_recommendation   TEXT NOT NULL,
  accessibility        TEXT NOT NULL,
  guidelines           TEXT NOT NULL,
  image                TEXT NOT NULL DEFAULT 'hero',
  featured             BOOLEAN NOT NULL DEFAULT FALSE,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX attractions_category_idx ON attractions(category_id);

CREATE TABLE ticket_types (
  id            SERIAL PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  kind          TEXT NOT NULL CHECK (kind IN ('adult','child','family','group','weekend','weekday','special')),
  price_inr     INTEGER NOT NULL CHECK (price_inr >= 0),
  applies_to    TEXT NOT NULL DEFAULT 'any' CHECK (applies_to IN ('any','weekday','weekend')),
  admits        INTEGER NOT NULL DEFAULT 1 CHECK (admits > 0),
  min_quantity  INTEGER NOT NULL DEFAULT 1 CHECK (min_quantity > 0),
  daily_limit   INTEGER CHECK (daily_limit IS NULL OR daily_limit >= 0),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bookings (
  id               SERIAL PRIMARY KEY,
  reference        TEXT NOT NULL UNIQUE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  visit_date       DATE NOT NULL,
  customer_name    TEXT NOT NULL,
  customer_email   TEXT NOT NULL,
  customer_phone   TEXT NOT NULL,
  total_inr        INTEGER NOT NULL CHECK (total_inr >= 0),
  status           TEXT NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING','CONFIRMED','CANCELLATION_REQUESTED','CANCELLED')),
  status_before_cancel_request TEXT,
  payment_mode     TEXT CHECK (payment_mode IS NULL OR payment_mode IN ('UPI','CREDIT_CARD','DEBIT_CARD','PAY_AT_PARK')),
  -- There is intentionally no 'PAID' value: no real payment is ever processed.
  payment_status   TEXT NOT NULL DEFAULT 'PENDING'
                   CHECK (payment_status IN ('PENDING','SIMULATED_SUCCESS','SIMULATED_FAILED','PAY_AT_PARK')),
  cancel_reason    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bookings_user_idx ON bookings(user_id);
CREATE INDEX bookings_visit_idx ON bookings(visit_date);
CREATE INDEX bookings_status_idx ON bookings(status);

CREATE TABLE booking_items (
  id              SERIAL PRIMARY KEY,
  booking_id      INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  ticket_type_id  INTEGER NOT NULL REFERENCES ticket_types(id) ON DELETE RESTRICT,
  name            TEXT NOT NULL,
  unit_price_inr  INTEGER NOT NULL CHECK (unit_price_inr >= 0),
  quantity        INTEGER NOT NULL CHECK (quantity > 0)
);
CREATE INDEX booking_items_booking_idx ON booking_items(booking_id);
CREATE INDEX booking_items_type_idx ON booking_items(ticket_type_id);
