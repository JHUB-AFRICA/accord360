import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { decideRenewal } from "../lib/backend.js";
import { formatDate, formatDateTime } from "../lib/format.js";
import { RENEWAL_ACTIONS, endsText, renewalLabel, renewalTone } from "../lib/renewal.js";
import StatusBadge from "./StatusBadge.jsx";

const UNDECIDED = [null, undefined, "renewal_requested", "renewal_not_wanted", "referred_to_director"];

// The renewal question on the agreement page: who has said what, and the one
// step this person can take now.
export default function RenewalPanel({ record, user, onRecordChange, onMessage, onArchive }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const state = record.renewal_state;
  const latest = [...(record.workflow_events || [])].filter((event) => RENEWAL_ACTIONS.includes(event.action) && event.action !== "renewal_reminder").sort((a, b) => b.id - a.id)[0];
  const ended = record.status === "expired";

  const canAnswer = user.role === "researcher" && record.researcher_id === user.id && [null, undefined, "renewal_requested", "renewal_not_wanted"].includes(state);
  const canDecide = user.role === "director_linkages" && UNDECIDED.includes(state);
  const canChase = user.role === "me" && !state;
  const canArchive = user.role === "me" && state === "renewal_declined" && (record.available_actions || []).includes("archive");

  async function step(action, needsNote, done) {
    if (needsNote && !note.trim()) return setError(needsNote);
    setBusy(action); setError("");
    try {
      onRecordChange(await decideRenewal(record.id, action, note.trim() || null));
      setNote("");
      onMessage(done);
    } catch (requestError) { setError(requestError.message); } finally { setBusy(""); }
  }

  const waiting = {
    undefined: "Waiting for the Researcher to say whether it should be renewed.",
    null: "Waiting for the Researcher to say whether it should be renewed.",
    renewal_requested: "Waiting for the Director's decision.",
    renewal_not_wanted: "Waiting for the Director's decision.",
    referred_to_director: "Waiting for the Director's decision.",
    renewal_approved: "The Director approved the renewal.",
    renewal_declined: ended ? "The Director decided not to renew it. M&E can archive it now." : `The Director decided not to renew it. M&E archives it after it ends on ${formatDate(record.end_date)}.`
  }[state ?? "null"];

  return <section className="panel renewal-panel">
    <div className="panel-head">
      <div><h2><CalendarClock size={18} /> Renewal</h2><p>{ended ? "Ended" : "Ends"} on {formatDate(record.end_date)}{endsText(record) ? `, ${endsText(record)}` : ""}. {waiting}</p></div>
      <StatusBadge tone={renewalTone(state)}>{renewalLabel(state)}</StatusBadge>
    </div>
    {latest?.comment && <div className="handoff-note renewal-note"><strong>{latest.actor?.full_name || "Accord360"}</strong><p>{latest.comment}</p><small>{formatDateTime(latest.created_at)}</small></div>}

    {(canAnswer || canDecide || canChase) && <div className="renewal-form">
      <label className="form-field"><span>{canAnswer ? "Why? *" : canDecide ? "Your reason (needed if you do not renew)" : "Note for the Director (needed to pass it on)"}</span>
        <textarea rows="3" maxLength="4000" value={note} onChange={(event) => setNote(event.target.value)} placeholder={canAnswer ? "For example: the second phase of the project starts next year." : canDecide ? "The Researcher and M&E will see this." : "For example: the Researcher has left JKUAT."} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="renewal-actions">
        {canAnswer && <>
          <button className="secondary-button" disabled={Boolean(busy)} onClick={() => step("no_renewal", "Say briefly why it does not need renewing.", "Your answer was sent to the Director.")}>No need to renew</button>
          <button className="primary-button" disabled={Boolean(busy)} onClick={() => step("request_renewal", "Say briefly why it should be renewed.", "Your renewal request was sent to the Director.")}>Yes, renew it</button>
        </>}
        {canDecide && <>
          <button className="danger-button" disabled={Boolean(busy)} onClick={() => step("decline_renewal", "Give the reason it will not be renewed.", "Decision recorded. The Researcher and M&E have been told.")}>Do not renew</button>
          <button className="primary-button" disabled={Boolean(busy)} onClick={() => step("approve_renewal", null, "Renewal approved. The Researcher has been told.")}>Renew</button>
        </>}
        {canChase && <>
          <button className="secondary-button" disabled={Boolean(busy)} onClick={() => step("remind", null, "Reminder sent to the Researcher.")}>Remind the Researcher</button>
          <button className="primary-button" disabled={Boolean(busy)} onClick={() => step("refer_to_director", "Tell the Director why the Researcher cannot answer.", "Passed to the Director.")}>Pass to the Director</button>
        </>}
      </div>
    </div>}
    {canArchive && <div className="renewal-actions"><button className="danger-button" onClick={onArchive}>Archive agreement</button></div>}
  </section>;
}
