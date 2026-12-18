from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from . import pricing
from .config import Settings, now_utc, today_ist
from .db import get_db
from .deps import EMAIL_RE, PHONE_RE, clean_phone, current_user
from .models import (Booking, BookingItem, CancellationRecord, Customer, DemoTransaction, Ticket, User)
from .routes_public import parse_date
from .schemas import BookingIn, CancelIn, PayIn
from .security import client_ip, new_code, rate_limit
from .serializers import booking_out, can_cancel, is_expired, txn_out

router = APIRouter(prefix="/api")

METHODS = {"UPI_DEMO": "UPI Demo", "DEBIT_CARD_DEMO": "Debit Card Demo", "CREDIT_CARD_DEMO": "Credit Card Demo",
           "NET_BANKING_DEMO": "Net Banking Demo", "WALLET_DEMO": "Wallet Demo"}
OUTCOMES = {"SUCCESS": "DEMO_SUCCESS", "FAILED": "DEMO_FAILED", "CANCELLED": "DEMO_CANCELLED"}
DEMO_UPI_SUFFIX = "@awdemo"


def txns_of(db: Session, b: Booking):
    return db.query(DemoTransaction).filter(DemoTransaction.booking_id == b.id).order_by(DemoTransaction.id.desc()).all()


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
            return dict(duplicate=True, booking=booking_out(prior, pricing.load_settings(db), txns_of(db, prior)))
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
    recent = db.query(Booking).filter(Booking.customer_id == cust.id, Booking.status == "PENDING_PAYMENT", Booking.product_key == body.product,
                                      Booking.visit_date == d, Booking.total == q["total"], Booking.guests == q["guests"],
                                      Booking.created_at > now_utc() - timedelta(minutes=2)).first()
    if recent is not None:
        return dict(duplicate=True, booking=booking_out(recent, cat.settings, txns_of(db, recent)))
    b = Booking(ref=new_ref(db), customer_id=cust.id, idempotency_key=body.idempotency_key, contact_name=name, contact_email=email, contact_phone=phone,
                product_key=body.product, product_name=q["product_name"], category=q["category"], zones=q["zones"], visit_date=d,
                adults=q["adults"], children=q["children"], qty=q["qty"], guests=q["guests"], student=body.student,
                coupon_code=q.get("coupon_applied", ""), gross=q["gross"], discount=q["discount"], tax=q["tax"], total=q["total"], streams=q["streams"])
    for l in q["lines"]:
        b.items.append(BookingItem(name=l["name"], qty=l["qty"], unit_price=l["price"], amount=l["amount"]))
    db.add(b)
    db.commit()
    return dict(duplicate=False, booking=booking_out(b, cat.settings, []))


@router.get("/bookings/lookup")
def lookup(ref: str, request: Request, phone: str = "", db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    rate_limit(db, "lookup:" + client_ip(request), 30, 600)
    b = find_booking(db, ref, phone, user)
    return booking_out(b, pricing.load_settings(db), txns_of(db, b))


@router.get("/me/bookings")
def my_bookings(db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    if user is None:
        raise HTTPException(401, "Please log in.")
    s = pricing.load_settings(db)
    rows = (db.query(Booking).join(Customer).filter(Customer.user_id == user.id).order_by(Booking.id.desc()).limit(200).all())
    return [booking_out(b, s, txns_of(db, b)) for b in rows]


@router.post("/bookings/{ref}/pay")
def pay(ref: str, body: PayIn, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """DEMO payment. No money moves. The outcome is decided here and stored here; the browser cannot set it."""
    rate_limit(db, "pay:" + client_ip(request), 30, 600)
    if body.method not in METHODS:
        raise HTTPException(422, "Choose one of the demo payment methods.")
    if body.scenario not in OUTCOMES:
        raise HTTPException(422, "Choose a demo outcome: SUCCESS, FAILED or CANCELLED.")
    if body.demo_upi_id is not None and body.method == "UPI_DEMO":
        if not body.demo_upi_id.lower().endswith(DEMO_UPI_SUFFIX):
            raise HTTPException(422, f"Use the fictional demo UPI ID (ending {DEMO_UPI_SUFFIX}). Never enter a real UPI ID.")
    s = pricing.load_settings(db)
    b = find_booking(db, ref, body.phone, user, lock=True)
    if b.status == "CANCELLED":
        raise HTTPException(409, "This booking was cancelled.")
    if b.payment_status == "DEMO_PAID":
        raise HTTPException(409, "This booking is already paid (demo).")
    if is_expired(b, s["hold_hours"]):
        raise HTTPException(410, "This reservation expired. Please make a new booking.")
    cat = pricing.load_catalog(db)
    try:  # the date may have been closed or filled since the booking was made
        pricing.validate_visit(db, cat, b.visit_date, 0)
    except pricing.QuoteError as e:
        raise HTTPException(409, str(e))
    status = OUTCOMES[body.scenario]
    t = DemoTransaction(booking_id=b.id, amount=b.total, method=METHODS[body.method], status=status)
    db.add(t)
    db.flush()
    t.txn_id = f"DEMO-TXN-AW-{now_utc().year}-{t.id:06d}"
    if status == "DEMO_SUCCESS":
        b.status, b.payment_status, b.payment_method = "CONFIRMED", "DEMO_PAID", METHODS[body.method]
        if b.coupon_code:
            from .models import Coupon
            c = db.query(Coupon).filter(Coupon.code == b.coupon_code).first()
            if c:
                c.used_count += 1
        if b.ticket is None:
            db.add(Ticket(code=new_code("AWT-"), booking_id=b.id))
    db.commit()
    db.refresh(b)
    return dict(result=txn_out(t), booking=booking_out(b, s, txns_of(db, b)),
                notice="DEMO MODE — NO REAL MONEY WAS CHARGED.", next={"DEMO_SUCCESS": "confirmation", "DEMO_FAILED": "retry", "DEMO_CANCELLED": "checkout"}[status])


@router.post("/bookings/{ref}/cancel")
def cancel(ref: str, body: CancelIn, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    s = pricing.load_settings(db)
    b = find_booking(db, ref, body.phone, user, lock=True)
    if not can_cancel(b, s):
        raise HTTPException(409, "This booking can no longer be cancelled online (cancel at least "
                                 f"{s['cancel_before_days']} day before the visit; used, expired or cancelled bookings are not eligible).")
    do_cancel(db, b, "customer", body.reason)
    db.commit()
    return booking_out(b, s, txns_of(db, b))


def do_cancel(db: Session, b: Booking, by: str, reason: str = ""):
    refund = 0
    if b.payment_status == "DEMO_PAID":
        refund = b.total
        t = DemoTransaction(booking_id=b.id, amount=-b.total, method=b.payment_method or "Demo", status="DEMO_REFUNDED")
        db.add(t)
        db.flush()
        t.txn_id = f"DEMO-TXN-AW-{now_utc().year}-{t.id:06d}"
        b.payment_status = "DEMO_REFUNDED"
    if b.ticket is not None:
        b.ticket.status = "VOID"
    b.status = "CANCELLED"
    db.add(CancellationRecord(booking_id=b.id, by=by, reason=reason.strip()[:200], demo_refund_amount=refund))


@router.get("/transactions/{txn_id}")
def transaction(txn_id: str, phone: str | None = None, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    t = db.query(DemoTransaction).filter(DemoTransaction.txn_id == txn_id).first()
    if t is None:
        raise HTTPException(404, "Transaction not found.")
    find_booking(db, t.booking.ref, phone, user)  # same access rule as the booking
    return txn_out(t)
