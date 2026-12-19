"""Database tables. Money is stored as whole rupees (integers)."""
from sqlalchemy import (JSON, Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text,
                        UniqueConstraint, CheckConstraint, Index)
from sqlalchemy.orm import relationship

from .config import now_utc
from .db import Base


class User(Base):  # customer login accounts
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String(120), unique=True, nullable=False, index=True)
    name = Column(String(80), nullable=False)
    phone = Column(String(15), nullable=False)
    password_hash = Column(String(300), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=now_utc, nullable=False)


class Admin(Base):
    __tablename__ = "admins"
    id = Column(Integer, primary_key=True)
    username = Column(String(40), unique=True, nullable=False, index=True)
    password_hash = Column(String(300), nullable=False)
    role = Column(String(20), default="staff", nullable=False)  # superadmin | manager | staff
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=now_utc, nullable=False)
    last_login = Column(DateTime)


class Customer(Base):  # one per mobile number
    __tablename__ = "customers"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    name = Column(String(80), nullable=False)
    email = Column(String(120), default="")
    phone = Column(String(10), unique=True, nullable=False, index=True)
    city = Column(String(60), default="")
    created_at = Column(DateTime, default=now_utc, nullable=False)


class AttractionCategory(Base):  # the four zones
    __tablename__ = "attraction_categories"
    id = Column(Integer, primary_key=True)
    key = Column(String(20), unique=True, nullable=False)
    name = Column(String(60), nullable=False)
    description = Column(Text, default="")
    sort = Column(Integer, default=0)


class Attraction(Base):
    __tablename__ = "attractions"
    id = Column(Integer, primary_key=True)
    slug = Column(String(60), unique=True, nullable=False, index=True)
    zone = Column(String(20), ForeignKey("attraction_categories.key"), nullable=False)
    name = Column(String(80), nullable=False)
    icon = Column(String(40), default="fa-star")
    description = Column(Text, default="")
    age = Column(String(40), default="")
    height = Column(String(60), default="")
    duration = Column(String(30), default="")
    price = Column(Integer, default=0, nullable=False)          # per person
    group_size = Column(Integer, default=0, nullable=False)
    group_price = Column(Integer, default=0, nullable=False)
    included = Column(Boolean, default=False, nullable=False)   # free with its zone ticket
    difficulty = Column(String(20), default="")
    safety = Column(Text, default="")
    status = Column(String(20), default="Open", nullable=False)  # Open | Closed | Maintenance
    photo_id = Column(String(60), default="")                    # optional Unsplash id (fallback)
    image = Column(String(300), default="")                      # optional own image link
    sort = Column(Integer, default=0)
    category = Column(String(40), default="")                    # discovery category, e.g. "Roller Coasters"
    thrill = Column(Integer, default=1, server_default="1", nullable=False)          # 1 (gentle) to 5 (extreme)
    location = Column(String(80), default="")
    accessibility = Column(Text, default="")
    guidelines = Column(Text, default="")
    credit = Column(String(160), default="")                     # photographer / licence line for the reference photo
    __table_args__ = (CheckConstraint("price >= 0", name="ck_attr_price"),)


class TicketCategory(Base):  # per-person tickets (single zone, combo, all-zone)
    __tablename__ = "ticket_categories"
    id = Column(Integer, primary_key=True)
    key = Column(String(30), unique=True, nullable=False)
    name = Column(String(80), nullable=False)
    category = Column(String(20), nullable=False)
    zones = Column(JSON, nullable=False)
    text = Column(String(200), default="")
    active = Column(Boolean, default=True, nullable=False)
    sort = Column(Integer, default=0)
    pricing = relationship("TicketPricing", uselist=False, back_populates="ticket", cascade="all, delete-orphan")


class TicketPricing(Base):
    __tablename__ = "ticket_pricing"
    id = Column(Integer, primary_key=True)
    ticket_id = Column(Integer, ForeignKey("ticket_categories.id"), unique=True, nullable=False)
    adult_price = Column(Integer, nullable=False)
    child_price = Column(Integer, nullable=False)
    ticket = relationship("TicketCategory", back_populates="pricing")
    __table_args__ = (CheckConstraint("adult_price > 0 AND child_price >= 0", name="ck_tp"),)


class Package(Base):  # fixed-price packages (couple, family, birthday, corporate)
    __tablename__ = "packages"
    id = Column(Integer, primary_key=True)
    key = Column(String(30), unique=True, nullable=False)
    name = Column(String(80), nullable=False)
    category = Column(String(20), nullable=False)
    zones = Column(JSON, nullable=False)
    people = Column(Integer, nullable=False)   # adults covered
    kids = Column(Integer, default=0, nullable=False)
    price = Column(Integer, nullable=False)
    text = Column(String(200), default="")
    active = Column(Boolean, default=True, nullable=False)
    sort = Column(Integer, default=0)


class ExtraItem(Base):  # food and services (rentals/activities)
    __tablename__ = "extra_items"
    id = Column(Integer, primary_key=True)
    slug = Column(String(60), unique=True, nullable=False)
    kind = Column(String(10), nullable=False)       # food | rentals | activities
    category = Column(String(30), default="")
    name = Column(String(80), nullable=False)
    price = Column(Integer, nullable=False)
    veg = Column(Boolean, default=True)
    note = Column(String(120), default="")
    active = Column(Boolean, default=True, nullable=False)


class Coupon(Base):
    __tablename__ = "coupons"
    id = Column(Integer, primary_key=True)
    code = Column(String(20), unique=True, nullable=False)
    title = Column(String(120), default="")
    type = Column(String(10), nullable=False)       # percent | flat
    value = Column(Integer, nullable=False)
    min_amount = Column(Integer, default=0, nullable=False)
    expiry = Column(Date, nullable=False)
    active = Column(Boolean, default=True, nullable=False)
    used_count = Column(Integer, default=0, nullable=False)


class Booking(Base):
    __tablename__ = "bookings"
    id = Column(Integer, primary_key=True)
    ref = Column(String(20), unique=True, nullable=False, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=False, index=True)
    idempotency_key = Column(String(64), unique=True, nullable=True)
    contact_name = Column(String(80), nullable=False)
    contact_email = Column(String(120), nullable=False)
    contact_phone = Column(String(10), nullable=False)
    product_key = Column(String(30), nullable=False)
    product_name = Column(String(80), nullable=False)
    category = Column(String(20), nullable=False)
    zones = Column(JSON, nullable=False)
    visit_date = Column(Date, nullable=False, index=True)
    adults = Column(Integer, default=0, nullable=False)
    children = Column(Integer, default=0, nullable=False)
    qty = Column(Integer, default=1, nullable=False)
    guests = Column(Integer, nullable=False)
    student = Column(Boolean, default=False, nullable=False)
    coupon_code = Column(String(20), default="")
    gross = Column(Integer, nullable=False)
    discount = Column(Integer, nullable=False)
    tax = Column(Integer, nullable=False)
    total = Column(Integer, nullable=False)
    streams = Column(JSON, default=dict)
    status = Column(String(20), default="CONFIRMED", nullable=False, index=True)   # PENDING | CONFIRMED | CANCEL_REQUESTED | CANCELLED | CHECKED_IN
    payment_status = Column(String(20), default="PAY_AT_PARK", nullable=False)       # no online payment exists: the amount is due at the gate
    created_at = Column(DateTime, default=now_utc, nullable=False)
    updated_at = Column(DateTime, default=now_utc, onupdate=now_utc, nullable=False)
    customer = relationship("Customer")
    items = relationship("BookingItem", cascade="all, delete-orphan", order_by="BookingItem.id")
    ticket = relationship("Ticket", uselist=False, back_populates="booking")
    cancel_requests = relationship("CancellationRequest", viewonly=True, order_by="CancellationRequest.id")
    __table_args__ = (CheckConstraint("total >= 0", name="ck_booking_total"), CheckConstraint("guests >= 1", name="ck_booking_guests"))


class BookingItem(Base):
    __tablename__ = "booking_items"
    id = Column(Integer, primary_key=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    qty = Column(Integer, nullable=False)
    unit_price = Column(Integer, nullable=False)
    amount = Column(Integer, nullable=False)


class Ticket(Base):
    __tablename__ = "tickets"
    id = Column(Integer, primary_key=True)
    code = Column(String(24), unique=True, nullable=False, index=True)   # the only thing the QR holds
    booking_id = Column(Integer, ForeignKey("bookings.id"), unique=True, nullable=False)
    status = Column(String(12), default="VALID", nullable=False)         # VALID | USED | VOID
    issued_at = Column(DateTime, default=now_utc, nullable=False)
    booking = relationship("Booking", back_populates="ticket")


class CheckIn(Base):
    __tablename__ = "check_ins"
    id = Column(Integer, primary_key=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), unique=True, nullable=False)  # unique => no duplicate check-in, even under a race
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False)
    admin_id = Column(Integer, ForeignKey("admins.id"))
    guests = Column(Integer, nullable=False)
    at = Column(DateTime, default=now_utc, nullable=False)


class CancellationRequest(Base):
    __tablename__ = "cancellation_requests"
    id = Column(Integer, primary_key=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False, index=True)
    reason = Column(String(200), default="")
    status = Column(String(12), default="PENDING", nullable=False)     # PENDING | APPROVED | REJECTED
    requested_by = Column(String(40), default="customer", nullable=False)
    prior_status = Column(String(20), default="CONFIRMED", nullable=False)
    decided_by = Column(String(40), default="")
    decision_note = Column(String(200), default="")
    requested_at = Column(DateTime, default=now_utc, nullable=False)
    decided_at = Column(DateTime)
    booking = relationship("Booking")


class OperatingHour(Base):
    __tablename__ = "operating_hours"
    id = Column(Integer, primary_key=True)
    weekday = Column(Integer, unique=True, nullable=False)   # 0 = Monday ... 6 = Sunday
    open = Column(String(5), nullable=False)
    close = Column(String(5), nullable=False)
    closed = Column(Boolean, default=False, nullable=False)


class ParkCapacity(Base):  # a per-date override of the default daily capacity
    __tablename__ = "park_capacity"
    id = Column(Integer, primary_key=True)
    date = Column(Date, unique=True, nullable=False)
    capacity = Column(Integer, nullable=False)
    note = Column(String(120), default="")


class AdminActivityLog(Base):
    __tablename__ = "admin_activity_logs"
    id = Column(Integer, primary_key=True)
    admin_id = Column(Integer, ForeignKey("admins.id"))
    admin_name = Column(String(40), default="")
    action = Column(String(60), nullable=False)
    detail = Column(String(300), default="")
    at = Column(DateTime, default=now_utc, nullable=False, index=True)


class AppSetting(Base):
    __tablename__ = "app_settings"
    key = Column(String(40), primary_key=True)
    value = Column(JSON, nullable=False)


class RateLimit(Base):
    __tablename__ = "rate_limits"
    key = Column(String(120), primary_key=True)
    window_start = Column(DateTime, nullable=False)
    count = Column(Integer, default=0, nullable=False)


class ContactMessage(Base):
    __tablename__ = "contact_messages"
    id = Column(Integer, primary_key=True)
    name = Column(String(80), nullable=False)
    email = Column(String(120), nullable=False)
    subject = Column(String(120), default="")
    message = Column(Text, nullable=False)
    created_at = Column(DateTime, default=now_utc, nullable=False)
