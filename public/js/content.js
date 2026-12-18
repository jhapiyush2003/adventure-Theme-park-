/* Static page content. The park is fictional, so no address, phone number, licence or award is presented as fact. */
(function () {
  AW.CONTENT = {
    about: {
      title: 'About Adventure World', lead: 'One destination, four very different kinds of day out.',
      body: [['What this is', 'Adventure World is a fictional premium theme park set in Delhi NCR. It was created as a portfolio project to show a complete booking platform: website, server, database, simulated payments, QR tickets and a staff portal.'],
        ['The four zones', 'Amusement Park for coasters and family rides, Water Park for pools and slides, Extreme Outdoor Adventure for zipline, rope courses and ATV rides, and the Horror & Mystery Zone for haunted houses and escape rooms.'],
        ['Honest by design', 'Nothing on this site is a real business claim. There are no visitor counts, awards, reviews or testimonials, because none exist. Every payment is a demonstration and no money is ever charged.']]
    },
    facilities: {
      title: 'Facilities', lead: 'What the park would provide on the day.',
      body: [['Lockers & changing rooms', 'Day lockers, free changing rooms and showers near the Water Park. Locker and costume rental are listed on the booking page.'], ['Parking', 'Two-wheeler and car parking can be pre-booked as an add-on.'],
        ['First aid & lifeguards', 'A first-aid point near the main plaza and trained lifeguards at every pool.'], ['Accessibility', 'Step-free paths to the plaza, food court and Giant Wheel. Ask staff about ride-by-ride access; some rides have height and mobility limits.'],
        ['Family needs', 'Baby-care room, drinking water points and shaded seating around the plaza.'], ['Food', 'A food court with veg and non-veg counters. See the Dining page.']]
    },
    guidelines: {
      title: 'Visitor guidelines', lead: 'Simple rules that keep the day enjoyable for everyone.',
      body: [['Before you arrive', 'Carry your booking ID or QR ticket. A valid photo ID is needed for the student discount.'], ['In the park', 'Follow staff instructions and ride signs. Height, age and weight limits are strict and are checked at the gate of every ride.'],
        ['Water Park', 'Swimwear is compulsory (rental available). No cotton jeans or loose clothing in pools. Shower before entering.'], ['Not allowed', 'Outside food, glass bottles, sharp objects, drones and anything that could injure others.'],
        ['Children', 'Children under 8 must be accompanied by an adult on every ride and in every pool.']]
    },
    safety: {
      title: 'Safety', lead: 'Every attraction lists its own limits and safety notes.',
      body: [['Ride limits', 'Age, height and weight limits are published on each attraction page and are enforced by ride staff.'], ['Health', 'Please skip thrill rides if you have heart, neck, back or pregnancy-related concerns, or are unwell. The horror zone includes flashing lights and loud sound.'],
        ['Water safety', 'Follow lifeguard whistles. No diving. Children need adult supervision in every pool.'], ['Weather', 'Outdoor adventure attractions may pause for rain, wind or heat. A paused attraction is marked as Closed or Maintenance on its page.'], ['Emergencies', 'Any staff member or first-aid post can call for help. This is a demo park, so for a real emergency anywhere, call 112 (India).']]
    },
    location: {
      title: 'Location & directions', lead: 'Adventure World is set in Delhi NCR.',
      body: [['Address', 'This is a fictional park, so there is no real street address. A real deployment would show the exact address, map link and gate numbers here.'], ['Getting there', 'A real park would list Metro, bus and road directions, parking capacity and taxi drop-off here.'],
        ['Parking', 'Two-wheeler and car parking can be pre-booked on the booking page.']]
    },
    privacy: {
      title: 'Privacy policy', lead: 'What this demo stores and why.', legal: true,
      body: [['What we collect', 'Name, email and mobile number you enter for a booking or account, your booking details, and demo payment records. Passwords are stored only as salted scrypt hashes.'], ['What we never collect', 'Card numbers, CVVs, UPI PINs, bank logins or any real payment credential. The demo gateway has no fields for them.'],
        ['Cookies', 'One secure, HTTP-only cookie keeps you logged in. There is no advertising or tracking.'], ['Your data', 'It is stored in a free-tier database for demonstration. Because this is a portfolio project, do not enter data you would not want a demo to hold. Contact the project owner to remove a booking or account.']]
    },
    terms: {
      title: 'Terms of use', lead: 'Using this demo site.', legal: true,
      body: [['Demo only', 'Adventure World is a fictional park. Bookings, tickets, receipts and payments are demonstrations and have no value. A ticket cannot be used at any real park.'], ['Simulated payments', 'The payment gateway is a simulation. No money moves. Transaction IDs begin with DEMO-TXN.'],
        ['Accuracy', 'Prices and attractions are sample data. Prices are always calculated by the server at the time of booking.'], ['Fair use', 'Automated abuse or attempts to break the site are not permitted. Rate limits apply.']]
    },
    cancellation: {
      title: 'Cancellation policy', lead: 'How cancellations work in this demo.', legal: true,
      body: [['Online cancellation', 'You can cancel a booking from its confirmation page up to the day before the visit date. Bookings that are checked in, already cancelled or expired cannot be cancelled.'], ['Demo refunds', 'Cancelling a demo-paid booking records a DEMO_REFUNDED transaction. No money is returned because none was ever taken.'],
        ['Unpaid bookings', 'A booking waiting for payment holds its places for 48 hours and then expires automatically.']]
    },
    faq: [
      ['Is this a real theme park?', 'No. Adventure World is a fictional park built as a portfolio project.'],
      ['Is my payment real?', 'No. The gateway is a demonstration. No real money, card or UPI is used, and the site never asks for card numbers or UPI PINs.'],
      ['How do I pay?', 'Choose a demo method, then choose a demo outcome (success, failed or cancelled) and press PAY NOW — DEMO PAYMENT.'],
      ['What happens if a demo payment fails?', 'The booking stays unpaid and you can try again. Places are held for 48 hours.'],
      ['Where is my ticket?', 'After a successful demo payment you get a QR ticket on the confirmation page. You can print it or download a PDF, and find it again under My bookings or Check booking status.'],
      ['Can I cancel?', 'Yes, until the day before your visit. See the Cancellation policy.'],
      ['Are children charged differently?', 'Yes. Children aged 3–12 have a lower price. Under-3s are not counted in this demo.'],
      ['Do weekends cost more?', 'Weekend prices are 15% higher and public holidays 25% higher. The booking page shows the rate for your chosen date.'],
      ['Is there a student discount?', 'Yes, 15% on per-person tickets when all visitors are students with a valid ID. Group discounts start at 10 visitors. They do not stack.'],
      ['Which timings apply?', 'See the Park timings page. Last entry is one hour before closing.']
    ]
  };
})();
