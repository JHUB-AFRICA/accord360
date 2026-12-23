import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Building2, CalendarClock, Download, FileSignature, FileText, GitPullRequestArrow, Printer, School, TimerReset } from "lucide-react";
import { exportAgreementsCsv, getDashboard } from "../lib/backend.js";
import { formatDate } from "../lib/format.js";
import { statusLabel } from "../lib/workflow.js";
import { CHART_GRID, CHART_PRIMARY, CHART_TICK } from "../lib/chartTheme.js";
import EmptyState from "../components/EmptyState.jsx";
import ErrorState from "../components/ErrorState.jsx";
import KpiCard from "../components/KpiCard.jsx";
import { kpiIcon } from "../components/kpiIcons.js";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";

// The DVC RPE's executive page: what is in force, what is moving, and what is
// coming up for renewal. Read-only — there is no workflow here.
const PIPELINE = ["draft_generated", "linkages_admin_review", "director_linkages_review", "legal_review", "returned_to_researcher", "approved_for_signing", "awaiting_signatures"];
const axisCeiling = (max) => Math.max(2, Math.ceil(max * 1.2));

function ChartCard({ icon: Icon, title, text, empty, emptyTitle = "No agreements yet", children }) {
  return (
    <article className="panel chart-panel exec-chart">
      <div className="panel-head"><div><h2><Icon size={17} /> {title}</h2><p>{text}</p></div></div>
      {empty ? <EmptyState compact icon={Icon} title={emptyTitle} text="" /> : <div className="chart-height director-chart">{children}</div>}
    </article>
  );
}

function AgreementList({ rows, empty, render }) {
  if (!rows.length) return <EmptyState compact title={empty} text="" />;
  return <ul className="exec-list">{rows.map((row) => <li key={row.id}><Link to={`/agreements/${row.id}`}><div><strong>{row.title}</strong><span>{row.partner}{row.agreement_instrument ? ` · ${row.agreement_instrument}` : ""}</span></div>{render(row)}</Link></li>)}</ul>;
}

export default function ExecutiveOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [exporting, setExporting] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(() => {
    setError("");
    getDashboard().then(setData).catch((requestError) => setError(requestError.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const pipeline = useMemo(() => (data?.byStatus || [])
    .filter((item) => PIPELINE.includes(item.status) && item.value > 0)
    .map((item) => ({ ...item, name: statusLabel(item.status) })), [data]);

  async function exportCsv() {
    setExporting(true);
    try { await exportAgreementsCsv({}); setMessage("Agreement register downloaded as CSV."); }
    catch (requestError) { setError(requestError.message); }
    finally { setExporting(false); }
  }

  const header = (actions) => <PageHeader eyebrow="Executive overview" title="Partnerships at a glance" description="A read-only view of JKUAT's partnership agreements: what is in force, what is moving through review, and what is coming up for renewal." actions={actions} />;
  if (error && !data) return <>{header(null)}<ErrorState message={error} onRetry={load} /></>;
  if (!data) return <LoadingState label="Loading the executive overview" />;

  const portfolio = data.portfolio || {};
  const categories = portfolio.by_partner_category || [];
  const instruments = portfolio.by_agreement_instrument || [];
  const bottlenecks = portfolio.bottlenecks || [];
  const schools = [...(data.byDepartment || [])].sort((a, b) => b.value - a.value).slice(0, 8);
  const generated = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

  return <div className="executive-page">
    <Toast message={message} onClose={() => setMessage("")} />
    <Toast message={error} type="error" onClose={() => setError("")} />
    {header(<>
      <button className="secondary-button" onClick={exportCsv} disabled={exporting}><Download size={16} /> {exporting ? "Exporting…" : "Export CSV"}</button>
      <button className="primary-button" onClick={() => window.print()}><Printer size={16} /> Print or save as PDF</button>
    </>)}
    <p className="print-only exec-print-note">Accord360 executive overview · generated {generated}</p>

    <section className="kpi-grid" style={{ "--kpi-cols": Math.min(Math.max(data.kpis.length, 1), 5) }}>
      {data.kpis.map((item) => <KpiCard key={item.label} label={item.label} value={item.value} helper={item.note} tone={item.tone} icon={kpiIcon(item)} to={item.statuses?.length ? `/agreements?status=${item.statuses.join(",")}` : "/agreements"} />)}
    </section>

    <section className="director-portfolio-charts">
      <ChartCard icon={GitPullRequestArrow} title="Where agreements are in the pipeline" text="Agreements still being drafted, reviewed or signed." empty={!pipeline.length} emptyTitle="Nothing in the pipeline right now">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={pipeline} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid strokeDasharray="4 4" horizontal={false} stroke={CHART_GRID} /><XAxis type="number" allowDecimals={false} tick={CHART_TICK} domain={[0, axisCeiling]} /><YAxis type="category" dataKey="name" width={170} tick={CHART_TICK} interval={0} /><Tooltip /><Bar dataKey="value" name="Agreements" fill={CHART_PRIMARY} barSize={18} radius={[0, 6, 6, 0]} onClick={(entry) => navigate(`/agreements?status=${entry.status}`)} /></BarChart></ResponsiveContainer>
      </ChartCard>
      <ChartCard icon={BarChart3} title="New agreements per month" text="Agreements started over the last six months.">
        <ResponsiveContainer width="100%" height="100%"><LineChart data={data.monthlyCreated} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_GRID} /><XAxis dataKey="label" tick={CHART_TICK} padding={{ left: 8, right: 8 }} /><YAxis allowDecimals={false} tick={CHART_TICK} width={28} domain={[0, axisCeiling]} /><Tooltip /><Line type="monotone" dataKey="count" name="New agreements" stroke={CHART_PRIMARY} strokeWidth={2.5} dot={{ r: 3, fill: CHART_PRIMARY }} /></LineChart></ResponsiveContainer>
      </ChartCard>
    </section>

    <section className="director-portfolio-charts">
      <ChartCard icon={Building2} title="Who JKUAT partners with" text="Agreements by partner category." empty={!categories.length}>
        <ResponsiveContainer width="100%" height="100%"><BarChart data={categories} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid strokeDasharray="4 4" horizontal={false} stroke={CHART_GRID} /><XAxis type="number" allowDecimals={false} tick={CHART_TICK} domain={[0, axisCeiling]} /><YAxis type="category" dataKey="name" width={150} tick={CHART_TICK} interval={0} /><Tooltip /><Bar dataKey="value" name="Agreements" fill={CHART_PRIMARY} barSize={22} radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>
      </ChartCard>
      <ChartCard icon={FileText} title="Agreement types" text="MoU, CRA, CA and other instruments." empty={!instruments.length}>
        <ResponsiveContainer width="100%" height="100%"><BarChart data={instruments} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_GRID} /><XAxis dataKey="name" tick={CHART_TICK} /><YAxis allowDecimals={false} tick={CHART_TICK} width={28} domain={[0, axisCeiling]} /><Tooltip /><Bar dataKey="value" name="Agreements" fill={CHART_PRIMARY} barSize={40} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
      </ChartCard>
    </section>

    <section className="director-portfolio-charts">
      <ChartCard icon={School} title="Agreements by college" text="Which colleges hold the most agreements." empty={!schools.length}>
        <ResponsiveContainer width="100%" height="100%"><BarChart data={schools} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid strokeDasharray="4 4" horizontal={false} stroke={CHART_GRID} /><XAxis type="number" allowDecimals={false} tick={CHART_TICK} domain={[0, axisCeiling]} /><YAxis type="category" dataKey="name" width={200} tick={CHART_TICK} interval={0} /><Tooltip /><Bar dataKey="value" name="Agreements" fill={CHART_PRIMARY} barSize={18} radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>
      </ChartCard>
      <article className="panel insight-panel">
        <div className="panel-head"><div><h2><TimerReset size={17} /> Where work is waiting</h2><p>Agreements at each review step, and how long the oldest has waited.</p></div></div>
        {bottlenecks.length
          ? <div className="bottleneck-list">{bottlenecks.map((item) => <button key={item.status} onClick={() => navigate(`/agreements?status=${item.status}`)}><div><strong>{item.label}</strong><span>{item.delayed_count ? `${item.delayed_count} waiting 7+ days · ` : ""}oldest {item.oldest_days} day{item.oldest_days === 1 ? "" : "s"}</span></div><b>{item.count}</b></button>)}</div>
          : <EmptyState compact icon={TimerReset} title="Nothing waiting" text="No agreement is currently with Linkages, the Director, Legal or out for signature." />}
      </article>
    </section>

    <section className="director-insight-grid">
      <article className="panel insight-panel">
        <div className="panel-head"><div><h2><FileSignature size={17} /> Recently signed</h2><p>The latest agreements to be fully executed.</p></div></div>
        <AgreementList rows={data.recentlyExecuted} empty="No agreements signed yet" render={(row) => <small>Signed {formatDate(row.executed_on)}</small>} />
      </article>
      <article className="panel insight-panel">
        <div className="panel-head"><div><h2><CalendarClock size={17} /> Ending within six months</h2><p>Agreements coming up for a renewal decision.</p></div></div>
        <AgreementList rows={data.endingSoon} empty="Nothing ending in the next six months" render={(row) => <StatusBadge tone={row.days_left <= 30 ? "red" : row.days_left <= 90 ? "orange" : "blue"}>{formatDate(row.end_date)}</StatusBadge>} />
      </article>
    </section>
  </div>;
}
