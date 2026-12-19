import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Reveal, Thrill, useDocTitle, useFetch } from '../components/ui.jsx';
import { DINING, EVENTS, VISIT, ZONES, CONTACT } from '../content.js';
import { AttractionCard } from './Attractions.jsx';

function ZoneBand({ slug, img, title, text, flip }) {
  const { data } = useFetch(() => api(`/attractions?category=${slug}`, { auth: false }), [slug]);
  const list = data?.attractions?.slice(0, 3) || [];
  return (
    <section className={`section ${flip ? 'alt' : ''}`} id={slug}>
      <div className="container">
        <Reveal className="split" style={flip ? { direction: 'rtl' } : undefined}>
          <div style={{ direction: 'ltr' }}><Img name={img} alt={title} /></div>
          <div style={{ direction: 'ltr' }}>
            <div className="eyebrow">Park zone</div><h2>{title}</h2><p className="muted">{text}</p>
            {list.length > 0 && <ul style={{ padding: 0, listStyle: 'none', margin: '0 0 24px' }}>
              {list.map((a) => <li key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                <Link to={`/attractions/${a.slug}`}><b>{a.name}</b></Link><Thrill level={a.thrill_level} /></li>)}
            </ul>}
            <Link className="btn btn-dark" to={`/attractions?category=${slug}`}>Explore {title}</Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default function Home() {
  useDocTitle('');
  const { data } = useFetch(() => api('/attractions?featured=true', { auth: false }), []);
  const featured = data?.attractions || [];
  return (<>
    <section className="hero">
      <Img name="hero" eager alt="" />
      <div className="container"><div className="hero-inner">
        <div className="eyebrow" style={{ color: 'var(--brass-2)' }}>Open daily, 10:00 to 18:00</div>
        <h1>A day that feels like an expedition.</h1>
        <p>Water rides, record-breaking coasters and family attractions in one park. Choose your date and book online in minutes.</p>
        <div className="hero-cta"><Link className="btn btn-primary" to="/book">Book your tickets</Link><Link className="btn btn-light" to="/attractions">Explore attractions</Link></div>
      </div></div>
    </section>

    <section className="section" id="zones"><div className="container">
      <Reveal className="section-head"><div className="eyebrow">Discover the park</div><h2>Five zones, one day</h2><p className="muted">Start with the thrills or ease in with the family. Every zone has its own rides, food and rhythm.</p></Reveal>
      <Reveal className="grid grid-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {ZONES.map((z) => <Link key={z.slug} className="zone-card" to={`/attractions?category=${z.slug}`}><Img name={z.img} /><div className="body"><h3>{z.name}</h3><p>{z.blurb}</p></div></Link>)}
      </Reveal>
    </div></section>

    {featured.length > 0 && <section className="section alt"><div className="container">
      <Reveal className="section-head"><div className="eyebrow">Featured attractions</div><h2>Start with these</h2></Reveal>
      <Reveal className="grid grid-3">{featured.slice(0, 6).map((a) => <AttractionCard key={a.id} a={a} />)}</Reveal>
    </div></section>}

    <section className="band">
      <Img name="hero-2" /><div className="container center"><Reveal><div className="eyebrow" style={{ color: 'var(--brass-2)' }}>Book your tickets</div><h2>Pick a date. Choose your tickets.</h2>
        <p style={{ maxWidth: 560, margin: '0 auto 28px', opacity: .9 }}>Adult, child, family, group, weekday, weekend and special packages. Pay at the park or try our demo payment modes.</p>
        <Link className="btn btn-primary" to="/book">Start booking</Link></Reveal></div>
    </section>

    <ZoneBand slug="water-world" img="water-world-2" title="Water World" text="Ride the wave pool, race down the Cobra Drop or drift around the park on the Lazy Lagoon. Lifejackets are free for all guests." />
    <ZoneBand slug="adventure-park" img="adventure-2" title="Adventure Park" text="Cross swinging bridges, clip in at 8 metres and fly across the valley on a 400-metre zipline." flip />
    <ZoneBand slug="extreme-adventure" img="extreme-2" title="Extreme Adventure" text="Launches, 70-metre drops and three inversions. For guests who measure a day by their heart rate." />
    <ZoneBand slug="family-entertainment" img="family-2" title="Family Entertainment" text="A restored carousel, a narrow-gauge railway and gentle rides that suit every age." flip />
    <ZoneBand slug="mystery-horror" img="horror-2" title="Mystery and Horror" text="Walk the House of Echoes or take the boat into The Undertow. Lights are low and the performers are good." />

    <section className="section alt" id="dining"><div className="container">
      <Reveal className="split"><Img name="dining-1" alt="Dining" /><div>
        <div className="eyebrow">Food and dining</div><h2>Eat well between rides</h2>
        {DINING.map((d) => <p key={d.name}><b>{d.name}.</b> <span className="muted">{d.text}</span></p>)}
      </div></Reveal>
    </div></section>

    <section className="section" id="events"><div className="container">
      <Reveal className="split" style={{ direction: 'rtl' }}><div style={{ direction: 'ltr' }}><Img name="events-1" alt="Events" /></div><div style={{ direction: 'ltr' }}>
        <div className="eyebrow">Events and experiences</div><h2>Something on every week</h2>
        {EVENTS.map((d) => <p key={d.name}><b>{d.name}.</b> <span className="muted">{d.text}</span></p>)}
        <Link className="btn btn-ghost" to="/book">See ticket options</Link>
      </div></Reveal>
    </div></section>

    <section className="section dark" id="visit"><div className="container">
      <Reveal className="section-head"><div className="eyebrow" style={{ color: 'var(--brass-2)' }}>Visitor information</div><h2>Plan your visit</h2></Reveal>
      <Reveal className="grid grid-4">{VISIT.map((v) => <div className="info-item" key={v.h}><h3>{v.h}</h3><p style={{ opacity: .85, margin: 0 }}>{v.t}</p></div>)}</Reveal>
    </div></section>

    <section className="section"><div className="container center"><Reveal>
      <div className="eyebrow">Contact and support</div><h2>Questions about your visit?</h2>
      <p className="muted">Write to <a href={`mailto:${CONTACT.email}`}><b>{CONTACT.email}</b></a> or call {CONTACT.phone}.</p>
    </Reveal></div></section>
  </>);
}
