import { useState } from 'react';

/* Zone palettes for the illustrated fallback. Real photographs placed at
   /public/images/<key>.webp (and optional <key>-800.webp) always take precedence. */
const ZONES = {
  water:   { sky: ['#0e4a6e', '#2a8fb0'], land: '#0a3550', accent: '#7fd3e6' },
  adventure: { sky: ['#1d4a3a', '#6aa07a'], land: '#12301f', accent: '#d9c46a' },
  extreme: { sky: ['#2a1238', '#c2503a'], land: '#150a1c', accent: '#f2b05e' },
  family:  { sky: ['#17406b', '#e3a35a'], land: '#0e2742', accent: '#f6e2a8' },
  horror:  { sky: ['#0b0d18', '#3a2a4d'], land: '#050610', accent: '#8d79b8' },
  hero:    { sky: ['#0b1d33', '#d27a3c'], land: '#07111f', accent: '#f4d28b' },
  dining:  { sky: ['#3a1f12', '#c98b4a'], land: '#1d0f08', accent: '#f4d9a8' },
  night:   { sky: ['#070a1c', '#4a2a6a'], land: '#04040e', accent: '#ffd27a' },
  events:  { sky: ['#1a1738', '#7a4fa0'], land: '#0c0a1e', accent: '#f0c0e8' },
  info:    { sky: ['#12324a', '#4f8aa8'], land: '#0a1e2e', accent: '#cfe6f0' },
};
const zoneOf = (key = '') => {
  const k = key.split('-')[0];
  return ({ 'water': 'water', adventure: 'adventure', extreme: 'extreme', family: 'family', horror: 'horror', dining: 'dining', night: 'night', events: 'events', info: 'info' })[k] || 'hero';
};

function Scene({ zone, seed }) {
  const z = ZONES[zone]; const id = `g${zone}${seed}`;
  const shift = (seed % 5) * 40;
  let motif;
  if (zone === 'water') motif = [0, 1, 2].map((i) => <path key={i} d={`M-50 ${290 + i * 38} q 75 -${30 + i * 6} 150 0 t 150 0 t 150 0 t 150 0 t 150 0 t 150 0 t 150 0`} stroke={z.accent} strokeOpacity={0.55 - i * 0.12} strokeWidth="3" fill="none" />);
  else if (zone === 'extreme') motif = <path d={`M0 340 C 120 ${120 + shift / 4}, 220 ${380}, 330 190 S 520 ${60 + shift / 3}, 640 300 S 760 330 820 150`} stroke={z.accent} strokeWidth="5" fill="none" />;
  else if (zone === 'adventure') motif = [0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${60 + i * 130} 400 l 55 -${150 + ((i * 37 + shift) % 80)} l 55 ${150 + ((i * 37 + shift) % 80)} z`} fill={z.accent} fillOpacity="0.16" />);
  else if (zone === 'horror') motif = <circle cx={560 - shift} cy="130" r="54" fill={z.accent} fillOpacity="0.55" />;
  else motif = <circle cx={600 - shift} cy="150" r="70" fill={z.accent} fillOpacity="0.35" />;
  return (
    <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="img-scene">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={z.sky[0]} /><stop offset="1" stopColor={z.sky[1]} /></linearGradient></defs>
      <rect width="800" height="450" fill={`url(#${id})`} />
      {motif}
      <path d="M0 400 L0 450 L800 450 L800 380 C 600 340 420 420 200 370 C 120 350 60 380 0 400Z" fill={z.land} />
    </svg>
  );
}

export default function Img({ name = 'hero', alt = '', className = '', eager = false }) {
  const [failed, setFailed] = useState(false);
  // Phones get the portrait <key>-800.webp when it exists; a missing file falls back to the main image.
  const [small, setSmall] = useState(true);
  const zone = zoneOf(name);
  const seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <div className={`img ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
      {failed
        ? <Scene zone={zone} seed={seed} />
        : (
          <picture>
            {small && <source media="(max-width: 768px)" srcSet={`/images/${name}-800.webp`} type="image/webp" />}
            <img
              src={`/images/${name}.webp`}
              alt="" loading={eager ? 'eager' : 'lazy'} decoding="async"
              fetchpriority={eager ? 'high' : 'auto'} onError={() => (small ? setSmall(false) : setFailed(true))}
            />
          </picture>
        )}
    </div>
  );
}
