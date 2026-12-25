-- Staff and maintenance roles, gate check-in, ride status and maintenance tickets.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('customer','staff','maintenance','admin'));

ALTER TABLE bookings ADD COLUMN checked_in_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN checked_in_by INTEGER REFERENCES users(id);
ALTER TABLE bookings ADD COLUMN gate_collected_inr INTEGER CHECK (gate_collected_inr >= 0);

ALTER TABLE attractions ADD COLUMN operating_status TEXT NOT NULL DEFAULT 'OPEN'
  CHECK (operating_status IN ('OPEN','CLOSED'));

CREATE TABLE maintenance_tickets (
  id             SERIAL PRIMARY KEY,
  attraction_id  INTEGER REFERENCES attractions(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  details        TEXT NOT NULL DEFAULT '',
  priority       TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status         TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
  closes_ride    BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_to    INTEGER REFERENCES users(id),
  reported_by    INTEGER NOT NULL REFERENCES users(id),
  resolution     TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX maintenance_open_idx ON maintenance_tickets(attraction_id) WHERE status <> 'RESOLVED';

-- One definition of a ride's live status, so it can never drift out of step with the board.
CREATE FUNCTION ride_status(ride INTEGER, operating TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM maintenance_tickets m
                 WHERE m.attraction_id = ride AND m.closes_ride AND m.status <> 'RESOLVED') THEN 'MAINTENANCE'
    ELSE operating END
$$;
