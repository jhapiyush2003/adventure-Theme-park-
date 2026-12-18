from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from .config import Settings

Base = declarative_base()
_engine = None
_Session = None


def normalise_url(url: str) -> str:
    """Accept what people really paste: quotes, spaces, `DATABASE_URL=...` or `psql '...'` snippets."""
    import re
    url = (url or "").strip()
    m = re.search(r"(postgres(?:ql)?://[^\s'\"]+)", url)
    if m:
        url = m.group(1)
    url = url.strip().strip("'\"")
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def get_engine():
    global _engine, _Session
    if _engine is None:
        s = Settings()
        url = s.database_url
        if not url:
            if s.production:
                raise RuntimeError("DATABASE_URL must be set in production. Serverless hosts have no permanent disk.")
            import os
            os.makedirs("data", exist_ok=True)
            url = "sqlite:///data/dev.db"
        url = normalise_url(url)
        if url.startswith("sqlite"):
            _engine = create_engine(url, connect_args={"check_same_thread": False})
        else:
            # NullPool: each serverless invocation opens/closes its own connection (Neon's pooler handles the rest)
            _engine = create_engine(url, poolclass=NullPool, pool_pre_ping=True)
        _Session = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)
    return _engine


def reset_engine():
    """Used by tests to switch databases."""
    global _engine, _Session
    if _engine is not None:
        _engine.dispose()
    _engine = _Session = None


def get_db():
    get_engine()
    db = _Session()
    try:
        yield db
    finally:
        db.close()


def session():
    get_engine()
    return _Session()
