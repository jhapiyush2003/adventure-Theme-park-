from datetime import timedelta

from .config import today_ist
from .models import Booking

STATUS_LABEL = {"PENDING": "Awaiting confirmation", "CONFIRMED": "Confirmed", "CANCEL_REQUESTED": "Cancellation requested",
                "CANCELLED": "Cancelled", "CHECKED_IN": "Visited"}
PAYMENT_NOTE = "No payment is taken online. The total is payable at the park on the day of your visit."


def can_cancel(b: Booking, settings: dict) -> bool:
    """A customer may request cancellation until `cancel_before_days` before the visit."""
    if b.status not in ("PENDING", "CONFIRMED"):
        return False
    return b.visit_date >= today_ist() + timedelta(days=settings["cancel_before_days"])


def booking_out(b: Booking, settings: dict, admin=False) -> dict:
    out = dict(
        ref=b.ref, status=b.status, status_label=STATUS_LABEL.get(b.status, b.status), payment_status=b.payment_status,
        payment_note=PAYMENT_NOTE,
        product_key=b.product_key, product_name=b.product_name, category=b.category, zones=b.zones,
        visit_date=b.visit_date.isoformat(), adults=b.adults, children=b.children, qty=b.qty, guests=b.guests,
        student=b.student, coupon_code=b.coupon_code, gross=b.gross, discount=b.discount, tax=b.tax, total=b.total,
        items=[dict(name=i.name, qty=i.qty, unit_price=i.unit_price, amount=i.amount) for i in b.items],
        contact=dict(name=b.contact_name, email=b.contact_email, phone=b.contact_phone),
        created_at=b.created_at.isoformat() + "Z", can_cancel=can_cancel(b, settings), ticket=None,
    )
    if b.ticket and b.status in ("CONFIRMED", "CHECKED_IN", "CANCEL_REQUESTED"):
        out["ticket"] = dict(code=b.ticket.code, status=b.ticket.status)
    reqs = sorted(getattr(b, "cancel_requests", []) or [], key=lambda r: r.id)
    if reqs:
        r = reqs[-1]
        out["cancellation"] = dict(status=r.status, reason=r.reason, requested_at=r.requested_at.isoformat() + "Z", note=r.decision_note)
    if admin:
        out["id"] = b.id
        out["streams"] = b.streams
    return out
