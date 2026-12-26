import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Parallax, RiseText } from '../components/motion.jsx';
import { Reveal, useDocTitle, useFetch } from '../components/ui.jsx';
import { CONTACT, EVENTS, HOURS, VISIT, ZONES } from '../content.js';
import Gallery from '../components/Gallery.jsx';
import { AboutScene, DiningScene, FilmReel, FiveWorlds, Ribbon, SignatureScene, TicketScene } from './HomeScenes.jsx';

export default function Home() {
  useDocTitle('');
  const { data } = useFetch(() => api('/attractions?featured=true', { auth: false }), []);
  const featured = data?.attractions || [];
  const horror = ZONES.find((z) => z.slug === 'mystery-horror');

  return (<>
    {/* 1. Cinematic hero */}
    <section className="hero cine">
      <Img name="hero" eager alt="" className="hero-img" />
      <div className="container"><div className="hero-inner">
        <div className="eyebrow gold">{HOURS.short}</div>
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

    <FiveWorlds />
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
      <Reveal className="section-head vis-head"><div className="sc-chapter dark"><span className="num" aria-hidden="true">06</span><span className="lbl">Visitor information</span></div><h2 className="sc-h">Plan your <em>visit</em></h2></Reveal>
      <Reveal className="grid grid-4">{VISIT.map((v) => <div className="info-item" key={v.h}><h3>{v.h}</h3><p>{v.t}</p></div>)}</Reveal>
    </div></section>

    {/* 12. Location and contact */}
    <section className="section contact" id="location"><div className="container">
      <Reveal className="contact-grid">
        <div><div className="sc-chapter"><span className="num" aria-hidden="true">07</span><span className="lbl">Location and contact</span></div><h2 className="sc-h">Questions about <em>your visit?</em></h2>
          <p className="muted">{CONTACT.address}</p>
          <p>Write to <a href={`mailto:${CONTACT.email}`}><b>{CONTACT.email}</b></a><br />or call <a href={`tel:${CONTACT.phone.replace(/\s/g, '')}`}><b>{CONTACT.phone}</b></a></p></div>
        <div className="contact-cta"><h3>Ready when you are</h3><p className="muted">Secure your date and skip the guesswork.</p><Link className="btn btn-primary btn-block" to="/book">Book your adventure</Link></div>
      </Reveal>
    </div></section>
  </>);
}
