from typing import Dict, Optional

from pydantic import BaseModel, Field, ConfigDict


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class QuoteIn(Strict):
    product: str = Field(max_length=30)
    date: str = Field(max_length=10)
    adults: int = Field(default=0, strict=True)
    children: int = Field(default=0, strict=True)
    qty: int = Field(default=1, strict=True)
    student: bool = False
    addons: Dict[str, int] = {}
    food: Dict[str, int] = {}
    services: Dict[str, int] = {}
    coupon: str = Field(default="", max_length=20)


class BookingIn(QuoteIn):
    name: str = Field(max_length=60)
    email: str = Field(max_length=120)
    phone: str = Field(max_length=20)
    idempotency_key: Optional[str] = Field(default=None, max_length=64)
    # the browser may send its own total for display; the server ignores it. Kept so tests can try to tamper.
    client_total: Optional[int] = None


class PayIn(Strict):
    phone: Optional[str] = Field(default=None, max_length=20)
    method: str
    scenario: str            # SUCCESS | FAILED | CANCELLED : the demo gateway's test outcome
    demo_upi_id: Optional[str] = Field(default=None, max_length=40)


class CancelIn(Strict):
    phone: Optional[str] = Field(default=None, max_length=20)
    reason: str = Field(default="", max_length=200)


class RegisterIn(Strict):
    name: str = Field(min_length=2, max_length=60)
    email: str = Field(max_length=120)
    phone: str = Field(max_length=20)
    password: str = Field(max_length=100)


class LoginIn(Strict):
    email: str = Field(max_length=120)
    password: str = Field(max_length=100)


class AdminLoginIn(Strict):
    username: str = Field(max_length=40)
    password: str = Field(max_length=100)


class ContactIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(max_length=120)
    subject: str = Field(default="", max_length=120)
    message: str = Field(min_length=5, max_length=2000)
