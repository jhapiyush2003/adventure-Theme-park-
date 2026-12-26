-- Finance only, additive. Nothing is dropped or rewritten; existing rows keep NULL.
-- client_key makes a double-clicked or re-sent save create one record, not two.
ALTER TABLE finance_transactions ADD COLUMN IF NOT EXISTS client_key TEXT;
ALTER TABLE maintenance_cost_records ADD COLUMN IF NOT EXISTS client_key TEXT;
ALTER TABLE operational_incidents ADD COLUMN IF NOT EXISTS client_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS finance_transactions_client_key_uidx ON finance_transactions(client_key);
CREATE UNIQUE INDEX IF NOT EXISTS maintenance_cost_records_client_key_uidx ON maintenance_cost_records(client_key);
CREATE UNIQUE INDEX IF NOT EXISTS operational_incidents_client_key_uidx ON operational_incidents(client_key);
