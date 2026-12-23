import { ArrowLeft, CheckCircle2, SearchCheck, UserCheck, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ErrorState from "../components/ErrorState.jsx";
import LoadingState from "../components/LoadingState.jsx";
import Modal from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";
import EmptyState from "../components/EmptyState.jsx";
import { formatDateTime } from "../lib/format.js";
import { statusLabel } from "../lib/workflow.js";
import { getPartner, listPartnerReviews, reviewPartner } from "../lib/backend.js";

export default function PartnerVerification() {
  const { id } = useParams();
  const [record, setRecord] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [decision, setDecision] = useState(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(() => Promise.all([getPartner(id), listPartnerReviews(id)]).then(([partner, reviewHistory]) => {
    if (!partner) throw new Error("Partner not found.");
    setRecord(partner);
    setReviews(reviewHistory);
  }).catch((requestError) => setError(requestError.message)), [id]);

  useEffect(() => { load(); }, [load]);

  async function submitDecision() {
    if (!reason.trim()) {
      setError("A mandatory reason is required for every review decision.");
      return;
    }
    const status = decision === "approve" ? "active" : decision === "request_info" ? "additional_information_required" : "rejected";
    setSubmitting(true);
    try {
      const review = await reviewPartner(record.id, status, reason.trim());
      setRecord({ ...record, status: review.new_status });
      setReviews((current) => [review, ...current]);
      setMessage(`Partner status updated to ${status}. Review note: ${reason.trim()}`);
      setDecision(null);
      setReason("");
      setTimeout(() => navigate(`/partners/${record.id}`), 600);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (error && !record) return <><PageHeader eyebrow="Partner review" title="Unable to load partner" /><ErrorState message={error} onRetry={load} /></>;
  if (!record) return <LoadingState label="Loading partner review workspace" />;

  return <>
    <Toast message={message} onClose={() => setMessage("")} /><Toast message={error} type="error" onClose={() => setError("")} />
    <PageHeader eyebrow="Partner status review" title="Partner verification workspace" description={`${record.name} · ${record.country}`} actions={<Link className="secondary-button" to={`/partners/${record.id}`}><ArrowLeft size={17} /> Partner profile</Link>} meta={<StatusBadge status={record.status} />} />
    <div className="detail-grid align-start">
      <section className="panel detail-main-card"><div className="panel-head"><div><h2>Institutional record</h2><p>The partner details on record. Check them before you decide.</p></div></div><div className="verification-summary"><article><span>Partner type</span><strong>{record.partner_type}</strong></article><article><span>Sector</span><strong>{record.sector}</strong></article><article><span>Country</span><strong>{record.country}</strong></article><article><span>Primary contact</span><strong>{record.contact_name || "Not recorded"}</strong><small>{record.contact_email || "No email"}</small></article></div></section>
      <aside className="panel detail-side-card"><h2>Available checks</h2><div className="verification-checklist"><div className={record.name ? "passed" : "flagged"}><CheckCircle2 /><span>Institution name recorded</span></div><div className={record.sector ? "passed" : "flagged"}><CheckCircle2 /><span>Sector recorded</span></div><div className={record.country ? "passed" : "flagged"}><CheckCircle2 /><span>Country recorded</span></div><div className={record.contact_email ? "passed" : "flagged"}><CheckCircle2 /><span>Contact email recorded</span></div></div></aside>
    </div>
    <section className="panel decision-desk"><div><span className="section-kicker">Status decision</span><h2>Update the partner record</h2><p>Every decision is recorded with the reviewer, the time, the previous status and your reason.</p></div><div className="decision-buttons">{record.status !== "active" && <button className="primary-button" onClick={() => setDecision("approve")}><UserCheck size={17} /> Mark active</button>}<button className="secondary-button" onClick={() => setDecision("request_info")}><SearchCheck size={17} /> Request information</button><button className="danger-button" onClick={() => setDecision("reject")}><XCircle size={17} /> Reject</button></div></section>
    <section className="panel"><div className="panel-head"><div><span className="section-kicker">Accountability trail</span><h2>Review decision history</h2></div></div>{reviews.length ? <div className="activity-list">{reviews.map((review) => <article className="activity-item" key={review.id}><div><strong>{review.old_status ? statusLabel(review.old_status) : "No previous status"} → {statusLabel(review.new_status)}</strong><p>{review.reason}</p></div><small>{review.reviewer?.full_name || "Reviewer"} · {formatDateTime(review.created_at)}</small></article>)}</div> : <EmptyState compact title="No review decisions yet" text="Decisions on this partner, with their reasons, will be listed here." />}</section>
    <Modal open={Boolean(decision)} onClose={() => setDecision(null)} title={decision === "approve" ? "Mark partner active" : decision === "reject" ? "Reject partner" : "Request additional information"} description="This decision and reason will be stored in the partner review history." footer={<><button className="secondary-button" onClick={() => setDecision(null)}>Cancel</button><button className={decision === "reject" ? "danger-button" : "primary-button"} disabled={submitting} onClick={submitDecision}>{submitting ? "Saving…" : "Confirm decision"}</button></>}><label className="form-field"><span>Mandatory review reason *</span><textarea rows="5" value={reason} onChange={(event) => setReason(event.target.value)} /></label></Modal>
  </>;
}
