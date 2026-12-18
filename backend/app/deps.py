import re

from fastapi import Cookie, Depends, HTTPException
from sqlalchemy.orm import Session

from .config import Settings
from .db import get_db
from .models import Admin, AdminActivityLog, User
from .security import read_token

ROLE_RANK = {"staff": 1, "manager": 2, "superadmin": 3}
USER_COOKIE, ADMIN_COOKIE = "aw_user", "aw_admin"
PHONE_RE = re.compile(r"^[6-9]\d{9}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def clean_phone(v) -> str:
    p = re.sub(r"[\s\-().]", "", str(v or "")).removeprefix("+91")
    if re.fullmatch(r"91[6-9]\d{9}", p):
        p = p[2:]
    elif re.fullmatch(r"0[6-9]\d{9}", p):
        p = p[1:]
    return p


def current_user(aw_user: str | None = Cookie(default=None), db: Session = Depends(get_db)) -> User | None:
    if not aw_user:
        return None
    uid = read_token(aw_user, "user", Settings().secret_key)
    u = db.get(User, uid) if uid else None
    return u if u and u.is_active else None


def require_user(u: User | None = Depends(current_user)) -> User:
    if u is None:
        raise HTTPException(401, "Please log in.")
    return u


def current_admin(aw_admin: str | None = Cookie(default=None), db: Session = Depends(get_db)) -> Admin:
    aid = read_token(aw_admin, "admin", Settings().secret_key) if aw_admin else None
    a = db.get(Admin, aid) if aid else None
    if a is None or not a.is_active:
        raise HTTPException(401, "Admin login required.")
    return a


def need(role: str):
    def dep(a: Admin = Depends(current_admin)) -> Admin:
        if ROLE_RANK.get(a.role, 0) < ROLE_RANK[role]:
            raise HTTPException(403, "Your role cannot do this.")
        return a
    return dep


def log(db: Session, admin: Admin, action: str, detail: str = ""):
    """Activity log. Never put passwords or secrets in `detail`."""
    db.add(AdminActivityLog(admin_id=admin.id, admin_name=admin.username, action=action, detail=detail[:300]))
