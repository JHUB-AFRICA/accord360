import { AlertTriangle, ArrowRight, Clock3, FileCheck2, Gavel } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import KpiCard from "../components/KpiCard.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import RenewalTag from "../components/RenewalTag.jsx";
import { renewalStatusText } from "../lib/renewal.js";
import { listAgreements } from "../lib/backend.js";
import { humanize } from "../lib/format.js";
import { statusLabel } from "../lib/workflow.js";

// Legal's review queue. Only agreements whose status is legal_review are in
// the queue; "Legal approved" counts everything Legal has already cleared.
const SLA_DAYS = 21;
const LEGAL_APPROVED = new Set(["approved_for_signing", "awaiting_signatures", "fully_executed", "expired", "archived"]);
const route = (id) => `/legal/${id}`;

export default function WorkflowQueue() {
  const [all, setAll] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setError("");
    try { setAll(await listAgreements()); } catch (requestError) { setError(requestError.message); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const columns = useMemo(() => [
    { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><strong>{item.title}</strong><span>{item.reference}</span><RenewalTag record={item} /></div> },
    { key: "partner_name", label: "Partner" },
    { key: "agreement_type", label: "Type", render: (item) => <StatusBadge tone="blue">{item.agreement_type}</StatusBadge> },
    { key: "department", label: "College" },
    { key: "researcher_name", label: "Researcher", render: (item) => item.researcher_name || "Not assigned" },
    { key: "days_in_stage", label: "Days waiting", render: (item) => <div className="stacked-cell"><strong>{item.days_in_stage === 1 ? "1 day" : `${item.days_in_stage} days`}</strong><span>{item.days_in_stage > SLA_DAYS ? "Over the 21-day target" : "Within target"}</span></div> },
    { key: "status", label: "Status", render: (item) => <StatusBadge status={item.status}>{renewalStatusText(item) || statusLabel(item.status)}</StatusBadge> },
    { key: "action", label: "Action", render: (item) => <Link className="text-link" to={route(item.id)}>Open review <ArrowRight size={15} /></Link> }
  ], []);

  const header = <PageHeader eyebrow="University Legal Office" title="Legal review queue" description="Agreements the Director has sent to Legal. Review each one in its Google Doc, then approve it or return it to Linkages Admin." />;
  if (error && !all) return <>{header}<ErrorState message={error} onRetry={load} /></>;
  if (!all) return <LoadingState label="Loading the Legal review queue" />;

  const records = all.filter((item) => item.status === "legal_review");
  const overSla = records.filter((item) => item.days_in_stage > SLA_DAYS).length;
  const approved = all.filter((item) => LEGAL_APPROVED.has(item.status)).length;
  const kpis = [
    { label: "In Legal review", value: records.length, tone: "blue", icon: Gavel },
    { label: "Within 21-day target", value: records.length - overSla, tone: "green", icon: Clock3 },
    { label: "Over 21 days", value: overSla, tone: "orange", icon: AlertTriangle },
    { label: "Legal approved", value: approved, tone: "green", icon: FileCheck2 }
  ];

  return <>
    {header}
    <section className="kpi-grid" style={{ "--kpi-cols": 4 }}>{kpis.map((item) => <KpiCard key={item.label} {...item} />)}</section>
    <section className="panel data-panel"><div className="panel-head"><div><h2>Waiting for Legal <span className="queue-count">{records.length}</span></h2><p>Oldest first is a good order to work through them.</p></div></div><DataTable columns={columns} rows={[...records].sort((a, b) => b.days_in_stage - a.days_in_stage)} onRowClick={(item) => navigate(route(item.id))} emptyTitle="Nothing waiting for Legal" emptyText="Agreements appear here when the Director sends them to Legal." compactEmpty /></section>
  </>;
}
