#!/usr/bin/env bash
# Clears customers and bookings from the E2E database (keeps catalogue + admin). Never run against production.
psql "$E2E_DB" -qc "TRUNCATE booking_items, bookings RESTART IDENTITY CASCADE; DELETE FROM users WHERE role='customer';"
