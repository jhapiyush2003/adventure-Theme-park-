// Park content used by the marketing sections. Edit freely; nothing here is booked or paid.
export const ZONES = [
  { slug: 'water-world', img: 'water-world-1', name: 'Water World', blurb: 'Wave pools, slides and a lazy river.' },
  { slug: 'adventure-park', img: 'adventure-1', name: 'Adventure Park', blurb: 'Canopy trails and ziplines.' },
  { slug: 'extreme-adventure', img: 'extreme-2', name: 'Extreme Adventure', blurb: 'Launches, drops and inversions.' },
  { slug: 'family-entertainment', img: 'family-1', name: 'Family Entertainment', blurb: 'Rides for every age.' },
  { slug: 'mystery-horror', img: 'horror-1', name: 'Mystery and Horror', blurb: 'Dark rides and haunted halls.' },
];
export const DINING = [
  { name: 'The Harbour Grill', text: 'Wood-fired grills and seafood beside Water World.' },
  { name: 'Canopy Kitchen', text: 'Regional thalis and fresh juices under the trees.' },
  { name: 'Sugar Rush Parlour', text: 'Ice cream, waffles and shakes for the whole family.' },
];
export const EVENTS = [
  { name: 'Twilight Nights', text: 'Late-evening access with live music and a dinner voucher.' },
  { name: 'Splash Weekends', text: 'Priority queues and wave-pool shows every Saturday and Sunday.' },
  { name: 'Group Days', text: 'Discounted entry for schools, offices and clubs of ten or more.' },
];
export const VISIT = [
  { h: 'Opening hours', t: 'Monday to Friday, 10:00 am to 8:00 pm. Saturday and Sunday, 9:00 am to 9:00 pm.' },
  { h: 'Getting here', t: 'Free parking on site. Shuttle from the main city station every 30 minutes.' },
  { h: 'Accessibility', t: 'Step-free paths, accessible restrooms and wheelchair loans at Guest Services.' },
  { h: 'Know before you go', t: 'Bring ID for your booking reference. Lockers and lifejackets are free.' },
];
export const GALLERY = [
  { img: 'extreme-2', zone: 'Extreme Adventure', title: 'Into the loop', alt: 'A roller coaster looping against a cloudy sky' },
  { img: 'water-world-1', zone: 'Water World', title: 'Ride the waves', alt: 'Guests riding waves in the wave pool' },
  { img: 'night-1', zone: 'After dark', title: 'The wheel at night', alt: 'The Ferris wheel lit up at night' },
  { img: 'family-1', zone: 'Family Entertainment', title: 'Classic carousel', alt: 'Families riding the classic carousel' },
  { img: 'adventure-1', zone: 'Adventure Park', title: 'Above the forest floor', alt: 'Rope bridges high in the forest canopy' },
  { img: 'events-1', zone: 'Events', title: 'Fireworks over the lagoon', alt: 'Fireworks over the lagoon' },
];
export const CONTACT = { email: 'support@adventureworld.example', phone: '+91 00000 00000', address: 'Adventure World, Park Road (update in src/content.js)' };

/* Park opening hours: one place to change them. */
export const HOURS = { short: 'Mon to Fri 10 am – 8 pm · Sat and Sun 9 am – 9 pm', weekdays: '10:00 am – 8:00 pm', weekend: '9:00 am – 9:00 pm' };
