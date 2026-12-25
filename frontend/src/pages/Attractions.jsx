import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { RIDE } from '../roles.js';
import { ErrorBox, PageLoad, Thrill, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';

export function AttractionCard({ a }) {
  return (
    <Link className="attr-card" to={`/attractions/${a.slug}`}>
      <Img name={a.image} alt={a.name} />
      <div className="body">
        <span className="badge" style={{ alignSelf: 'flex-start' }}>{a.category_name}</span>
        {a.ride_status !== 'OPEN' && <span className={`badge ${RIDE[a.ride_status][1]}`} style={{ alignSelf: 'flex-start' }}>{RIDE[a.ride_status][0]}</span>}
        <h3>{a.name}</h3><p className="muted" style={{ margin: 0 }}>{a.short_description}</p>
        <div className="meta"><Thrill level={a.thrill_level} /><span>{a.duration_minutes} min</span><span>{a.min_height_cm ? `${a.min_height_cm} cm min` : 'No height limit'}</span></div>
      </div>
    </Link>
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
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, error, loading } = useFetch(() => api(`/attractions?${qs}`, { auth: false }), [qs]);
  const list = data?.attractions || [];

  const filters = (<>
    <div className="chips" role="group" aria-label="Category">
      <button className={`chip ${!f.category ? 'on' : ''}`} onClick={() => set('category', '')}>All</button>
      {(cats.data?.categories || []).map((c) => <button key={c.slug} className={`chip ${f.category === c.slug ? 'on' : ''}`} aria-pressed={f.category === c.slug} onClick={() => set('category', c.slug)}>{c.name}</button>)}
    </div>
    <div className="filters">
      <div className="field"><label htmlFor="q">Search</label><input id="q" type="search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Search rides and zones" /></div>
      <div className="field"><label htmlFor="th">Thrill level</label><select id="th" value={f.thrill} onChange={(e) => set('thrill', e.target.value)}><option value="">Any</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} of 5</option>)}</select></div>
      <div className="field"><label htmlFor="mh">Rider height</label><select id="mh" value={f.max_height} onChange={(e) => set('max_height', e.target.value)}><option value="">Any</option><option value="100">Up to 100 cm</option><option value="120">Up to 120 cm</option><option value="140">Up to 140 cm</option></select></div>
      <div className="field"><label htmlFor="so">Sort</label><select id="so" value={f.sort} onChange={(e) => set('sort', e.target.value)}><option value="">Recommended</option><option value="name">Name</option><option value="thrill_desc">Most thrilling</option><option value="thrill_asc">Gentlest</option></select></div>
    </div>
  </>);

  const body = (<>
    <ErrorBox error={error} />
    {loading && !data ? <PageLoad /> : list.length === 0 && !error ? <p className="muted">No attractions match those filters. <button className="chip" onClick={() => setSp({}, { replace: true })}>Clear filters</button></p>
      : mobile ? <div className="m-list">{list.map((a) => <Link key={a.id} className="m-row" to={`/attractions/${a.slug}`}><Img name={a.image} alt="" /><div><h3>{a.name}</h3><div className="muted" style={{ fontSize: '.82rem' }}>{a.category_name}</div><div style={{ marginTop: 6 }}><Thrill level={a.thrill_level} /> <span className="muted" style={{ fontSize: '.8rem' }}>· {a.duration_minutes} min</span></div></div></Link>)}</div>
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
  const facts = [['Status now', <span key="s" className={`badge ${RIDE[a.ride_status][1]}`}>{RIDE[a.ride_status][0]}</span>], ['Category', a.category_name], ['Thrill level', <Thrill key="t" level={a.thrill_level} />], ['Duration', `${a.duration_minutes} minutes`], ['Height', a.min_height_cm ? `Minimum ${a.min_height_cm} cm` : 'No height restriction'], ['Age', a.age_recommendation]];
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
