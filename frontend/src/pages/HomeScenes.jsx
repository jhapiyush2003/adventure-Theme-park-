import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Parallax } from '../components/motion.jsx';
import { Reveal, Thrill, useFetch } from '../components/ui.jsx';
import { DINING, VISIT, ZONES } from '../content.js';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

/* Lists up to four real attractions from a category; renders nothing if the API has none. */
export function ZoneList({ slug }) {
  const { data } = useFetch(() => api(`/attractions?category=${slug}`, { auth: false }), [slug]);
  const list = data?.attractions?.slice(0, 4) || [];
  if (!list.length) return null;
  return (
    <ul className="zone-list">
      {list.map((a) => <li key={a.id}><Link to={`/attractions/${a.slug}`}>{a.name}</Link><Thrill level={a.thrill_level} /></li>)}
    </ul>
  );
}

/* Chapter marker: big outlined numeral + label, used to give the page a film-like rhythm. */
function Chapter({ n, label, dark }) {
  return <div className={`sc-chapter ${dark ? 'dark' : ''}`}><span className="num" aria-hidden="true">{n}</span><span className="lbl">{label}</span></div>;
}

/* Slow marquee of the five zones, a divider between scenes. Decorative only. */
export function Ribbon() {
  const row = [...ZONES, ...ZONES, ...ZONES];
  return (
    <div className="sc-ribbon" aria-hidden="true"><div className="track">
      {[0, 1].map((k) => <div className="set" key={k}>{row.map((z, i) => <span key={`${k}${i}`}>{z.name}<i /></span>)}</div>)}
    </div></div>
  );
}

/* Two rows of photographs drifting in opposite directions: a film-reel band. Decorative, pauses on hover. */
const REEL_A = ['extreme-1', 'water-world-2', 'adventure-2', 'night-1', 'family-2', 'horror-1', 'events-1'];
const REEL_B = ['water-world-3', 'extreme-2', 'dining-1', 'adventure-1', 'horror-2', 'family-1', 'aerial-1'];
export function FilmReel() {
  const row = (keys, rev) => (
    <div className={`reel-row ${rev ? 'rev' : ''}`}>
      {[0, 1].map((k) => <div className="set" key={k}>{keys.map((n) => <figure key={`${k}${n}`}><Img name={n} alt="" /></figure>)}</div>)}
    </div>
  );
  return <section className="sc-reel" aria-hidden="true">{row(REEL_A, false)}{row(REEL_B, true)}</section>;
}

export function AboutScene() {
  const facts = [
    { b: String(ZONES.length), t: 'Themed zones, from wave pools to haunted halls' },
    { b: '10 am – 8 pm', t: 'Monday to Friday. Saturday and Sunday: 9 am to 9 pm.' },
    { b: VISIT[1] ? 'Free parking' : 'Easy access', t: 'On site, with a shuttle from the main city station' },
  ];
  return (
    <section className="sc sc-about" id="about"><div className="sc-wrap">
      <div className="sc-about-grid">
        <Reveal className="sc-about-copy">
          <Chapter n="01" label="The park" />
          <h2 className="sc-h">Five worlds.<br /><em>One unforgettable day.</em></h2>
          <p className="sc-lead">From wave pools and canopy ziplines to coasters and haunted halls, every zone of Adventure World is built around a different kind of thrill.</p>
          <p className="sc-body">Choose your date, pick your tickets and book online in minutes. Start with the big rides, cool off in Water World, and finish the evening with food and music.</p>
          <Link className="sc-link" to="/attractions">See every attraction <span aria-hidden="true">→</span></Link>
        </Reveal>
        <Reveal className="sc-about-media">
          <div className="main"><Parallax speed={0.07}><Img name="about-1" alt="A family walking through the park at golden hour" /></Parallax></div>
          <div className="inset"><Img name="aerial-1" alt="The park from above at sunset" /></div>
          <span className="frame" aria-hidden="true" />
        </Reveal>
      </div>
      <Reveal className="sc-facts">{facts.map((f) => <div key={f.b}><b>{f.b}</b><span>{f.t}</span></div>)}</Reveal>
    </div></section>
  );
}

/* Four tall photograph panels; the active one opens up while the others fold to slim strips. */
export function SignatureScene({ featured }) {
  const [on, setOn] = useState(0);
  const [hold, setHold] = useState(false);
  const list = featured.slice(0, 5);
  useEffect(() => {
    if (hold || list.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setTimeout(() => setOn((o) => (o + 1) % list.length), 4200);
    return () => clearTimeout(t);
  }, [on, hold, list.length]);
  if (!list.length) return null;
  return (
    <section className="sc sc-sig" id="signature"><div className="sc-wrap">
      <Reveal className="sc-sig-head">
        <div><Chapter n="02" label="Signature attractions" dark /><h2 className="sc-h">Start with <em>these</em></h2></div>
        <Link className="sc-link light" to="/attractions">All attractions <span aria-hidden="true">→</span></Link>
      </Reveal>
      <Reveal className="sig-panels" role="list" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
        {list.map((a, i) => (
          <div role="listitem" key={a.id} className={`sig-p ${i === on ? 'on' : ''}`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}>
            {i === on && !hold && <span className="sig-bar" key={`b${on}`} aria-hidden="true" />}
            <Link to={`/attractions/${a.slug}`} aria-label={`${a.name}, ${a.category_name}`}>
              <Img name={a.image} alt="" />
              <span className="shade" aria-hidden="true" />
              <span className="idx" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <span className="fold" aria-hidden="true">{a.name}</span>
              <span className="open">
                <span className="cat">{a.category_name}</span>
                <strong>{a.name}</strong>
                <span className="desc">{a.short_description}</span>
                <span className="meta"><Thrill level={a.thrill_level} /><span>{a.duration_minutes} min</span><span>{a.min_height_cm ? `${a.min_height_cm} cm min` : 'No height limit'}</span></span>
                <span className="go">Discover <i aria-hidden="true">→</i></span>
              </span>
            </Link>
          </div>
        ))}
      </Reveal>
    </div></section>
  );
}

/* The five worlds: one pinned, scroll-driven stage. Scrolling changes zone; the photograph, tint, title and
   ride list change with it. On tablets and below (or if pinning is not wanted) the zones simply stack. */
const WORLDS = [
  { slug: 'extreme-adventure', bg: 'extreme-2', inset: 'extreme-1', tint: '#d4573c', kicker: 'Thrill rides', text: 'Launches, drops and inversions for guests who measure a day by their heart rate.', alt: 'A roller coaster looping against a cloudy sky' },
  { slug: 'water-world', bg: 'water-world-1', inset: 'water-world-3', tint: '#1f93b8', kicker: 'Water adventure world', text: 'Ride the wave pool, race down the slides or drift around the park on a lazy river. Lifejackets are free for all guests.', alt: 'Guests riding waves in the wave pool' },
  { slug: 'family-entertainment', bg: 'family-1', inset: 'family-2', tint: '#e0a84e', kicker: 'For every age', text: 'A restored carousel, a narrow-gauge railway and gentle rides that suit everyone.', alt: 'A family laughing together on a ride' },
  { slug: 'adventure-park', bg: 'adventure-1', inset: 'adventure-2', tint: '#4f9f6e', kicker: 'Above the forest floor', text: 'Canopy trails and ziplines high above the forest floor, for the bolder.', alt: 'Rope bridges high in the forest canopy' },
  { slug: 'mystery-horror', bg: 'horror-1', inset: 'horror-2', tint: '#8a62c0', kicker: 'After dark', text: 'Dark rides and haunted halls for guests who like their thrills with the lights off.', alt: 'A haunted hall in the Mystery and Horror zone' },
];

export function FiveWorlds() {
  const root = useRef(null);
  const [i, setI] = useState(0);
  const [stack, setStack] = useState(false);
  const N = WORLDS.length;

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1000px)');
    const upd = () => setStack(mq.matches); upd();
    mq.addEventListener('change', upd); return () => mq.removeEventListener('change', upd);
  }, []);

  useEffect(() => {
    const el = root.current; if (!el || stack) return undefined;
    let raf = 0;
    const tick = () => {
      raf = 0;
      const r = el.getBoundingClientRect(); const span = r.height - window.innerHeight; if (span <= 0) return;
      const p = Math.min(0.9999, Math.max(0, -r.top / span));
      el.style.setProperty('--seg', ((p * N) % 1).toFixed(3));
      setI(Math.floor(p * N));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    on(); window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf); };
  }, [stack, N]);

  const jump = (k) => {
    if (stack) { document.getElementById(`fw-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const el = root.current; const top = el.getBoundingClientRect().top + window.scrollY; const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + ((k + 0.5) / N) * span, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <section className={`fw ${stack ? 'stack' : ''}`} id="zones" ref={root} aria-label="The five worlds" style={{ '--n': N }}>
      <div className="fw-stage">
        {WORLDS.map((w, k) => {
          const z = ZONES.find((x) => x.slug === w.slug);
          const live = stack || k === i;
          return (
            <article key={w.slug} id={`fw-${k}`} className={`fw-slide ${k === i ? 'on' : ''} ${k < i ? 'past' : ''}`} style={{ '--tint': w.tint }}
              aria-hidden={!live} {...(!live ? { inert: '' } : {})}>
              <div className="fw-bg"><Img name={w.bg} alt={k === i || stack ? w.alt : ''} eager={k === 0} /></div>
              <span className="fw-shade" aria-hidden="true" />
              <div className="fw-copy">
                <div className="fw-kicker"><span className="n">{String(k + 1).padStart(2, '0')}</span><span className="rule" /><span>{w.kicker}</span></div>
                <h2 className="fw-title"><span>{z.name}</span></h2>
                <p className="fw-text">{w.text}</p>
                <div className="fw-list"><ZoneList slug={z.slug} /></div>
                <Link className="btn btn-light fw-cta" to={`/attractions?category=${z.slug}`}>Explore {z.name}</Link>
              </div>
              <figure className="fw-inset"><Img name={w.inset} alt="" /><span className="frame" aria-hidden="true" /></figure>
            </article>
          );
        })}
        <div className="fw-head" aria-hidden="true"><span>Five worlds</span><b>{String(i + 1).padStart(2, '0')}<i> / {String(N).padStart(2, '0')}</i></b></div>
        <ol className="fw-index" aria-label="Choose a zone">
          {WORLDS.map((w, k) => (
            <li key={w.slug}><button type="button" className={k === i ? 'on' : ''} onClick={() => jump(k)} aria-current={k === i}>
              <span className="n">{String(k + 1).padStart(2, '0')}</span><span className="t">{ZONES.find((x) => x.slug === w.slug).name}</span>
            </button></li>
          ))}
        </ol>
        <div className="fw-cue" aria-hidden="true"><span>Scroll</span><i /></div>
      </div>
    </section>
  );
}

export function DiningScene() {
  return (
    <section className="sc sc-dine" id="dining">
      <Parallax speed={0.09} className="bg"><Img name="dining-1" alt="Guests dining outdoors under string lights at dusk" /></Parallax>
      <span className="shade" aria-hidden="true" />
      <div className="sc-wrap">
        <Reveal className="sc-dine-copy">
          <Chapter n="04" label="Food and dining" dark />
          <h2 className="sc-h">Eat well <em>between rides</em></h2>
          <ol className="sc-menu">{DINING.map((d, i) => (
            <li key={d.name}><span className="n">0{i + 1}</span><div><h3>{d.name}</h3><p>{d.text}</p></div></li>))}
          </ol>
          <p style={{ marginTop: 24 }}><Link className="btn btn-primary" to="/dining">Order ahead</Link></p>
        </Reveal>
      </div>
    </section>
  );
}

export function TicketScene() {
  const { data, error } = useFetch(() => api('/ticket-types', { auth: false }), []);
  const list = (data?.ticket_types || []).slice(0, 4);
  return (
    <section className="sc sc-tix" id="tickets"><div className="sc-wrap">
      <Reveal className="sc-tix-head">
        <Chapter n="05" label="Tickets" dark />
        <h2 className="sc-h">Pick a date. <em>Choose your tickets.</em></h2>
        <p className="sc-body">Prices come straight from the booking system. Pay at the park, or try the clearly labelled demo payment modes.</p>
      </Reveal>
      {(error || !list.length)
        ? <p className="sc-body center">Ticket prices are shown when you start booking.</p>
        : (
          <Reveal className="pass-grid">
            {list.map((t) => (
              <Link key={t.id} to="/book" className="pass">
                <span className="kind">{t.kind}</span>
                <h3>{t.name}</h3>
                <p>{t.description}</p>
                <span className="cut" aria-hidden="true" />
                <b className="price">{inr(t.price_inr)}<small> per ticket</small></b>
                <span className="cta">Select <i aria-hidden="true">→</i></span>
              </Link>
            ))}
          </Reveal>
        )}
      <div className="center sc-tix-cta"><Link className="btn btn-primary btn-lg" to="/book">Start booking</Link></div>
    </div></section>
  );
}
