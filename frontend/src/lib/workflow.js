// The 9 real agreement statuses (REBUILD_BRIEF.md Section 2.2), in order.
export const WORKFLOW_STATUSES = [
  "draft_generated", "linkages_admin_review", "director_linkages_review", "legal_review", "returned_to_researcher",
  "approved_for_signing", "awaiting_signatures",
  "fully_executed", "expired", "archived"
];

// Agreements that were stopped before signing. Kept on record, read-only.
export const STOPPED_STATUSES = ["withdrawn", "closed"];

export const STATUS_LABELS = {
  used: "Agreement created",
  final_locked: "Final, locked",
  draft_generated: "Draft generated",
  linkages_admin_review: "Linkages Admin review",
  director_linkages_review: "Director of Linkages review",
  legal_review: "Legal review",
  returned_to_researcher: "Returned to Researcher",
  approved_for_signing: "Approved for signing",
  awaiting_signatures: "Awaiting signatures",
  fully_executed: "Fully executed",
  expired: "Expired",
  archived: "Archived",
  withdrawn: "Withdrawn by Researcher",
  closed: "Closed by Linkages",
  open: "Open",
  resolved: "Resolved",
  active: "Active",
  under_review: "Under review",
  additional_information_required: "Needs more information",
  rejected: "Rejected"
};

export const STATUS_TONES = {
  draft_generated: "slate",
  linkages_admin_review: "yellow",
  director_linkages_review: "blue",
  legal_review: "yellow",
  returned_to_researcher: "orange",
  approved_for_signing: "blue",
  awaiting_signatures: "blue",
  fully_executed: "green",
  expired: "orange",
  archived: "slate",
  withdrawn: "slate",
  closed: "red",
  open: "orange",
  resolved: "green",
  active: "green",
  under_review: "yellow",
  additional_information_required: "orange",
  rejected: "red"
};

export const RISK_TONES = { low: "green", medium: "yellow", high: "orange", critical: "red" };

// Whose turn it is at each status (REBUILD_BRIEF.md Section 2.3/2.4 — mirrors
// the permission matrix already enforced server-side in access.py/TRANSITIONS,
// not a separate guess). Terminal/locked statuses have no responsible party.
export const STATUS_RESPONSIBLE = {
  draft_generated: "Researcher — finish drafting with the partner, then submit to Linkages",
  linkages_admin_review: "Linkages Admin — classify and review, then return to the Researcher or submit to the Director",
  director_linkages_review: "Director of Linkages — return to Admin or send to Legal",
  legal_review: "Legal — comment on the Doc, then approve or return to Linkages Admin",
  returned_to_researcher: "Researcher — address Linkages' comments in the Doc, then resubmit",
  approved_for_signing: "Linkages Office — approved by Legal; start the signing process",
  awaiting_signatures: "Linkages Office — coordinate physical signing, then upload the signed scan",
  fully_executed: "No one — fully executed and locked",
  expired: "M&E — update or archive",
  archived: "No one — archived",
  withdrawn: "No one — withdrawn by the Researcher",
  closed: "No one — closed by Linkages"
};

export function statusLabel(status) {
  if (STATUS_LABELS[status]) return STATUS_LABELS[status];
  const text = String(status || "Unknown").replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function statusResponsible(status) {
  return STATUS_RESPONSIBLE[status] || "Not applicable";
}
