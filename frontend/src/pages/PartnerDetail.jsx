import { ArrowLeft, Building2, Globe, Mail, MapPin, ShieldCheck, Tags, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getPartner, listAgreements } from "../lib/backend.js";
import { partnerTypeLabel } from "../lib/partnerTypes.js";
import { statusLabel } from "../lib/workflow.js";
import { formatDate } from "../lib/format.js";

export default function PartnerDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [record, setRecord] = useState(null);
  const [agreements, setAgreements] = useState([]);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const canVerify = ["linkages_admin", "director_linkages"].includes(user.role);

  const load = useCallback(() => {
    setError("");
    Promise.all([getPartner(id), listAgreements()])
      .then(([partner, agreementList]) => {
        if (!partner) throw new Error("Partner not found.");
        setRecord(partner);
        setAgreements(agreementList.filter((agreement) => Number(agreement.partner_id) === Number(id)));
      })
      .catch((requestError) => setError(requestError.message));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const agreementColumns = useMemo(() => [
    { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><Link className="text-link" to={`/agreements/${item.id}`}>{item.title}</Link>{item.reference && <span>{item.reference}</span>}</div> },
    { key: "agreement_type", label: "Type", render: (item) => <StatusBadge tone="blue">{item.agreement_type}</StatusBadge> },
    { key: "status", label: "Status", render: (item) => <StatusBadge status={item.status} /> },
    { key: "updated_at", label: "Updated", render: (item) => formatDate(item.updated_at) }
  ], []);

  if (error) return <><PageHeader eyebrow="Partner profile" title="Unable to load partner" /><ErrorState message={error} onRetry={load} /></>;
  if (!record) return <LoadingState label="Loading partner profile" />;

  return <>
    <PageHeader eyebrow="Partner profile" title={record.name} description={`${partnerTypeLabel(record.partner_type, record.industry_domain)} · ${record.country || "Country not classified"}`} actions={<><button className="secondary-button" onClick={() => navigate(-1)}><ArrowLeft size={17} /> Back</button>{canVerify && <Link className="primary-button" to={`/partners/${record.id}/verify`}>Review status</Link>}</>} meta={<StatusBadge status={record.status} />} />
    <div className="detail-grid">
      <section className="panel detail-main-card"><div className="partner-profile-head panel-head"><span className="large-partner-icon"><Building2 /></span><div><h2>Institution overview</h2><p>Verified identity and geography used consistently across portfolio reporting.</p></div></div><div className="contact-grid"><article><MapPin /><div><span>Country</span><strong>{record.country || "Not classified"}</strong></div></article><article><MapPin /><div><span>Region</span><strong>{record.region || "Not classified"}</strong></div></article><article><Building2 /><div><span>Partner type</span><strong>{partnerTypeLabel(record.partner_type, record.industry_domain)}</strong></div></article><article><ShieldCheck /><div><span>Status</span><strong>{statusLabel(record.status)}</strong></div></article>{record.website && <article><Globe /><div><span>Website</span><strong><a className="text-link" href={/^https?:\/\//i.test(record.website) ? record.website : `https://${record.website}`} target="_blank" rel="noreferrer">{record.website}</a></strong></div></article>}{record.aliases && <article><Tags /><div><span>Also known as</span><strong>{record.aliases}</strong></div></article>}</div><hr /><h3>Primary contact</h3><div className="contact-grid"><article><UserRound /><div><span>Contact person</span><strong>{record.contact_name || "Not recorded"}</strong></div></article><article><Mail /><div><span>Email</span><strong>{record.contact_email || "Not recorded"}</strong></div></article><article><UserRound /><div><span>Legal counterpart</span><strong>{record.legal_counterpart || "Not recorded"}</strong></div></article><article><UserRound /><div><span>Partner liaison</span><strong>{record.liaison || "Not recorded"}</strong></div></article></div></section>
      <aside className="panel detail-side-card"><div className="panel-head"><div><h2>Data readiness</h2></div></div><div className="readiness-list"><span className={record.classification_complete ? "done" : ""}><ShieldCheck /> Partner type and country classified</span><span className={record.contact_email ? "done" : ""}><ShieldCheck /> Contact email recorded</span><span className={record.legal_counterpart ? "done" : ""}><ShieldCheck /> Legal counterpart recorded</span><span className={record.liaison ? "done" : ""}><ShieldCheck /> Liaison recorded</span></div><hr /><h3>Portfolio</h3><dl className="aside-summary"><div><dt>Visible agreements</dt><dd>{record.total_agreements}</dd></div><div><dt>Active agreements</dt><dd>{record.active_agreements}</dd></div><div><dt>In pipeline</dt><dd>{record.pipeline_agreements}</dd></div><div><dt>Clearances pending</dt><dd>{record.pending_clearance_requests}</dd></div><div><dt>Instruments</dt><dd>{record.agreement_instruments.length ? record.agreement_instruments.join(", ") : "None"}</dd></div></dl></aside>
    </div>
    <section className="panel data-panel"><div className="panel-head"><div><h2>Agreement history</h2><p>Agreements with this partner that you can see.</p></div></div><DataTable columns={agreementColumns} rows={agreements} emptyTitle="No visible agreements linked to this partner" /></section>
  </>;
}
