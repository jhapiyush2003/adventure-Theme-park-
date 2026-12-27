import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, inr } from '../api.js';
import { MobileHeader } from '../components/Layout.jsx';
import { ErrorBox, PageLoad, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';

const LABEL = { PLACED: 'Placed', PREPARING: 'Preparing', READY: 'Ready to collect', COLLECTED: 'Collected', CANCELLED: 'Cancelled' };
const CLS = { PLACED: 'badge-warn', PREPARING: 'badge-warn', READY: 'badge-ok', COLLECTED: 'badge-ok', CANCELLED: 'badge-err' };
export const FoodBadge = ({ status }) => <span className={`badge ${CLS[status] || ''}`}>{LABEL[status] || status}</span>;
const when = (s) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Re-fetch every 15 s while the tab is visible so statuses stay current. */
function useLive(fn, deps) {
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setTick((x) => x + 1); }, 15000); return () => clearInterval(t); }, []);
  return useFetch(fn, [...deps, tick]);
}

function OrderCard({ o, actions }) {
  return (<article className="card fd-order">
    <div className="fd-order-head"><b>{o.reference}</b><FoodBadge status={o.status} /></div>
    <p className="muted" style={{ margin: '4px 0 10px' }}>{o.outlet_name} · {when(o.created_at)}{o.customer_name ? ` · ${o.customer_name}` : ''} · pickup: {o.pickup_name}</p>
    <ul className="fd-order-items">{o.items.map((i) => <li key={i.name}><span>{i.quantity} × {i.name}</span><span>{inr(i.unit_price_inr * i.quantity)}</span></li>)}</ul>
    {o.note && <p className="muted">Note: {o.note}</p>}
    <div className="fd-order-foot"><b>{inr(o.total_inr)}</b><span className="muted"> · pay at the counter</span>{actions}</div>
  </article>);
}

export function MyFoodOrders() {
  useDocTitle('My food orders'); const mobile = useIsMobile();
  const [n, setN] = useState(0); const [err, setErr] = useState(null);
  const { data, error, loading } = useLive(() => api('/food/orders'), [n]);
  async function cancel(ref) { setErr(null); try { await api(`/food/orders/${ref}/cancel`, { method: 'POST' }); setN((x) => x + 1); } catch (x) { setErr(x); } }
  const list = data?.orders || [];
  const content = (<><ErrorBox error={error || err} />{loading && !data ? <PageLoad /> : list.length === 0 && !error ? <div className="card center"><p>You have not ordered any food yet.</p><Link className="btn btn-primary" to="/dining">Browse the menu</Link></div>
    : <div className="fd-orders">{list.map((o) => <OrderCard key={o.reference} o={o} actions={o.status === 'PLACED' ? <button className="btn btn-ghost btn-sm" onClick={() => cancel(o.reference)}>Cancel order</button> : null} />)}</div>}</>);
  return mobile ? (<><MobileHeader title="My food orders" back="/account" /><div className="m-pad">{content}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Account</div><h1>My food orders</h1></div></div><div className="container page-body" style={{ maxWidth: 1280 }}>{content}</div></>);
}

const NEXT_ACTION = { PLACED: [['PREPARING', 'Start preparing']], PREPARING: [['READY', 'Mark ready']], READY: [['COLLECTED', 'Mark collected']] };

export function FoodDesk() {
  useDocTitle('Food orders');
  const [n, setN] = useState(0); const [err, setErr] = useState(null); const [show, setShow] = useState('');
  const { data, error, loading } = useLive(() => api(`/food/staff/orders${show ? `?status=${show}` : ''}`), [n, show]);
  async function move(ref, status) { setErr(null); try { await api(`/food/staff/orders/${ref}`, { method: 'PATCH', body: { status } }); setN((x) => x + 1); } catch (x) { setErr(x); } }
  const list = data?.orders || [];
  return (<><h1>Food orders</h1><p className="muted">Open orders, oldest first. Customers pay at the counter on collection.</p>
    <div className="fd-cats" style={{ margin: '12px 0' }}>{[['', 'Open'], ['COLLECTED', 'Collected'], ['CANCELLED', 'Cancelled']].map(([v, l]) => <button key={v} className={show === v ? 'on' : ''} onClick={() => setShow(v)}>{l}</button>)}</div>
    <ErrorBox error={error || err} />
    {loading && !data ? <PageLoad /> : list.length === 0 ? <div className="card center"><p>No orders here.</p></div> :
      <div className="fd-orders">{list.map((o) => <OrderCard key={o.reference} o={o} actions={<span className="fd-acts">
        {(NEXT_ACTION[o.status] || []).map(([s, l]) => <button key={s} className="btn btn-dark btn-sm" onClick={() => move(o.reference, s)}>{l}</button>)}
        {['PLACED', 'PREPARING'].includes(o.status) && <button className="btn btn-ghost btn-sm" onClick={() => move(o.reference, 'CANCELLED')}>Cancel</button>}</span>} />)}</div>}</>);
}

export function AdminFood() {
  useDocTitle('Food menu');
  const { data, error, loading } = useFetch(() => api('/food/menu', { auth: false }), []);
  const [items, setItems] = useState(null); const [err, setErr] = useState(null);
  useEffect(() => { if (data) setItems(data.items); }, [data]);
  const patch = useCallback(async (id, body) => {
    setErr(null);
    try { const r = await api(`/food/admin/items/${id}`, { method: 'PATCH', body }); setItems((l) => l.map((i) => (i.id === id ? { ...i, ...r.item } : i))); } catch (x) { setErr(x); }
  }, []);
  if (loading && !data) return <PageLoad />;
  return (<><h1>Food menu</h1><p className="muted">Mark dishes sold out or change prices. Prices are in rupees and apply to new orders only.</p><ErrorBox error={error || err} />
    {data?.outlets.map((o) => (<section key={o.slug} style={{ marginBottom: 24 }}><h3>{o.name}</h3>
      <div className="table-wrap"><table><thead><tr><th>Dish</th><th>Price (₹)</th><th>Available</th></tr></thead><tbody>
        {(items || []).filter((i) => i.outlet_slug === o.slug).map((i) => (<tr key={i.id}><td data-label="Dish">{i.name}</td>
          <td data-label="Price"><input type="number" min="0" max="100000" defaultValue={i.price_inr} aria-label={`Price of ${i.name}`} style={{ width: 90 }}
            onBlur={(e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 0 && v !== i.price_inr) patch(i.id, { price_inr: v }); }} /></td>
          <td data-label="Available"><label><input type="checkbox" checked={i.is_available} onChange={(e) => patch(i.id, { is_available: e.target.checked })} /> {i.is_available ? 'On sale' : 'Sold out'}</label></td></tr>))}
      </tbody></table></div></section>))}</>);
}
