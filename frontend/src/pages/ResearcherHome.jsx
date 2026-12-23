import { PlusCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AttentionStrip from "../components/AttentionStrip.jsx";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import RenewalTag from "../components/RenewalTag.jsx";
import { renewalStatusText } from "../lib/renewal.js";
import { listAgreements, listClearanceRequests } from "../lib/backend.js";
import { formatDate, humanize } from "../lib/format.js";
import { statusLabel } from "../lib/workflow.js";

function ClearanceNextStep({ item }) {
  const stop = (event) => event.stopPropagation();
  if (item.status === "approved") return <Link className="text-button" to={`/agreements/new?clearance=${item.id}`} onClick={stop}>Create agreement</Link>;
  if (item.status === "needs_information") return <Link className="text-button" to={`/agreements/new?clearance=${item.id}&edit=1`} onClick={stop}>Reply to Linkages</Link>;
  if (item.status === "used") return item.created_agreement_id ? <Link className="text-button" to={`/agreements/${item.created_agreement_id}`} onClick={stop}>Open agreement</Link> : <span>Agreement created</span>;
  if (item.status === "director_review") return <span>Awaiting the Director</span>;
  if (item.status === "declined") return <Link className="text-button" to="/clearance-requests" onClick={stop}>See why</Link>;
  return <span>Awaiting Linkages</span>;
}

// The Researcher's whole home screen (REBUILD_BRIEF.md Section 5.1): their
// own agreements, and a button to create a new one. Progress updates and
// document history live on the agreement detail page, one click away.
export default function ResearcherHome() {
  const [records, setRecords] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const load = useCallback(() => {
    setError("");
    Promise.all([listAgreements(), listClearanceRequests()]).then(([agreements, requests]) => setRecords({ agreements, requests })).catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error && !records) return <><PageHeader eyebrow="My workspace" title="My agreements" /><ErrorState message={error} onRetry={load} /></>;
  if (!records) return <LoadingState label="Loading your agreements" />;

  const columns = [
    { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><strong>{item.title}</strong><span>{item.partner_name}</span><RenewalTag record={item} /></div> },
    { key: "department", label: "College" },
    { key: "status", label: "Status", render: (item) => <StatusBadge status={item.status}>{renewalStatusText(item) || statusLabel(item.status)}</StatusBadge> },
    { key: "end_date", label: "End date", render: (item) => formatDate(item.end_date) }
  ];

  return <>
    <PageHeader
      eyebrow="My workspace"
      title="My agreements"
      description="Request partner clearance first, then create an agreement once Linkages approves it."
      actions={<Link className="primary-button" to="/agreements/new"><PlusCircle size={17} /> Propose collaboration</Link>}
    />
    <AttentionStrip />
    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Partner & collaboration clearance</h2><p>Linkages checks the partner registry and any existing relationship before drafting starts.</p></div></div>
      <DataTable columns={[{ key: "proposed_name", label: "Partner", render: (item) => <div className="stacked-cell"><strong>{item.matched_partner?.name || item.proposed_name}</strong><span>{item.title}</span></div> }, { key: "status", label: "Clearance status", render: (item) => <StatusBadge status={item.status} /> }, { key: "created_at", label: "Submitted", render: (item) => formatDate(item.created_at) }, { key: "action", label: "Next step", render: (item) => <ClearanceNextStep item={item} /> }]} rows={records.requests} onRowClick={() => navigate("/clearance-requests")} emptyTitle="No clearance requests yet" emptyText="Propose a collaboration to begin." />
    </section>
    <section className="panel data-panel">
      <div className="panel-head"><div><h2>My agreements <span className="queue-count">{(records.agreements || []).length}</span></h2><p>Agreements you are drafting, have in review, or have signed.</p></div></div>
      <DataTable
        columns={columns}
        rows={records.agreements}
        onRowClick={(item) => navigate(`/agreements/${item.id}`)}
        emptyTitle="No agreements yet"
        emptyText="Approved clearances will appear here once you create a draft."
      />
    </section>
  </>;
}
