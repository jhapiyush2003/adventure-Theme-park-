import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Icon, Reveal, Thrill, useDocTitle, useFetch } from '../components/ui.jsx';
import Gallery from '../components/Gallery.jsx';
import { FiveWorlds } from './HomeScenes.jsx';
import { HOURS, DINING, EVENTS, VISIT, ZONES, CONTACT } from '../content.js';

export function MobileHome() {
  useDocTitle('');
  const { data } = useFetch(() => api('/attractions?featured=true', { auth: false }), []);
  const { data: tix } = useFetch(() => api('/ticket-types', { auth: false }), []);
  const prices = (tix?.ticket_types || []).slice(0, 4);
  return (<>
    <section className="m-hero cine-m" style={{ paddingTop: 'calc(24px + var(--sat))' }}>
      <Img name="hero" eager alt="" />
      <div>
        <div className="eyebrow" style={{ color: 'var(--brass-2)' }}>{HOURS.short}</div>
        <h1><span className="h1-line">Where adventure</span> <span className="h1-line">meets magic</span></h1>
        <p className="m-sub">Discover extraordinary experiences, unforgettable attractions and moments worth remembering.</p>
        <div className="m-hero-cta"><Link className="btn btn-primary btn-block" to="/explore">Explore the park</Link><Link className="btn btn-light btn-block" to="/book">Book tickets</Link></div>
      </div>
    </section>
    <div className="m-pad">
      <div className="m-quick"><Link to="/book"><Icon n="ticket" />Tickets</Link><Link to="/attractions"><Icon n="ride" />Attractions</Link><Link to="/explore"><Icon n="compass" />Park zones</Link><Link to="/account/bookings"><Icon n="user" />My bookings</Link></div>
      <h2 className="m-h">Park zones</h2>
      <div className="m-zones">{ZONES.map((z) => <Link key={z.slug} to={`/attractions?category=${z.slug}`} className="m-zone"><Img name={z.img} /><div><h3>{z.name}</h3><span>{z.blurb}</span></div></Link>)}</div>
      {(data?.attractions || []).length > 0 && <><h2 className="m-h">Signature attractions</h2>
        <div className="m-scroll">{data.attractions.map((a) => (
          <Link key={a.id} to={`/attractions/${a.slug}`} className="attr-card"><Img name={a.image} alt={a.name} /><div className="body"><h3>{a.name}</h3><Thrill level={a.thrill_level} /></div></Link>))}</div></>}
      {prices.length > 0 && <><h2 className="m-h">Tickets</h2>
        <div className="m-tix">{prices.map((t) => <Link key={t.id} to="/book" className="m-tix-row"><span><b>{t.name}</b><small>{t.description}</small></span><em>₹{Number(t.price_inr).toLocaleString('en-IN')}</em></Link>)}</div></>}
      <h2 className="m-h">Contact and support</h2><p className="muted">{CONTACT.email}<br />{CONTACT.phone}</p>
    </div>
    <Gallery />
  </>);
}

const EVENT_IMG = ['night-1', 'water-world-1', 'family-1'];

/* Shared guide sections (dining, events, visitor information, booking call-to-action). */
function GuideSections() {
  return (<>
    <section className="g-sec g-dark g-wide" id="dining">
      <div className="g-wrap">
        <Reveal className="gw-head"><div><div className="eyebrow gold">Food and dining</div><h2>Eat well between rides</h2></div>
          <p>Three places to sit down, cool off and refuel, all inside the park.</p></Reveal>
        <div className="gw-dining">
          <Reveal className="gw-dining-main"><Img name="dining-1" alt="Evening dining on the boardwalk" /><span className="gw-tag">Open all day</span></Reveal>
          <div className="gw-dining-side">
            <Reveal className="gw-dining-alt"><Img name="dining-2" alt="" /></Reveal>
            <ol className="menu">{DINING.map((d, i) => <li key={d.name}><span className="n">0{i + 1}</span><div><h3>{d.name}</h3><p>{d.text}</p></div></li>)}</ol>
            <p><Link className="btn btn-primary" to="/dining">Order ahead and skip the queue</Link></p>
          </div>
        </div>
      </div>
    </section>

    <section className="g-sec g-wide" id="events">
      <div className="g-wrap">
        <Reveal className="gw-head"><div><div className="eyebrow">Events and experiences</div><h2>Something on every week</h2></div>
          <p>Evenings, weekends and group days, planned around the rides.</p></Reveal>
        <div className="gw-events">
          {EVENTS.map((e, i) => (
            <Reveal as="article" className="ev-card" key={e.name}>
              <Img name={EVENT_IMG[i % EVENT_IMG.length]} />
              <div className="ev-body"><span className="ev-n">0{i + 1}</span><h3>{e.name}</h3><p>{e.text}</p></div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>

    <section className="g-sec g-cream g-wide" id="visit">
      <div className="g-wrap">
        <Reveal className="gw-head"><div><div className="eyebrow">Visitor information</div><h2>Plan your visit</h2></div>
          <p>Hours, parking, access and what to bring.</p></Reveal>
        <div className="gw-info">{VISIT.map((v, i) => <Reveal className="g-info-item" key={v.h}><span className="gi-n">0{i + 1}</span><h3>{v.h}</h3><p>{v.t}</p></Reveal>)}</div>
      </div>
    </section>

    <section className="g-cta">
      <Img name="night-1" alt="" />
      <Reveal className="g-cta-in"><div className="eyebrow gold">Ready when you are</div><h2>Book your adventure</h2>
        <Link className="btn btn-primary btn-lg" to="/book">Book tickets</Link></Reveal>
    </section>
  </>);
}

function GuideHero({ img, eyebrow, title, text }) {
  return (
    <section className="g-hero">
      <Img name={img} eager alt="" />
      <div className="g-hero-in"><div className="eyebrow gold">{eyebrow}</div><h1>{title}</h1><p>{text}</p>
        <div className="g-hero-meta"><span><b>Mon to Fri</b>{HOURS.weekdays}</span><span><b>Sat and Sun</b>{HOURS.weekend}</span><Link className="btn btn-primary" to="/book">Book tickets</Link></div></div>
    </section>
  );
}

export function Explore() {
  useDocTitle('Explore');
  return (<>
    <GuideHero img="aerial-1" eyebrow="Discover the park" title="Explore Adventure World" text="Five zones, great food and something happening every week." />
    <FiveWorlds />
    <Gallery />
    <GuideSections />
  </>);
}

export function Visit() {
  useDocTitle('Plan your visit');
  return (<>
    <GuideHero img="hero" eyebrow="Visitor information" title="Plan your visit" text="Opening hours, getting here, dining and everything to know before you go." />
    <GuideSections />
  </>);
}
