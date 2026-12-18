/* Static page content. The park is fictional, so no address, phone number, licence or award is presented as fact. */
(function () {
  AW.CONTENT = {
    about: {
      title: 'About Adventure World', lead: 'One destination, four very different kinds of day out.',
      body: [['What this is', 'Adventure World is a premium theme park concept for Delhi NCR, with online booking, QR tickets and a staff portal for check-in and daily operations.'],
        ['The four zones', 'Amusement Park for coasters and family rides, Water Park for pools and slides, Extreme Outdoor Adventure for zipline, rope courses and ATV rides, and the Horror & Mystery Zone for haunted houses and escape rooms.'],
        ['About this site', 'Adventure World is a portfolio project by Piyush Jha. The park itself is fictional and the payment step is a simulation, so no money is ever charged. There are no invented reviews, awards or visitor counts.']]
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
        ['Water safety', 'Follow lifeguard whistles. No diving. Children need adult supervision in every pool.'], ['Weather', 'Outdoor adventure attractions may pause for rain, wind or heat. A paused attraction is marked as Closed or Maintenance on its page.'], ['Emergencies', 'Any staff member or first-aid post can call for help. In a real emergency, call 112 (India).']]
    },
    location: {
      title: 'Location & directions', lead: 'Adventure World is set in Delhi NCR.',
      body: [['Address', 'Adventure World is planned for Delhi NCR. The exact street address and gate details will be published here at launch.'], ['Getting there', 'Metro, bus and road directions, plus the taxi drop-off point, will be listed here at launch.'],
        ['Parking', 'Two-wheeler and car parking can be pre-booked on the booking page.']]
    },
    privacy: {
      title: 'Privacy policy', lead: 'What we store and why.', legal: true,
      body: [['What we collect', 'Name, email and mobile number you enter for a booking or account, your booking details, and payment records. Passwords are stored only as salted scrypt hashes.'], ['What we never collect', 'Card numbers, CVVs, UPI PINs, bank logins or any real payment credential. The payment step has no fields for them.'],
        ['Cookies', 'One secure, HTTP-only cookie keeps you logged in. There is no advertising or tracking.'], ['Your data', 'It is stored in a managed Postgres database. This is a portfolio project, so please use only details you are comfortable sharing. Use the contact form to ask for a booking or account to be removed.']]
    },
    terms: {
      title: 'Terms of use', lead: 'Using this site.', legal: true,
      body: [['Portfolio project', 'Adventure World is a fictional park. Bookings and tickets have no cash value and cannot be used at any real park.'], ['Simulated payments', 'The payment step is a simulation. No money moves. Transaction IDs begin with DEMO-TXN.'],
        ['Accuracy', 'Prices are always calculated by the server at the time of booking.'], ['Fair use', 'Automated abuse or attempts to break the site are not permitted. Rate limits apply.']]
    },
    cancellation: {
      title: 'Cancellation policy', lead: 'How cancellations work.', legal: true,
      body: [['Online cancellation', 'You can cancel a booking from its confirmation page up to the day before the visit date. Bookings that are checked in, already cancelled or expired cannot be cancelled.'], ['Refunds', 'Cancelling a paid booking records a DEMO_REFUNDED transaction. Because payments are simulated, no money is returned and none was ever taken.'],
        ['Unpaid bookings', 'A booking waiting for payment holds its places for 48 hours and then expires automatically.']]
    },
    faq: [
      ['Is this a real theme park?', 'Not yet. Adventure World is a fictional park built as a portfolio project, so tickets cannot be used anywhere.'],
      ['Is my payment real?', 'No. Payment is simulated. No real money, card or UPI is used, and the site never asks for card numbers or UPI PINs.'],
      ['How do I pay?', 'Choose a payment method, then choose an outcome (success, failed or cancelled) and press PAY NOW — DEMO PAYMENT.'],
      ['What happens if a payment fails?', 'The booking stays unpaid and you can try again. Places are held for 48 hours.'],
      ['Where is my ticket?', 'After a successful payment you get a QR ticket on the confirmation page. You can print it or download a PDF, and find it again under My bookings or Check booking status.'],
      ['Can I cancel?', 'Yes, until the day before your visit. See the Cancellation policy.'],
      ['Are children charged differently?', 'Yes. Children aged 3–12 have a lower price. Under-3s enter free.'],
      ['Do weekends cost more?', 'Weekend prices are 15% higher and public holidays 25% higher. The booking page shows the rate for your chosen date.'],
      ['Is there a student discount?', 'Yes, 15% on per-person tickets when all visitors are students with a valid ID. Group discounts start at 10 visitors. They do not stack.'],
      ['Which timings apply?', 'See the Park timings page. Last entry is one hour before closing.']
    ]
  };
})();
