-- Staff, maintenance and visitor-dashboard support.

-- More roles: staff (front-of-house), maintenance (technicians).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('customer','staff','maintenance','admin'));

-- Live ride status shown to visitors and controlled by staff / maintenance.
ALTER TABLE attractions ADD COLUMN operating_status TEXT NOT NULL DEFAULT 'OPEN'
  CHECK (operating_status IN ('OPEN','DELAYED','CLOSED','MAINTENANCE'));
ALTER TABLE attractions ADD COLUMN status_note TEXT;
ALTER TABLE attractions ADD COLUMN status_updated_at TIMESTAMPTZ;

-- Gate check-in (staff scan a booking reference on the visit date).
ALTER TABLE bookings ADD COLUMN checked_in_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN checked_in_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE maintenance_tickets (
  id             SERIAL PRIMARY KEY,
  attraction_id  INTEGER REFERENCES attractions(id) ON DELETE SET NULL,
  area           TEXT,                       -- used when the issue is not tied to a ride (e.g. "Food court")
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  priority       TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status         TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','BLOCKED','DONE')),
  reported_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_to    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  closes_ride    BOOLEAN NOT NULL DEFAULT FALSE,  -- ride is held in MAINTENANCE until this ticket is done
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at    TIMESTAMPTZ
);
CREATE INDEX maintenance_tickets_status_idx ON maintenance_tickets(status);
CREATE INDEX maintenance_tickets_attraction_idx ON maintenance_tickets(attraction_id);

CREATE TABLE maintenance_notes (
  id          SERIAL PRIMARY KEY,
  ticket_id   INTEGER NOT NULL REFERENCES maintenance_tickets(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX maintenance_notes_ticket_idx ON maintenance_notes(ticket_id);
