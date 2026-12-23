// Where the renewal question for an agreement's current term stands.
// The Researcher answers, the Director decides, M&E archives.
export const RENEWAL_ACTIONS = ["renewal_requested", "renewal_not_wanted", "renewal_referred", "renewal_approved", "renewal_declined", "renewal_reminder"];

export function renewalLabel(state) {
  return {
    renewal_requested: "Researcher wants it renewed",
    renewal_not_wanted: "Researcher says no need to renew",
    referred_to_director: "Passed to the Director",
    renewal_approved: "Director approved renewal",
    renewal_declined: "Will not be renewed"
  }[state] || "Waiting for the Researcher";
}

export function renewalTone(state) {
  return { renewal_approved: "green", renewal_declined: "red", renewal_requested: "blue", renewal_not_wanted: "orange", referred_to_director: "blue" }[state] || "yellow";
}

export function endsText(record) {
  const days = record.days_to_expiry;
  if (!Number.isFinite(days)) return "";
  if (days < 0) return `ended ${-days} day${days === -1 ? "" : "s"} ago`;
  if (days === 0) return "ends today";
  return `ends in ${days} day${days === 1 ? "" : "s"}`;
}

// A renewal goes round the usual drafting path on the same record. While it
// does, the signed term it replaces stays in force.
const SIGNED_STATUSES = new Set(["fully_executed", "expired", "archived", "withdrawn", "closed"]);

export function isRenewing(record) {
  return Number(record?.renewal_round) > 0 && !SIGNED_STATUSES.has(record.status);
}

export function renewalStatusText(record) {
  const base = { approved_for_signing: "Approved for re-signing", awaiting_signatures: "Re-signing" }[record.status];
  return isRenewing(record) && base ? base : null;
}
