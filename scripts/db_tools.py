#!/usr/bin/env python3
"""Database tools: backup, copy (migrate) and verify. Works between any two SQLAlchemy URLs (Neon -> Render, Postgres -> Postgres, SQLite -> Postgres).

  python scripts/db_tools.py backup  --url "$NEON_URL" --out backup.json
  python scripts/db_tools.py migrate --source "$NEON_URL" --target "$RENDER_URL" [--dry-run]
  python scripts/db_tools.py verify  --source "$NEON_URL" --target "$RENDER_URL"

Safety:
  * The SOURCE is only ever read.
  * migrate refuses to write into a target that already holds rows (so it can never overwrite data).
  * IDs and foreign keys are copied as they are; Postgres sequences are moved past the highest ID afterwards.
  * Tables from older versions that the app no longer uses are copied too (nothing is dropped or lost).
  * Connection strings are read from arguments/environment and never printed.
"""
import argparse, datetime as dt, decimal, json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from sqlalchemy import MetaData, create_engine, func, select, text  # noqa: E402
from sqlalchemy.pool import NullPool  # noqa: E402

from backend.app.db import normalise_url  # noqa: E402


def engine(url):
    return create_engine(normalise_url(url), poolclass=NullPool, future=True)


def reflect(eng):
    md = MetaData()
    md.reflect(bind=eng)
    return md


def counts(eng, md):
    with eng.connect() as c:
        return {t.name: c.execute(select(func.count()).select_from(t)).scalar_one() for t in md.sorted_tables}


def jsonable(v):
    if isinstance(v, (dt.datetime, dt.date, dt.time)):
        return v.isoformat()
    if isinstance(v, decimal.Decimal):
        return str(v)
    if isinstance(v, bytes):
        return v.hex()
    return v


def cmd_backup(a):
    eng = engine(a.url or os.environ["DATABASE_URL"])
    md = reflect(eng)
    out = {"created_at": dt.datetime.now(dt.timezone.utc).isoformat(), "tables": {}}
    with eng.connect() as c:
        for t in md.sorted_tables:
            rows = [{k: jsonable(v) for k, v in r._mapping.items()} for r in c.execute(select(t))]
            out["tables"][t.name] = rows
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)
    os.chmod(a.out, 0o600)
    # verify the backup by reading it back and comparing row counts with the live database
    back = json.load(open(a.out))
    live = counts(eng, md)
    bad = {k: (len(back["tables"][k]), live[k]) for k in live if len(back["tables"][k]) != live[k]}
    print(json.dumps({"backup": a.out, "tables": len(live), "rows": sum(live.values()), "verified": not bad, "mismatch": bad}, indent=1))
    print("Keep this file private: it contains customer data. Do not commit it.")
    return 0 if not bad else 1


def cmd_migrate(a):
    src, dst = engine(a.source), engine(a.target)
    smd = reflect(src)
    src_counts = counts(src, smd)
    print("Source rows:", json.dumps(src_counts))
    if a.dry_run:
        print("Dry run: nothing written.")
        return 0
    # make the target schema from the app's own models, then upgrade it
    from backend.app.models import Base
    from backend.app.migrate import migrate as upgrade
    Base.metadata.create_all(dst)
    upgrade(dst)
    tmd = reflect(dst)
    existing = {k: v for k, v in counts(dst, tmd).items() if v}
    if existing:
        print("REFUSING: the target already contains data:", existing, "\nUse an empty database.")
        return 2
    with dst.begin() as c:
        for t in smd.sorted_tables:                       # parents before children
            if t.name not in tmd.tables:                  # table the app no longer uses: create a copy so nothing is lost
                t.to_metadata(tmd)
                tmd.tables[t.name].create(bind=c)
            tt = Base.metadata.tables.get(t.name, tmd.tables[t.name])   # the app's own table objects carry the column defaults
            cols = [col.name for col in t.columns if col.name in tt.columns]
            with src.connect() as sc:
                rows = [dict(zip(cols, r)) for r in sc.execute(select(*[t.c[x] for x in cols]))]
            for i in range(0, len(rows), 500):
                c.execute(tt.insert(), rows[i:i + 500])
            print(f"  copied {t.name}: {len(rows)} rows")
        if dst.dialect.name == "postgresql":
            for t in tmd.sorted_tables:
                pk = [x for x in t.primary_key.columns if x.type.python_type is int] if t.primary_key.columns else []
                if len(pk) == 1:
                    c.execute(text(f"SELECT setval(pg_get_serial_sequence('{t.name}', '{pk[0].name}'), COALESCE((SELECT MAX({pk[0].name}) FROM {t.name}), 1), (SELECT MAX({pk[0].name}) FROM {t.name}) IS NOT NULL)"))
    upgrade(dst)   # old statuses -> new ones (idempotent)
    return cmd_verify(a, after_upgrade=True)


def cmd_verify(a, after_upgrade=False):
    src, dst = engine(a.source), engine(a.target)
    smd, tmd = reflect(src), reflect(dst)
    sc, tc = counts(src, smd), counts(dst, tmd)
    problems = []
    for name, n in sc.items():
        if tc.get(name) != n:
            problems.append(f"{name}: source {n}, target {tc.get(name)}")
    # compare content of every row by primary key
    with src.connect() as s, dst.connect() as d:
        for t in smd.sorted_tables:
            if t.name not in tmd.tables or not t.primary_key.columns:
                continue
            tt = tmd.tables[t.name]
            cols = [x.name for x in t.columns if x.name in tt.columns]
            key = [x.name for x in t.primary_key.columns]
            a_rows = {tuple(r[k] for k in key): [jsonable(r[c]) for c in cols] for r in map(lambda r: r._mapping, s.execute(select(*[t.c[x] for x in cols])))}
            b_rows = {tuple(r[k] for k in key): [jsonable(r[c]) for c in cols] for r in map(lambda r: r._mapping, d.execute(select(*[tt.c[x] for x in cols])))}
            skip = {i for i, c in enumerate(cols) if after_upgrade and t.name == 'bookings' and c in ('status', 'payment_status')}
            strip = lambda r: [v for i, v in enumerate(r) if i not in skip]
            diff = [k for k in a_rows if k not in b_rows or strip(b_rows[k]) != strip(a_rows[k])]
            if diff:
                problems.append(f"{t.name}: {len(diff)} row(s) differ, first key {diff[0]}")
    print(json.dumps({"tables": len(sc), "source_rows": sum(sc.values()), "target_rows": sum(tc.get(k, 0) for k in sc), "ok": not problems, "problems": problems}, indent=1))
    return 0 if not problems else 1


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("backup"); b.add_argument("--url"); b.add_argument("--out", required=True); b.set_defaults(fn=cmd_backup)
    for n, fn in (("migrate", cmd_migrate), ("verify", cmd_verify)):
        m = sub.add_parser(n); m.add_argument("--source", required=True); m.add_argument("--target", required=True); m.set_defaults(fn=fn)
        if n == "migrate":
            m.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    sys.exit(a.fn(a))
