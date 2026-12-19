from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from . import pricing
from .config import Settings, today_ist
from .db import get_db
from .deps import ADMIN_COOKIE, EMAIL_RE, PHONE_RE, USER_COOKIE, clean_phone, current_user, require_user
from .models import (Admin, AttractionCategory, ContactMessage, Customer, User)
from .schemas import AdminLoginIn, ContactIn, LoginIn, PasswordIn, ProfileIn, QuoteIn, RegisterIn
from .security import (client_ip, hash_password, make_token, rate_limit, valid_password, verify_password)
from .config import now_utc

router = APIRouter(prefix="/api")

DUMMY_HASH = hash_password("not-a-real-password-just-for-timing")


def parse_date(s: str) -> date:
    try:
        return date.fromisoformat(s)
    except ValueError:
        raise HTTPException(422, "Enter the date as YYYY-MM-DD.")


def set_cookie(resp: Response, name: str, token: str):
    s = Settings()
    resp.set_cookie(name, token, max_age=s.session_hours * 3600, httponly=True, secure=s.cookie_secure, samesite="lax", path="/")


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.query(AttractionCategory).first()
    return {"ok": True}


@router.get("/catalog")
def catalog(db: Session = Depends(get_db)):
    cat = pricing.load_catalog(db)
    s = cat.settings
    products = []
    for p in cat.products.values():
        if not p.active:
            continue
        item = dict(key=p.key, name=p.name, category=p.category, zones=p.zones, text=p.text, adult=p.adult, child=p.child, people=p.people, kids=p.kids)
        item["separate_adult"] = sum(pricing.rate(cat, cat.products[z].adult, "weekday") for z in p.zones)
        item["separate_child"] = sum(pricing.rate(cat, cat.products[z].child, "weekday") for z in p.zones)
        products.append(item)
    today = today_ist()
    return dict(
        zones=[dict(key=z.key, name=z.name, description=z.description) for z in db.query(AttractionCategory).order_by(AttractionCategory.sort)],
        attractions=[dict(id=a.id, slug=a.slug, zone=a.zone, name=a.name, icon=a.icon, description=a.description, age=a.age, height=a.height,
                          duration=a.duration, price=a.price, group_size=a.group_size, group_price=a.group_price, included=a.included,
                          difficulty=a.difficulty, safety=a.safety, status=a.status, photo_id=a.photo_id, image=a.image,
                          category=a.category, thrill=a.thrill, location=a.location, accessibility=a.accessibility, guidelines=a.guidelines, credit=a.credit) for a in cat.attractions],
        products=products,
        extras=[dict(slug=e.slug, kind=e.kind, category=e.category, name=e.name, price=e.price, veg=e.veg, note=e.note) for e in cat.extras if e.active],
        offers=[dict(code=c.code, title=c.title, type=c.type, value=c.value, min_amount=c.min_amount, expiry=c.expiry.isoformat())
                for c in cat.coupons.values() if c.active and c.expiry >= today],
        hours=[dict(weekday=h.weekday, open=h.open, close=h.close, closed=h.closed) for h in sorted(cat.hours.values(), key=lambda h: h.weekday)],
        settings={k: s[k] for k in ("tax_rate", "weekend_pct", "holiday_pct", "student_pct", "group1_size", "group1_pct", "group2_size",
                                    "group2_pct", "auto_confirm", "cancel_before_days", "holidays")},
        today=today.isoformat(), max_advance_days=pricing.MAX_ADVANCE_DAYS,
    )


@router.get("/availability")
def availability(date: str, db: Session = Depends(get_db)):
    d = parse_date(date)
    cat = pricing.load_catalog(db)
    h = pricing.hours_for(cat, d)
    cap = pricing.capacity_for(db, cat, d)
    used = pricing.seats_used(db, d)
    return dict(date=d.isoformat(), closed=bool(h and h.closed), capacity=cap, left=max(cap - used, 0), day_type=pricing.day_type(cat, d),
                open=h.open if h else None, close=h.close if h else None)


@router.post("/quote")
def quote(body: QuoteIn, db: Session = Depends(get_db)):
    cat = pricing.load_catalog(db)
    d = parse_date(body.date) if body.date else None
    try:
        if d is not None:
            today = today_ist()
            if d < today or d > today + timedelta(days=pricing.MAX_ADVANCE_DAYS):
                raise pricing.QuoteError(f"Choose a date from today up to {pricing.MAX_ADVANCE_DAYS} days ahead.")
        return pricing.quote(cat, product_key=body.product, visit_date=d, adults=body.adults, children=body.children, qty=body.qty,
                             student=body.student, addons=body.addons, food=body.food, services=body.services, coupon=body.coupon)
    except pricing.QuoteError as e:
        raise HTTPException(422, str(e))


@router.post("/contact", status_code=201)
def contact(body: ContactIn, request: Request, db: Session = Depends(get_db)):
    rate_limit(db, "contact:" + client_ip(request), 5, 3600)
    if not EMAIL_RE.match(body.email.strip()):
        raise HTTPException(422, "Enter a valid email address.")
    db.add(ContactMessage(name=body.name.strip(), email=body.email.strip(), subject=body.subject.strip(), message=body.message.strip()))
    db.commit()
    return {"ok": True, "message": "Thank you. Your message has been sent to the park team."}


# ---------- customer accounts ----------
def user_out(u: User):
    return dict(id=u.id, name=u.name, email=u.email, phone=u.phone)


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    rate_limit(db, "register:" + client_ip(request), 10, 3600)
    email, phone = body.email.strip().lower(), clean_phone(body.phone)
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter a valid email address.")
    if not PHONE_RE.match(phone):
        raise HTTPException(422, "Enter a valid 10-digit Indian mobile number (starting 6, 7, 8 or 9).")
    if not valid_password(body.password):
        raise HTTPException(422, "Password must be 8–100 characters with at least one letter and one number.")
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists. Please log in.")
    u = User(email=email, name=body.name.strip(), phone=phone, password_hash=hash_password(body.password))
    db.add(u)
    db.flush()
    c = db.query(Customer).filter(Customer.phone == phone).first()
    if c is None:
        db.add(Customer(user_id=u.id, name=u.name, email=email, phone=phone))
    elif c.user_id is None:
        c.user_id = u.id
    db.commit()
    set_cookie(response, USER_COOKIE, make_token("user", u.id, Settings().session_hours, Settings().secret_key))
    return user_out(u)


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    rate_limit(db, f"login:{client_ip(request)}:{email}", 8, 900)
    u = db.query(User).filter(User.email == email).first()
    ok = verify_password(body.password, u.password_hash if u else DUMMY_HASH)
    if not (u and ok and u.is_active):
        raise HTTPException(401, "Email or password is incorrect.")
    set_cookie(response, USER_COOKIE, make_token("user", u.id, Settings().session_hours, Settings().secret_key))
    return user_out(u)


@router.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie(USER_COOKIE, path="/")
    return {"ok": True}


@router.get("/auth/me")
def me(u: User | None = Depends(current_user)):
    return {"user": user_out(u) if u else None}


@router.patch("/auth/me")
def update_profile(body: ProfileIn, u: User = Depends(require_user), db: Session = Depends(get_db)):
    u.name = body.name.strip()
    c = db.query(Customer).filter(Customer.user_id == u.id).first()
    if c:
        c.name = u.name
    db.commit()
    return user_out(u)


@router.post("/auth/password")
def change_password(body: PasswordIn, request: Request, u: User = Depends(require_user), db: Session = Depends(get_db)):
    rate_limit(db, f"pwchange:{u.id}", 5, 900)
    if not verify_password(body.current, u.password_hash):
        raise HTTPException(403, "Your current password is incorrect.")
    if not valid_password(body.new):
        raise HTTPException(422, "Password must be 8–100 characters with at least one letter and one number.")
    u.password_hash = hash_password(body.new)
    db.commit()
    return {"ok": True}


# ---------- admin login (the rest of the admin API is in routes_admin) ----------
@router.post("/admin/login")
def admin_login(body: AdminLoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    name = body.username.strip().lower()
    rate_limit(db, f"adminlogin:{client_ip(request)}:{name}", 5, 900)
    a = db.query(Admin).filter(Admin.username == name).first()
    ok = verify_password(body.password, a.password_hash if a else DUMMY_HASH)
    if not (a and ok and a.is_active):
        raise HTTPException(401, "Username or password is incorrect.")
    a.last_login = now_utc()
    from .deps import log
    log(db, a, "login")
    db.commit()
    set_cookie(response, ADMIN_COOKIE, make_token("admin", a.id, min(Settings().session_hours, 8), Settings().secret_key))
    return dict(username=a.username, role=a.role)


@router.post("/admin/logout")
def admin_logout(response: Response):
    response.delete_cookie(ADMIN_COOKIE, path="/")
    return {"ok": True}
