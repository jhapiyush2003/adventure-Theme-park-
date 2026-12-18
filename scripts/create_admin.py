"""Add or reset an admin account.   python scripts/create_admin.py USERNAME [staff|manager|superadmin]
The password is typed at a hidden prompt, so it never appears in your shell history."""
import getpass, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.app.db import Base, get_engine, session
from backend.app.models import Admin
from backend.app.security import hash_password, valid_password

user, role = (sys.argv[1] if len(sys.argv) > 1 else input("Username: ")).strip().lower(), (sys.argv[2] if len(sys.argv) > 2 else "superadmin")
pw = getpass.getpass("Password (8+ chars, letter and number): ")
if not valid_password(pw):
    sys.exit("Password too weak.")
Base.metadata.create_all(get_engine())
db = session()
a = db.query(Admin).filter(Admin.username == user).first()
if a: a.password_hash, a.role, a.is_active = hash_password(pw), role, True
else: db.add(Admin(username=user, password_hash=hash_password(pw), role=role))
db.commit(); print("saved", user, role)
