import { useRef, useState } from 'react';
import { api, tokenStore } from '../api.js';
import { ErrorBox, PageLoad, useDocTitle, useFetch } from '../components/ui.jsx';

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,10);
const monthStart = () => `${today().slice(0,7)}-01`;
const INCOME = ['TICKETS','FOOD_AND_BEVERAGE','MERCHANDISE','EVENTS','PARKING','OTHER_INCOME','TAX_COLLECTED'];
const EXPENSE = ['COST_OF_GOODS','PAYROLL','ELECTRICITY','WATER','SECURITY','HOUSEKEEPING','OPERATIONS','MAINTENANCE','MARKETING','ADMINISTRATION','INSURANCE','OTHER_EXPENSE','DISCOUNT','REFUND','INTEREST','INCOME_TAX','TAX_REMITTED'];
const inrFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const money = (v) => inrFormat.format(Number(v || 0));
const showDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN');
const newKey = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
/** One key per intended save: a double click or retry cannot create a second record. */
function useSaveKey() { const key = useRef(newKey()); return { key, renew: () => { key.current = newKey(); } }; }
async function downloadCsv(qs, filename) {
  const base = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const res = await fetch(`${base}/api/admin/finance/export.csv?${qs}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || 'The export failed. Please try again.');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const human = (s='') => String(s).toLowerCase().replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase());
function usePeriod() {
  const [period,setPeriod] = useState({ from: monthStart(), to: today() });
  const qs = new URLSearchParams(period).toString();
  return { period, setPeriod, qs };
}
function Period({ period, setPeriod }) {
  return <div className="finance-period"><label>From <input type="date" value={period.from} onChange={e=>setPeriod(p=>({...p,from:e.target.value}))}/></label><label>To <input type="date" value={period.to} onChange={e=>setPeriod(p=>({...p,to:e.target.value}))}/></label></div>;
}
function Kpi({ label, value, note, tone='' }) { return <article className={`finance-kpi ${tone}`}><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</article>; }
function FinanceHeading({ eyebrow='BUSINESS INTELLIGENCE', title, subtitle, period, setPeriod, action }) {
  return <header className="finance-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div><div className="finance-heading-actions">{period && <Period period={period} setPeriod={setPeriod} />}{action}</div></header>;
}
function Breakdown({ title, rows }) {
  const max = Math.max(1,...(rows||[]).map(r=>Number(r.amount_inr)));
  return <section className="finance-panel"><h3>{title}</h3>{!rows?.length ? <p className="muted">No posted records in this period yet.</p> : rows.map((r,i)=><div className="finance-break-row" key={`${r.direction}-${r.category}`}><div><span>{human(r.category)}</span><b>{money(r.amount_inr)}</b></div><div className="finance-track"><i style={{width:`${Math.max(2,Number(r.amount_inr)/max*100)}%`,animationDelay:`${i*60}ms`}}/></div></div>)}</section>;
}
function Breakdowns({ rows=[] }) {
  return <div className="finance-grid-two"><Breakdown title="Revenue by category" rows={rows.filter(r=>r.direction==='INCOME')}/><Breakdown title="Costs, refunds and discounts" rows={rows.filter(r=>r.direction==='EXPENSE')}/></div>;
}
function MonthlyChart({ rows }) {
  const max = Math.max(1,...(rows||[]).flatMap(r=>[Number(r.net_revenue_inr),Number(r.total_costs_inr)]));
  const height = (v) => `${v > 0 ? Math.max(2, v / max * 100) : 0}%`;
  return <section className="finance-panel"><div className="finance-panel-title"><h3>Net revenue vs costs</h3><div className="finance-legend"><span><i className="income-dot"/> Net revenue</span><span><i className="expense-dot"/> Costs</span></div></div>
    {!rows?.length ? <p className="muted">Monthly chart will appear when transactions are recorded.</p> : <div className="finance-chart">{rows.map(r=><div className="finance-month" key={r.month}><div className="finance-bars"><i className="bar-income" style={{height:height(r.net_revenue_inr),minHeight:0}} title={`Net revenue ${money(r.net_revenue_inr)}`}/><i className="bar-expense" style={{height:height(r.total_costs_inr),minHeight:0}} title={`Costs ${money(r.total_costs_inr)}`}/></div><small>{new Date(`${r.month}-01T00:00:00`).toLocaleDateString('en-IN',{month:'short',year:'numeric'})}</small></div>)}</div>}
  </section>;
}
function useSummaryData({ qs }) { return useFetch(()=>api(`/admin/finance/summary?${qs}`),[qs]); }

export function FinanceOverview() {
  useDocTitle('Financial overview'); const {period,setPeriod,qs}=usePeriod(); const {data,error,loading}=useSummaryData({qs});
  const t=data?.totals; const margin=t?.profit_margin_percent;
  // The header stays mounted so a bad or half-typed date can always be corrected.
  return <><FinanceHeading title="Executive overview" subtitle="A clear view of Adventure World's recorded financial performance." period={period} setPeriod={setPeriod}/><ErrorBox error={error}/>
    {!t ? (loading && <PageLoad/>) : <>
    <div className="finance-kpi-grid">
      <Kpi label="Net revenue" value={money(t.net_revenue_inr)} note={`Gross ${money(t.gross_revenue_inr)} less discounts and refunds`} tone="positive"/>
      <Kpi label="Gross profit" value={money(t.gross_profit_inr)} note={`Cost of goods ${money(t.cogs_inr)}`} tone={t.gross_profit_inr>=0?'positive':'negative'}/>
      <Kpi label="Net profit" value={money(t.net_profit_inr)} note={margin==null?'No net revenue, so no margin':`${margin}% margin`} tone={t.net_profit_inr>=0?'positive':'negative'}/>
      <Kpi label="Operating expenses" value={money(t.operating_expenses_inr)} note={`Includes maintenance ${money(t.maintenance_inr)}`}/>
      <Kpi label="Operating profit" value={money(t.operating_profit_inr)} note="Gross profit less operating expenses" tone={t.operating_profit_inr>=0?'positive':'negative'}/>
      <Kpi label="Actual incident loss" value={money(data.incidents.actual_loss_inr)} note={`${data.incidents.open_incidents} unresolved incidents`}/>
    </div>
    <div className="finance-grid-two"><MonthlyChart rows={data.monthly}/><Breakdown title="Revenue by category" rows={data.category_breakdown.filter(r=>r.direction==='INCOME')}/></div>
    <Breakdown title="Costs, refunds and discounts" rows={data.category_breakdown.filter(r=>r.direction==='EXPENSE')}/>
    </>}
    <div className="finance-note"><b>Financial data integrity:</b> Only manually recorded, posted ledger transactions are included. Existing booking totals and simulated payment attempts are not treated as collected revenue. Estimated incident losses are shown separately and are not deducted again from profit.</div>
  </>;
}

function TransactionManager({ direction }) {
  const title=direction==='INCOME'?'Revenue & income':'Expenses & costs'; useDocTitle(title);
  const {period,setPeriod,qs}=usePeriod(); const [tick,setTick]=useState(0); const [error,setError]=useState(null); const [saving,setSaving]=useState(false);
  const {data,loading,error:loadError}=useFetch(()=>api(`/admin/finance/transactions?${qs}&direction=${direction}`),[qs,tick]);
  async function voidEntry(row){if(!window.confirm(`Void ledger entry #${row.id}? This will exclude it from financial totals and keep an audit record.`))return;setError(null);try{await api(`/admin/finance/transactions/${row.id}/void`,{method:'PATCH'});setTick(x=>x+1);}catch(err){setError(err);}}
  const cats=direction==='INCOME'?INCOME:EXPENSE;
  const save=useSaveKey();
  const [form,setForm]=useState({direction,category:cats[0],amount_inr:'',transaction_date:today(),source_type:'MANUAL',description:'',vendor:'',reference:''});
  const update=k=>e=>setForm(f=>({...f,[k]:e.target.value}));
  async function submit(e){e.preventDefault();setSaving(true);setError(null);try{await api('/admin/finance/transactions',{method:'POST',body:{...form,amount_inr:Number(form.amount_inr),client_key:save.key.current}});save.renew();setForm(f=>({...f,amount_inr:'',description:'',vendor:'',reference:''}));setTick(x=>x+1);}catch(err){setError(err);}finally{setSaving(false);}}
  return <><FinanceHeading title={title} subtitle={direction==='INCOME'?'Record and review verified income streams.':'Record operating, staffing, utility and other business costs.'} period={period} setPeriod={setPeriod}/><ErrorBox error={loadError||error}/>
    <div className="finance-form-panel"><div><div className="eyebrow">LEDGER ENTRY</div><h3>{direction==='INCOME'?'Record income':'Record an expense'}</h3><p className="muted">Use actual, verified figures in whole rupees. Do not enter pending or simulated payments. {direction==='INCOME'?'Enter sales before discounts and without GST; record GST under "Tax Collected".':'Use "Discount" and "Refund" to reduce revenue.'}</p></div>
      <form className="finance-form" onSubmit={submit}><label>Category<select value={form.category} onChange={update('category')}>{cats.map(c=><option key={c} value={c}>{human(c)}</option>)}</select></label><label>Amount (₹)<input type="number" min="1" max="1000000000" step="1" required value={form.amount_inr} onChange={update('amount_inr')} placeholder="Enter amount"/></label><label>Date<input type="date" required value={form.transaction_date} onChange={update('transaction_date')}/></label><label>Source<select value={form.source_type} onChange={update('source_type')}>{['MANUAL','TICKET','FOOD','MERCHANDISE','EVENT','PARKING','REFUND','OTHER'].filter(c=>direction==='EXPENSE'||c!=='REFUND').map(c=><option key={c}>{c}</option>)}</select></label><label>Description<input value={form.description} onChange={update('description')} maxLength="500" placeholder="What is this transaction for?"/></label><label>Vendor / customer<input value={form.vendor} onChange={update('vendor')} maxLength="160"/></label><label>Invoice / reference<input value={form.reference} onChange={update('reference')} maxLength="100"/></label><button className="btn btn-primary" disabled={saving}>{saving?'Saving…':'Save ledger entry'}</button></form>
    </div>
    <section className="finance-panel"><div className="finance-panel-title"><h3>Ledger entries</h3><span className="muted">{data?`Showing ${data.transactions.length} of ${data.total}`:''}</span></div>{loading&&!data?<PageLoad/>:<div className="table-wrap"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Source</th><th>Vendor</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>{data?.transactions?.map(r=><tr key={r.id}><td>{showDate(r.transaction_date)}</td><td>{human(r.category)}</td><td>{r.description||'—'}{r.reference&&<div className="hint">Ref: {r.reference}</div>}</td><td>{human(r.source_type)}</td><td>{r.vendor||'—'}</td><td><b>{money(r.amount_inr)}</b></td><td><span className={`badge ${r.status==='POSTED'?'badge-ok':'badge-warn'}`}>{r.status}</span></td><td>{r.status==='POSTED'&&<button className="btn btn-ghost btn-sm" onClick={()=>voidEntry(r)}>Void</button>}</td></tr>)}{!data?.transactions?.length&&<tr><td colSpan="8" className="muted">No records in this date range.</td></tr>}</tbody></table></div>}</section>
  </>;
}
export function FinanceRevenue(){return <TransactionManager direction="INCOME"/>;}
export function FinanceExpenses(){return <TransactionManager direction="EXPENSE"/>;}

export function FinanceProfitLoss() {
  useDocTitle('Profit & Loss'); const {period,setPeriod,qs}=usePeriod(); const {data,error,loading}=useSummaryData({qs});
  const t=data?.totals;
  const line=(label,value)=><div key={label}><span>{label}</span><b className={value<0?'negative-text':''}>{money(value)}</b></div>;
  const total=(label,value)=><div className="statement-total"><span>{label}</span><strong className={value<0?'negative-text':''}>{money(value)}</strong></div>;
  return <><FinanceHeading title="Profit & loss" subtitle="Management view based on posted ledger entries, not estimates or simulated payments." period={period} setPeriod={setPeriod}/><ErrorBox error={error}/>
    {!t ? (loading && <PageLoad/>) : <><div className="finance-statement">
      {line('Gross revenue',t.gross_revenue_inr)}{line('Less: discounts',-t.discounts_inr)}{line('Less: refunds',-t.refunds_inr)}{total('Net revenue',t.net_revenue_inr)}
      {line('Less: cost of goods sold',-t.cogs_inr)}{total('Gross profit',t.gross_profit_inr)}
      {line('Less: operating expenses (incl. maintenance)',-t.operating_expenses_inr)}{total('Operating profit',t.operating_profit_inr)}
      {line('Less: interest',-t.interest_inr)}{line('Less: income tax',-t.income_tax_inr)}{total('Net profit',t.net_profit_inr)}
      <div><span>Net profit margin</span><b>{t.profit_margin_percent==null?'—':`${t.profit_margin_percent}%`}</b></div>
      <div><span>GST collected / remitted (not part of profit)</span><b>{money(t.tax_collected_inr)} / {money(t.tax_remitted_inr)}</b></div>
    </div>
    {t.income_marked_refund_count>0 && <div className="finance-note">{t.income_marked_refund_count} older income entries have source "Refund" and are counted as revenue. If they are money you paid back, void them and record them as Refund expenses.</div>}
    <Breakdowns rows={data.category_breakdown}/></>}
    <div className="finance-note">This is a management P&amp;L summary, not a statutory financial statement. Depreciation, assets, liabilities and equity are not represented in the ledger. Do not use it as a certified balance sheet or tax filing.</div></>;
}

const EMPTY_M={title:'',attraction_id:'',maintenance_type:'PREVENTIVE',amount_inr:'0',downtime_hours:'0',service_date:today(),vendor:'',status:'COMPLETED',notes:''};
export function FinanceMaintenance(){useDocTitle('Maintenance costs');const [tick,setTick]=useState(0);const [form,setForm]=useState(EMPTY_M);const [error,setError]=useState(null);const [saving,setSaving]=useState(false);const save=useSaveKey();const {data,error:loadError,loading}=useFetch(()=>api('/admin/finance/maintenance'),[tick]);const rides=useFetch(()=>api('/admin/attractions'),[]);const up=k=>e=>setForm(f=>({...f,[k]:e.target.value}));async function submit(e){e.preventDefault();setSaving(true);setError(null);try{await api('/admin/finance/maintenance',{method:'POST',body:{...form,attraction_id:form.attraction_id?Number(form.attraction_id):null,amount_inr:Number(form.amount_inr),downtime_hours:Number(form.downtime_hours),client_key:save.key.current}});save.renew();setForm(EMPTY_M);setTick(x=>x+1);}catch(err){setError(err);}finally{setSaving(false);}}
 async function complete(r){if(!window.confirm(`Mark "${r.title}" as completed? ${Number(r.amount_inr)>0?`This posts ${money(r.amount_inr)} to expenses.`:''}`))return;setError(null);try{await api(`/admin/finance/maintenance/${r.id}/complete`,{method:'PATCH'});setTick(x=>x+1);}catch(err){setError(err);}}
 return <><FinanceHeading title="Ride maintenance" subtitle="Record inspections, preventive work, repairs, downtime and maintenance spend."/><ErrorBox error={loadError||error}/><div className="finance-form-panel"><div><div className="eyebrow">ASSET CARE</div><h3>Log maintenance activity</h3><p className="muted">A non-zero cost automatically creates one matching expense ledger entry.</p></div><form className="finance-form" onSubmit={submit}><label>Work title<input required minLength="3" value={form.title} onChange={up('title')}/></label><label>Ride / attraction<select value={form.attraction_id} onChange={up('attraction_id')}><option value="">Facility / park-wide</option>{rides.data?.attractions?.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>Maintenance type<select value={form.maintenance_type} onChange={up('maintenance_type')}>{['PREVENTIVE','REPAIR','INSPECTION','SAFETY','REPLACEMENT','OTHER'].map(v=><option key={v}>{v}</option>)}</select></label><label>Cost (₹)<input type="number" min="0" max="1000000000" step="1" required value={form.amount_inr} onChange={up('amount_inr')}/></label><label>Downtime (hours)<input type="number" min="0" step="0.25" value={form.downtime_hours} onChange={up('downtime_hours')}/></label><label>Service date<input type="date" required value={form.service_date} onChange={up('service_date')}/></label><label>Vendor<input value={form.vendor} onChange={up('vendor')}/></label><label>Status<select value={form.status} onChange={up('status')}>{['SCHEDULED','IN_PROGRESS','COMPLETED'].map(v=><option key={v}>{v}</option>)}</select></label><label className="span-all">Notes<textarea rows="2" value={form.notes} onChange={up('notes')}/></label><button className="btn btn-primary" disabled={saving}>{saving?'Saving…':'Save maintenance record'}</button></form></div>
 <section className="finance-panel"><h3>Maintenance history</h3>{loading&&!data?<PageLoad/>:<div className="table-wrap"><table><thead><tr><th>Date</th><th>Work</th><th>Attraction</th><th>Type</th><th>Downtime</th><th>Cost</th><th>Status</th></tr></thead><tbody>{data?.records?.map(r=><tr key={r.id}><td>{showDate(r.service_date)}</td><td>{r.title}</td><td>{r.attraction_name||'Park-wide'}</td><td>{human(r.maintenance_type)}</td><td>{r.downtime_hours} h</td><td>{money(r.amount_inr)}{r.ledger_status==='VOID'&&<div className="hint">Voided in ledger</div>}</td><td>{human(r.status)}{r.status!=='COMPLETED'&&<div><button className="btn btn-ghost btn-sm" onClick={()=>complete(r)}>Mark completed</button></div>}</td></tr>)}{!data?.records?.length&&<tr><td colSpan="7" className="muted">No maintenance records yet.</td></tr>}</tbody></table></div>}</section></>;
}

const EMPTY_I={incident_type:'RIDE_DOWNTIME',title:'',description:'',incident_date:today(),estimated_loss_inr:'0',actual_loss_inr:'0',department:'Operations',status:'OPEN',corrective_action:''};
export function FinanceIncidents(){useDocTitle('Operational losses');const [tick,setTick]=useState(0);const [form,setForm]=useState(EMPTY_I);const [error,setError]=useState(null);const [saving,setSaving]=useState(false);const save=useSaveKey();const {data,error:loadError,loading}=useFetch(()=>api('/admin/finance/incidents'),[tick]);const up=k=>e=>setForm(f=>({...f,[k]:e.target.value}));async function submit(e){e.preventDefault();setSaving(true);setError(null);try{await api('/admin/finance/incidents',{method:'POST',body:{...form,estimated_loss_inr:Number(form.estimated_loss_inr),actual_loss_inr:Number(form.actual_loss_inr),client_key:save.key.current}});save.renew();setForm(EMPTY_I);setTick(x=>x+1);}catch(err){setError(err);}finally{setSaving(false);}}
 return <><FinanceHeading title="Loss & incident register" subtitle="Track operational incidents and distinguish estimated impact from confirmed actual loss."/><ErrorBox error={loadError||error}/><div className="finance-form-panel"><div><div className="eyebrow">RISK & CONTROLS</div><h3>Record an incident</h3><p className="muted">Estimated loss is a risk indicator. It is not automatically deducted from profit.</p></div><form className="finance-form" onSubmit={submit}><label>Incident type<select value={form.incident_type} onChange={up('incident_type')}>{['FOOD_WASTAGE','INVENTORY_DAMAGE','EQUIPMENT_DAMAGE','RIDE_DOWNTIME','THEFT','CUSTOMER_REFUND','SAFETY','OTHER'].map(v=><option key={v} value={v}>{human(v)}</option>)}</select></label><label>Title<input required minLength="3" value={form.title} onChange={up('title')}/></label><label>Date<input type="date" required value={form.incident_date} onChange={up('incident_date')}/></label><label>Department<input value={form.department} onChange={up('department')}/></label><label>Estimated loss (₹)<input type="number" min="0" max="1000000000" step="1" value={form.estimated_loss_inr} onChange={up('estimated_loss_inr')}/></label><label>Actual loss (₹)<input type="number" min="0" max="1000000000" step="1" value={form.actual_loss_inr} onChange={up('actual_loss_inr')}/></label><label>Status<select value={form.status} onChange={up('status')}>{['OPEN','INVESTIGATING','RESOLVED'].map(v=><option key={v} value={v}>{human(v)}</option>)}</select></label><label>Description<input value={form.description} onChange={up('description')}/></label><label className="span-all">Corrective action<textarea rows="2" value={form.corrective_action} onChange={up('corrective_action')}/></label><button className="btn btn-primary" disabled={saving}>{saving?'Saving…':'Save incident'}</button></form></div>
 <section className="finance-panel"><h3>Incident history</h3>{loading&&!data?<PageLoad/>:<div className="table-wrap"><table><thead><tr><th>Date</th><th>Incident</th><th>Department</th><th>Estimated</th><th>Actual</th><th>Status</th></tr></thead><tbody>{data?.incidents?.map(r=><tr key={r.id}><td>{showDate(r.incident_date)}</td><td><b>{r.title}</b><div className="hint">{human(r.incident_type)}</div></td><td>{r.department}</td><td>{money(r.estimated_loss_inr)}</td><td>{money(r.actual_loss_inr)}</td><td><span className={`badge ${r.status==='RESOLVED'?'badge-ok':'badge-warn'}`}>{human(r.status)}</span></td></tr>)}{!data?.incidents?.length&&<tr><td colSpan="6" className="muted">No incidents recorded.</td></tr>}</tbody></table></div>}</section></>;
}

export function FinanceReports() {
  useDocTitle('Financial reports'); const {period,setPeriod,qs}=usePeriod(); const {data,error,loading}=useSummaryData({qs});
  const [exportError,setExportError]=useState(null); const [busy,setBusy]=useState(false); const t=data?.totals;
  async function exportCsv() {
    setBusy(true); setExportError(null);
    try { await downloadCsv(qs, `adventure-world-finance-${period.from||'start'}-to-${period.to||'today'}.csv`); }
    catch (err) { setExportError(err); } finally { setBusy(false); }
  }
  const hasRows = t && t.income_count + t.expense_count > 0;
  return <><FinanceHeading title="Financial reports" subtitle="Period-based management reporting from the posted finance ledger." period={period} setPeriod={setPeriod} action={<button className="btn btn-primary" onClick={exportCsv} disabled={busy||!!error}>{busy?'Exporting…':'Export ledger CSV'}</button>}/><ErrorBox error={error||exportError}/>
    {!t ? (loading && <PageLoad/>) : <>{!hasRows && <p className="muted">No posted entries in this period. The export will list only voided entries, if any.</p>}
    <div className="finance-statement"><div><span>Net revenue</span><b>{money(t.net_revenue_inr)}</b></div><div><span>Total costs</span><b>{money(t.total_costs_inr)}</b></div><div className="statement-total"><span>Net profit</span><strong>{money(t.net_profit_inr)}</strong></div><div><span>Actual incident loss (tracked separately)</span><b>{money(data.incidents.actual_loss_inr)}</b></div><div><span>Estimated incident exposure (not booked as expense)</span><b>{money(data.incidents.estimated_loss_inr)}</b></div></div><Breakdowns rows={data.category_breakdown}/></>}
    <div className="finance-note">CSV export includes every ledger entry in the selected date range, including voided ones (see the status column). A statutory balance sheet is not generated because fixed assets, liabilities and equity accounts have not yet been implemented.</div></>;
}

export function FinanceAuditLog() {
  useDocTitle('Finance audit log'); const {period,setPeriod,qs}=usePeriod(); const {data,error,loading}=useFetch(()=>api(`/admin/finance/audit-log?${qs}`),[qs]);
  const details = (d) => Object.entries(d||{}).filter(([,v])=>v!==null).map(([k,v])=>`${human(k.replace('_inr',''))}: ${k.endsWith('_inr')?money(v):human(v)}`).join(', ');
  return <><FinanceHeading title="Audit log" subtitle="Who created, completed or voided finance records, and when." period={period} setPeriod={setPeriod}/><ErrorBox error={error}/>
    <section className="finance-panel">{loading&&!data?<PageLoad/>:<div className="table-wrap"><table><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Record</th><th>Details</th></tr></thead><tbody>{data?.entries?.map(r=><tr key={r.id}><td>{new Date(r.created_at).toLocaleString('en-IN')}</td><td>{r.actor_name||'Deleted user'}</td><td>{human(r.action)}</td><td>{human(r.entity_type)} #{r.entity_id}</td><td>{details(r.details)}</td></tr>)}{!data?.entries?.length&&<tr><td colSpan="5" className="muted">No audit entries in this date range.</td></tr>}</tbody></table></div>}</section></>;
}
