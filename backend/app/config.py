"""Settings come only from environment variables. Nothing secret is hardcoded."""
import os
import secrets
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))  # India has no daylight saving


def env(name, default=None):
    v = os.environ.get(name)
    return v if v not in (None, "") else default


class Settings:
    def __init__(self):
        self.production = bool(env("VERCEL")) or env("APP_ENV", "development").lower() == "production"
        self.database_url = env("DATABASE_URL")
        key = env("SECRET_KEY")
        if not key:
            if self.production:
                raise RuntimeError("SECRET_KEY must be set in production (see .env.example).")
            key = secrets.token_hex(32)  # dev only: sessions reset on restart
        self.secret_key = key
        self.admin_username = env("ADMIN_USERNAME")
        self.admin_password = env("ADMIN_PASSWORD")
        self.cookie_secure = self.production
        self.session_hours = int(env("SESSION_HOURS", "12"))
        self.allowed_origins = [o.strip() for o in env("ALLOWED_ORIGINS", "").split(",") if o.strip()]


def now_utc() -> datetime:
    """Naive UTC, stored in the database."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def today_ist():
    return datetime.now(IST).date()
