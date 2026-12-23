import { ExternalLink, History } from "lucide-react";
import { actionLabel, formatDateTime } from "../lib/format.js";
import EmptyState from "./EmptyState.jsx";

// Linkages <-> Legal review stage. The review itself happens natively in the
// Google Doc (comments and edits) — Accord 360 doesn't mirror comment text.
// This panel links out to the Doc and shows the latest hand-off note; the
// full trail lives once, on the Status history tab. The actions (send to
// Legal, return, approve) are the server-derived available_actions buttons
// in the page header, not a duplicated matrix.
const HANDOFF_ACTIONS = new Set(["submit", "submit_to_director", "send_to_legal", "return_to_researcher", "return_to_linkages_admin", "resubmit", "approve", "request_legal_rereview"]);
// Once signed or stopped, Drive access for reviewers is revoked, so the
// Doc link would only lead to a permission error.
const CLOSED_STATUSES = new Set(["fully_executed", "expired", "archived", "withdrawn", "closed"]);

export default function ReviewPanel({ record, onShowHistory }) {
  const handoffs = (record.workflow_events || []).filter((event) => HANDOFF_ACTIONS.has(event.action)).slice().reverse();
  const latest = handoffs[0];
  const showDocLink = record.template_copy_url && !CLOSED_STATUSES.has(record.status);

  return (
    <section className="panel legal-comparison-panel">
      <div className="panel-head">
        <div><h2>Review</h2><p>Linkages and Legal review and comment directly in the Google Doc. Accord 360 tracks who has the agreement and each hand-off, not the comment text.</p></div>
        {showDocLink && <a className="secondary-button compact-button" href={record.template_copy_url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Open in Google Docs</a>}
      </div>
      {latest
        ? <div className="latest-handoff">
            <span className="section-kicker">Latest hand-off</span>
            <strong>{actionLabel(latest.action)} · {latest.actor?.full_name || "System"}</strong>
            <p>{latest.comment || "No note was left."}</p>
            <small>{formatDateTime(latest.created_at)}</small>
            {handoffs.length > 1 && onShowHistory && <button className="text-button" onClick={onShowHistory}><History size={14} /> See all {handoffs.length} hand-offs in Status history</button>}
          </div>
        : <EmptyState compact title="No hand-offs yet" text="Hand-offs between the Researcher, Linkages and Legal will appear here." />}
    </section>
  );
}
