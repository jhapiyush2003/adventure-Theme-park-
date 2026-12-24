import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { ErrorBox, PageLoad, RideBadge, Thrill, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';

export function AttractionCard({ a }) {
  return (
    <Link className="attr-card" to={`/attractions/${a.slug}`}>
      <Img name={a.image} alt={a.name} />
      <div className="body">
        <span className="badge" style={{ alignSelf: 'flex-start' }}>{a.category_name}</span>
        <h3>{a.name}</h3><p className="muted" style={{ margin: 0 }}>{a.short_description}</p>
        <div className="meta"><Thrill level={a.thrill_level} /><span>{a.duration_minutes} min</span><span>{a.min_height_cm ? `${a.min_height_cm} cm min` : 'No height limit'}</span>{a.operating_status && a.operating_status !== 'OPEN' && <RideBadge status={a.operating_status} />}</div>
      </div>
    </Link>
  );
}


/* Search box with a suggestion dropdown: pick a ride (opens it) or a zone (filters the list). */
function SearchBox({ value, onChange, onPickZone, zones, rides }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = value.trim().toLowerCase();
  const zoneHits = zones.filter((z) => !q || z.name.toLowerCase().includes(q)).map((z) => ({ type: 'zone', key: `z${z.slug}`, label: z.name, sub: 'Park zone', slug: z.slug }));
  const rideHits = rides.filter((a) => !q || a.name.toLowerCase().includes(q) || (a.category_name || '').toLowerCase().includes(q))
    .slice(0, 8).map((a) => ({ type: 'ride', key: `r${a.id}`, label: a.name, sub: a.category_name, slug: a.slug }));
  const items = [...zoneHits, ...rideHits];
  const choose = (it) => {
    setOpen(false); setActive(-1);
    if (it.type === 'ride') nav(`/attractions/${it.slug}`); else { onChange(''); onPickZone(it.slug); }
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(-1, i - 1)); }
    else if (e.key === 'Enter' && open && active >= 0 && items[active]) { e.preventDefault(); choose(items[active]); }
    else if (e.key === 'Escape') { setOpen(false); setActive(-1); }
  };
  return (
    <div className="field search-box" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label htmlFor="q">Search</label>
      <input id="q" type="search" role="combobox" aria-expanded={open && items.length > 0} aria-controls="q-list" aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `q-opt-${active}` : undefined} autoComplete="off"
        value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        placeholder="Search rides and zones" />
      {open && items.length > 0 && (
        <ul className="suggest" id="q-list" role="listbox" aria-label="Suggestions">
          {items.map((it, i) => (
            <li key={it.key} id={`q-opt-${i}`} role="option" aria-selected={i === active} className={i === active ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(it)}>
              <span>{it.label}</span><small>{it.type === 'zone' ? 'Zone' : it.sub}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Attractions() {
  useDocTitle('Attractions');
  const mobile = useIsMobile();
  const [sp, setSp] = useSearchParams();
  const f = { search: sp.get('search') || '', category: sp.get('category') || '', thrill: sp.get('thrill') || '', max_height: sp.get('max_height') || '', sort: sp.get('sort') || '' };
  const [searchText, setSearchText] = useState(f.search);
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  useEffect(() => { const t = setTimeout(() => f.search !== searchText && set('search', searchText.trim()), 300); return () => clearTimeout(t); }); // debounce
  const cats = useFetch(() => api('/categories', { auth: false }), []);
  const all = useFetch(() => api('/attractions', { auth: false }), []);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, error, loading } = useFetch(() => api(`/attractions?${qs}`, { auth: false }), [qs]);
  const list = data?.attractions || [];

  const filters = (<>
    <div className="chips" role="group" aria-label="Category">
      <button className={`chip ${!f.category ? 'on' : ''}`} onClick={() => set('category', '')}>All</button>
      {(cats.data?.categories || []).map((c) => <button key={c.slug} className={`chip ${f.category === c.slug ? 'on' : ''}`} aria-pressed={f.category === c.slug} onClick={() => set('category', c.slug)}>{c.name}</button>)}
    </div>
    <div className="filters">
      <SearchBox value={searchText} onChange={setSearchText} onPickZone={(slug) => set('category', slug)} zones={cats.data?.categories || []} rides={all.data?.attractions || []} />
      <div className="field"><label htmlFor="th">Thrill level</label><select id="th" value={f.thrill} onChange={(e) => set('thrill', e.target.value)}><option value="">Any</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} of 5</option>)}</select></div>
      <div className="field"><label htmlFor="mh">Rider height</label><select id="mh" value={f.max_height} onChange={(e) => set('max_height', e.target.value)}><option value="">Any</option><option value="100">Up to 100 cm</option><option value="120">Up to 120 cm</option><option value="140">Up to 140 cm</option></select></div>
      <div className="field"><label htmlFor="so">Sort</label><select id="so" value={f.sort} onChange={(e) => set('sort', e.target.value)}><option value="">Recommended</option><option value="name">Name</option><option value="thrill_desc">Most thrilling</option><option value="thrill_asc">Gentlest</option></select></div>
    </div>
  </>);

  const body = (<>
    <ErrorBox error={error} />
    {loading && !data ? <PageLoad /> : list.length === 0 && !error ? <p className="muted">No attractions match those filters. <button className="chip" onClick={() => setSp({}, { replace: true })}>Clear filters</button></p>
      : mobile ? <div className="m-list">{list.map((a) => <Link key={a.id} className="m-row" to={`/attractions/${a.slug}`}><Img name={a.image} alt="" /><div><h3>{a.name}</h3><div className="muted" style={{ fontSize: '.82rem' }}>{a.category_name}</div><div style={{ marginTop: 6 }}><Thrill level={a.thrill_level} /> <span className="muted" style={{ fontSize: '.8rem' }}>· {a.duration_minutes} min</span> {a.operating_status && a.operating_status !== 'OPEN' && <RideBadge status={a.operating_status} />}</div></div></Link>)}</div>
        : <div className="grid grid-3">{list.map((a) => <AttractionCard key={a.id} a={a} />)}</div>}
  </>);

  return mobile ? (<><MobileHeader title="Attractions" /><div className="m-pad">{filters}{body}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Explore</div><h1>Attractions</h1></div></div><div className="container page-body">{filters}{body}</div></>);
}

export function AttractionDetail() {
  const { slug } = useParams(); const mobile = useIsMobile();
  const { data, error, loading } = useFetch(() => api(`/attractions/${slug}`, { auth: false }), [slug]);
  const a = data?.attraction; useDocTitle(a?.name);
  if (loading) return <PageLoad />;
  if (error) return <div className="container page-body"><ErrorBox error={error} /><Link className="btn btn-ghost" to="/attractions">Back to attractions</Link></div>;
  const facts = [['Category', a.category_name], ['Thrill level', <Thrill key="t" level={a.thrill_level} />], ['Duration', `${a.duration_minutes} minutes`], ['Height', a.min_height_cm ? `Minimum ${a.min_height_cm} cm` : 'No height restriction'], ['Age', a.age_recommendation], ['Status', <span key="s"><RideBadge status={a.operating_status || 'OPEN'} />{a.status_note ? ` ${a.status_note}` : ''}</span>]];
  const content = (<>
    <div className="detail-grid">
      <div>
        <Img name={a.image} alt={a.name} eager className="" />
        <style>{`.detail-grid .img{aspect-ratio:16/10;border-radius:14px}`}</style>
        <h2 style={{ marginTop: 28 }}>About this attraction</h2><p>{a.description}</p>
        <h3>Accessibility</h3><p>{a.accessibility}</p><h3>Visitor guidelines</h3><p>{a.guidelines}</p>
      </div>
      <aside><div className="facts">{facts.map(([k, v]) => <div className="fact" key={k}><b>{k}</b>{v}</div>)}</div>
        <Link className="btn btn-primary btn-block" style={{ marginTop: 20 }} to="/book">Book tickets</Link></aside>
    </div>
    {data.related.length > 0 && <><h2 style={{ marginTop: 56 }}>Related attractions</h2><div className="grid grid-3">{data.related.map((r) => <AttractionCard key={r.id} a={r} />)}</div></>}
  </>);
  return mobile ? (<><MobileHeader title={a.name} back="/attractions" /><div className="m-pad">{content}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow"><Link to="/attractions">Attractions</Link> / {a.category_name}</div><h1>{a.name}</h1></div></div><div className="container page-body">{content}</div></>);
}
