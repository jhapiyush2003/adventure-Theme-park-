"""OPTIONAL: fill the database with clearly-labelled DEMO bookings so the admin charts have something to show.
   python scripts/seed_demo_bookings.py [count]     (default 120)   Safe to run on a test database only."""
import os, random, sys
from datetime import timedelta
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.app import pricing
from backend.app.config import now_utc, today_ist
from backend.app.db import Base, get_engine, session
from backend.app.models import Booking, BookingItem, Customer, DemoTransaction, Ticket
from backend.app.security import new_code
from backend.app.seed import seed_catalog

n = int(sys.argv[1]) if len(sys.argv) > 1 else 120
Base.metadata.create_all(get_engine()); db = session(); seed_catalog(db)
cat = pricing.load_catalog(db); random.seed(7)
keys = [k for k, p in cat.products.items() if p.active]; names = ["Aarav", "Diya", "Kabir", "Meera", "Rohan", "Sana", "Vihaan", "Isha", "Arjun", "Naina"]
methods = ["UPI Demo", "Debit Card Demo", "Credit Card Demo", "Net Banking Demo", "Wallet Demo"]
for i in range(n):
    off = random.randint(-30, 14); day = today_ist() + timedelta(days=off); k = random.choice(keys); p = cat.products[k]
    try:
        q = pricing.quote(cat, product_key=k, visit_date=day, adults=random.randint(1, 5), children=random.randint(0, 3), qty=1, coupon=random.choice(["", "", "WELCOME10"]))
    except pricing.QuoteError:
        continue
    phone = "9" + str(random.randint(100000000, 999999999)); c = db.query(Customer).filter(Customer.phone == phone).first() or Customer(name=random.choice(names) + " Demo", email="demo@example.com", phone=phone)
    db.add(c); db.flush()
    state = random.choices(["paid", "pending", "failed", "cancelled"], [70, 10, 10, 10])[0]
    b = Booking(ref=f"AWDEMO-{i:05d}", customer_id=c.id, contact_name=c.name, contact_email=c.email, contact_phone=c.phone, product_key=k, product_name=q["product_name"], category=q["category"], zones=q["zones"], visit_date=day,
                adults=q["adults"], children=q["children"], qty=q["qty"], guests=q["guests"], gross=q["gross"], discount=q["discount"], tax=q["tax"], total=q["total"], streams=q["streams"], created_at=now_utc() - timedelta(days=max(0, -off) + 1))
    for l in q["lines"]: b.items.append(BookingItem(name=l["name"], qty=l["qty"], unit_price=l["price"], amount=l["amount"]))
    db.add(b); db.flush()
    m = random.choice(methods)
    if state in ("paid", "cancelled"):
        b.status, b.payment_status, b.payment_method = "CONFIRMED", "DEMO_PAID", m
        t = DemoTransaction(booking_id=b.id, amount=b.total, method=m, status="DEMO_SUCCESS"); db.add(t); db.flush(); t.txn_id = f"DEMO-TXN-AW-{now_utc().year}-{t.id:06d}"
        db.add(Ticket(code=new_code("AWT-"), booking_id=b.id))
        if state == "cancelled":
            b.status, b.payment_status = "CANCELLED", "DEMO_REFUNDED"
    elif state == "failed":
        t = DemoTransaction(booking_id=b.id, amount=b.total, method=m, status=random.choice(["DEMO_FAILED", "DEMO_CANCELLED"])); db.add(t); db.flush(); t.txn_id = f"DEMO-TXN-AW-{now_utc().year}-{t.id:06d}"
db.commit(); print("demo bookings:", db.query(Booking).count())
