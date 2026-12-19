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
from .models import (Admin, AdminActivityLog, AppSetting, Attraction, Booking, CheckIn, Coupon, Customer, ContactMessage,
                     ExtraItem, OperatingHour, Package, ParkCapacity, Ticket, TicketCategory, CancellationRequest, AttractionCategory)
from .routes_booking import apply_cancel, confirm_booking
from .security import hash_password, valid_password
from .serializers import booking_out

router = APIRouter(prefix="/api/admin")
staff, manager, superadmin = need("staff"), need("manager"), need("superadmin")
LABEL = "RECORDED BOOKING VALUE — AMOUNTS ARE PAYABLE AT THE PARK, NOT COLLECTED ONLINE"
LIVE = ("CONFIRMED", "PENDING", "CANCEL_REQUESTED", "CHECKED_IN")  # bookings that count towards visits and value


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
    live = [b for b in bookings if b.status in LIVE]
    by_day = defaultdict(lambda: {"bookings": 0, "visitors": 0, "value": 0})
    by_zone, by_product, by_month = Counter(), Counter(), defaultdict(lambda: {"bookings": 0, "visitors": 0, "value": 0})
    for b in live:
        k = b.visit_date.isoformat()
        by_day[k]["bookings"] += 1
        by_day[k]["visitors"] += b.guests
        by_day[k]["value"] += b.total
        by_product[b.product_name] += b.total
        for z, v in (b.streams or {}).items():
            by_zone[z] += v
        m = by_month[b.visit_date.strftime("%Y-%m")]
        m["bookings"] += 1
        m["visitors"] += b.guests
        m["value"] += b.total
    series = []
    d = start
    while d <= today + timedelta(days=14):
        row = by_day.get(d.isoformat(), {"bookings": 0, "visitors": 0, "value": 0})
        series.append(dict(date=d.isoformat(), **row))
        d += timedelta(days=1)
    day0 = now_utc().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(hours=5, minutes=30)
    checked = db.query(CheckIn).filter(CheckIn.at >= day0).count()
    cnt = Counter(b.status for b in bookings)
    return dict(
        label=LABEL,
        totals=dict(bookings=len(bookings), confirmed=cnt["CONFIRMED"], pending=cnt["PENDING"], cancelled=cnt["CANCELLED"],
                    cancel_requests=cnt["CANCEL_REQUESTED"], visited=cnt["CHECKED_IN"], customers=db.query(Customer).count(),
                    upcoming=sum(1 for b in live if b.visit_date >= today and b.status != "CHECKED_IN"),
                    booking_value=sum(b.total for b in live),
                    visitors_today=sum(b.guests for b in live if b.visit_date == today),
                    checked_in_today=checked),
        series=series, by_zone=dict(by_zone), by_product=dict(by_product.most_common(8)),
        by_month=[dict(month=k, **v) for k, v in sorted(by_month.items())],
        by_ticket=dict(_by_ticket(live)),
        status_counts=dict(cnt),
    )


def _by_ticket(live):
    c = Counter()
    for b in live:
        c[b.product_name] += b.guests
    return c.most_common(8)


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
    return booking_out(b, pricing.load_settings(db), admin=True)


class CancelBody(Loose):
    reason: str = Field(default="", max_length=200)


@router.post("/bookings/{ref}/cancel")
def admin_cancel(ref: str, body: CancelBody, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    b = db.query(Booking).filter(Booking.ref == ref.upper()).with_for_update().first()
    if not b:
        raise HTTPException(404, "Booking not found.")
    if b.status in ("CANCELLED", "CHECKED_IN"):
        raise HTTPException(409, "This booking cannot be cancelled.")
    apply_cancel(db, b, "admin:" + a.username, body.reason)
    log(db, a, "cancel_booking", b.ref)
    db.commit()
    return booking_out(b, pricing.load_settings(db), admin=True)


@router.post("/bookings/{ref}/confirm")
def admin_confirm(ref: str, a: Admin = Depends(staff), db: Session = Depends(get_db)):
    b = db.query(Booking).filter(Booking.ref == ref.upper()).with_for_update().first()
    if not b:
        raise HTTPException(404, "Booking not found.")
    if b.status != "PENDING":
        raise HTTPException(409, "Only a pending booking can be confirmed.")
    confirm_booking(db, b)
    log(db, a, "confirm_booking", b.ref)
    db.commit()
    db.refresh(b)
    return booking_out(b, pricing.load_settings(db), admin=True)


@router.get("/cancellations")
def cancellations(status: str = "PENDING", a: Admin = Depends(staff), db: Session = Depends(get_db)):
    q = db.query(CancellationRequest)
    if status:
        q = q.filter(CancellationRequest.status == status)
    return [dict(id=r.id, booking_ref=r.booking.ref, name=r.booking.contact_name, phone=r.booking.contact_phone, visit_date=r.booking.visit_date.isoformat(),
                 total=r.booking.total, reason=r.reason, status=r.status, requested_by=r.requested_by, requested_at=r.requested_at.isoformat() + "Z",
                 decided_by=r.decided_by, note=r.decision_note) for r in q.order_by(CancellationRequest.id.desc()).limit(200).all()]


class DecisionBody(Loose):
    approve: bool
    note: str = Field(default="", max_length=200)


@router.post("/cancellations/{rid}/decide")
def decide_cancellation(rid: int, body: DecisionBody, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    r = db.get(CancellationRequest, rid)
    if not r or r.status != "PENDING":
        raise HTTPException(404, "No pending request with this ID.")
    b = db.query(Booking).filter(Booking.id == r.booking_id).with_for_update().first()
    if body.approve:
        apply_cancel(db, b, "admin:" + a.username, note=body.note)
    else:
        r.status, r.decided_by, r.decision_note, r.decided_at = "REJECTED", "admin:" + a.username, body.note[:200], now_utc()
        b.status = r.prior_status if r.prior_status in ("PENDING", "CONFIRMED") else "CONFIRMED"
    log(db, a, "cancellation_" + ("approved" if body.approve else "rejected"), b.ref)
    db.commit()
    return booking_out(b, pricing.load_settings(db), admin=True)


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
                        booking_value=sum(b.total for b in bs if b.status in LIVE)))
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
                 guests=t.booking.guests) for t in query.order_by(Ticket.id.desc()).limit(200).all()]


@router.post("/checkin")
def checkin(body: CheckInBody, a: Admin = Depends(staff), db: Session = Depends(get_db)):
    """Server-side validation. The QR only carries the ticket code, so everything else is looked up here."""
    code = body.code.strip().upper()
    t = db.query(Ticket).filter(Ticket.code == code).with_for_update().first()
    if t is None:
        raise HTTPException(404, "Invalid ticket: this code does not exist.")
    b = t.booking
    info = dict(booking_ref=b.ref, name=b.contact_name, guests=b.guests, product=b.product_name, visit_date=b.visit_date.isoformat(), amount_due_at_park=b.total)
    if t.status == "VOID" or b.status == "CANCELLED":
        raise HTTPException(409, detail=dict(message="This ticket was cancelled and is not valid.", **info))
    prior = db.query(CheckIn).filter(CheckIn.ticket_id == t.id).first()
    if t.status == "USED" or prior:
        raise HTTPException(409, detail=dict(message="Duplicate check-in: this ticket was already used" + (f" at {prior.at.isoformat()}Z." if prior else "."),
                                            **info))
    if b.visit_date != today_ist():
        raise HTTPException(422, detail=dict(message=f"This ticket is valid only on {b.visit_date.isoformat()}.", **info))
    if b.status == "PENDING":
        raise HTTPException(409, detail=dict(message="This booking has not been confirmed yet.", **info))
    try:
        db.add(CheckIn(ticket_id=t.id, booking_id=b.id, admin_id=a.id, guests=b.guests))
        t.status, b.status = "USED", "CHECKED_IN"
        log(db, a, "checkin", b.ref)
        db.commit()
    except IntegrityError:  # two scanners at once: the unique constraint lets only one win
        db.rollback()
        raise HTTPException(409, detail=dict(message="Duplicate check-in: this ticket was already used.", **info))
    return dict(ok=True, message="Check-in successful. Admit " + str(b.guests) + " visitor(s).", **info)


def csv_response(name, header, rows):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in rows:
        # neutralise spreadsheet formulas in text fields
        w.writerow([("'" + c) if isinstance(c, str) and c[:1] in "=+-@" else c for c in r])
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/reports/{kind}.csv")
def report(kind: str, date_from: str = "", date_to: str = "", a: Admin = Depends(manager), db: Session = Depends(get_db)):
    today = today_ist()
    d1, d2 = parse_day(date_from, today - timedelta(days=29)), parse_day(date_to, today)
    if d2 < d1 or (d2 - d1).days > 3660:
        raise HTTPException(422, "Choose a valid range of up to 10 years.")
    bs = db.query(Booking).filter(Booking.visit_date >= d1, Booking.visit_date <= d2).order_by(Booking.visit_date).all()
    if kind == "bookings":
        return csv_response("bookings.csv", ["ref", "visit_date", "name", "phone", "product", "guests", "status", "payment_status", "total_inr"],
                            [[b.ref, b.visit_date, b.contact_name, b.contact_phone, b.product_name, b.guests, b.status, b.payment_status, b.total] for b in bs])
    if kind == "visitors":
        per = defaultdict(lambda: [0, 0, 0])
        for b in bs:
            if b.status != "CANCELLED":
                per[b.visit_date][0] += b.guests
                per[b.visit_date][1] += 1
                per[b.visit_date][2] += b.guests if b.status == "CHECKED_IN" else 0
        return csv_response("visitors.csv", ["date", "expected_visitors", "bookings", "checked_in_visitors"], [[d, *v] for d, v in sorted(per.items())])
    if kind == "booking-value":
        per = defaultdict(int)
        for b in bs:
            if b.status in LIVE:
                per[b.visit_date] += b.total
        return csv_response("booking-value.csv", ["date", "RECORDED_BOOKING_VALUE_INR_PAYABLE_AT_PARK"], [[d, v] for d, v in sorted(per.items())])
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
    category: Optional[str] = Field(None, max_length=40)
    thrill: Optional[int] = Field(None, ge=1, le=5)
    location: Optional[str] = Field(None, max_length=80)
    accessibility: Optional[str] = Field(None, max_length=300)
    guidelines: Optional[str] = Field(None, max_length=400)
    credit: Optional[str] = Field(None, max_length=160)
    difficulty: Optional[str] = Field(None, max_length=20)


class AttractionNew(AttractionIn):
    name: str = Field(min_length=2, max_length=80)
    zone: str = Field(max_length=20)


def make_slug(db, name):
    import re as _re
    base = _re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50] or "attraction"
    slug, n = base, 2
    while db.query(Attraction.id).filter(Attraction.slug == slug).first():
        slug, n = f"{base}-{n}", n + 1
    return slug


@router.post("/attractions", status_code=201)
def create_attraction(body: AttractionNew, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    if not db.query(AttractionCategory).filter(AttractionCategory.key == body.zone).first():
        raise HTTPException(422, "Unknown zone.")
    data = body.model_dump(exclude_none=True)
    x = Attraction(slug=make_slug(db, body.name), sort=db.query(Attraction).count() + 1)
    apply(x, data, list(AttractionNew.model_fields.keys()))
    db.add(x)
    log(db, a, "create_attraction", x.slug)
    db.commit()
    return {"ok": True, "slug": x.slug}


@router.delete("/attractions/{slug}")
def delete_attraction(slug: str, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    x = db.query(Attraction).filter(Attraction.slug == slug).first()
    if not x:
        raise HTTPException(404, "Attraction not found.")
    db.delete(x)
    log(db, a, "delete_attraction", slug)
    db.commit()
    return {"ok": True}


class ZoneIn(Loose):
    name: str = Field(min_length=2, max_length=60)
    description: str = Field(default="", max_length=300)


@router.put("/zones/{key}")
def save_zone(key: str, body: ZoneIn, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    """Create a zone/category or rename an existing one."""
    import re as _re
    if not _re.fullmatch(r"[a-z0-9]{2,20}", key):
        raise HTTPException(422, "Zone key: 2-20 lowercase letters or digits.")
    z = db.query(AttractionCategory).filter(AttractionCategory.key == key).first()
    if z is None:
        z = AttractionCategory(key=key, sort=db.query(AttractionCategory).count() + 1)
        db.add(z)
    z.name, z.description = body.name.strip(), body.description.strip()
    log(db, a, "save_zone", key)
    db.commit()
    return {"ok": True}


@router.delete("/zones/{key}")
def delete_zone(key: str, a: Admin = Depends(manager), db: Session = Depends(get_db)):
    z = db.query(AttractionCategory).filter(AttractionCategory.key == key).first()
    if not z:
        raise HTTPException(404, "Zone not found.")
    if db.query(Attraction.id).filter(Attraction.zone == key).first():
        raise HTTPException(409, "Move or delete this zone's attractions first.")
    db.delete(z)
    log(db, a, "delete_zone", key)
    db.commit()
    return {"ok": True}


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
        attractions=[dict(slug=x.slug, zone=x.zone, name=x.name, price=x.price, group_price=x.group_price, status=x.status, included=x.included, category=x.category, thrill=x.thrill) for x in cat.attractions],
        zones=[dict(key=z.key, name=z.name, description=z.description) for z in db.query(AttractionCategory).order_by(AttractionCategory.sort)],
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
    auto_confirm: Optional[bool] = None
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
