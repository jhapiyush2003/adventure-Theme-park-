import os
import sys
import tempfile

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_tmp = tempfile.mkdtemp()
os.environ.update(DATABASE_URL=os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_tmp}/test.db", SECRET_KEY="test-secret-key-not-for-production", ADMIN_USERNAME="testadmin",
                  ADMIN_PASSWORD="Adm1n-for-tests-only", APP_ENV="development")
os.environ.pop("VERCEL", None)

from fastapi.testclient import TestClient  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app import db as dbmod  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app, base_url="http://testserver") as c:
        yield c


@pytest.fixture(scope="session")
def admin(client):
    c = TestClient(app, base_url="http://testserver")
    r = c.post("/api/admin/login", json={"username": "testadmin", "password": "Adm1n-for-tests-only"})
    assert r.status_code == 200, r.text
    return c
