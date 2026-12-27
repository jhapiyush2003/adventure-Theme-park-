import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, inr } from '../api.js';
import { useAuth } from '../auth.jsx';
import Img from '../components/Img.jsx';
import { MobileHeader } from '../components/Layout.jsx';
import { ErrorBox, Icon, PageLoad, Sheet, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';

const CART_KEY = 'aw_cart';
const loadCart = () => { try { return JSON.parse(sessionStorage.getItem(CART_KEY)) || { outlet: null, lines: {} }; } catch { return { outlet: null, lines: {} }; } };
const saveCart = (c) => { try { sessionStorage.setItem(CART_KEY, JSON.stringify(c)); } catch { /* private mode */ } };

const VegMark = ({ veg }) => <span className={`fd-veg ${veg ? 'v' : 'n'}`} role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'} />;

function Stepper({ qty, onChange, name }) {
  return (<div className="fd-step" role="group" aria-label={`Quantity of ${name}`}>
    <button type="button" onClick={() => onChange(qty - 1)} aria-label={`Remove one ${name}`}>−</button>
    <output aria-live="polite">{qty}</output>
    <button type="button" onClick={() => onChange(qty + 1)} aria-label={`Add one ${name}`} disabled={qty >= 20}>+</button>
  </div>);
}

export default function Dining() {
  useDocTitle('Food and dining');
  const mobile = useIsMobile(); const { user } = useAuth(); const loc = useLocation();
  const { data, error, loading } = useFetch(() => api('/food/menu', { auth: false }), []);
  const [outlet, setOutlet] = useState(null); const [cat, setCat] = useState('all'); const [veg, setVeg] = useState(false); const [q, setQ] = useState('');
  const [cart, setCart] = useState(loadCart); const [open, setOpen] = useState(false); const [swap, setSwap] = useState(null);
  const [pickup, setPickup] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null); const [done, setDone] = useState(null);

  useEffect(() => saveCart(cart), [cart]);
  useEffect(() => { if (user && !pickup) setPickup(user.name); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data && !outlet) setOutlet(cart.outlet || data.outlets[0]?.slug); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => new Map((data?.items || []).map((i) => [i.id, i])), [data]);
  const current = data?.outlets.find((o) => o.slug === outlet);
  const items = useMemo(() => (data?.items || []).filter((i) => i.outlet_slug === outlet), [data, outlet]);
  const cats = useMemo(() => (data?.categories || []).filter((c) => items.some((i) => i.category_slug === c.slug)), [data, items]);
  const shown = items.filter((i) => (cat === 'all' || i.category_slug === cat) && (!veg || i.is_veg)
    && (!q.trim() || `${i.name} ${i.description}`.toLowerCase().includes(q.trim().toLowerCase())));
  useEffect(() => { if (cat !== 'all' && !cats.some((c) => c.slug === cat)) setCat('all'); }, [cats, cat]);

  const lines = Object.entries(cart.lines).map(([id, qty]) => ({ item: byId.get(Number(id)), qty })).filter((l) => l.item);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.item.price_inr, 0);
  const cartOutlet = data?.outlets.find((o) => o.slug === cart.outlet);

  function setQty(item, qty) {
    if (qty > 0 && cart.outlet && cart.outlet !== item.outlet_slug && count > 0) { setSwap({ item, qty }); return; }
    setCart((c) => {
      const next = { ...c.lines }; if (qty <= 0) delete next[item.id]; else next[item.id] = Math.min(qty, 20);
      return { outlet: Object.keys(next).length ? item.outlet_slug : null, lines: next };
    });
  }
  const startNew = () => { setCart({ outlet: swap.item.outlet_slug, lines: { [swap.item.id]: swap.qty } }); setSwap(null); };

  async function place(e) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const key = (cart.key ||= (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`));
      const r = await api('/food/orders', { method: 'POST', body: {
        outlet_slug: cart.outlet, pickup_name: pickup.trim(), note: note.trim(), client_key: key,
        items: lines.map((l) => ({ item_id: l.item.id, quantity: l.qty })),
      } });
      setDone(r.order); setCart({ outlet: null, lines: {} }); setNote('');
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  const closeSheet = () => { setOpen(false); setDone(null); setErr(null); };

  if (loading && !data) return <PageLoad />;
  const hero = (<section className="fd-hero">
    <div className="fd-hero-img"><Img name="dining-1" eager alt="" /></div>
    <div className="fd-hero-in"><div className="eyebrow gold">Food and dining</div><h1>Eat well between rides</h1>
      <p>Order ahead from three restaurants in the park and collect when it is ready. {data?.payment}</p></div>
  </section>);

  const body = (<>
    <ErrorBox error={error} />
    {data && <>
      <div className="fd-bar"><div className="fd-wrap">
        <div className="fd-outlets" role="tablist" aria-label="Restaurants">
          {data.outlets.map((o) => <button key={o.slug} role="tab" aria-selected={outlet === o.slug} className={outlet === o.slug ? 'on' : ''} onClick={() => setOutlet(o.slug)}>{o.name}</button>)}
        </div>
        <div className="fd-tools">
          <div className="fd-cats" role="group" aria-label="Cuisine">
            <button className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>All</button>
            {cats.map((c) => <button key={c.slug} className={cat === c.slug ? 'on' : ''} onClick={() => setCat(c.slug)}>{c.name}</button>)}
          </div>
          <label className="fd-veg-toggle"><input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} /> Veg only</label>
          <input className="fd-search" type="search" placeholder="Search the menu" aria-label="Search the menu" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div></div>
      <div className="fd-wrap fd-main">
        {current && <div className="fd-banner"><Img name={current.image} alt="" /><div><h2>{current.name}</h2><p>{current.description}</p></div></div>}
        {swap && <div className="alert fd-swap" role="alert">Your cart has items from {cartOutlet?.name}. One order can only be from one restaurant.
          <div><button className="btn btn-primary btn-sm" onClick={startNew}>Start a new cart here</button> <button className="btn btn-ghost btn-sm" onClick={() => setSwap(null)}>Keep my cart</button></div></div>}
        <div className="fd-grid">
          {shown.map((i) => { const qty = cart.lines[i.id] || 0; return (
            <article key={i.id} className={`fd-card ${i.is_available ? '' : 'off'}`}>
              <div className="fd-card-top"><VegMark veg={i.is_veg} /><h3>{i.name}</h3></div>
              <p>{i.description}</p>
              <div className="fd-card-foot"><b>{inr(i.price_inr)}</b>
                {!i.is_available ? <span className="muted">Sold out</span> : qty ? <Stepper qty={qty} name={i.name} onChange={(n) => setQty(i, n)} />
                  : <button className="btn btn-dark btn-sm" onClick={() => setQty(i, 1)} aria-label={`Add ${i.name} to cart`}>Add</button>}</div>
            </article>); })}
        </div>
        {shown.length === 0 && <div className="card center"><p>No dishes match these filters.</p></div>}
        <p className="muted fd-note">Menu items and prices are sample content for this demonstration project. No online payment is taken: you pay at the counter when you collect.</p>
      </div>
    </>}
    {(count > 0 || done) && !open && <div className="fd-cartbar"><button onClick={() => setOpen(true)}><Icon n="cart" /><span>{count} item{count === 1 ? '' : 's'}</span><b>View cart · {inr(total)}</b></button></div>}
    <Sheet open={open} onClose={closeSheet} title={done ? 'Order placed' : 'Your order'}>
      {done ? (<div className="fd-done">
        <div className="alert alert-ok">Your order is in. Show this reference at {done.outlet_name} and pay at the counter.</div>
        <p className="fd-ref">{done.reference}</p>
        <p className="muted">Total {inr(done.total_inr)} · pickup name {done.pickup_name}</p>
        <Link className="btn btn-primary" to="/account/food" onClick={closeSheet}>Track my order</Link> <button className="btn btn-ghost" onClick={closeSheet}>Order more</button>
      </div>) : count === 0 ? <p className="muted">Your cart is empty.</p> : (<form onSubmit={place} className="fd-sheet">
        <p className="muted" style={{ margin: 0 }}>From <b>{cartOutlet?.name}</b></p>
        <ul className="fd-lines">{lines.map(({ item, qty }) => <li key={item.id}><span><VegMark veg={item.is_veg} /> {item.name}<small>{inr(item.price_inr)} each</small></span>
          <Stepper qty={qty} name={item.name} onChange={(n) => setQty(item, n)} /><b>{inr(item.price_inr * qty)}</b></li>)}</ul>
        <div className="fd-total"><span>Total, pay at the counter</span><b>{inr(total)}</b></div>
        {!user ? <div className="alert">Please sign in to place your order.<div style={{ marginTop: 10 }}><Link className="btn btn-primary" to="/login" state={{ next: loc.pathname }}>Sign in to continue</Link></div></div> : (<>
          <div className="field"><label htmlFor="fdn">Name for pickup</label><input id="fdn" value={pickup} onChange={(e) => setPickup(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" /></div>
          <div className="field"><label htmlFor="fdt">Note for the kitchen (optional)</label><textarea id="fdt" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <ErrorBox error={err} />
          <button className="btn btn-primary btn-block" disabled={busy || pickup.trim().length < 2}>{busy ? 'Placing order…' : `Place order · ${inr(total)}`}</button></>)}
      </form>)}
    </Sheet>
  </>);
  return mobile ? (<><MobileHeader title="Food and dining" />{hero}{body}</>) : (<>{hero}{body}</>);
}
