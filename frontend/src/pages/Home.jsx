import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Parallax, RiseText } from '../components/motion.jsx';
import { Reveal, Thrill, useDocTitle, useFetch } from '../components/ui.jsx';
import { CONTACT, DINING, EVENTS, GALLERY, VISIT, ZONES } from '../content.js';
import { AttractionCard } from './Attractions.jsx';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

/* Lists up to three real attractions from a category; renders nothing if the API has none. */
function ZoneList({ slug }) {
  const { data } = useFetch(() => api(`/attractions?category=${slug}`, { auth: false }), [slug]);
  const list = data?.attractions?.slice(0, 4) || [];
  if (!list.length) return null;
  return (
    <ul className="zone-list">
      {list.map((a) => <li key={a.id}><Link to={`/attractions/${a.slug}`}>{a.name}</Link><Thrill level={a.thrill_level} /></li>)}
    </ul>
  );
}

function TicketPreview() {
  const { data, error } = useFetch(() => api('/ticket-types', { auth: false }), []);
  const list = (data?.ticket_types || []).slice(0, 4);
  if (error || !list.length) return <p className="muted center">Ticket prices are shown when you start booking.</p>;
  return (
    <div className="tix-grid">
      {list.map((t) => (
        <Link key={t.id} to="/book" className="tix">
          <span className="tix-kind">{t.kind}</span>
          <h3>{t.name}</h3>
          <p>{t.description}</p>
          <b className="tix-price">{inr(t.price_inr)}<small> per ticket</small></b>
        </Link>
      ))}
    </div>
  );
}

export default function Home() {
  useDocTitle('');
  const { data } = useFetch(() => api('/attractions?featured=true', { auth: false }), []);
  const featured = data?.attractions || [];
  const extreme = ZONES.find((z) => z.slug === 'extreme-adventure');
  const water = ZONES.find((z) => z.slug === 'water-world');
  const family = ZONES.find((z) => z.slug === 'family-entertainment');
  const adventure = ZONES.find((z) => z.slug === 'adventure-park');
  const horror = ZONES.find((z) => z.slug === 'mystery-horror');

  return (<>
    {/* 1. Cinematic hero */}
    <section className="hero cine">
      <Img name="hero" eager alt="" className="hero-img" />
      <div className="container"><div className="hero-inner">
        <div className="eyebrow gold">Open daily, 10:00 to 20:00</div>
        <h1><RiseText text={'ESCAPE THE ORDINARY.\nENTER THE EXTRAORDINARY.'} delay={250} /></h1>
        <p className="hero-sub">Discover a world of unforgettable adventures, breathtaking attractions and extraordinary memories.</p>
        <div className="hero-cta"><Link className="btn btn-primary btn-lg" to="/book">Book your adventure</Link><Link className="btn btn-light btn-lg" to="/attractions">Explore attractions</Link></div>
      </div></div>
      <a className="scroll-cue" href="#about" aria-label="Scroll to explore"><span>Scroll</span><i /></a>
    </section>

    {/* 2. About: editorial split with offset image */}
    <section className="section about" id="about"><div className="container">
      <div className="about-grid">
        <Reveal className="about-copy">
          <div className="eyebrow">The park</div>
          <h2>Five worlds.<br />One unforgettable day.</h2>
          <p className="lead">From wave pools and canopy ziplines to coasters and haunted halls, every zone of Adventure World is built around a different kind of thrill.</p>
          <p className="muted">Choose your date, pick your tickets and book online in minutes. Start with the big rides, cool off in Water World, and finish the evening with food and music.</p>
          <Link className="link-arrow" to="/attractions">See every attraction <span aria-hidden="true">→</span></Link>
        </Reveal>
        <Reveal className="about-media">
          <Parallax speed={0.06}><Img name="about-1" alt="" /></Parallax>
          <div className="about-inset"><Img name="aerial-1" alt="" /></div>
        </Reveal>
      </div>
    </div></section>

    {/* 3. Signature attractions: horizontal scroll rail */}
    {featured.length > 0 && <section className="section signature" id="signature"><div className="container">
      <Reveal className="section-head"><div className="eyebrow">Signature attractions</div><h2>Start with these</h2></Reveal>
    </div>
    <div className="rail" role="list">{featured.slice(0, 8).map((a) => <div role="listitem" key={a.id}><AttractionCard a={a} /></div>)}</div>
    </section>}

    {/* 4. Thrill rides: full-bleed dark, oversized type */}
    <section className="zone-full thrill" id="extreme-adventure">
      <Parallax speed={0.1} className="zone-bg"><Img name={extreme.img.replace('-1', '-2')} alt="" /></Parallax>
      <div className="container zone-inner">
        <Reveal><div className="eyebrow gold">Thrill rides</div><h2 className="mega">{extreme.name}</h2>
          <p className="lead">Launches, drops and inversions for guests who measure a day by their heart rate.</p>
          <ZoneList slug={extreme.slug} /><Link className="btn btn-primary" to={`/attractions?category=${extreme.slug}`}>Explore thrill rides</Link></Reveal>
      </div>
    </section>

    {/* 5. Water adventure world: glass panel over wide image */}
    <section className="zone-full water" id="water-world">
      <Parallax speed={0.1} className="zone-bg"><Img name="water-world-2" alt="" /></Parallax>
      <div className="container zone-inner right">
        <Reveal className="glass"><div className="eyebrow gold">Water adventure world</div><h2>{water.name}</h2>
          <p>Ride the wave pool, race down the slides or drift around the park on a lazy river. Lifejackets are free for all guests.</p>
          <ZoneList slug={water.slug} /><Link className="btn btn-light" to={`/attractions?category=${water.slug}`}>Explore Water World</Link></Reveal>
      </div>
    </section>

    {/* 6. Family entertainment + adventure park: overlapping mosaic */}
    <section className="section family" id="family-entertainment"><div className="container">
      <div className="mosaic">
        <Reveal className="mosaic-a"><Img name="family-2" alt="" /></Reveal>
        <Reveal className="mosaic-b"><Img name="adventure-2" alt="" /></Reveal>
        <Reveal className="mosaic-copy">
          <div className="eyebrow">Family entertainment</div><h2>Rides for every age</h2>
          <p className="muted">{family.blurb} A restored carousel, a narrow-gauge railway and gentle rides that suit everyone, plus {adventure.name.toLowerCase()} trails and ziplines for the bolder.</p>
          <ZoneList slug={family.slug} />
          <div className="btn-row"><Link className="btn btn-dark" to={`/attractions?category=${family.slug}`}>Family rides</Link><Link className="btn btn-ghost" to={`/attractions?category=${adventure.slug}`}>Adventure Park</Link></div>
        </Reveal>
      </div>
    </div></section>

    {/* 7. Food and dining: menu-card layout */}
    <section className="section dining" id="dining"><div className="container">
      <div className="dining-grid">
        <Reveal><div className="eyebrow">Food and dining</div><h2>Eat well between rides</h2>
          <ol className="menu">{DINING.map((d, i) => <li key={d.name}><span className="n">0{i + 1}</span><div><h3>{d.name}</h3><p>{d.text}</p></div></li>)}</ol></Reveal>
        <Reveal className="dining-img"><Parallax speed={0.05}><Img name="dining-1" alt="" /></Parallax></Reveal>
      </div>
    </div></section>

    {/* 8. Nighttime experiences: dark, glowing */}
    <section className="zone-full night" id="events">
      <Parallax speed={0.08} className="zone-bg"><Img name="night-1" alt="" /></Parallax>
      <div className="container zone-inner">
        <Reveal><div className="eyebrow gold">Nighttime experiences</div><h2 className="mega">After dark</h2>
          <div className="event-cols">{EVENTS.map((e) => <div key={e.name}><h3>{e.name}</h3><p>{e.text}</p></div>)}</div>
          <p className="muted-on-dark">{horror.name}: {horror.blurb}</p>
          <Link className="btn btn-light" to="/book">See ticket options</Link></Reveal>
      </div>
    </section>

    {/* 9. Gallery: asymmetric mosaic */}
    <section className="section gallery" id="gallery"><div className="container">
      <Reveal className="section-head"><div className="eyebrow">Gallery</div><h2>Moments from the park</h2></Reveal>
      <Reveal className="gal">{GALLERY.map((g, i) => <figure key={g.img} className={`g${i + 1}`}><Img name={g.img} alt={g.alt} /></figure>)}</Reveal>
    </div></section>

    {/* 10. Ticket packages: live prices from the API */}
    <section className="section tickets" id="tickets"><div className="container">
      <Reveal className="section-head center"><div className="eyebrow">Ticket packages</div><h2>Pick a date. Choose your tickets.</h2>
        <p className="muted">Prices come straight from the booking system. Pay at the park, or try the clearly labelled demo payment modes.</p></Reveal>
      <Reveal><TicketPreview /></Reveal>
      <div className="center" style={{ marginTop: 36 }}><Link className="btn btn-primary btn-lg" to="/book">Start booking</Link></div>
    </div></section>

    {/* 11. Visitor information */}
    <section className="section dark visit" id="visit"><div className="container">
      <Reveal className="section-head"><div className="eyebrow gold">Visitor information</div><h2>Plan your visit</h2></Reveal>
      <Reveal className="grid grid-4">{VISIT.map((v) => <div className="info-item" key={v.h}><h3>{v.h}</h3><p>{v.t}</p></div>)}</Reveal>
    </div></section>

    {/* 12. Location and contact */}
    <section className="section contact" id="location"><div className="container">
      <Reveal className="contact-grid">
        <div><div className="eyebrow">Location and contact</div><h2>Questions about your visit?</h2>
          <p className="muted">{CONTACT.address}</p>
          <p>Write to <a href={`mailto:${CONTACT.email}`}><b>{CONTACT.email}</b></a><br />or call <a href={`tel:${CONTACT.phone.replace(/\s/g, '')}`}><b>{CONTACT.phone}</b></a></p></div>
        <div className="contact-cta"><h3>Ready when you are</h3><p className="muted">Secure your date and skip the guesswork.</p><Link className="btn btn-primary btn-block" to="/book">Book your adventure</Link></div>
      </Reveal>
    </div></section>
  </>);
}
