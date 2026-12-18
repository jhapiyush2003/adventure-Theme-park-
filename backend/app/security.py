import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from .config import Settings, now_utc
from .models import RateLimit

_N, _R, _P = 2 ** 14, 8, 1


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    h = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    b = lambda x: base64.b64encode(x).decode()
    return f"scrypt${_N}${_R}${_P}${b(salt)}${b(h)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, h = stored.split("$")
        calc = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(calc, base64.b64decode(h))
    except Exception:
        return False


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_token(kind: str, subject: int, hours: int, secret: str) -> str:
    body = _b64(json.dumps({"k": kind, "s": subject, "e": int(time.time()) + hours * 3600}).encode())
    sig = _b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def read_token(token: str, kind: str, secret: str):
    try:
        body, sig = token.split(".")
        good = _b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, good):
            return None
        data = json.loads(_unb64(body))
        if data["k"] != kind or data["e"] < time.time():
            return None
        return data["s"]
    except Exception:
        return None


def new_code(prefix: str, n: int = 12) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return prefix + "".join(secrets.choice(alphabet) for _ in range(n))


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def rate_limit(db: Session, key: str, limit: int, window_s: int):
    """Counts hits in the database (serverless functions share no memory)."""
    now = now_utc()
    row = db.get(RateLimit, key)
    if row is None or (now - row.window_start).total_seconds() > window_s:
        if row is None:
            row = RateLimit(key=key, window_start=now, count=0)
            db.add(row)
        row.window_start, row.count = now, 0
    row.count += 1
    db.commit()
    if row.count > limit:
        raise HTTPException(429, "Too many attempts. Please wait a few minutes and try again.")


def valid_password(p: str) -> bool:
    return 8 <= len(p) <= 100 and any(c.isalpha() for c in p) and any(c.isdigit() for c in p)
