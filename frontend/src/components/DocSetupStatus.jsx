import { useState } from "react";
import { AlertTriangle, Check, CircleDot, Loader2, RefreshCw } from "lucide-react";
import { retryDriveSetup } from "../lib/backend.js";

// The Google Doc is copied and shared in the background after an agreement
// (or renewal) is created. This card shows the real progress, then gets out
// of the way: it renders nothing once the Doc is ready.
export const DOC_SETUP_BUSY = new Set(["pending", "creating_doc", "sharing"]);
// Matches MAX_AUTO_ATTEMPTS in backend/app/modules/agreements/drive_setup.py.
export const DOC_SETUP_AUTO_ATTEMPTS = 5;

const STEPS = [
  ["creating_doc", "Creating the Google Doc"],
  ["sharing", "Sharing it with you and the partner"]
];

export default function DocSetupStatus({ record, user, onRecordChange }) {
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const status = record?.drive_status || "ready";
  if (status === "ready" || user.role === "dvc_rpe") return null;

  if (status === "failed") {
    const canRetry = user.role === "linkages_admin" || (user.role === "researcher" && record.researcher_id === user.id);
    async function retry() {
      setRetrying(true);
      setError("");
      try { onRecordChange(await retryDriveSetup(record.id)); }
      catch (requestError) { setError(requestError.message); }
      finally { setRetrying(false); }
    }
    return <div className="inline-alert warning doc-setup">
      <AlertTriangle size={18} />
      <div>
        <strong>The Google Doc could not be prepared</strong>
        <p>{record.drive_error || "Google Drive did not respond as expected."} Nothing is lost: the agreement is saved.{" "}
          {Number(record.drive_attempts || 0) < DOC_SETUP_AUTO_ATTEMPTS ? "Accord360 will try again by itself in a moment." : "Accord360 has stopped trying by itself; use Try again, or ask Linkages if it keeps failing."}</p>
        {error && <p className="field-error">{error}</p>}
        {canRetry && <button className="secondary-button compact-button" onClick={retry} disabled={retrying}><RefreshCw size={15} /> {retrying ? "Trying again…" : "Try again now"}</button>}
      </div>
    </div>;
  }

  const current = status === "pending" ? 0 : STEPS.findIndex(([key]) => key === status);
  return <div className="inline-alert info doc-setup" role="status" aria-live="polite">
    <Loader2 size={18} className="spin" />
    <div>
      <strong>Preparing the Google Doc</strong>
      <p>This usually takes 10–20 seconds. You can stay on this page; it updates by itself. Google will also email you the link.</p>
      <ol className="doc-setup-steps">
        {STEPS.map(([key, label], index) => {
          const state = index < current ? "done" : index === current ? "current" : "todo";
          return <li key={key} className={`is-${state}`}>{state === "done" ? <Check size={14} /> : state === "current" ? <CircleDot size={14} /> : <span className="step-dot" />}{label}</li>;
        })}
      </ol>
    </div>
  </div>;
}
