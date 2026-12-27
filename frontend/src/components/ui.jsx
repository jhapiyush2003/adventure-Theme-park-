import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function useIsMobile(max = 768) {
  const q = `(max-width: ${max}px)`;
  const [m, setM] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(q).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(q); const h = () => setM(mq.matches);
    mq.addEventListener('change', h); h(); return () => mq.removeEventListener('change', h);
  }, [q]);
  return m;
}

export function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (!('IntersectionObserver' in window)) { el.classList.add('in'); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return ref;
}
export function Reveal({ as: T = 'div', className = '', children, ...p }) {
  const ref = useReveal(); return <T ref={ref} className={`reveal ${className}`} {...p}>{children}</T>;
}

const P = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  ride: 'M12 14a2 2 0 1 0 0-.01M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 6v4M12 14v4M6 12h4M14 12h4M8 20l4-6 4 6',
  ticket: 'M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 1 0-6V6H3zM14 6v12',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  back: 'M15 5l-7 7 7 7', check: 'M5 12l5 5 9-10', close: 'M6 6l12 12M18 6L6 18',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  upi: 'M4 17l4-10h3l-4 10zM12 17l4-10h4l-4 10z', card: 'M3 6h18v12H3zM3 10h18M7 15h4', park: 'M4 20V10l8-6 8 6v10M9 20v-6h6v6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  food: 'M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 7.5 0 1.5 1 2.5 3.5 2.5',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01',
};
export const Icon = ({ n, size = 24, stroke = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);

export const Thrill = ({ level }) => (
  <span className="thrill" role="img" aria-label={`Thrill level ${level} of 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= level ? 'on' : ''} />)}</span>
);
export const Spinner = () => <div className="spinner" role="status" aria-label="Loading" />;
export const PageLoad = () => <div className="page-load"><Spinner /></div>;
export const ErrorBox = ({ error }) => (error ? <div className="alert alert-err" role="alert">{error.message || String(error)}</div> : null);

const STATUS = {
  CONFIRMED: ['Confirmed', 'badge-ok'], PENDING: ['Pending', 'badge-warn'], CANCELLED: ['Cancelled', 'badge-bad'],
  CANCELLATION_REQUESTED: ['Cancellation requested', 'badge-info'],
};
export const StatusBadge = ({ status }) => { const [t, c] = STATUS[status] || [status, '']; return <span className={`badge ${c}`}>{t}</span>; };
const PAY = {
  PENDING: ['Payment pending', 'badge-warn'], SIMULATED_SUCCESS: ['Demo payment: success', 'badge-demo'],
  SIMULATED_FAILED: ['Demo payment: failed', 'badge-demo'], PAY_AT_PARK: ['Pay at park', 'badge-info'],
};
export const PayBadge = ({ status }) => { const [t, c] = PAY[status] || [status, '']; return <span className={`badge ${c}`}>{t}</span>; };

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return; const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  // Portal to <body>: inside the animated page container the sheet would sit under the fixed tab bar.
  return createPortal(<>
    <div className="sheet-back" onClick={onClose} />
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}><h3>{title}</h3>{children}</div>
  </>, document.body);
}

export function useDocTitle(t) { useEffect(() => { document.title = t ? `${t} | Adventure World` : 'Adventure World | Theme Park Tickets and Attractions'; }, [t]); }

export function useFetch(fn, deps = []) {
  const [s, set] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let live = true; set((p) => ({ ...p, loading: true, error: null }));
    fn().then((data) => live && set({ data, error: null, loading: false })).catch((error) => live && set({ data: null, error, loading: false }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}

export const RIDE_STATUS = {
  OPEN: ['Open', 'badge-ok'], DELAYED: ['Delayed', 'badge-warn'],
  CLOSED: ['Closed', 'badge-bad'], MAINTENANCE: ['Maintenance', 'badge-bad'],
};
export const RideBadge = ({ status }) => { const [t, c] = RIDE_STATUS[status] || [status, '']; return <span className={`badge ${c}`}>{t}</span>; };
