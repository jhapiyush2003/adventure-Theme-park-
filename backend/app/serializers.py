from datetime import timedelta

from .config import now_utc, today_ist
from .models import Booking, DemoTransaction


def is_expired(b: Booking, hold_hours: int) -> bool:
    return b.status == "PENDING_PAYMENT" and b.created_at < now_utc() - timedelta(hours=hold_hours)


def can_cancel(b: Booking, settings: dict) -> bool:
    if b.status not in ("PENDING_PAYMENT", "CONFIRMED") or is_expired(b, settings["hold_hours"]):
        return False
    return b.visit_date >= today_ist() + timedelta(days=settings["cancel_before_days"])


def txn_out(t: DemoTransaction) -> dict:
    return dict(txn_id=t.txn_id, booking_ref=t.booking.ref, amount=t.amount, method=t.method, status=t.status,
                is_demo=True, created_at=t.created_at.isoformat() + "Z",
                label={"DEMO_SUCCESS": "Demo Payment Successful", "DEMO_FAILED": "Demo Payment Failed",
                       "DEMO_CANCELLED": "Payment Cancelled", "DEMO_REFUNDED": "Demo Refund"}.get(t.status, t.status))


def booking_out(b: Booking, settings: dict, txns=None, admin=False) -> dict:
    expired = is_expired(b, settings["hold_hours"])
    out = dict(
        ref=b.ref, status="EXPIRED" if expired else b.status, payment_status=b.payment_status, is_demo=True,
        product_key=b.product_key, product_name=b.product_name, category=b.category, zones=b.zones,
        visit_date=b.visit_date.isoformat(), adults=b.adults, children=b.children, qty=b.qty, guests=b.guests,
        student=b.student, coupon_code=b.coupon_code, gross=b.gross, discount=b.discount, tax=b.tax, total=b.total,
        items=[dict(name=i.name, qty=i.qty, unit_price=i.unit_price, amount=i.amount) for i in b.items],
        contact=dict(name=b.contact_name, email=b.contact_email, phone=b.contact_phone),
        payment_method=b.payment_method, created_at=b.created_at.isoformat() + "Z", can_cancel=can_cancel(b, settings),
        hold_until=(b.created_at + timedelta(hours=settings["hold_hours"])).isoformat() + "Z" if b.status == "PENDING_PAYMENT" else None,
        ticket=None,
    )
    if b.ticket and b.status in ("CONFIRMED", "CHECKED_IN", "CANCELLED"):
        out["ticket"] = dict(code=b.ticket.code, status=b.ticket.status)
    if txns is not None:
        out["transactions"] = [txn_out(t) for t in txns]
    if admin:
        out["id"] = b.id
        out["streams"] = b.streams
    return out
