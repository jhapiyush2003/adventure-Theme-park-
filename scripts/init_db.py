"""Create tables, load the sample catalogue and (if ADMIN_USERNAME/ADMIN_PASSWORD are set) the first admin.
Usage:  python scripts/init_db.py          (uses DATABASE_URL, or SQLite data/dev.db if unset)"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.app.db import Base, get_engine, session
from backend.app.seed import ensure_admin, seed_catalog

Base.metadata.create_all(get_engine())
db = session()
print("catalogue seeded:", seed_catalog(db))
print("admin created:", ensure_admin(db))
db.close()
