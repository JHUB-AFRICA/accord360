import { BarChart3, Building2, CalendarClock, CheckCircle2, FileText, GitPullRequestArrow, Hourglass, ListFilter, TimerReset, UsersRound } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link, useNavigate } from "react-router-dom";
import StatusBadge from "./StatusBadge.jsx";
import EmptyState from "./EmptyState.jsx";
import KpiCard from "./KpiCard.jsx";
import { CHART_GRID, CHART_PRIMARY, CHART_TICK } from "../lib/chartTheme.js";

const PIPELINE = "draft_generated,linkages_admin_review,director_linkages_review,legal_review,returned_to_researcher,approved_for_signing,awaiting_signatures";
const isoDate = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return date.toISOString().slice(0, 10); };

function filterPath(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
  return `/agreements${params.size ? `?${params}` : ""}`;
}

// Keep small counts readable: a single agreement shouldn't sit on a 0–4 axis.
const axisCeiling = (max) => Math.max(2, Math.ceil(max * 1.2));

export default function DirectorPortfolio({ portfolio = {}, trend = [], onOpen }) {
  const navigate = useNavigate();
  const instruments = portfolio.instruments || [];
  const rows = portfolio.matrix || [];
  const categories = portfolio.by_partner_category || [];
  const agreementTypes = portfolio.by_agreement_instrument || [];
  const lifecycle = portfolio.lifecycle || {};
  const bottlenecks = portfolio.bottlenecks || [];
  const strategicPartners = portfolio.strategic_partners || [];
  const open = (filters = {}) => { const path = filterPath(filters); onOpen?.(path); navigate(path); };
  const snapshot = [
    { label: "Active portfolio", value: lifecycle.active || 0, note: "Signed and in force", filters: { status: "fully_executed" }, icon: CheckCircle2, tone: "green" },
    { label: "Pipeline", value: lifecycle.pipeline || 0, note: "Still moving through review or signing", filters: { status: PIPELINE }, icon: GitPullRequestArrow, tone: "blue" },
    { label: "Renewal watch", value: lifecycle.renewal_watch || 0, note: "Within six months of expiry", filters: { status: "fully_executed", expiry_to: isoDate(180) }, icon: CalendarClock, tone: "orange" },
    { label: "Expired", value: lifecycle.expired || 0, note: "Awaiting renewal or archive decision", filters: { status: "expired" }, icon: Hourglass, tone: "orange" }
  ];

  return <>
    <div className="dashboard-section-label"><h2>Portfolio overview</h2><p>Where the University's agreements stand. Click any number to open those records.</p></div>
    <section className="kpi-grid" style={{ "--kpi-cols": snapshot.length }} aria-label="Portfolio snapshot">
      {snapshot.map((item) => <KpiCard key={item.label} label={item.label} value={item.value} helper={item.note} tone={item.tone} icon={item.icon} to={filterPath(item.filters)} />)}
    </section>
    <section className="panel data-panel director-portfolio-panel">
      <div className="panel-head"><div><span className="section-kicker">Portfolio composition</span><h2><Building2 size={18} /> Partners and agreement instruments</h2><p>Click a count to see the underlying agreements.</p></div><Link to="/agreements" className="text-link">Open register <ListFilter size={15} /></Link></div>
      {!rows.length ? <div className="data-panel-body"><EmptyState compact icon={Building2} title="No classified agreements yet" text="Once Linkages Admin classifies records, the matrix and charts fill in automatically." /></div> : <div className="table-wrap"><table className="data-table portfolio-matrix"><thead><tr><th>Partner category</th>{instruments.map((instrument) => <th key={instrument}>{instrument}</th>)}<th>Total</th></tr></thead><tbody>{rows.map((row) => <tr key={row.category}><th scope="row">{row.category}</th>{instruments.map((instrument) => <td key={instrument}><button className="matrix-count" onClick={() => open({ partnership_category: row.category === "Unclassified" ? "" : row.category, agreement_instrument: instrument === "Unspecified" ? "" : instrument })} aria-label={`View ${row[instrument]} ${instrument} agreements with ${row.category}`}>{row[instrument]}</button></td>)}<td><button className="matrix-count total" onClick={() => open({ partnership_category: row.category === "Unclassified" ? "" : row.category })}>{row.total}</button></td></tr>)}</tbody></table></div>}
    </section>
    <section className="director-portfolio-charts">
      <article className="panel chart-panel"><div className="panel-head"><div><h2><Building2 size={17} /> Agreements by partner category</h2><p>Who the University is collaborating with.</p></div></div>{categories.length ? <div className="chart-height director-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={categories} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid strokeDasharray="4 4" horizontal={false} stroke={CHART_GRID} /><XAxis type="number" allowDecimals={false} tick={CHART_TICK} domain={[0, axisCeiling]} /><YAxis type="category" dataKey="name" width={150} tick={CHART_TICK} /><Tooltip /><Bar dataKey="value" fill={CHART_PRIMARY} barSize={22} radius={[0, 6, 6, 0]} onClick={(entry) => open({ partnership_category: entry.name === "Unclassified" ? "" : entry.name })} /></BarChart></ResponsiveContainer></div> : <EmptyState compact title="No partner-category data yet" text="" />}</article>
      <article className="panel chart-panel"><div className="panel-head"><div><h2><FileText size={17} /> Agreements by instrument</h2><p>The legal frameworks in the portfolio.</p></div></div>{agreementTypes.length ? <div className="chart-height director-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={agreementTypes} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_GRID} /><XAxis dataKey="name" tick={CHART_TICK} /><YAxis allowDecimals={false} tick={CHART_TICK} width={28} domain={[0, axisCeiling]} /><Tooltip /><Bar dataKey="value" fill={CHART_PRIMARY} barSize={40} radius={[6, 6, 0, 0]} onClick={(entry) => open({ agreement_instrument: entry.name === "Unspecified" ? "" : entry.name })} /></BarChart></ResponsiveContainer></div> : <EmptyState compact title="No agreement-instrument data yet" text="" />}</article>
    </section>
    <section className="director-portfolio-charts">
      <article className="panel chart-panel"><div className="panel-head"><div><h2><BarChart3 size={17} /> New requests over time</h2><p>New agreements recorded in the last six months.</p></div></div><div className="chart-height director-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_GRID} /><XAxis dataKey="label" tick={CHART_TICK} padding={{ left: 8, right: 8 }} /><YAxis allowDecimals={false} tick={CHART_TICK} width={28} domain={[0, axisCeiling]} /><Tooltip /><Line type="monotone" dataKey="count" stroke={CHART_PRIMARY} strokeWidth={2.5} dot={{ r: 3, fill: CHART_PRIMARY }} /></LineChart></ResponsiveContainer></div></article>
      <article className="panel director-health-panel"><div className="panel-head"><div><h2><CalendarClock size={17} /> Renewal watch</h2><p>Active agreements entering their six-month renewal window.</p></div></div><div className="health-list"><button onClick={() => open({ status: "fully_executed", expiry_to: isoDate(30) })}><span>0–30 days to expiry</span><strong>{lifecycle.expiring_30 || 0}</strong></button><button onClick={() => open({ status: "fully_executed", expiry_from: isoDate(31), expiry_to: isoDate(90) })}><span>31–90 days to expiry</span><strong>{lifecycle.expiring_31_90 || 0}</strong></button><button onClick={() => open({ status: "fully_executed", expiry_from: isoDate(91), expiry_to: isoDate(180) })}><span>91–180 days to expiry</span><strong>{lifecycle.expiring_91_180 || 0}</strong></button><span><span>Partners needing classification</span><strong>{lifecycle.unclassified_partners || 0}</strong></span></div></article>
    </section>
    <section className="director-insight-grid">
      <article className="panel insight-panel"><div className="panel-head"><div><h2><TimerReset size={17} /> Workflow delays</h2><p>Items delayed for seven or more days in their current stage.</p></div></div>{bottlenecks.length ? <div className="bottleneck-list">{bottlenecks.map((item) => <button key={item.status} onClick={() => open({ status: item.status })}><div><strong>{item.label}</strong><span>{item.delayed_count || 0} delayed · oldest {item.oldest_days} days</span></div><b>{item.count}</b></button>)}</div> : <EmptyState compact icon={TimerReset} title="No workflow delays" text="Nothing has sat in one stage for seven days or more." />}</article>
      <article className="panel insight-panel"><div className="panel-head"><div><h2><UsersRound size={17} /> Strategic relationships</h2><p>Partners with two or more active agreements.</p></div></div>{strategicPartners.length ? <div className="strategic-list">{strategicPartners.map((item) => <button key={item.partner_id} onClick={() => open({ partner_id: item.partner_id })}><div><strong>{item.name}</strong><span>{item.partner_type} · {item.region} · {item.instruments.join(", ")}</span></div><b>{item.active_count}</b></button>)}</div> : <EmptyState compact icon={UsersRound} title="No strategic relationships yet" text="No partner currently holds more than one active agreement." />}</article>
    </section>
    <section className="panel director-reading-guide"><div className="panel-head"><div><h2><BarChart3 size={17} /> Director’s reading guide</h2><p>Use the snapshot for urgency, bottlenecks for intervention, and relationship concentration for strategic oversight.</p></div></div><div className="readiness-list"><span className="done"><StatusBadge tone="blue">Partner category</StatusBadge> shows who JKUAT is collaborating with.</span><span className="done"><StatusBadge tone="green">Agreement instrument</StatusBadge> shows whether the work is governed by an MoU, CRA, or another instrument.</span></div></section>
  </>;
}
