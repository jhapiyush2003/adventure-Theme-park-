import { useCallback, useEffect, useRef, useState } from 'react';
import Img from './Img.jsx';
import { GALLERY } from '../content.js';

const DELAY = 6500;
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Cinematic gallery: a letterboxed stage that cross-fades between photographs with a slow Ken Burns move,
   a progress line, captions that rise in, and a filmstrip. Autoplay pauses on hover/focus, when the tab or
   section is off screen, and never runs for reduced-motion users. */
export default function Gallery() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [still] = useState(reduced);
  const root = useRef(null); const strip = useRef(null); const sx = useRef(null);
  const n = GALLERY.length;
  const go = useCallback((k) => setI(((k % n) + n) % n), [n]);

  useEffect(() => {
    const el = root.current; if (!el || !('IntersectionObserver' in window)) { setInView(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (still || paused || !inView) return undefined;
    const t = setTimeout(() => go(i + 1), DELAY);
    return () => clearTimeout(t);
  }, [i, paused, inView, still, go]);

  useEffect(() => { // keep the active thumbnail visible inside the strip (without scrolling the page)
    const s = strip.current; const b = s?.children[i]; if (!s || !b) return;
    s.scrollTo({ left: b.offsetLeft - (s.clientWidth - b.clientWidth) / 2, behavior: reduced() ? 'auto' : 'smooth' });
  }, [i]);

  const onKey = (e) => { if (e.key === 'ArrowRight') { go(i + 1); e.preventDefault(); } else if (e.key === 'ArrowLeft') { go(i - 1); e.preventDefault(); } };
  const onDown = (e) => { sx.current = e.clientX; };
  const onUp = (e) => { if (sx.current == null) return; const d = e.clientX - sx.current; sx.current = null; if (Math.abs(d) > 45) go(i + (d < 0 ? 1 : -1)); };
  const g = GALLERY[i];

  return (
    <section className="cg" id="gallery" ref={root} aria-roledescription="carousel" aria-label="Photo gallery">
      <div className="cg-wrap">
        <header className="cg-head">
          <div><div className="eyebrow gold">Gallery</div><h2>Moments from the park</h2></div>
          <div className="cg-count" aria-hidden="true"><b>{String(i + 1).padStart(2, '0')}</b><span> / {String(n).padStart(2, '0')}</span></div>
        </header>

        <div className={`cg-stage ${paused ? 'is-paused' : ''} ${still ? 'is-still' : ''}`} tabIndex={0} onKeyDown={onKey}
          onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
          onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { sx.current = null; }} aria-label={`${g.title}. Use the left and right arrow keys to change photo.`}>
          {GALLERY.map((s, k) => (
            <figure key={s.img} className={`cg-slide ${k === i ? 'on' : ''} ${k % 2 ? 'alt' : ''}`} aria-hidden={k !== i}>
              <Img name={s.img} alt={k === i ? s.alt : ''} eager={k === 0} />
            </figure>
          ))}
          <span className="cg-bar top" aria-hidden="true" /><span className="cg-bar bot" aria-hidden="true" />
          <span className="cg-sheen" key={`sh${i}`} aria-hidden="true" />
          <div className="cg-cap" key={`c${i}`} aria-live="polite">
            <span className="cg-zone">{g.zone}</span>
            <strong className="cg-title">{g.title}</strong>
          </div>
          <div className="cg-nav">
            <button type="button" onClick={() => go(i - 1)} aria-label="Previous photo"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
            <button type="button" onClick={() => go(i + 1)} aria-label="Next photo"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg></button>
          </div>
          {!still && <span className="cg-progress" key={`p${i}`} style={{ animationDuration: `${DELAY}ms` }} aria-hidden="true" />}
        </div>

        <div className="cg-strip" ref={strip} role="group" aria-label="Choose a photo">
          {GALLERY.map((s, k) => (
            <button key={s.img} type="button" className={`cg-thumb ${k === i ? 'on' : ''}`} onClick={() => go(k)} aria-label={`Show ${s.title}`} aria-current={k === i}>
              <Img name={s.img} alt="" /><span>{String(k + 1).padStart(2, '0')}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
