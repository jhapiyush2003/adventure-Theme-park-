import csv
import io
from collections import Counter, defaultdict
from datetime import date, timedelta
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import pricing
from .config import now_utc, today_ist
from .db import get_db
from .deps import need, log, clean_phone
from .models import (Admin, AdminActivityLog, AppSetting, Attraction, Booking, CheckIn, Coupon, Customer, ContactMessage, DemoTransaction,
                     ExtraItem, OperatingHour, Package, ParkCapacity, Ticket, TicketCategory, CancellationRecord)
from .routes_booking import do_cancel, txns_of
from .security import hash_password, valid_password
from .serializers import booking_out, txn_out

router = APIRouter(prefix="/api/admin")
staff, manager, superadmin = need("staff"), need("manager"), need("superadmin")
LABEL = "SIMULATED TRANSACTION VALUE — NOT ACTUAL REVENUE"


class Loose(BaseModel):
    model_config = ConfigDict(extra="forbid")


@router.get("/me")
def me(a: Admin = Depends(staff)):
    return dict(username=a.username, role=a.role)


def parse_day(s: str | None, default: date) -> date:
    try:
        return date.fromisoformat(s) if s else default
    except ValueError:
        raise HTTPException(422, "Dates must be YYYY-MM-DD.")


# ---------- dashboard ----------
@router.get("/dashboard")
def dashboard(days: int = Query(30, ge=1, le=366), a: Admin = Depends(staff), db: Session = Depends(get_db)):
    today = today_ist()
    start = today - timedelta(days=days - 1)
    bookings = db.query(Booking).all()
    paid = [b for b in bookings if b.payment_status == "DEMO_PAID"]
    refunded = [b for b in bookings if b.payment_status == "DEMO_REFUNDED"]
    txns = db.query(DemoTransaction).all()
    by_day = defaultdict(lambda: {"bookings": 0, "visitors": 0, "value": 0})
    by_zone, by_product, by_method = Counter(), Counter(), Counter()
    for b in bookings:
        if b.status == "CANCELLED":
            continue
        if b.payment_status == "DEMO_PAID":
            by_day[b.visit_date.isoformat()]["value"] += b.total
            by_product[b.product_name] += b.total
            for k, v in (b.streams or {}).items():
                by_zone[k] += v
        by_day[b.visit_date.isoformat()]["bookings"] += 1
        by_day[b.visit_date.isoformat()]["visitors"] += b.guests
    for t in txns:
        if t.status == "DEMO_SUCCESS":
            by_method[t.method] += t.amount
    series = []
    d = start
    while d <= today + timedelta(days=14):
        row = by_day.get(d.isoformat(), {"bookings": 0, "visitors": 0, "value": 0})
        series.append(dict(date=d.isoformat(), **row))
        d += timedelta(days=1)
    checked = db.query(CheckIn).filter(CheckIn.at >= now_utc().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(hours=5, minutes=30)).count()
    return dict(
        label=LABEL, demo=True,
        totals=dict(bookings=len(bookings), demo_paid=len(paid), pending=sum(b.status == "PENDING_PAYMENT" for b in bookings),
                    cancelled=sum(b.status == "CANCELLED" for b in bookings), customers=db.query(Customer).count(),
                    simulated_value=sum(b.total for b in paid), simulated_refunds=sum(b.total for b in refunded),
                    visitors_today=sum(b.guests for b in bookings if b.visit_date == today and b.status in ("CONFIRMED", "CHECKED_IN")),
                    checked_in_today=checked, txn_total=len(txns),
                    txn_success=sum(t.status == "DEMO_SUCCESS" for t in txns), txn_failed=sum(t.status == "DEMO_FAILED" for t in txns),
                    txn_cancelled=sum(t.status == "DEMO_CANCELLED" for t in txns)),
        series=series, by_zone=dict(by_zone), by_product=dict(by_product.most_common(8)), by_method=dict(by_method),
        status_counts=dict(Counter(b.status for b in bookings)),
    )


# ---------- bookings ----------
@router.get("/bookings")
def bookings(q: str = "", status: str = "", date_from: str = "", date_to: str = "", page: int = Query(0, ge=0), limit: int = Query(25, ge=1, le=200),
             a: Admin = Depends(staff), db: Session = Depends(get_db)):
    query = db.query(Booking)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(Booking.ref.ilike(like), Booking.contact_name.ilike(like), Booking.contact_phone.ilike(like), Booking.contact_email.ilike(like)))
    if status:
        query = query.filter(Booking.status == status)
    if date_from:
        query = query.filter(Booking.visit_date >= parse_day(date_from, today_ist()))
    if date_to:
        query = query.filter(Booking.visit_date <= parse_day(date_to, today_ist()))
    total = query.count()
    rows = query.order_by(Booking.id.desc()).offset(page * limit).limit(limit).all()
    s = pricing.load_settings(db)
    return dict(total=total, page=page, rows=[booking_out(b, s, admin=True) for b in rows])


@router.get("/bookings/{ref}")
def booking_detail(ref: str, a: Admin = Depends(staff), db: Session = Depends(get_db)):
    b = db.query(Booking).filter(Booking.ref == ref.upper()).first()
    if not b:
        raise HTTPException(404, "Booking not found.")
    return booking_out(b, pricing.load_settings(db), txns_of(db, b), admin=True)


class CancelBody(Loose):
    reason: str = Field(default="", max_length=200)


@router.post("/bookings/{ref}/cancel")
def admin_cancel(ref: str, body: CancelBody, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    b = db.query(Booking).filter(Booking.ref == ref.upper()).with_for_update().first()
    if not b:
        raise HTTPException(404, "Booking not found.")
    if b.status in ("CANCELLED", "CHECKED_IN"):
        raise HTTPException(409, "This booking cannot be cancelled.")
    do_cancel(db, b, "admin:" + a.username, body.reason)
    log(db, a, "cancel_booking", b.ref)
    db.commit()
    return booking_out(b, pricing.load_settings(db), txns_of(db, b), admin=True)


# ---------- customers ----------
@router.get("/customers")
def customers(q: str = "", a: Admin = Depends(staff), db: Session = Depends(get_db)):
    query = db.query(Customer)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(Customer.name.ilike(like), Customer.phone.ilike(like), Customer.email.ilike(like)))
    out = []
    for c in query.order_by(Customer.id.desc()).limit(300).all():
        bs = db.query(Booking).filter(Booking.customer_id == c.id).all()
        out.append(dict(id=c.id, name=c.name, phone=c.phone, email=c.email, has_account=c.user_id is not None, bookings=len(bs),
                        simulated_value=sum(b.total for b in bs if b.payment_status == "DEMO_PAID")))
    return out


# ---------- tickets and QR check-in ----------
class CheckInBody(Loose):
    code: str = Field(max_length=40)


@router.get("/tickets")
def tickets(q: str = "", a: Admin = Depends(staff), db: Session = Depends(get_db)):
    query = db.query(Ticket).join(Booking)
    if q.strip():
        query = query.filter(or_(Ticket.code.ilike(f"%{q.strip()}%"), Booking.ref.ilike(f"%{q.strip()}%"), Booking.contact_name.ilike(f"%{q.strip()}%")))
    return [dict(code=t.code, status=t.status, booking_ref=t.booking.ref, name=t.booking.contact_name, visit_date=t.booking.visit_date.isoformat(),
                 guests=t.booking.guests, is_demo=True) for t in query.order_by(Ticket.id.desc()).limit(200).all()]


@router.post("/checkin")
def checkin(body: CheckInBody, a: Admin = Depends(staff), db: Session = Depends(get_db)):
    """Server-side validation. The QR only carries the ticket code, so everything else is looked up here."""
    code = body.code.strip().upper()
    t = db.query(Ticket).filter(Ticket.code == code).with_for_update().first()
    if t is None:
        raise HTTPException(404, "Invalid ticket: this code does not exist.")
    b = t.booking
    info = dict(booking_ref=b.ref, name=b.contact_name, guests=b.guests, product=b.product_name, visit_date=b.visit_date.isoformat(), demo=True,
                banner="DEMO BOOKING — NOT A REAL TICKET")
    if t.status == "VOID" or b.status == "CANCELLED":
        raise HTTPException(409, detail=dict(message="This ticket was cancelled and is not valid.", **info))
    prior = db.query(CheckIn).filter(CheckIn.ticket_id == t.id).first()
    if t.status == "USED" or prior:
        raise HTTPException(409, detail=dict(message="Duplicate check-in: this ticket was already used" + (f" at {prior.at.isoformat()}Z." if prior else "."),
                                            **info))
    if b.visit_date != today_ist():
        raise HTTPException(422, detail=dict(message=f"This ticket is valid only on {b.visit_date.isoformat()}.", **info))
    if b.payment_status != "DEMO_PAID":
        raise HTTPException(409, detail=dict(message="This booking is not paid (demo).", **info))
    try:
        db.add(CheckIn(ticket_id=t.id, booking_id=b.id, admin_id=a.id, guests=b.guests))
        t.status, b.status = "USED", "CHECKED_IN"
        log(db, a, "checkin", b.ref)
        db.commit()
    except IntegrityError:  # two scanners at once: the unique constraint lets only one win
        db.rollback()
        raise HTTPException(409, detail=dict(message="Duplicate check-in: this ticket was already used.", **info))
    return dict(ok=True, message="Check-in successful. Admit " + str(b.guests) + " visitor(s).", **info)


# ---------- transactions ----------
@router.get("/transactions")
def transactions(q: str = "", status: str = "", method: str = "", a: Admin = Depends(staff), db: Session = Depends(get_db), limit: int = Query(200, le=1000)):
    return [txn_out(t) for t in _txn_query(db, q, status, method).limit(limit).all()]


def _txn_query(db, q, status, method):
    query = db.query(DemoTransaction).join(Booking)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(DemoTransaction.txn_id.ilike(like), Booking.ref.ilike(like), Booking.contact_name.ilike(like)))
    if status:
        query = query.filter(DemoTransaction.status == status)
    if method:
        query = query.filter(DemoTransaction.method == method)
    return query.order_by(DemoTransaction.id.desc())


@router.get("/transactions/{txn_id}")
def transaction_detail(txn_id: str, a: Admin = Depends(staff), db: Session = Depends(get_db)):
    t = db.query(DemoTransaction).filter(DemoTransaction.txn_id == txn_id).first()
    if not t:
        raise HTTPException(404, "Transaction not found.")
    return dict(txn_out(t), customer=t.booking.contact_name, booking=booking_out(t.booking, pricing.load_settings(db)), label_note=LABEL)


def csv_response(name, header, rows):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in rows:
        # neutralise spreadsheet formulas in text fields
        w.writerow([("'" + c) if isinstance(c, str) and c[:1] in "=+-@" else c for c in r])
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/export/transactions.csv")
def export_txn(q: str = "", status: str = "", method: str = "", a: Admin = Depends(manager), db: Session = Depends(get_db)):
    rows = [[t.txn_id, t.booking.ref, t.amount, t.method, t.status, "DEMO", t.created_at.isoformat()] for t in _txn_query(db, q, status, method).all()]
    return csv_response("demo-transactions.csv", ["transaction_id", "booking_ref", "amount_inr_simulated", "method", "status", "mode", "created_utc"], rows)


@router.get("/reports/{kind}.csv")
def report(kind: str, date_from: str = "", date_to: str = "", a: Admin = Depends(manager), db: Session = Depends(get_db)):
    today = today_ist()
    d1, d2 = parse_day(date_from, today - timedelta(days=29)), parse_day(date_to, today)
    if d2 < d1 or (d2 - d1).days > 3660:
        raise HTTPException(422, "Choose a valid range of up to 10 years.")
    bs = db.query(Booking).filter(Booking.visit_date >= d1, Booking.visit_date <= d2).order_by(Booking.visit_date).all()
    if kind == "bookings":
        return csv_response("bookings.csv", ["ref", "visit_date", "name", "phone", "product", "guests", "status", "payment_status", "total_simulated"],
                            [[b.ref, b.visit_date, b.contact_name, b.contact_phone, b.product_name, b.guests, b.status, b.payment_status, b.total] for b in bs])
    if kind == "visitors":
        per = defaultdict(lambda: [0, 0, 0])
        for b in bs:
            if b.status != "CANCELLED":
                per[b.visit_date][0] += b.guests
                per[b.visit_date][1] += 1
                per[b.visit_date][2] += b.guests if b.status == "CHECKED_IN" else 0
        return csv_response("visitors.csv", ["date", "expected_visitors", "bookings", "checked_in_visitors"], [[d, *v] for d, v in sorted(per.items())])
    if kind == "simulated-value":
        per = defaultdict(int)
        for b in bs:
            if b.payment_status == "DEMO_PAID":
                per[b.visit_date] += b.total
        return csv_response("simulated-value.csv", ["date", "SIMULATED_TRANSACTION_VALUE_NOT_ACTUAL_REVENUE"], [[d, v] for d, v in sorted(per.items())])
    raise HTTPException(404, "Unknown report.")


# ---------- catalogue management (manager+) ----------
def apply(obj, data: Dict[str, Any], allowed):
    for k, v in data.items():
        if k in allowed:
            setattr(obj, k, v)


class AttractionIn(Loose):
    name: Optional[str] = Field(None, max_length=80)
    description: Optional[str] = Field(None, max_length=400)
    age: Optional[str] = Field(None, max_length=40)
    height: Optional[str] = Field(None, max_length=60)
    duration: Optional[str] = Field(None, max_length=30)
    price: Optional[int] = Field(None, ge=0, le=100000)
    group_price: Optional[int] = Field(None, ge=0, le=1000000)
    group_size: Optional[int] = Field(None, ge=0, le=100)
    included: Optional[bool] = None
    safety: Optional[str] = Field(None, max_length=300)
    status: Optional[str] = Field(None, pattern="^(Open|Closed|Maintenance)$")
    image: Optional[str] = Field(None, max_length=300, pattern=r"^(https://\S+|/assets/\S+|)$")


@router.patch("/attractions/{slug}")
def edit_attraction(slug: str, body: AttractionIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    x = db.query(Attraction).filter(Attraction.slug == slug).first()
    if not x:
        raise HTTPException(404, "Attraction not found.")
    apply(x, body.model_dump(exclude_none=True), AttractionIn.model_fields.keys())
    log(db, a, "edit_attraction", slug)
    db.commit()
    return {"ok": True}


class PriceIn(Loose):
    adult_price: int = Field(gt=0, le=1000000)
    child_price: int = Field(ge=0, le=1000000)
    active: Optional[bool] = None


@router.patch("/tickets/pricing/{key}")
def edit_ticket_price(key: str, body: PriceIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    t = db.query(TicketCategory).filter(TicketCategory.key == key).first()
    if not t:
        raise HTTPException(404, "Ticket not found.")
    t.pricing.adult_price, t.pricing.child_price = body.adult_price, body.child_price
    if body.active is not None:
        if key in pricing.ZONES and not body.active:
            raise HTTPException(422, "The four zone tickets price everything else and cannot be switched off.")
        t.active = body.active
    log(db, a, "edit_ticket_price", f"{key}: {body.adult_price}/{body.child_price}")
    db.commit()
    return {"ok": True}


class PackageIn(Loose):
    price: int = Field(gt=0, le=10000000)
    active: Optional[bool] = None


@router.patch("/packages/{key}")
def edit_package(key: str, body: PackageIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    p = db.query(Package).filter(Package.key == key).first()
    if not p:
        raise HTTPException(404, "Package not found.")
    p.price = body.price
    if body.active is not None:
        p.active = body.active
    log(db, a, "edit_package", f"{key}: {body.price}")
    db.commit()
    return {"ok": True}


class ExtraIn(Loose):
    price: Optional[int] = Field(None, ge=0, le=100000)
    active: Optional[bool] = None


@router.patch("/extras/{slug}")
def edit_extra(slug: str, body: ExtraIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    e = db.query(ExtraItem).filter(ExtraItem.slug == slug).first()
    if not e:
        raise HTTPException(404, "Item not found.")
    apply(e, body.model_dump(exclude_none=True), ("price", "active"))
    log(db, a, "edit_extra", slug)
    db.commit()
    return {"ok": True}


@router.get("/catalog")
def admin_catalog(a: Admin = Depends(staff), db: Session = Depends(get_db)):
    cat = pricing.load_catalog(db)
    return dict(
        tickets=[dict(key=t.key, name=t.name, category=t.category, adult=t.pricing.adult_price, child=t.pricing.child_price, active=t.active) for t in db.query(TicketCategory).order_by(TicketCategory.sort)],
        packages=[dict(key=p.key, name=p.name, price=p.price, active=p.active, people=p.people, kids=p.kids) for p in db.query(Package).order_by(Package.sort)],
        attractions=[dict(slug=x.slug, zone=x.zone, name=x.name, price=x.price, group_price=x.group_price, status=x.status, included=x.included) for x in cat.attractions],
        extras=[dict(slug=e.slug, kind=e.kind, name=e.name, price=e.price, active=e.active) for e in cat.extras],
        coupons=[dict(code=c.code, title=c.title, type=c.type, value=c.value, min_amount=c.min_amount, expiry=c.expiry.isoformat(), active=c.active, used=c.used_count) for c in db.query(Coupon)],
        hours=[dict(weekday=h.weekday, open=h.open, close=h.close, closed=h.closed) for h in sorted(cat.hours.values(), key=lambda h: h.weekday)],
        settings=cat.settings,
        capacity_overrides=[dict(date=c.date.isoformat(), capacity=c.capacity, note=c.note) for c in db.query(ParkCapacity).order_by(ParkCapacity.date)],
    )


class CouponIn(Loose):
    code: str = Field(min_length=3, max_length=20, pattern="^[A-Za-z0-9]+$")
    title: str = Field(default="", max_length=120)
    type: str = Field(pattern="^(percent|flat)$")
    value: int = Field(gt=0, le=1000000)
    min_amount: int = Field(default=0, ge=0, le=10000000)
    expiry: date
    active: bool = True


@router.put("/coupons")
def save_coupon(body: CouponIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    if body.type == "percent" and body.value > 100:
        raise HTTPException(422, "A percentage coupon cannot exceed 100%.")
    code = body.code.upper()
    c = db.query(Coupon).filter(Coupon.code == code).first() or Coupon(code=code, used_count=0)
    c.title, c.type, c.value, c.min_amount, c.expiry, c.active = body.title, body.type, body.value, body.min_amount, body.expiry, body.active
    db.add(c)
    log(db, a, "save_coupon", code)
    db.commit()
    return {"ok": True}


@router.delete("/coupons/{code}")
def delete_coupon(code: str, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    c = db.query(Coupon).filter(Coupon.code == code.upper()).first()
    if not c:
        raise HTTPException(404, "Coupon not found.")
    c.active = False  # kept for history; just switched off
    log(db, a, "disable_coupon", code)
    db.commit()
    return {"ok": True}


class CapacityIn(Loose):
    date: date
    capacity: int = Field(ge=0, le=100000)
    note: str = Field(default="", max_length=120)


@router.put("/capacity")
def set_capacity(body: CapacityIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    row = db.query(ParkCapacity).filter(ParkCapacity.date == body.date).first() or ParkCapacity(date=body.date)
    row.capacity, row.note = body.capacity, body.note
    db.add(row)
    log(db, a, "set_capacity", f"{body.date}: {body.capacity}")
    db.commit()
    return {"ok": True}


class HourIn(Loose):
    weekday: int = Field(ge=0, le=6)
    open: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    close: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    closed: bool = False


@router.put("/hours")
def set_hours(body: HourIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    if not body.closed and body.close <= body.open:
        raise HTTPException(422, "Closing time must be after opening time.")
    h = db.query(OperatingHour).filter(OperatingHour.weekday == body.weekday).first()
    h.open, h.close, h.closed = body.open, body.close, body.closed
    log(db, a, "set_hours", str(body.weekday))
    db.commit()
    return {"ok": True}


class SettingsIn(Loose):
    tax_rate: Optional[int] = Field(None, ge=0, le=50)
    capacity: Optional[int] = Field(None, ge=0, le=100000)
    weekend_pct: Optional[int] = Field(None, ge=0, le=200)
    holiday_pct: Optional[int] = Field(None, ge=0, le=200)
    student_pct: Optional[int] = Field(None, ge=0, le=90)
    group1_size: Optional[int] = Field(None, ge=2, le=1000)
    group1_pct: Optional[int] = Field(None, ge=0, le=90)
    group2_size: Optional[int] = Field(None, ge=2, le=1000)
    group2_pct: Optional[int] = Field(None, ge=0, le=90)
    hold_hours: Optional[int] = Field(None, ge=1, le=720)
    cancel_before_days: Optional[int] = Field(None, ge=0, le=30)
    holidays: Optional[list[date]] = None


@router.put("/settings")
def save_settings(body: SettingsIn, a: Admin = Depends(superadmin), db: Session = Depends(get_db)):
    for k, v in body.model_dump(exclude_none=True).items():
        v = sorted({d.isoformat() for d in v}) if k == "holidays" else v
        row = db.get(AppSetting, k)
        if row:
            row.value = v
        else:
            db.add(AppSetting(key=k, value=v))
    log(db, a, "save_settings")
    db.commit()
    return {"ok": True}


# ---------- admin accounts, logs, messages ----------
@router.get("/accounts")
def accounts(a: Admin = Depends(superadmin), db: Session = Depends(get_db)):
    return [dict(id=x.id, username=x.username, role=x.role, active=x.is_active, last_login=x.last_login.isoformat() + "Z" if x.last_login else None) for x in db.query(Admin).order_by(Admin.id)]


class NewAdmin(Loose):
    username: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(max_length=100)
    role: str = Field(pattern="^(staff|manager|superadmin)$")


@router.post("/accounts", status_code=201)
def new_admin(body: NewAdmin, a: Admin = Depends(superadmin), db: Session = Depends(get_db)):
    if not valid_password(body.password):
        raise HTTPException(422, "Password must be 8–100 characters with at least one letter and one number.")
    name = body.username.lower()
    if db.query(Admin).filter(Admin.username == name).first():
        raise HTTPException(409, "That username is taken.")
    db.add(Admin(username=name, password_hash=hash_password(body.password), role=body.role))
    log(db, a, "create_admin", f"{name} ({body.role})")
    db.commit()
    return {"ok": True}


class AdminEdit(Loose):
    active: Optional[bool] = None
    role: Optional[str] = Field(None, pattern="^(staff|manager|superadmin)$")
    password: Optional[str] = Field(None, max_length=100)


@router.patch("/accounts/{admin_id}")
def edit_admin(admin_id: int, body: AdminEdit, a: Admin = Depends(superadmin), db: Session = Depends(get_db)):
    x = db.get(Admin, admin_id)
    if not x:
        raise HTTPException(404, "Admin not found.")
    if x.id == a.id and (body.active is False or (body.role and body.role != "superadmin")):
        raise HTTPException(409, "You cannot lock yourself out.")
    if body.password is not None:
        if not valid_password(body.password):
            raise HTTPException(422, "Password must be 8–100 characters with at least one letter and one number.")
        x.password_hash = hash_password(body.password)
    if body.active is not None:
        x.is_active = body.active
    if body.role:
        x.role = body.role
    log(db, a, "edit_admin", x.username)
    db.commit()
    return {"ok": True}


@router.get("/logs")
def logs(a: Admin = Depends(superadmin), db: Session = Depends(get_db)):
    return [dict(at=l.at.isoformat() + "Z", admin=l.admin_name, action=l.action, detail=l.detail) for l in db.query(AdminActivityLog).order_by(AdminActivityLog.id.desc()).limit(300)]


@router.get("/messages")
def messages(a: Admin = Depends(staff), db: Session = Depends(get_db)):
    return [dict(at=m.created_at.isoformat() + "Z", name=m.name, email=m.email, subject=m.subject, message=m.message) for m in db.query(ContactMessage).order_by(ContactMessage.id.desc()).limit(200)]
