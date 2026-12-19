"""Sample catalogue for the fictional Adventure World park. Safe to run repeatedly."""
import re
from datetime import timedelta

from sqlalchemy.orm import Session

from .config import Settings, today_ist
from .models import (Admin, AppSetting, Attraction, AttractionCategory, Coupon, ExtraItem, OperatingHour, Package,
                     TicketCategory, TicketPricing)
from .security import hash_password
from .pricing import DEFAULT_SETTINGS

ZONES = [
    ("amusement", "Amusement Park", "Coasters, giant wheel, family rides and a 5D theatre."),
    ("water", "Water Park", "Wave pool, rain dance, lazy river and racing slides."),
    ("adventure", "Extreme Outdoor Adventure", "Zipline, rope course, ATV rides, paintball and archery."),
    ("horror", "Horror & Mystery Zone", "Haunted house, escape rooms and detective challenges."),
]
# zone | name | icon | description | age | height | duration | price | included | safety | photo id
A = [
    ("amusement", "Roller Coaster", "fa-bolt", "Big drops and banked turns on our signature coaster.", "12–55 yrs", "120 cm+", "3 min", 150, True, "Fasten the harness. Not for heart, back or pregnancy conditions.", "1759179125042-98534a3d47bf"),
    ("amusement", "Giant Wheel", "fa-circle-notch", "Slow panoramic ride above all four zones.", "All ages", "90 cm+ with adult", "8 min", 100, True, "Stay seated until the cabin stops.", "1669817019359-f9f30897b1bc"),
    ("amusement", "Bumper Cars", "fa-car-side", "Steer, bump and spin in the covered arena.", "8+ yrs", "110 cm+ to drive", "5 min", 100, True, "Keep hands inside and wear the seat belt.", "1567130538002-260b26f64af6"),
    ("amusement", "Pirate Ship", "fa-anchor", "A giant ship that swings higher with every pass.", "10+ yrs", "120 cm+", "4 min", 120, True, "Hold the lap bar. Remove loose items.", "1579963405196-8f694d063749"),
    ("amusement", "Drop Tower", "fa-arrow-down", "A slow climb, a pause, then a straight drop.", "14–50 yrs", "130 cm+", "2 min", 180, True, "Not for heart, neck or back conditions.", "1763076704562-092d7f49a3da"),
    ("amusement", "Family Rides", "fa-people-group", "Carousel and mine train for the whole family.", "All ages", "90 cm+ with adult", "6 min", 100, True, "Children under 8 need an adult.", "1721598322171-5fa4982fadd6"),
    ("amusement", "Kids' Rides", "fa-child-reaching", "Mini coaster, teacups and toy cars.", "3–10 yrs", "80–130 cm", "5 min", 80, True, "Parents must stay within sight.", "1597948723474-ce7811388a5a"),
    ("amusement", "3D/5D Theatre", "fa-vr-cardboard", "Motion seats with wind, spray and 3D visuals.", "7+ yrs", "100 cm+", "15 min", 199, False, "Avoid if you have motion sickness or epilepsy.", "1544441452-326ff5a947fd"),
    ("water", "Wave Pool", "fa-water", "Rolling waves with a shallow beach end.", "All ages", "Under 120 cm with adult", "20 min", 199, True, "Swimwear compulsory. Follow the lifeguard whistle.", "1790699593079-91eebca4299c"),
    ("water", "Rain Dance", "fa-cloud-showers-heavy", "Artificial rain with a live DJ.", "All ages", "No limit", "30 min", 199, True, "Floor is slippery: walk, do not run.", "1664128902578-523cf842f62a"),
    ("water", "Lazy River", "fa-life-ring", "Float a slow loop on a tube.", "All ages", "90 cm+ (tube)", "15 min", 149, True, "Stay on the tube. No diving.", "1707575878561-794d400bbb1e"),
    ("water", "Family Slides", "fa-people-roof", "Wide, gentle slides to ride together.", "6+ yrs", "100 cm+", "2 min", 149, True, "One raft at a time.", "1642717841683-c0323214617c"),
    ("water", "High-Speed Water Slides", "fa-gauge-high", "Steep drop slides for thrill seekers.", "12+ yrs", "130 cm+", "1 min", 249, True, "Cross arms, keep legs straight.", "1683806906116-99d37234b21c"),
    ("water", "Multi-Lane Racing Slides", "fa-flag-checkered", "Race friends head-first on mats.", "10+ yrs", "120 cm+", "1 min", 199, True, "Hold the mat handles throughout.", "1562859797-0aa1d9876507"),
    ("water", "Kids' Splash Pool", "fa-droplet", "Knee-deep pool with sprays.", "2–8 yrs", "Under 120 cm", "30 min", 99, True, "Adult supervision required.", "1706843540922-5682f3ad5b98"),
    ("water", "Water Playground", "fa-bucket", "Climbing decks, mini slides and tipping bucket.", "4–12 yrs", "90–140 cm", "30 min", 149, True, "No running on the decks.", "1706843540966-1a1685971dc0"),
    ("adventure", "Zipline", "fa-person-falling", "150 m cable flight over the park.", "12+ yrs", "130 cm+, 35–100 kg", "5 min", 499, False, "Helmet and harness checked before launch.", "1693878658414-42bed08fc192"),
    ("adventure", "Rope Course", "fa-bezier-curve", "Bridges and obstacles 6 m above ground.", "10+ yrs", "125 cm+", "30 min", 449, False, "Stay clipped to the safety line. Closed shoes.", "1775647423221-ac87d3ec338b"),
    ("adventure", "Rock Climbing", "fa-hill-rockslide", "Natural-texture boulder with guided routes.", "8+ yrs", "110 cm+", "20 min", 299, False, "Belay harness compulsory.", "1600729664711-816e87d1d667"),
    ("adventure", "Sky Cycling", "fa-bicycle", "Pedal along a cable high above the ground.", "14+ yrs", "140 cm+, max 90 kg", "5 min", 399, False, "Instructor secures two safety lines.", "1520352408661-83957c1379d2"),
    ("adventure", "Wall Climbing", "fa-grip", "9 m wall with beginner and expert lanes.", "7+ yrs", "105 cm+", "15 min", 199, True, "Auto-belay. Tie back long hair.", "1696105538782-7815474f28e0"),
    ("adventure", "Paintball", "fa-bullseye", "Team battle with 50 paintballs each.", "14+ yrs", "No limit", "20 min", 599, False, "Mask stays on inside the arena.", "1759872138838-45bd5c07ddc6"),
    ("adventure", "ATV Ride", "fa-motorcycle", "Guided dirt track on a quad bike.", "14+ yrs", "140 cm+", "10 min", 549, False, "Helmet compulsory. Follow the marshal.", "1584660042073-f22ae92b1c05"),
    ("adventure", "Trampoline", "fa-arrows-up-down", "Padded jump zone and foam pit.", "5+ yrs", "95 cm+", "30 min", 249, True, "Grip socks compulsory. No somersaults.", "1692188105790-e15f93ed4adb"),
    ("adventure", "Archery", "fa-location-crosshairs", "Ten arrows with a coach.", "8+ yrs", "115 cm+", "15 min", 199, False, "Shoot only on the coach's signal.", "1764526481731-0258f3ec9a53"),
]
# horror: name | icon | description | age | minutes | difficulty | group size | per person | per group | safety | included | photo
H = [
    ("Horror Maze", "fa-route", "Find the exit through dark, twisting corridors.", "10+ yrs", "15 min", "Easy", 4, 299, 999, "Do not touch actors or props.", True, "1760387252429-fb4311fe0637"),
    ("Haunted House", "fa-house-chimney-crack", "A walk through a cursed haveli with live actors.", "12+ yrs", "20 min", "Medium", 6, 349, 1799, "Not for heart conditions or pregnancy.", False, "1769766407914-88f1cae8fea1"),
    ("Mystery Escape Room", "fa-key", "Solve linked puzzles before the clock runs out.", "12+ yrs", "60 min", "Hard", 6, 599, 2999, "Staff monitor every room; exit any time.", False, "1627756163860-1ee7ffa59663"),
    ("Zombie Experience", "fa-biohazard", "Survive a lab outbreak with your squad.", "14+ yrs", "30 min", "Hard", 6, 499, 2499, "Flashing lights and loud sound.", False, "1773083405815-34ea5253db0b"),
    ("Paranormal Experience", "fa-ghost", "A night-vision investigation of a sealed wing.", "16+ yrs", "30 min", "Extreme", 4, 549, 1899, "Consent form required.", False, "1765912679250-cea903b4b917"),
    ("Detective Challenge", "fa-magnifying-glass", "Read clues, question suspects, name the culprit.", "10+ yrs", "45 min", "Medium", 5, 449, 1899, "Gentle theme, suited to families.", False, "1581263518256-ba4a28ed5517"),
    ("Horror Theatre", "fa-masks-theater", "A live scare show with surround sound.", "13+ yrs", "25 min", "Easy", 8, 299, 1999, "Remain seated during the show.", False, "1695758987304-694fdcb654fa"),
]
ALL = ["amusement", "water", "adventure", "horror"]
TICKETS = [
    ("amusement", "Amusement Park", "Single Zone", ["amusement"], 699, 499, "All standard rides."),
    ("water", "Water Park", "Single Zone", ["water"], 899, 699, "All pools and slides."),
    ("adventure", "Adventure Zone", "Single Zone", ["adventure"], 399, 349, "Entry with wall climbing and trampoline."),
    ("horror", "Horror & Mystery Zone", "Single Zone", ["horror"], 299, 249, "Entry with the Horror Maze."),
    ("combo", "Amusement + Water Combo", "Combo", ["amusement", "water"], 1299, 999, "Two parks in one day."),
    ("allzone", "All-Zone Full Day Pass", "All-Zone", ALL, 1799, 1399, "Entry to all four zones."),
]
PACKAGES = [
    ("couple", "Couple Package", "Package", ALL, 2, 0, 2499, "All-zone entry for 2 adults."),
    ("family", "Family Package (4 People)", "Package", ALL, 2, 2, 5499, "All-zone entry for 2 adults and 2 children."),
    ("birthday", "Birthday Party Package", "Birthday", ["amusement", "water"], 2, 8, 9999, "8 children and 2 adults, combo entry, party area for 2 hours."),
    ("corporate", "Corporate Day Out", "Corporate", ALL, 20, 0, 29999, "20 adults, all-zone entry and a team-activity host."),
]
FOOD = [("Veg Burger", 129, "Fast Food", True), ("Chicken Burger", 179, "Fast Food", False), ("Margherita Pizza", 249, "Fast Food", True),
        ("Grilled Sandwich", 119, "Fast Food", True), ("French Fries", 109, "Snacks", True), ("Samosa Plate", 70, "Snacks", True),
        ("Nachos", 149, "Snacks", True), ("Veg Thali", 249, "Indian Meals", True), ("Chicken Biryani", 299, "Indian Meals", False),
        ("Chole Bhature", 169, "Indian Meals", True), ("Cold Drink", 60, "Drinks & Desserts", True), ("Ice Cream", 80, "Drinks & Desserts", True),
        ("Bottled Water (1 L)", 30, "Drinks & Desserts", True)]
SERVICES = [("Locker Rental", 100, "rentals", "Per day, plus refundable key deposit at the counter"), ("Swimming Costume Rental", 150, "rentals", "Per person, washed and sanitised"),
            ("Towel Rental", 80, "rentals", "Per towel"), ("Two-wheeler Parking", 50, "rentals", "Per vehicle per day"), ("Car Parking", 150, "rentals", "Per vehicle per day"),
            ("Ride Photo Package", 249, "activities", "3 printed and digital photos"), ("Face Painting", 149, "activities", "Per child"),
            ("Arcade Token Pack", 300, "activities", "20 tokens")]


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def seed_catalog(db: Session):
    if db.query(AttractionCategory).count():
        return False
    today = today_ist()
    for i, (k, n, d) in enumerate(ZONES):
        db.add(AttractionCategory(key=k, name=n, description=d, sort=i))
    db.flush()   # parents must exist before rows that point at them (Postgres enforces this; SQLite does not)
    n = 0
    for a in A:
        db.add(Attraction(slug=slug(a[1]), zone=a[0], name=a[1], icon=a[2], description=a[3], age=a[4], height=a[5], duration=a[6],
                          price=a[7], included=a[8], safety=a[9], photo_id=a[10], sort=n)); n += 1
    for h in H:
        db.add(Attraction(slug=slug(h[0]), zone="horror", name=h[0], icon=h[1], description=h[2], age=h[3], height="No limit", duration=h[4],
                          difficulty=h[5], group_size=h[6], price=h[7], group_price=h[8], safety=h[9], included=h[10], photo_id=h[11], sort=n)); n += 1
    for i, t in enumerate(TICKETS):
        tc = TicketCategory(key=t[0], name=t[1], category=t[2], zones=t[3], text=t[6], sort=i)
        tc.pricing = TicketPricing(adult_price=t[4], child_price=t[5])
        db.add(tc)
    for i, p in enumerate(PACKAGES):
        db.add(Package(key=p[0], name=p[1], category=p[2], zones=p[3], people=p[4], kids=p[5], price=p[6], text=p[7], sort=i))
    for f in FOOD:
        db.add(ExtraItem(slug=slug(f[0]), kind="food", name=f[0], price=f[1], category=f[2], veg=f[3]))
    for s in SERVICES:
        db.add(ExtraItem(slug=slug(s[0]), kind=s[2], name=s[0], price=s[1], category=s[2], note=s[3]))
    db.add(Coupon(code="WELCOME10", title="10% off your first visit", type="percent", value=10, min_amount=0, expiry=today + timedelta(days=180)))
    db.add(Coupon(code="WINTER15", title="Winter Carnival: 15% off above ₹2,000", type="percent", value=15, min_amount=2000, expiry=today + timedelta(days=45)))
    db.add(Coupon(code="FAMILY500", title="Family treat: ₹500 off above ₹5,000", type="flat", value=500, min_amount=5000, expiry=today + timedelta(days=90)))
    settings = dict(DEFAULT_SETTINGS)
    settings["holidays"] = [f"{today.year}-12-25", f"{today.year + 1}-01-01", f"{today.year + 1}-01-26"]
    for k, v in settings.items():
        db.add(AppSetting(key=k, value=v))
    for wd in range(7):
        db.add(OperatingHour(weekday=wd, open="10:00", close="20:00" if wd >= 5 else "19:00", closed=False))
    db.commit()
    return True


# ---- discovery data for every attraction (category, thrill 1-5, where in the park) ----
CATEGORY = {"Roller Coaster": "Roller Coasters", "Drop Tower": "Roller Coasters", "Pirate Ship": "Roller Coasters",
            "Giant Wheel": "Family Rides", "Bumper Cars": "Family Rides", "Family Rides": "Family Rides",
            "Kids' Rides": "Children's Attractions", "Kids' Splash Pool": "Children's Attractions", "Water Playground": "Children's Attractions",
            "3D/5D Theatre": "Indoor Attractions", "Trampoline": "Indoor Attractions", "Archery": "Indoor Attractions", "Horror Theatre": "Indoor Attractions"}
WATER = {"Wave Pool", "Rain Dance", "Lazy River", "Family Slides", "High-Speed Water Slides", "Multi-Lane Racing Slides"}
THRILL = {"Roller Coaster": 5, "Drop Tower": 5, "Pirate Ship": 4, "Giant Wheel": 1, "Bumper Cars": 2, "Family Rides": 1, "Kids' Rides": 1,
          "3D/5D Theatre": 2, "Wave Pool": 2, "Rain Dance": 1, "Lazy River": 1, "Family Slides": 2, "High-Speed Water Slides": 5,
          "Multi-Lane Racing Slides": 4, "Kids' Splash Pool": 1, "Water Playground": 1, "Zipline": 5, "Rope Course": 3, "Rock Climbing": 3,
          "Sky Cycling": 4, "Wall Climbing": 3, "Paintball": 3, "ATV Ride": 4, "Trampoline": 2, "Archery": 1, "Horror Maze": 3,
          "Haunted House": 4, "Mystery Escape Room": 3, "Zombie Experience": 4, "Paranormal Experience": 5, "Detective Challenge": 2, "Horror Theatre": 3}
LOCATION = {"amusement": "Amusement Plaza", "water": "Water World", "adventure": "Adventure Ridge", "horror": "Shadow Quarter"}
STEP_FREE = {"Giant Wheel", "Family Rides", "Kids' Rides", "Lazy River", "Kids' Splash Pool", "Water Playground", "3D/5D Theatre", "Horror Theatre", "Detective Challenge", "Archery"}


def backfill_attractions(db: Session):
    """Fills the discovery fields for rows created before they existed. Never overwrites an edited value."""
    changed = False
    for a in db.query(Attraction).all():
        if a.category:
            continue
        a.category = CATEGORY.get(a.name) or ("Water Rides" if a.name in WATER else "Horror Experiences" if a.zone == "horror" else "Extreme Adventure")
        a.thrill = THRILL.get(a.name, 2)
        a.location = LOCATION.get(a.zone, "")
        a.accessibility = ("Step-free access to the entry. Ask staff about transfer help." if a.name in STEP_FREE
                           else "Entry involves steps, uneven ground or physical movement. Ask staff about adapted access before queuing.")
        a.guidelines = (a.safety or "") + " Follow staff instructions at all times."
        a.credit = "Reference photograph from Unsplash (licensed for free use). It does not show Adventure World's facilities." if a.photo_id else ""
        changed = True
    if changed:
        db.commit()


def ensure_admin(db: Session):
    """Creates the first admin from ADMIN_USERNAME / ADMIN_PASSWORD. No default password exists."""
    s = Settings()
    if db.query(Admin).count() or not (s.admin_username and s.admin_password):
        return False
    db.add(Admin(username=s.admin_username.strip().lower(), password_hash=hash_password(s.admin_password), role="superadmin"))
    db.commit()
    return True
