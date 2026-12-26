-- Finance and commercial operations ledger. Amounts are whole INR.
CREATE TABLE finance_transactions (
  id BIGSERIAL PRIMARY KEY,
  direction TEXT NOT NULL CHECK (direction IN ('INCOME','EXPENSE')),
  category TEXT NOT NULL,
  amount_inr BIGINT NOT NULL CHECK (amount_inr > 0),
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','VOID')),
  source_type TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source_type IN ('MANUAL','TICKET','FOOD','MERCHANDISE','EVENT','PARKING','REFUND','OTHER')),
  description TEXT NOT NULL DEFAULT '',
  vendor TEXT,
  reference TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX finance_transactions_date_idx ON finance_transactions(transaction_date DESC);
CREATE INDEX finance_transactions_direction_idx ON finance_transactions(direction, status);
CREATE INDEX finance_transactions_category_idx ON finance_transactions(category);

CREATE TABLE maintenance_cost_records (
  id BIGSERIAL PRIMARY KEY,
  attraction_id INTEGER REFERENCES attractions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  maintenance_type TEXT NOT NULL CHECK (maintenance_type IN ('PREVENTIVE','REPAIR','INSPECTION','SAFETY','REPLACEMENT','OTHER')),
  amount_inr BIGINT NOT NULL CHECK (amount_inr >= 0),
  downtime_hours NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (downtime_hours >= 0),
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  vendor TEXT,
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('SCHEDULED','IN_PROGRESS','COMPLETED')),
  notes TEXT NOT NULL DEFAULT '',
  finance_transaction_id BIGINT REFERENCES finance_transactions(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX maintenance_cost_records_date_idx ON maintenance_cost_records(service_date DESC);

CREATE TABLE operational_incidents (
  id BIGSERIAL PRIMARY KEY,
  incident_type TEXT NOT NULL CHECK (incident_type IN ('FOOD_WASTAGE','INVENTORY_DAMAGE','EQUIPMENT_DAMAGE','RIDE_DOWNTIME','THEFT','CUSTOMER_REFUND','SAFETY','OTHER')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
  estimated_loss_inr BIGINT NOT NULL DEFAULT 0 CHECK (estimated_loss_inr >= 0),
  actual_loss_inr BIGINT NOT NULL DEFAULT 0 CHECK (actual_loss_inr >= 0),
  department TEXT NOT NULL DEFAULT 'Operations',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED')),
  corrective_action TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX operational_incidents_date_idx ON operational_incidents(incident_date DESC);
CREATE INDEX operational_incidents_status_idx ON operational_incidents(status);

CREATE TABLE finance_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id BIGINT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX finance_audit_log_created_idx ON finance_audit_log(created_at DESC);
