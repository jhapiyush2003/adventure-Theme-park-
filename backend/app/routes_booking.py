from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from . import pricing
from .config import now_utc, today_ist
from .db import get_db
from .deps import EMAIL_RE, PHONE_RE, clean_phone, current_user
from .models import Booking, BookingItem, CancellationRequest, Coupon, Customer, Ticket, User
from .routes_public import parse_date
from .schemas import BookingIn, CancelIn
from .security import client_ip, new_code, rate_limit
from .serializers import booking_out, can_cancel

router = APIRouter(prefix="/api")


def find_booking(db: Session, ref: str, phone: str | None, user: User | None, lock=False) -> Booking:
    """Access = logged-in owner, OR the booking reference together with the booking's mobile number."""
    q = db.query(Booking).filter(Booking.ref == ref.strip().upper())
    if lock:
        q = q.with_for_update()
    b = q.first()
    ok = False
    if b is not None:
        if user is not None and b.customer.user_id == user.id:
            ok = True
        elif phone and clean_phone(phone) == b.contact_phone:
            ok = True
    if not ok:
        raise HTTPException(404, "Booking not found. Check the booking ID and mobile number.")
    return b


def new_ref(db: Session) -> str:
    while True:
        ref = "AW" + today_ist().strftime("%y%m%d") + "-" + new_code("", 5)
        if not db.query(Booking.id).filter(Booking.ref == ref).first():
            return ref


def confirm_booking(db: Session, b: Booking):
    """PENDING -> CONFIRMED: issue the ticket (its code is the only thing the QR holds) and count the coupon use."""
    b.status = "CONFIRMED"
    if b.coupon_code:
        c = db.query(Coupon).filter(Coupon.code == b.coupon_code).first()
        if c:
            c.used_count += 1
    if b.ticket is None:
        db.add(Ticket(code=new_code("AWT-"), booking_id=b.id))


@router.post("/bookings", status_code=201)
def create_booking(body: BookingIn, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    rate_limit(db, "book:" + client_ip(request), 20, 600)
    name, email, phone = body.name.strip(), body.email.strip(), clean_phone(body.phone)
    if len(name) < 2:
        raise HTTPException(422, "Enter your full name.")
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter a valid email address.")
    if not PHONE_RE.match(phone):
        raise HTTPException(422, "Enter a valid 10-digit Indian mobile number (starting 6, 7, 8 or 9).")
    if body.idempotency_key:  # same key => same booking, never a second one
        prior = db.query(Booking).filter(Booking.idempotency_key == body.idempotency_key).first()
        if prior is not None:
            return dict(duplicate=True, booking=booking_out(prior, pricing.load_settings(db)))
    cat = pricing.load_catalog(db)
    d = parse_date(body.date)
    try:
        q = pricing.quote(cat, product_key=body.product, visit_date=d, adults=body.adults, children=body.children, qty=body.qty,
                          student=body.student, addons=body.addons, food=body.food, services=body.services, coupon=body.coupon)
        if q["coupon_error"]:
            raise pricing.QuoteError(q["coupon_error"])
        pricing.validate_visit(db, cat, d, q["guests"])
    except pricing.QuoteError as e:
        raise HTTPException(422, str(e))

    cust = db.query(Customer).filter(Customer.phone == phone).first()
    if cust is None:
        cust = Customer(name=name, email=email, phone=phone)
        db.add(cust)
        db.flush()
    if user is not None and cust.user_id is None and user.phone == phone:
        cust.user_id = user.id
    # A second click with the same details within two minutes returns the first booking
    recent = db.query(Booking).filter(Booking.customer_id == cust.id, Booking.status.in_(("PENDING", "CONFIRMED")), Booking.product_key == body.product,
                                      Booking.visit_date == d, Booking.total == q["total"], Booking.guests == q["guests"],
                                      Booking.created_at > now_utc() - timedelta(minutes=2)).first()
    if recent is not None:
        return dict(duplicate=True, booking=booking_out(recent, cat.settings))
    b = Booking(ref=new_ref(db), customer_id=cust.id, idempotency_key=body.idempotency_key, contact_name=name, contact_email=email, contact_phone=phone,
                product_key=body.product, product_name=q["product_name"], category=q["category"], zones=q["zones"], visit_date=d,
                adults=q["adults"], children=q["children"], qty=q["qty"], guests=q["guests"], student=body.student,
                coupon_code=q.get("coupon_applied", ""), gross=q["gross"], discount=q["discount"], tax=q["tax"], total=q["total"], streams=q["streams"],
                status="PENDING", payment_status="PAY_AT_PARK")
    for l in q["lines"]:
        b.items.append(BookingItem(name=l["name"], qty=l["qty"], unit_price=l["price"], amount=l["amount"]))
    db.add(b)
    db.flush()
    if cat.settings.get("auto_confirm", True):
        confirm_booking(db, b)
    db.commit()
    db.refresh(b)
    return dict(duplicate=False, booking=booking_out(b, cat.settings))


@router.get("/bookings/lookup")
def lookup(ref: str, request: Request, phone: str = "", db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    rate_limit(db, "lookup:" + client_ip(request), 30, 600)
    b = find_booking(db, ref, phone, user)
    return booking_out(b, pricing.load_settings(db))


@router.get("/me/bookings")
def my_bookings(db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    if user is None:
        raise HTTPException(401, "Please log in.")
    s = pricing.load_settings(db)
    rows = db.query(Booking).join(Customer).filter(Customer.user_id == user.id).order_by(Booking.id.desc()).limit(200).all()
    return [booking_out(b, s) for b in rows]


@router.post("/bookings/{ref}/cancel")
def cancel(ref: str, body: CancelIn, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """A customer asks to cancel. Staff approve or reject. A booking that was never confirmed is cancelled straight away."""
    s = pricing.load_settings(db)
    b = find_booking(db, ref, body.phone, user, lock=True)
    if b.status == "CANCEL_REQUESTED":
        raise HTTPException(409, "A cancellation request for this booking is already waiting for the park team.")
    if not can_cancel(b, s):
        raise HTTPException(409, "This booking can no longer be cancelled online (request at least "
                                 f"{s['cancel_before_days']} day before the visit; visited or cancelled bookings are not eligible).")
    if b.status == "PENDING":
        apply_cancel(db, b, "customer", body.reason)
    else:
        db.add(CancellationRequest(booking_id=b.id, reason=body.reason.strip()[:200], prior_status=b.status))
        b.status = "CANCEL_REQUESTED"
    db.commit()
    db.refresh(b)
    return booking_out(b, s)


def apply_cancel(db: Session, b: Booking, by: str, reason: str = "", note: str = ""):
    """Final cancellation: voids the ticket and frees the places."""
    if b.ticket is not None:
        b.ticket.status = "VOID"
    prior = b.status
    b.status = "CANCELLED"
    pending = [r for r in b.cancel_requests if r.status == "PENDING"]
    if pending:
        for r in pending:
            r.status, r.decided_by, r.decision_note, r.decided_at = "APPROVED", by, note[:200], now_utc()
    else:
        db.add(CancellationRequest(booking_id=b.id, reason=reason.strip()[:200], status="APPROVED", requested_by=by, decided_by=by,
                                   decision_note=note[:200], decided_at=now_utc(), prior_status=prior))
