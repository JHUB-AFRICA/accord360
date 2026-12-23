import { Link } from "react-router-dom";
import { humanize } from "../lib/format.js";
import StatusBadge from "./StatusBadge.jsx";
import { statusLabel } from "../lib/workflow.js";

// Agreements and open proposals with one partner, in a single list.
export function existingWork(check, ownRequestId = null) {
  if (!check || check.failed) return [];
  return [
    ...(check.relationships || []).map((entry) => ({ ...entry, key: `agreement-${entry.id}`, link: `/agreements/${entry.id}` })),
    ...(check.open_clearances || []).filter((entry) => entry.id !== ownRequestId).map((entry) => ({ ...entry, key: `clearance-${entry.id}`, proposal: true }))
  ];
}

const statusText = (entry) => (entry.proposal ? `Proposal · ${statusLabel(entry.status)}` : statusLabel(entry.status));

// What a Researcher sees: enough to know whom to talk to, nothing more.
export function ExistingWorkNotice({ work }) {
  return <section className="partner-match-notice partner-match-notice-blocking full-span" aria-live="polite">
    <strong>JKUAT already has work with this partner</strong>
    <ul className="existing-work-list">{work.map((entry) => <li key={entry.key}><b>{entry.title}</b><span>{entry.researcher_name || "Researcher not recorded"} · {entry.department}</span><StatusBadge status={entry.status}>{statusText(entry)}</StatusBadge></li>)}</ul>
    <span>You can still send your proposal. Describe your own work clearly and Linkages will decide whether it is different. If you think it may be the same project, speak to the researcher above first.</span>
  </section>;
}

function Contact({ name, email }) {
  if (!name && !email) return <span>Not recorded</span>;
  return <>{name && <span>{name}</span>}{email && <span>{email}</span>}</>;
}

// What Linkages sees: the new proposal next to everything already under way.
export function ExistingWorkComparison({ item, check, work }) {
  if (!check) return <p className="helper-note">Checking for existing work with this partner…</p>;
  if (check.failed) return <p className="helper-note">Existing work could not be checked. Refresh the page before deciding.</p>;
  if (!work.length) return <section className="partner-match-notice"><strong>No one else at JKUAT is working with this partner</strong></section>;
  return <section className="existing-work-comparison">
    <strong>Compare with existing work: is this the same project?</strong>
    <div className="existing-work-scroll"><table>
      <thead><tr><th>Project</th><th>Researcher and college</th><th>Partner contact</th><th>Status</th></tr></thead>
      <tbody>
        <tr className="existing-work-current"><td><b>{item.title}</b><span>{item.purpose}</span></td><td><b>{item.requester?.full_name}</b><span>{item.requester?.department || "School not recorded"}</span></td><td><Contact name={item.contact_name} email={item.contact_email} /></td><td>This proposal</td></tr>
        {work.map((entry) => <tr key={entry.key}><td>{entry.link ? <Link to={entry.link}>{entry.title}</Link> : <b>{entry.title}</b>}<span>{entry.purpose || "No description recorded. Open the agreement to see the work."}</span></td><td><b>{entry.researcher_name || "Not recorded"}</b><span>{entry.department}</span></td><td><Contact name={entry.contact_name} email={entry.contact_email} /></td><td><StatusBadge status={entry.status}>{statusText(entry)}</StatusBadge></td></tr>)}
      </tbody>
    </table></div>
  </section>;
}
