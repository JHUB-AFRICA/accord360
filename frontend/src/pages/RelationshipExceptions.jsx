import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Send, ShieldAlert, Undo2, XCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { actOnRelationshipException, listRelationshipExceptions } from "../lib/backend.js";
import { formatDateTime, humanize } from "../lib/format.js";
import ErrorState from "../components/ErrorState.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";
import EmptyState from "../components/EmptyState.jsx";
import { statusLabel } from "../lib/workflow.js";

const copy = {
  researcher: { eyebrow: "Institutional relationship guard", title: "Relationship guidance", description: "Track requests for a separate agreement where JKUAT already has a live or pending relationship with the same partner." },
  linkages_admin: { eyebrow: "Institutional relationship guard", title: "Relationship guidance queue", description: "Review why a separate agreement may be needed, then return it for clarification or submit it to the Director." },
  director_linkages: { eyebrow: "Institutional relationship guard", title: "Relationship decision queue", description: "Approve or decline requests for an additional agreement with an existing institutional partner." }
};

function actionFor(item, role) {
  if (role === "researcher" && item.status === "returned_to_researcher") return { action: "resubmit", label: "Resubmit to Linkages", icon: Send, required: true };
  if (role === "linkages_admin" && item.status === "requested") return { action: "submit_to_director", label: "Submit to Director", icon: Send };
  if (role === "director_linkages" && item.status === "director_review") return { action: "approve", label: "Approve distinct agreement", icon: CheckCircle2 };
  return null;
}

export default function RelationshipExceptions() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [comments, setComments] = useState({});
  const [busy, setBusy] = useState("");
  const heading = copy[user.role] || copy.researcher;
  const load = useCallback(() => { setError(""); listRelationshipExceptions().then(setItems).catch((requestError) => setError(requestError.message)); }, []);
  useEffect(() => { load(); }, [load]);

  async function act(item, action) {
    const comment = (comments[item.id] || "").trim();
    if (action.required && comment.length < 10) return setError("Provide an updated explanation before resubmitting this request.");
    setBusy(`${item.id}:${action.action}`); setError("");
    try {
      const updated = await actOnRelationshipException(item.id, action.action, comment);
      setItems((rows) => rows.map((row) => row.id === updated.id ? updated : row));
      setMessage(action.action === "approve" ? "The researcher can now create this exact approved agreement." : "The relationship request has been updated.");
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(""); }
  }

  async function secondaryAction(item, action, label) {
    setBusy(`${item.id}:${action}`); setError("");
    try {
      const updated = await actOnRelationshipException(item.id, action, comments[item.id] || "");
      setItems((rows) => rows.map((row) => row.id === updated.id ? updated : row));
      setMessage(label);
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(""); }
  }

  if (error && !items) return <><PageHeader {...heading} /><ErrorState message={error} onRetry={load} /></>;
  if (!items) return <LoadingState label="Loading relationship guidance" />;
  const requestedStatus = searchParams.get("status");
  const focus = Number(searchParams.get("focus"));
  const visibleItems = requestedStatus ? items.filter((item) => item.status === requestedStatus) : items;

  return <>
    <Toast message={message} onClose={() => setMessage("")} />
    <Toast message={error} type="error" onClose={() => setError("")} />
    <PageHeader {...heading} />
    <section className="relationship-queue">
      {visibleItems.length ? visibleItems.map((item) => {
        const primary = actionFor(item, user.role); const PrimaryIcon = primary?.icon || Send;
        const canReturn = user.role === "linkages_admin" && item.status === "requested";
        const canDecline = user.role === "director_linkages" && item.status === "director_review";
        return <article className={`panel relationship-case ${item.id === focus ? "relationship-focus" : ""}`} key={item.id}>
          <header><div><span className="case-kicker">Request #{item.id} · {item.partner?.name}</span><h2>{item.title}</h2><p>{item.agreement_instrument} · {item.department} · requested by {item.requester?.full_name}</p></div><StatusBadge status={item.status}>{statusLabel(item.status)}</StatusBadge></header>
          <div className="relationship-case-grid"><div><span>Researcher’s rationale</span><p>{item.reason}</p></div><div><span>Timeline</span><p>Submitted {formatDateTime(item.created_at)}<br />Last updated {formatDateTime(item.updated_at)}</p></div></div>
          {(item.admin_comment || item.director_comment) && <div className="relationship-comments"><strong>{item.director_comment ? "Director decision" : "Linkages Admin note"}</strong><p>{item.director_comment || item.admin_comment}</p></div>}
          {(primary || canReturn || canDecline) && <footer><label htmlFor={`comment-${item.id}`}>{primary?.required ? "Updated explanation" : "Decision note (recommended)"}</label><textarea id={`comment-${item.id}`} value={comments[item.id] || ""} onChange={(event) => setComments((values) => ({ ...values, [item.id]: event.target.value }))} placeholder={primary?.required ? "Explain how the proposal addresses the requested clarification." : "Add the reason for this decision or hand-off."} maxLength="4000" /><div className="case-actions">{canReturn && <button className="secondary-button" type="button" disabled={Boolean(busy)} onClick={() => secondaryAction(item, "return_to_researcher", "Returned to the researcher for clarification.")}><Undo2 size={16} /> Return for clarification</button>}{canDecline && <button className="danger-button" type="button" disabled={Boolean(busy)} onClick={() => secondaryAction(item, "decline", "The request has been declined.")}><XCircle size={16} /> Decline</button>}{primary && <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={() => act(item, primary)}><PrimaryIcon size={16} /> {busy === `${item.id}:${primary.action}` ? "Saving…" : primary.label}</button>}</div></footer>}
        </article>;
      }) : <section className="panel"><EmptyState icon={ShieldAlert} title="No relationship guidance requests" text={requestedStatus ? "No requests match this queue." : user.role === "researcher" ? "When an existing partner blocks a new agreement, your request will appear here." : "No additional-agreement requests are waiting for your office."} /></section>}
    </section>
  </>;
}
