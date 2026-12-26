import { useEffect, useRef } from 'react';

const reduced = () => typeof window !== 'undefined' && (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('lite'));

/* Parallax wrapper: moves its child slowly against the scroll. Disabled for reduced motion.
   Uses one rAF-throttled scroll listener per instance and only runs while on screen. */
export function Parallax({ children, speed = 0.12, className = '' }) {
  const wrap = useRef(null); const inner = useRef(null);
  useEffect(() => {
    const w = wrap.current; const i = inner.current; if (!w || !i || reduced()) return undefined;
    let raf = 0; let visible = true;
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '100px' }) : null;
    io?.observe(w);
    const tick = () => {
      raf = 0; if (!visible) return;
      const r = w.getBoundingClientRect(); const mid = r.top + r.height / 2 - window.innerHeight / 2;
      i.style.transform = `translate3d(0, ${(-mid * speed).toFixed(1)}px, 0) scale(1.18)`;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    on(); window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { io?.disconnect(); window.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf); };
  }, [speed]);
  return <div ref={wrap} className={`plx ${className}`}><div ref={inner} className="plx-in">{children}</div></div>;
}

/* Splits a headline into words that rise in one after another. Screen readers get the plain text. */
export function RiseText({ text, className = '', delay = 0 }) {
  return (
    <span className={`rise-text ${className}`} aria-label={text}>
      {text.split('\n').map((line, li) => (
        <span className="rise-line" key={li} aria-hidden="true">
          {line.split(' ').map((w, wi) => (
            <span className="rise-word" key={wi}><span style={{ animationDelay: `${delay + (li * 5 + wi) * 70}ms` }}>{w}&nbsp;</span></span>
          ))}
        </span>
      ))}
    </span>
  );
}
