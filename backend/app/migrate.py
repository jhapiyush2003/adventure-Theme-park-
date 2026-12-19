"""Small, idempotent schema upgrade for databases created by version 1 (which had simulated payments).

It only ADDS columns and RELAXES old constraints. It never drops a table or deletes rows, so an older database
(for example the Neon one) keeps all its data. Safe to run on every start.
"""
import logging

from sqlalchemy import inspect, text

log = logging.getLogger("adventureworld.migrate")

NEW_COLUMNS = {
    "attractions": [("category", "VARCHAR(40) DEFAULT ''"), ("thrill", "INTEGER DEFAULT 1 NOT NULL"), ("location", "VARCHAR(80) DEFAULT ''"),
                    ("accessibility", "TEXT DEFAULT ''"), ("guidelines", "TEXT DEFAULT ''"), ("credit", "VARCHAR(160) DEFAULT ''")],
}


def migrate(engine) -> dict:
    done = {"columns": [], "relaxed": [], "bookings_updated": 0}
    insp = inspect(engine)
    tables = set(insp.get_table_names())
    with engine.begin() as c:
        for table, cols in NEW_COLUMNS.items():
            if table not in tables:
                continue
            have = {x["name"] for x in insp.get_columns(table)}
            for name, ddl in cols:
                if name not in have:
                    c.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
                    done["columns"].append(f"{table}.{name}")
        if "bookings" in tables:
            have = {x["name"] for x in insp.get_columns("bookings")}
            if "is_demo" in have and engine.dialect.name == "postgresql":
                c.execute(text("ALTER TABLE bookings ALTER COLUMN is_demo DROP NOT NULL"))
                done["relaxed"].append("bookings.is_demo")
            # old statuses -> new ones (the old 'paid' flag was never real money)
            n = c.execute(text("UPDATE bookings SET status='PENDING' WHERE status='PENDING_PAYMENT'")).rowcount or 0
            n += c.execute(text("UPDATE bookings SET payment_status='PAY_AT_PARK' WHERE payment_status IN ('UNPAID','DEMO_PAID','DEMO_REFUNDED')")).rowcount or 0
            done["bookings_updated"] = n
    if any(done.values()):
        log.info("migration: %s", done)
    return done
