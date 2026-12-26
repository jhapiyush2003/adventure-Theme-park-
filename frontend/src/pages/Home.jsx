import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Parallax, RiseText } from '../components/motion.jsx';
import { Reveal, useDocTitle, useFetch } from '../components/ui.jsx';
import { CONTACT, EVENTS, VISIT, ZONES } from '../content.js';
import Gallery from '../components/Gallery.jsx';
import { AboutScene, DiningScene, FilmReel, FamilyScene, Ribbon, SignatureScene, TicketScene, ZoneList } from './HomeScenes.jsx';

export default function Home() {
  useDocTitle('');
  const { data } = useFetch(() => api('/attractions?featured=true', { auth: false }), []);
  const featured = data?.attractions || [];
  const extreme = ZONES.find((z) => z.slug === 'extreme-adventure');
  const water = ZONES.find((z) => z.slug === 'water-world');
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

    <Ribbon />
    <AboutScene />
    <FilmReel />
    <SignatureScene featured={featured} />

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

    <FamilyScene />
    <DiningScene />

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

    {/* 9. Gallery: cinematic stage + filmstrip */}
    <Gallery />

    <TicketScene />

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
