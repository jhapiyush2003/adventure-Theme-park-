import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from urllib.parse import urlparse

from .config import Settings
from .db import Base, get_engine, session
from . import routes_admin, routes_booking, routes_public
from .migrate import migrate
from .seed import backfill_attractions, ensure_admin, seed_catalog

log = logging.getLogger("adventureworld")
app = FastAPI(title="Adventure World API", version="2.0.0",
              description="Theme-park booking API. Bookings are pay-at-park: no online payment exists.",
              docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json")
_ready = False


def init():
    global _ready
    if _ready:
        return
    Base.metadata.create_all(get_engine())
    migrate(get_engine())
    db = session()
    try:
        seed_catalog(db)
        backfill_attractions(db)
        ensure_admin(db)
    finally:
        db.close()
    _ready = True


def reset_ready():
    global _ready
    _ready = False


@app.get("/api/health/db")
def health_db():
    """Connectivity check. Shows only the error type and a redacted message; never the connection string."""
    import re
    from sqlalchemy import text
    try:
        init()
        with get_engine().connect() as c:
            c.execute(text("select 1"))
        return {"ok": True, "database": get_engine().dialect.name}
    except Exception as e:  # noqa: BLE001
        msg = re.sub(r"\S+://\S+", "<url>", str(e)).splitlines()[0][:200] if str(e) else ""
        return JSONResponse({"ok": False, "error": type(e).__name__, "message": msg}, status_code=503)


@app.middleware("http")
async def guard(request: Request, call_next):
    # CSRF: browsers always send Origin on cross-site POSTs; refuse if it is not this site
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        origin = request.headers.get("origin")
        if origin:
            host = request.headers.get("x-forwarded-host") or request.headers.get("host", "")
            allowed = {urlparse(origin).netloc == host} | {origin in Settings().allowed_origins}
            if True not in allowed:
                return JSONResponse({"detail": "Cross-site request refused."}, status_code=403)
    try:
        if request.url.path != "/api/health/db":
            init()
        resp = await call_next(request)
    except SQLAlchemyError:
        log.exception("database error")
        return JSONResponse({"detail": "The database is unavailable right now. Please try again in a moment."}, status_code=503)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    if request.url.path.startswith("/api/") and "cache-control" not in resp.headers:
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(x) for x in first.get("loc", [])[1:])
    return JSONResponse({"detail": f"Invalid input{' (' + where + ')' if where else ''}: {first.get('msg', '')}"}, status_code=422)


@app.exception_handler(Exception)
async def unexpected(request: Request, exc: Exception):
    log.exception("unexpected error")  # logged without request bodies, so no passwords
    return JSONResponse({"detail": "Something went wrong on our side. Please try again."}, status_code=500)


for r in (routes_public.router, routes_booking.router, routes_admin.router):
    app.include_router(r)


# Local development only: serve the website from /public. On Vercel the CDN serves /public itself.
import os  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402

_public = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public")
if not os.environ.get("VERCEL") and os.environ.get("SERVE_STATIC", "1") != "0" and os.path.isdir(_public):
    app.mount("/", StaticFiles(directory=_public, html=True), name="site")
