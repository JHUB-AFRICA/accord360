// The API sends UTC datetimes without a zone ("2026-12-23T05:01:07"), which
// the browser would read as local time. Date-only values stay as they are.
export function parseServerDate(value) {
  if (typeof value === "string" && value.includes("T") && !/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return new Date(`${value}Z`);
  return new Date(value);
}

export function formatDate(value, options = {}) {
  if (!value) return "—";
  const date = parseServerDate(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "short", year: "numeric", ...options }).format(date);
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = parseServerDate(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

export function formatCurrency(value, compact = false) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(Number(value));
}

export function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "A";
}

export function humanize(value = "") {
  return String(value).replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function daysUntil(value) {
  if (!value) return null;
  const target = parseServerDate(value);
  const today = new Date();
  return Math.ceil((target.setHours(0, 0, 0, 0) - today.setHours(0, 0, 0, 0)) / 86400000);
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
export function formatNumber(value, options = {}) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? new Intl.NumberFormat("en-KE", options).format(number)
    : "—";
}

// Plain-English past-tense labels for workflow and clearance events, so the
// history reads "Sent to Legal" rather than the raw "Send To Legal" enum.
const ACTION_LABELS = {
  create: "Created",
  submit: "Submitted to Linkages",
  resubmit: "Resubmitted to Linkages",
  submit_to_director: "Sent to the Director",
  send_to_legal: "Sent to Legal",
  return_to_researcher: "Returned to the researcher",
  return_to_linkages_admin: "Returned to Linkages Admin",
  request_legal_rereview: "Sent back for Legal re-review",
  approve: "Approved",
  reject: "Declined",
  start_signing: "Signing started",
  upload_final_signed_scan: "Signed agreement uploaded",
  mark_fully_executed: "Marked fully executed",
  renewal_started: "Renewal started",
  archive: "Archived",
  withdraw: "Withdrawn",
  close: "Closed",
  recommend: "Recommended",
  use: "Agreement created"
};

export function actionLabel(action = "") {
  return ACTION_LABELS[action] || humanize(action);
}
