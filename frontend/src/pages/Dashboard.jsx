import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, ShieldAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { getDashboard } from "../lib/backend.js";
import { roleConfig } from "../lib/roles.js";
import AttentionStrip from "../components/AttentionStrip.jsx";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import KpiCard from "../components/KpiCard.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import RenewalTag from "../components/RenewalTag.jsx";
import { renewalStatusText } from "../lib/renewal.js";
import DirectorPortfolio from "../components/DirectorPortfolio.jsx";
import { humanize, parseServerDate } from "../lib/format.js";
import EmptyState from "../components/EmptyState.jsx";
import { kpiIcon } from "../components/kpiIcons.js";
import { CHART_GRID, CHART_PRIMARY, CHART_TICK } from "../lib/chartTheme.js";
import { statusLabel } from "../lib/workflow.js";

// Linkages' queue is split by what they have to do next, so a new submission
// can't be missed among returns and signing items. Other roles get one list.
const QUEUE_GROUPS = {
  linkages_admin: [
    { key: "new", title: "New — needs your classification", empty: "No new submissions.", match: (item) => item.status === "linkages_admin_review" && !item.returned_by_legal },
    { key: "returned", title: "Returned for Admin review", empty: "Nothing returned to Admin.", match: (item) => item.status === "linkages_admin_review" && item.returned_by_legal },
    { key: "approved", title: "Approved by Legal — start signing", empty: "Nothing waiting to start signing.", match: (item) => item.status === "approved_for_signing" },
    { key: "signing", title: "Awaiting signatures", empty: "Nothing awaiting signatures.", match: (item) => item.status === "awaiting_signatures" }
  ]
};

function waitingLabel(value, explicitDays) {
  if (Number.isFinite(explicitDays)) return explicitDays === 0 ? "Today" : explicitDays === 1 ? "1 day" : `${explicitDays} days`;
  if (!value) return "—";
  const days = Math.floor((Date.now() - parseServerDate(value).getTime()) / 86400000);
  if (days <= 0) return "Today";
  return days === 1 ? "1 day" : `${days} days`;
}

// A small, role-scoped landing dashboard: real KPIs, two quick-glance charts
// (status breakdown and a 6-month creation trend, both from real
// /dashboard/stats data), and a priority queue of agreements needing this
// role's action (REBUILD_BRIEF.md Section 5.1).
export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const config = roleConfig(user.role);

  const load = useCallback(() => {
    setError("");
    setData(null);
    getDashboard().then(setData).catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => { load(); }, [load]);

  const queueColumns = useMemo(() => [
    { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><strong>{item.title}</strong><span>{item.partner_name}</span><RenewalTag record={item} /></div> },
    { key: "researcher_name", label: "Researcher" },
    { key: "waiting", label: "In stage", render: (item) => <span className={item.workflow_delayed ? "workflow-delay" : ""}>{waitingLabel(item.stage_entered_at || item.updated_at, item.stage_age_days)}</span> },
    { key: "status", label: "Status", render: (item) => <StatusBadge status={item.status}>{renewalStatusText(item) || statusLabel(item.status)}</StatusBadge> }
  ], []);

  if (error) return <><PageHeader eyebrow={config.label} title={config.workspace} description={config.shortDescription} /><ErrorState message={error} onRetry={load} /></>;
  if (!data) return <LoadingState label="Loading your workspace" />;

  const workspace = data.workspace || {};
  const primaryAction = workspace.primary_action;
  const totalCreatedRecently = data.monthlyCreated.reduce((sum, item) => sum + item.count, 0);
  const isDirector = user.role === "director_linkages";
  const clearanceQueue = data.clearanceQueue || [];
  const clearanceHeading = isDirector ? "Clearances awaiting your decision" : "New partner & collaboration clearances";

  const priorityQueue = (
    <section className="panel data-panel">
      <div className="panel-head"><div><h2>{workspace.queue_title || "My priority queue"} <span className="queue-count">{(data.queue || []).length}</span></h2><p>{workspace.queue_description || "Agreements that currently need your action."}</p></div><Link to="/agreements" className="text-link">View all agreements <ArrowRight size={15} /></Link></div>
      <DataTable
        columns={queueColumns}
        rows={data.queue || []}
        onRowClick={(item) => navigate(`/agreements/${item.id}`)}
        emptyTitle="Nothing needs your attention"
        emptyText="Your queue is clear right now."
        compactEmpty
      />
    </section>
  );

  return (
    <>
      <PageHeader
        eyebrow={workspace.eyebrow || config.label}
        title={workspace.title || config.workspace}
        description={workspace.description || config.shortDescription}
        actions={primaryAction?.path && primaryAction?.label ? <Link className="primary-button" to={primaryAction.path}>{primaryAction.label} <ArrowRight size={17} /></Link> : null}
      />
      <AttentionStrip />

      <section className="kpi-grid" style={{ "--kpi-cols": Math.min(Math.max((data.kpis || []).length, 1), 5) }}>
        {(data.kpis || []).map((item) => (
          <KpiCard
            key={item.label}
            label={item.label}
            value={item.value}
            helper={item.note}
            tone={item.tone || "blue"}
            icon={kpiIcon(item)}
            to={item.statuses?.length ? `/agreements?status=${item.statuses.join(",")}` : "/agreements"}
          />
        ))}
      </section>

      {(["linkages_admin", "director_linkages"].includes(user.role)) && <section className="panel data-panel relationship-dashboard-queue">
        <div className="panel-head"><div><h2><ShieldAlert size={18} /> {clearanceHeading} <span className="queue-count">{clearanceQueue.length}</span></h2><p>Verify the partner record and the proposed collaboration before deciding.</p></div><Link to="/clearance-requests" className="text-link">Review queue <ArrowRight size={15} /></Link></div>
        {clearanceQueue.length ? <div className="relationship-dashboard-list">{clearanceQueue.slice(0, 2).map((item) => <Link key={item.id} to="/clearance-requests"><div><strong>{item.partner}</strong><span>{item.title}</span></div><div><span>{item.requester}</span><b>{item.waiting_days === 0 ? "Today" : `${item.waiting_days}d waiting`}</b></div></Link>)}</div> : <div className="data-panel-body"><EmptyState compact icon={ShieldAlert} title="No clearances waiting" text="New partner and collaboration requests will appear here." /></div>}
      </section>}

      {isDirector && priorityQueue}

      {isDirector && <DirectorPortfolio portfolio={data.portfolio} trend={data.monthlyCreated} />}

      {QUEUE_GROUPS[user.role] && <div className="queue-groups">
        {QUEUE_GROUPS[user.role].map((group) => {
            const rows = (data.queue || []).filter(group.match);
            return (
              <section className="panel data-panel" key={group.key}>
                <div className="panel-head"><div><h2>{group.title} <span className="queue-count">{rows.length}</span></h2></div>{group.key === "new" && <Link to="/agreements" className="text-link">View all agreements <ArrowRight size={15} /></Link>}</div>
                <DataTable
                  columns={queueColumns}
                  rows={rows}
                  onRowClick={(item) => navigate(`/agreements/${item.id}`)}
                  emptyTitle={group.empty}
                  emptyText=""
                  compactEmpty
                />
              </section>
            );
          })}
      </div>}

      {!isDirector && <section className="dashboard-grid">
        <article className="panel chart-panel span-2">
          <div className="panel-head"><div><h2>Agreements by status</h2><p>Where every visible agreement currently stands.</p></div></div>
          <div className="chart-height chart-height-tall"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.byStatus} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid strokeDasharray="4 4" horizontal={false} stroke={CHART_GRID} /><XAxis type="number" allowDecimals={false} tick={CHART_TICK} /><YAxis type="category" dataKey="name" tick={CHART_TICK} width={150} interval={0} /><Tooltip /><Bar dataKey="value" fill={CHART_PRIMARY} radius={[0, 6, 6, 0]} barSize={14} /></BarChart></ResponsiveContainer></div>
        </article>

        <article className="panel chart-panel">
          <div className="panel-head"><div><h2>New agreements</h2><p>Last 6 months · {totalCreatedRecently} total</p></div></div>
          <div className="chart-height"><ResponsiveContainer width="100%" height="100%"><LineChart data={data.monthlyCreated} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_GRID} /><XAxis dataKey="label" tick={CHART_TICK} padding={{ left: 8, right: 8 }} /><YAxis allowDecimals={false} tick={CHART_TICK} width={28} /><Tooltip /><Line type="monotone" dataKey="count" stroke={CHART_PRIMARY} strokeWidth={2.5} dot={{ r: 3, fill: CHART_PRIMARY }} /></LineChart></ResponsiveContainer></div>
        </article>
      </section>}

      {!QUEUE_GROUPS[user.role] && !isDirector && priorityQueue}
    </>
  );
}
