"""The ONE place prices are calculated. The browser's totals are never trusted:
the booking API recomputes everything from the database with quote()."""
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Dict, List

from sqlalchemy.orm import Session

from .config import today_ist
from .models import (AppSetting, Attraction, Booking, Coupon, ExtraItem, OperatingHour, Package, ParkCapacity,
                     TicketCategory)

ZONES = ["amusement", "water", "adventure", "horror"]
STREAMS = ["amusement", "water", "adventure", "horror", "food", "activities", "rentals"]
MAX_ADVANCE_DAYS = 90
DEFAULT_SETTINGS = {
    "tax_rate": 18, "capacity": 1500, "weekend_pct": 15, "holiday_pct": 25, "student_pct": 15,
    "group1_size": 10, "group1_pct": 10, "group2_size": 25, "group2_pct": 15, "hold_hours": 48,
    "cancel_before_days": 1, "holidays": [],
}


import math


def rnd(x):
    """Round half up (like JavaScript), not banker's rounding."""
    return int(math.floor(x + 0.5))


class QuoteError(ValueError):
    """A request the server refuses (wrong numbers, unknown item, closed day...)."""


@dataclass
class Product:
    key: str
    name: str
    category: str
    zones: List[str]
    adult: int
    child: int
    people: int
    kids: int
    text: str
    active: bool


@dataclass
class Catalog:
    settings: dict
    products: Dict[str, Product]
    attractions: List[Attraction]
    extras: List[ExtraItem]
    coupons: Dict[str, Coupon]
    hours: Dict[int, OperatingHour]


def load_settings(db: Session) -> dict:
    s = dict(DEFAULT_SETTINGS)
    for row in db.query(AppSetting).all():
        s[row.key] = row.value
    return s


def load_catalog(db: Session) -> Catalog:
    products: Dict[str, Product] = {}
    for t in db.query(TicketCategory).order_by(TicketCategory.sort).all():
        p = t.pricing
        products[t.key] = Product(t.key, t.name, t.category, list(t.zones), p.adult_price, p.child_price, 0, 0, t.text, t.active)
    for k in db.query(Package).order_by(Package.sort).all():
        products[k.key] = Product(k.key, k.name, k.category, list(k.zones), k.price, 0, k.people, k.kids, k.text, k.active)
    return Catalog(load_settings(db), products, db.query(Attraction).order_by(Attraction.sort, Attraction.id).all(),
                   db.query(ExtraItem).all(), {c.code: c for c in db.query(Coupon).all()},
                   {h.weekday: h for h in db.query(OperatingHour).all()})


def day_type(cat: Catalog, d: date) -> str:
    if d.isoformat() in cat.settings["holidays"]:
        return "holiday"
    return "weekend" if d.weekday() >= 5 else "weekday"


def rate(cat: Catalog, price: int, kind: str) -> int:
    pct = {"holiday": cat.settings["holiday_pct"], "weekend": cat.settings["weekend_pct"]}.get(kind, 0)
    return rnd(price * (1 + pct / 100))


def base_product(cat: Catalog, zone: str) -> Product:
    return cat.products[zone]


def extras_for(cat: Catalog, product: Product):
    """Optional extras. Rides already covered by the ticket are not sold twice. Closed rides are not sold."""
    out = {}
    for a in cat.attractions:
        if a.status != "Open":
            continue
        covered = a.included and a.zone in product.zones
        if not covered and a.price > 0:
            out[a.slug] = dict(key=a.slug, name=a.name, price=a.price, stream=a.zone)
        if a.group_price > 0:
            out[a.slug + ":group"] = dict(key=a.slug + ":group", name=f"{a.name} (group of up to {a.group_size})", price=a.group_price, stream=a.zone)
    return out


def hours_for(cat: Catalog, d: date):
    return cat.hours.get(d.weekday())


def capacity_for(db: Session, cat: Catalog, d: date) -> int:
    row = db.query(ParkCapacity).filter(ParkCapacity.date == d).first()
    return row.capacity if row else cat.settings["capacity"]


def seats_used(db: Session, d: date, ignore_id=None) -> int:
    from datetime import datetime
    from .config import now_utc
    hold = load_settings(db)["hold_hours"]
    cutoff = now_utc() - timedelta(hours=hold)
    q = db.query(Booking).filter(Booking.visit_date == d, Booking.status != "CANCELLED")
    total = 0
    for b in q.all():
        if ignore_id and b.id == ignore_id:
            continue
        if b.status == "PENDING_PAYMENT" and b.created_at < cutoff:
            continue  # expired holds free their places
        total += b.guests
    return total


def _whole(v, name, lo, hi):
    if isinstance(v, bool) or not isinstance(v, int):
        raise QuoteError(f"{name} must be a whole number.")
    if v < lo or v > hi:
        raise QuoteError(f"{name} must be between {lo} and {hi}.")
    return v


def validate_visit(db: Session, cat: Catalog, d: date, guests: int):
    today = today_ist()
    if d < today or d > today + timedelta(days=MAX_ADVANCE_DAYS):
        raise QuoteError(f"Choose a date from today up to {MAX_ADVANCE_DAYS} days ahead.")
    h = hours_for(cat, d)
    if h is not None and h.closed:
        raise QuoteError("The park is closed on that day.")
    left = capacity_for(db, cat, d) - seats_used(db, d)
    if guests > left:
        raise QuoteError(f"Only {max(left, 0)} places are left on that date." if left > 0 else "That date is sold out.")


def quote(cat: Catalog, *, product_key, visit_date, adults=0, children=0, qty=1, student=False,
          addons=None, food=None, services=None, coupon="") -> dict:
    """Pure calculation: returns lines, discounts, tax, total. Raises QuoteError for invalid input."""
    s = cat.settings
    p = cat.products.get(product_key)
    if p is None or not p.active:
        raise QuoteError("That ticket is not on sale.")
    kind = day_type(cat, visit_date) if visit_date else "weekday"
    if p.people:
        qty = _whole(qty, "Number of packages", 1, 20)
        adults = children = 0
        guests = (p.people + p.kids) * qty
    else:
        adults = _whole(adults, "Adults", 0, 100)
        children = _whole(children, "Children", 0, 100)
        if adults < 1:
            raise QuoteError("At least one adult must accompany the booking.")
        qty = 1
        guests = adults + children
    q = {"day_type": kind, "lines": [], "discounts": [], "streams": {k: 0 for k in STREAMS}, "gross": 0, "discount": 0,
         "tax": 0, "total": 0, "coupon_error": "", "guests": guests, "adults": adults, "children": children, "qty": qty}

    def add(name, n, price, stream):
        if n > 0:
            q["lines"].append(dict(name=name, qty=n, price=price, amount=n * price))
            q["streams"][stream] += n * price

    if p.people:
        ticket_amount = rate(cat, p.adult, kind) * qty
        q["lines"].append(dict(name=p.name, qty=qty, price=rate(cat, p.adult, kind), amount=ticket_amount))
    else:
        ticket_amount = rate(cat, p.adult, kind) * adults + rate(cat, p.child, kind) * children
        if adults:
            q["lines"].append(dict(name=p.name + " (adult)", qty=adults, price=rate(cat, p.adult, kind), amount=adults * rate(cat, p.adult, kind)))
        if children:
            q["lines"].append(dict(name=p.name + " (child)", qty=children, price=rate(cat, p.child, kind), amount=children * rate(cat, p.child, kind)))
    # share the ticket money between its zones in proportion to each zone's own adult price
    weights = [base_product(cat, z).adult for z in p.zones]
    tw = sum(weights) or 1
    left = ticket_amount
    for i, z in enumerate(p.zones):
        part = left if i == len(p.zones) - 1 else rnd(ticket_amount * weights[i] / tw)
        q["streams"][z] += part
        left -= part

    extras = extras_for(cat, p)
    for key, n in (addons or {}).items():
        n = _whole(n, "Extra quantity", 0, 50)
        if n and key not in extras:
            raise QuoteError("One of the selected activities is not available.")
        if n:
            x = extras[key]
            add(x["name"], n, x["price"], x["stream"])
    by_slug = {e.slug: e for e in cat.extras if e.active}
    for group, allowed in ((food, "food"), (services, None)):
        for slug, n in (group or {}).items():
            n = _whole(n, "Extra quantity", 0, 50)
            if not n:
                continue
            e = by_slug.get(slug)
            if e is None or (allowed and e.kind != allowed) or (not allowed and e.kind == "food"):
                raise QuoteError("One of the selected items is not available.")
            add(e.name, n, e.price, "food" if e.kind == "food" else e.kind)
    q["gross"] = sum(l["amount"] for l in q["lines"])

    def take_off(label, amount, keys):
        base = sum(q["streams"][k] for k in keys)
        amount = min(rnd(amount), base)
        if amount <= 0:
            return
        left = amount
        used = [k for k in keys if q["streams"][k] > 0]
        for i, k in enumerate(used):
            part = left if i == len(used) - 1 else min(left, rnd(amount * q["streams"][k] / base))
            q["streams"][k] -= part
            left -= part
        q["discounts"].append(dict(label=label, amount=amount))
        q["discount"] += amount

    if not p.people:
        people = adults + children
        group = s["group2_pct"] if people >= s["group2_size"] else s["group1_pct"] if people >= s["group1_size"] else 0
        stu = s["student_pct"] if student else 0
        pct = max(group, stu)
        if pct:
            take_off(f"{'Group' if group >= stu else 'Student'} discount {pct}%", ticket_amount * pct / 100, p.zones)
    code = (coupon or "").strip().upper()
    if code:
        c = cat.coupons.get(code)
        before = q["gross"] - q["discount"]
        if c is None or not c.active:
            q["coupon_error"] = "That coupon code is not valid."
        elif c.expiry < today_ist():
            q["coupon_error"] = "That coupon has expired."
        elif before < c.min_amount:
            q["coupon_error"] = f"This coupon needs a minimum of ₹{c.min_amount:,}."
        else:
            take_off(f"Coupon {c.code}", before * c.value / 100 if c.type == "percent" else c.value, STREAMS)
            q["coupon_applied"] = c.code
    q["taxable"] = q["gross"] - q["discount"]
    q["tax"] = rnd(q["taxable"] * s["tax_rate"] / 100)
    q["total"] = q["taxable"] + q["tax"]
    q["product_name"], q["category"], q["zones"] = p.name, p.category, p.zones
    return q
