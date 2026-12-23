import { AlertTriangle, ArrowLeft, CalendarClock, Check, CheckCircle2, Clock3, ExternalLink, Eye, FileSpreadsheet, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AgreementDetailsForm, HandoffNote } from "../components/AgreementCorrections.jsx";
import { CommitteeList, CommitteeRequest } from "../components/CommitteePanel.jsx";
import DocumentRepository from "../components/DocumentRepository.jsx";
import ErrorState from "../components/ErrorState.jsx";
import LegalReviewPanel from "../components/LegalReviewPanel.jsx";
import RenewalPanel from "../components/RenewalPanel.jsx";
import RenewalTag from "../components/RenewalTag.jsx";
import { isRenewing, renewalStatusText } from "../lib/renewal.js";
import LoadingState from "../components/LoadingState.jsx";
import Modal from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";
import WorkflowTimeline from "../components/WorkflowTimeline.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getAgreement, getDriveAccessStatus, getProgressSchedule, listReferenceData, reconcileDriveAccess, submitProgress, transitionAgreement, updateAgreement } from "../lib/backend.js";
import { actionLabel as eventLabel, formatDate, formatDateTime, humanize } from "../lib/format.js";
import EmptyState from "../components/EmptyState.jsx";
import DocSetupStatus, { DOC_SETUP_AUTO_ATTEMPTS, DOC_SETUP_BUSY } from "../components/DocSetupStatus.jsx";
import { STOPPED_STATUSES, statusLabel } from "../lib/workflow.js";

const CLOSED_STATUSES = new Set(["fully_executed", "expired", "archived", "withdrawn", "closed"]);

const ALL_TABS = [
  ["overview", "Overview"], ["workflow", "Workflow"], ["documents", "Documents"],
  ["corrections", "Review"], ["monitoring", "Progress"], ["history", "Status history"]
];

// Researchers only need to see where their agreement stands (Workflow
// already shows that) and submit progress updates — the internal
// Linkages/Legal back-and-forth and the raw status-transition log aren't
// theirs to see.
function tabsForRole(role) {
  if (role === "researcher") return ALL_TABS.filter(([key]) => !["corrections", "history"].includes(key));
  // Executive oversight is document-free: no Documents or Review tabs.
  if (role === "dvc_rpe") return ALL_TABS.filter(([key]) => !["documents", "corrections"].includes(key));
  return ALL_TABS;
}

// Each role lands on the tab that matches what they're there to do, instead
// of a generic "overview" everyone has to click past. An explicit
// `defaultTab` prop (e.g. Legal's dedicated /legal/:id route) always wins.
// Linkages is the one role that acts from two different tabs depending on
// where the agreement currently is, so their default depends on status too.
function roleDefaultTab(role, status) {
  if (["linkages_admin", "director_linkages"].includes(role)) {
    if (status === "awaiting_signatures") return "documents";
    return ["fully_executed", "expired", "archived", "withdrawn", "closed"].includes(status) ? "overview" : "corrections";
  }
  return { legal: "corrections", me: "monitoring", researcher: "overview" }[role] || "overview";
}

const ACTION_LABELS = {
  submit: "Submit to Linkages",
  submit_to_director: "Submit to Director",
  send_to_legal: "Send to Legal",
  return_to_researcher: "Return to Researcher",
  return_to_linkages_admin: "Return to Linkages Admin",
  request_legal_rereview: "Request Director re-review",
  resubmit: "Resubmit to Linkages",
  approve: "Approve",
  start_signing: "Start signing",
  archive: "Archive agreement",
  withdraw: "Withdraw agreement",
  close: "Close agreement"
};

// From Legal approval until the signed upload, the Doc is locked: the API
// withholds its link, and "send_to_legal" means "send it back to Legal"
// (only offered when the Doc changed after approval).
const DOC_LOCKED_STATUSES = new Set(["approved_for_signing", "awaiting_signatures"]);

// While Linkages or Legal holds the agreement, the Researcher can read the Doc
// but not edit it. Accord360 sets this in Google Drive as well.
const REVIEWED_BY = { linkages_admin_review: "Linkages", director_linkages_review: "the Director of Linkages", legal_review: "Legal" };
const REASON_REQUIRED = new Set(["return_to_researcher", "return_to_linkages_admin", "withdraw", "close", "resubmit"]);
// The Researcher only confirms when submitting; there is nothing to explain yet.
const NO_NOTE_ACTIONS = new Set(["submit"]);
const STOP_ACTIONS = new Set(["withdraw", "close"]);
const REASON_LABELS = {
  withdraw: ["Why are you withdrawing it? *", "Linkages will see this note."],
  close: ["Why is it being closed? *", "The Researcher will see this note."],
  archive: ["Archive note (optional)", "For example: filed with the signed copy."],
  resubmit: ["What did you change? *", "For example: I corrected the title and changed the duration to three years, as you asked."],
  submit_to_director: ["Note for the Director (optional)", "Anything the Director should know before deciding."],
  return_to_researcher: ["What needs to change? *", "The Researcher will see this note."],
  return_to_linkages_admin: ["What needs to change? *", "Add context for this decision."]
};

function actionLabel(key, status, renewing = false) {
  if (renewing && STOP_ACTIONS.has(key)) return "Stop the renewal";
  if (key === "send_to_legal" && DOC_LOCKED_STATUSES.has(status)) return "Send back to Legal";
  return ACTION_LABELS[key] || humanize(key);
}

function actionHelp(key, status, renewing = false) {
  if (renewing && STOP_ACTIONS.has(key)) {
    return "Only the renewal stops. The signed agreement stays in force until its end date and will not be renewed; M&E then archives it. The renewal draft becomes read-only.";
  }
  if (key === "send_to_legal" && DOC_LOCKED_STATUSES.has(status)) {
    return "The Google Doc changed after Legal approved it. This cancels the approval, gives Legal edit access again and notifies them to review it before signing.";
  }
  return ACTION_HELP[key];
}

// What each action does, shown in its confirm box so nobody has to guess.
const ACTION_HELP = {
  send_to_legal: "Legal gets edit access to the Google Doc and is notified. You keep your access.",
  return_to_researcher: "The Researcher is sent your note and can edit the Google Doc again.",
  return_to_linkages_admin: "Legal's access to the Google Doc is removed and Linkages Admin is notified.",
  approve: "Legal's access to the Google Doc is removed and Linkages is told the agreement is ready for signing.",
  resubmit: "Please tell Linkages briefly what you changed, so they can check it quickly. You can read the Google Doc during review, but not edit it.",
  submit_to_director: "Check the partnership category, then send the agreement to the Director for a decision. You keep your access to the Google Doc.",
  withdraw: "The agreement stops here and Linkages is told why. Nothing is deleted: the record stays, the Google Doc becomes read-only, and the partner is free for new work. This cannot be undone.",
  archive: "The Director decided not to renew this agreement. Archiving files it as finished: it stays in the records, read-only, and can always be found.",
  close: "The agreement stops here and the Researcher is told why. Nothing is deleted: the record stays, the Google Doc becomes read-only, and the partner is free for new work. This cannot be undone."
};

// The one thing each role is here to do at each status: open the Doc, then
// press one clear button. Shown as a focused panel; everything else is
// tucked under "More details". Buttons come from the server's
// available_actions, this only decides the wording and which ones to feature.
function focusFor(role, status) {
  if (role === "linkages_admin" && status === "linkages_admin_review") return { title: "Admin review", text: "Review the Google Doc, then return it to the Researcher or submit it to the Director. You confirm the partnership category when you submit.", actions: ["submit_to_director", "return_to_researcher"] };
  if (role === "director_linkages" && status === "director_linkages_review") return { title: "Director decision", text: "Review the Admin-classified agreement, then return it to Admin or send it to Legal.", actions: ["send_to_legal", "return_to_linkages_admin"] };
  if (role === "legal" && status === "legal_review") return { title: "Legal review", text: "Open the Google Doc and comment or edit as needed, then approve it or return it to Linkages Admin.", actions: ["approve", "return_to_linkages_admin"] };
  if (role === "researcher" && status === "returned_to_researcher") return { title: "Changes requested", text: "Make the changes below, in the Google Doc or in the agreement details, then resubmit.", actions: ["resubmit"] };
  if (["linkages_admin", "director_linkages"].includes(role) && status === "approved_for_signing") return { title: "Approved by Legal", text: "Legal has approved this agreement and the Google Doc is now locked. Start signing to download the approved signing copy.", actions: ["start_signing", "send_to_legal", "request_legal_rereview"] };
  return null;
}

function InfoItem({ label, children }) {
  return <div className="info-item"><span>{label}</span><strong>{children || "—"}</strong></div>;
}

// What each office does next on a renewal, in plain words.
const RENEWAL_STEP = {
  researcher: {
    draft_generated: "The Director approved the renewal. Update this new copy of the Google Doc with the partner, then submit it to Linkages.",
    returned_to_researcher: "Linkages returned the renewal draft. Make the changes, then resubmit."
  },
  linkages_admin: {
    linkages_admin_review: "This is a renewal of an existing agreement, not a new one. Review the redraft, then submit it to the Director.",
    approved_for_signing: "Legal approved the renewal. Start re-signing.",
    awaiting_signatures: "Collect the new signatures, then upload the re-signed copy. The new term starts the day after the current one ends."
  },
  director_linkages: {
    director_linkages_review: "This is a renewal of an existing agreement, not a new one. Review it and send it to Legal."
  },
  legal: {
    legal_review: "This is a renewal of an existing agreement. Review the redraft as usual."
  }
};

const QUARTER_TONES = { submitted: "green", overdue: "red", due_soon: "orange", open: "blue", in_progress: "slate" };
const QUARTER_ICONS = { submitted: CheckCircle2, overdue: AlertTriangle, due_soon: CalendarClock, open: CalendarClock, in_progress: Clock3 };

function quarterStatusText(row) {
  if (row.status === "overdue") return `Overdue by ${row.days_overdue} day${row.days_overdue === 1 ? "" : "s"}`;
  return { submitted: "Submitted", due_soon: "Due soon", open: "Waiting for report", in_progress: "Quarter in progress" }[row.status];
}

export default function AgreementDetail({ defaultTab }) {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [record, setRecord] = useState(null);
  const [driveAccess, setDriveAccess] = useState(null);
  const [repairingDriveAccess, setRepairingDriveAccess] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState("");
  const [partnerInput, setPartnerInput] = useState(false);
  const [unsavedDetails, setUnsavedDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [progressForm, setProgressForm] = useState({ reporting_period: searchParams.get("period") || "", note: "" });
  const [schedule, setSchedule] = useState(null);
  const [categories, setCategories] = useState([]);
  const [classification, setClassification] = useState("");
  const [actionError, setActionError] = useState("");
  const navigate = useNavigate();
  const tabs = tabsForRole(user.role);
  const requestedTab = ({ progress: "monitoring" })[searchParams.get("tab")] || searchParams.get("tab") || defaultTab || roleDefaultTab(user.role, record?.status);
  const tab = tabs.some(([key]) => key === requestedTab) ? requestedTab : tabs[0][0];

  const load = useCallback(() => {
    setError("");
    getAgreement(id).then(setRecord).catch((requestError) => setError(requestError.message));
    // Drive access status is Linkages-only (403 for everyone else).
    if (["linkages_admin", "director_linkages"].includes(user.role)) getDriveAccessStatus(id).then(setDriveAccess).catch(() => setDriveAccess(null));
  }, [id, user.role]);

  useEffect(() => { load(); }, [load]);
  // While the Google Doc is being prepared in the background, check every
  // two seconds so the page fills in by itself.
  const docBusy = DOC_SETUP_BUSY.has(record?.drive_status);
  // A failed setup is still retried automatically for a while; check less often.
  const docRetrying = record?.drive_status === "failed" && Number(record?.drive_attempts || 0) < DOC_SETUP_AUTO_ATTEMPTS;
  useEffect(() => {
    if (!docBusy && !docRetrying) return undefined;
    const timer = setInterval(() => { getAgreement(id).then(setRecord).catch(() => {}); }, docBusy ? 2000 : 10000);
    return () => clearInterval(timer);
  }, [docBusy, docRetrying, id]);
  useEffect(() => {
    if (user.role === "linkages_admin") listReferenceData("partner_type").then((types) => setCategories(types.filter((item) => item.label !== "Unclassified"))).catch(() => setCategories([]));
  }, [user.role]);
  // Already filled in from the partner the Researcher chose; Linkages confirms
  // it, or changes it if it is wrong.
  const startingCategory = [record?.partnership_category, record?.partner_type].find((label) => categories.some((item) => item.label === label)) || "";
  useEffect(() => { setClassification(startingCategory); }, [record?.id, startingCategory]);

  const availableActions = useMemo(
    // Until the background Doc setup is done only stopping is possible (the
    // backend refuses the rest), so other buttons wait for the Doc.
    () => (record?.available_actions || []).filter((key) => (record.drive_status || "ready") === "ready" || STOP_ACTIONS.has(key)).map((key) => ({ key, label: actionLabel(key, record.status, isRenewing(record)), variant: key === "archive" || STOP_ACTIONS.has(key) ? "danger" : "primary" })),
    [record]
  );

  function closeAction() {
    setAction(null);
    setActionError("");
    setClassification(startingCategory);
    setReason("");
    setPartnerInput(false);
  }

  async function performAction() {
    if (!action) return;
    if (action.key === "submit_to_director" && !classification) return setActionError("Choose the partnership category first.");
    setSubmitting(true);
    setActionError("");
    try {
      if (action.key === "submit_to_director" && classification !== record.partnership_category) {
        await updateAgreement(record.id, { partnership_category: classification });
      }
      const updated = await transitionAgreement(record.id, action.key, reason.trim() || null, action.key === "return_to_researcher" ? { partner_input_required: partnerInput } : {});
      setRecord(updated);
      setMessage(`${action.label} completed.`);
      closeAction();
    } catch (requestError) {
      // Shown inside the box, where the person is looking, not as a brief pop-up.
      setActionError(requestError.message);
      // 409 = e.g. the Doc changed after approval; reload so the record and
      // its available actions (like "Send back to Legal") are current.
      if (requestError.status === 409) load();
    } finally {
      setSubmitting(false);
    }
  }

  const reportingStatus = record?.status;
  const loadSchedule = useCallback(() => {
    if (!["fully_executed", "expired", "archived"].includes(reportingStatus)) return setSchedule(null);
    getProgressSchedule(id).then((rows) => {
      setSchedule(rows);
      // Start on the quarter that most needs a report.
      const next = rows.find((row) => row.status === "overdue") || rows.find((row) => row.status === "due_soon") || rows.find((row) => row.status === "open");
      setProgressForm((form) => (form.reporting_period || !next ? form : { ...form, reporting_period: next.period }));
    }).catch(() => setSchedule([]));
  }, [id, reportingStatus]);
  useEffect(() => { loadSchedule(); }, [loadSchedule]);

  async function submitProgressUpdate(event) {
    event.preventDefault();
    if (!progressForm.reporting_period.trim()) return setError("Choose the quarter this report covers.");
    setSubmitting(true);
    try {
      await submitProgress(record.id, {
        reporting_period: progressForm.reporting_period.trim(),
        note: progressForm.note.trim() || null,
        idempotency_key: `${record.id}:${progressForm.reporting_period.trim()}:${Date.now()}`,
      });
      setProgressForm({ reporting_period: "", note: "" });
      setMessage("Progress submitted. Linkages and M&E have been notified.");
      load();
      loadSchedule();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  function committeeSaved(updated) {
    setRecord(updated);
    setMessage("Committee saved. You can see or change it on the Overview tab.");
  }

  async function repairDriveAccess() {
    setRepairingDriveAccess(true);
    setError("");
    try {
      const result = await reconcileDriveAccess(record.id);
      setDriveAccess(result);
      setMessage(result.changed ? "Google Drive access repaired." : "Google Drive access is already synchronized.");
    } catch (requestError) {
      setError(requestError.message);
      getDriveAccessStatus(record.id).then(setDriveAccess).catch(() => {});
    } finally {
      setRepairingDriveAccess(false);
    }
  }

  if (error && !record) return <><PageHeader eyebrow="Agreement workspace" title="Unable to open agreement" /><ErrorState message={error} onRetry={load} /></>;
  if (!record) return <LoadingState label="Loading agreement workspace" />;

  const docLocked = DOC_LOCKED_STATUSES.has(record.status);
  const docChanged = docLocked && record.doc_modified_after_approval === true;
  // A changed Doc can't be signed as approved: the one way forward is the
  // "Send back to Legal" button in the warning, so don't offer it twice or
  // offer a "Start signing" that would only fail.
  const sendBack = docChanged ? availableActions.find((item) => ["send_to_legal", "request_legal_rereview"].includes(item.key)) : undefined;
  const focus = focusFor(user.role, record.status);
  // The term only starts when the signed copy is uploaded; before that the
  // stored dates are placeholders.
  const termStarted = ["fully_executed", "expired", "archived"].includes(record.status) || Number(record.renewal_round) > 0;
  const focusActions = focus ? availableActions.filter((item) => focus.actions.includes(item.key) && item !== sendBack && !(docChanged && item.key === "start_signing")).sort((a, b) => focus.actions.indexOf(a.key) - focus.actions.indexOf(b.key)) : [];
  // "Mark fully executed" is never a button: uploading the signed copy does it.
  const headerActions = availableActions.filter((item) => !focusActions.includes(item) && item !== sendBack && item.key !== "mark_fully_executed" && !(docChanged && item.key === "start_signing"));
  const showTabs = !focus || showDetails;
  const activeTab = showTabs ? tab : null;
  const stoppedBy = STOPPED_STATUSES.includes(record.status) ? [...(record.workflow_events || [])].sort((a, b) => b.id - a.id).find((event) => event.to_stage === record.status) : null;
  const readOnlyReviewer = user.role === "researcher" ? REVIEWED_BY[record.status] : null;
  const canCorrectDetails = user.role === "researcher" && ["draft_generated", "returned_to_researcher"].includes(record.status);
  const handoffBlocked = unsavedDetails && ["submit", "resubmit"].includes(action?.key);
  const renewing = isRenewing(record);
  const termEnded = renewing && record.days_to_expiry != null && record.days_to_expiry < 0;
  const canSubmitProgress = user.role === "researcher" && ["fully_executed", "expired"].includes(record.status);
  const progressReady = record.progress_workspace?.status === "ready";
  // The quarter the Researcher should report on next: an overdue one first,
  // otherwise the earliest one not yet submitted.
  const nextQuarter = (schedule || []).find((row) => row.status === "overdue") || (schedule || []).find((row) => row.status !== "submitted");
  const sheetState = progressReady
    ? { tone: "ready", icon: FileSpreadsheet, title: "Progress Sheet ready", text: "Record each quarter's progress in the Sheet, then submit the quarter." }
    : record.progress_workspace?.status === "failed"
      ? { tone: "failed", icon: AlertTriangle, title: "Progress Sheet setup failed", text: record.progress_workspace.error || "Linkages can retry the setup." }
      : ["fully_executed", "expired"].includes(record.status)
        ? { tone: "pending", icon: Clock3, title: "Waiting for the progress Sheet", text: "Linkages hasn't set up the progress Sheet for this agreement yet." }
        : { tone: "pending", icon: Clock3, title: "Not started", text: "The progress Sheet is prepared once the agreement is fully executed." };

  return (
    <>
      <Toast message={message} onClose={() => setMessage("")} />
      <Toast message={error} type="error" onClose={() => setError("")} />
      <PageHeader
        eyebrow="Agreement workspace"
        title={record.title}
        description={record.partner_name}
        actions={<><button className="secondary-button" onClick={() => navigate(-1)}><ArrowLeft size={17} /> Back</button>{headerActions.map((item) => <button className={item.variant === "primary" ? (STOP_ACTIONS.has(item.key) ? "danger-button" : "primary-button") : "danger-button"} key={item.key} onClick={() => setAction(item)}>{item.label}</button>)}</>}
        meta={<div className="header-badges"><StatusBadge status={record.status}>{renewalStatusText(record) || undefined}</StatusBadge>{isRenewing(record) && <span className="renewal-tag large"><RefreshCw size={12} /> Renewal of an existing agreement</span>}</div>}
      />

      <section className="agreement-sticky-summary panel">
        <InfoItem label="Current status">{renewalStatusText(record) || statusLabel(record.status)}</InfoItem>
        <InfoItem label="College">{record.department}</InfoItem>
        <InfoItem label="Researcher">{record.researcher_name || "Not assigned"}</InfoItem>
        <InfoItem label="Partnership category">{record.partnership_category || "Not classified"}</InfoItem>
        <InfoItem label="Start date">{termStarted ? formatDate(record.start_date) : "When signed"}</InfoItem>
        <InfoItem label="End date">{termStarted ? formatDate(record.end_date) : "Set at signing"}</InfoItem>
        {record.expiry_alert_date && <InfoItem label="Expiry alert date">{formatDate(record.expiry_alert_date)}</InfoItem>}
      </section>

      <DocSetupStatus record={record} user={user} onRecordChange={setRecord} />
      {docChanged && (
        <div className="inline-alert warning">
          <AlertTriangle size={18} />
          <div>
            <strong>The Google Doc changed after Legal approved it</strong>
            <p>It can't be signed as approved. Send it back to Legal so they can review the changes and approve it again.</p>
            {sendBack && <div className="focus-actions"><button className="primary-button" onClick={() => setAction(sendBack)}>{sendBack.label}</button></div>}
          </div>
        </div>
      )}

      {record.status === "approved_for_signing" && record.approved_at && !record.doc_modified_after_approval && (
        <div className="inline-alert success">
          <CheckCircle2 size={18} />
          <div>
            <strong>Approved by Legal{record.approved_by_name ? ` — ${record.approved_by_name}` : ""} on {formatDateTime(record.approved_at)}</strong>
            <p>{["linkages_admin", "director_linkages"].includes(user.role) ? "This agreement is ready for you to start signing." : "This agreement is ready for signing."}</p>
          </div>
        </div>
      )}

      {["linkages_admin", "director_linkages"].includes(user.role) && driveAccess && <section className="panel drive-access-panel">
        <div className="panel-head"><div><h2><ShieldCheck size={17} /> Google Drive access</h2><p>The document stays in one folder; workflow status controls direct access.</p></div>
          {driveAccess.needs_repair && <button className="secondary-button" onClick={repairDriveAccess} disabled={repairingDriveAccess}><RefreshCw size={15} className={repairingDriveAccess ? "spin" : ""} /> {repairingDriveAccess ? "Repairing…" : "Repair access"}</button>}
        </div>
        <div className="drive-access-summary"><StatusBadge tone={driveAccess.needs_repair ? "orange" : "green"}>{driveAccess.needs_repair ? "Needs repair" : "Synchronized"}</StatusBadge>{driveAccess.inherited_permissions_present && <span className="helper-note">Inherited permissions are present and cannot be changed here.</span>}</div>
      </section>}

      {focus && (
        <section className="panel focus-panel">
          <h2>{focus.title}</h2>
          <p>{focus.text}</p>
          <HandoffNote record={record} title={user.role === "researcher" ? "What Linkages asked you to change" : undefined} />
          {user.role === "researcher" && record.partner_input_required && <p className="helper-note">{record.drafting_contact_email} can also edit the Google Doc until you resubmit.</p>}
          <div className="focus-steps">
            {docLocked
              ? <p className="helper-note"><Lock size={14} /> Google Doc locked after Legal approval.</p>
              : record.template_copy_url
                ? <div><a className="primary-button focus-doc-button" href={record.template_copy_url} target="_blank" rel="noreferrer"><ExternalLink size={18} /> Open Google Doc</a></div>
                : <p className="helper-note">{docBusy ? "The Google Doc is being prepared…" : "No Google Doc is linked to this agreement."}</p>}
            {focusActions.length > 0 && <div className="focus-actions">{focusActions.map((item) => <button key={item.key} className={item.key === focusActions[0].key ? "primary-button" : "secondary-button"} onClick={() => setAction(item)}>{item.label}</button>)}</div>}
          </div>
        </section>
      )}
      {renewing && <div className={`inline-alert ${termEnded ? "warning" : "info"} review-alert`}>
        <RefreshCw size={18} />
        <div>
          <strong>{termEnded ? `Expired on ${formatDate(record.end_date)}, renewal in progress` : `Renewal ${record.renewal_round}: the current term stays in force until ${formatDate(record.end_date)}`}</strong>
          <p>{RENEWAL_STEP[user.role]?.[record.status] || "This is a renewal of an existing agreement, not a new one. It goes through the usual review and is then re-signed."}</p>
        </div>
      </div>}
      {(record.renewal_window_open || record.renewal_state) && ["fully_executed", "expired"].includes(record.status) && <RenewalPanel record={record} user={user} onRecordChange={setRecord} onMessage={setMessage} onArchive={() => setAction(availableActions.find((item) => item.key === "archive"))} />}
      <CommitteeRequest record={record} onSaved={committeeSaved} />
      {stoppedBy && <div className="inline-alert warning review-alert">
        <AlertTriangle size={18} />
        <div><strong>{record.status === "withdrawn" ? "Withdrawn" : "Closed"} by {stoppedBy.actor?.full_name || "Accord360"} on {formatDateTime(stoppedBy.created_at)}</strong><p>{stoppedBy.comment || "No reason was recorded."}</p><p>This agreement will not go ahead. Its record and history are kept, and the Google Doc is read-only.</p></div>
      </div>}
      {readOnlyReviewer && <div className="inline-alert info review-alert">
        <Eye size={18} />
        <div><strong>With {readOnlyReviewer} for review</strong><p>You can read the Google Doc but not edit it. If something needs to change, the agreement will be returned to you and editing opens again.</p></div>
      </div>}
      {canCorrectDetails && <AgreementDetailsForm record={record} onSaved={(updated) => { setRecord(updated); setMessage("Agreement details saved."); }} onError={setError} onUnsavedChange={setUnsavedDetails} />}
      {focus && <div className="focus-more"><button className="secondary-button compact-button" onClick={() => setShowDetails((value) => !value)}>{showDetails ? "Hide details" : "More details"}</button></div>}

      {showTabs && <nav className="tabs" aria-label="Agreement sections">{tabs.map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setSearchParams({ tab: key })}>{label}</button>)}</nav>}

      {activeTab === "overview" && <div className="detail-grid">
        <section className="panel detail-main-card">
          <div className="panel-head"><div><h2>Agreement overview</h2></div></div>
          <div className="info-grid">
            <InfoItem label="Partner institution">{record.partner_name}</InfoItem>
            <InfoItem label="Reference">{record.reference_number || record.reference}</InfoItem>
            <InfoItem label="Agreement type">{record.agreement_instrument || record.agreement_type}</InfoItem>
            <InfoItem label="Days to expiry">{termStarted ? record.days_to_expiry ?? "—" : "Not signed yet"}</InfoItem>
          </div>
          {record.terms?.length > 0 && <>
            <h3 className="subsection-title">Terms</h3>
            <ul className="terms-list">
              {record.terms.map((term) => <li key={term.number}><strong>Term {term.number}</strong><span>{formatDate(term.start_date)} to {formatDate(term.end_date)}</span></li>)}
              {renewing && <li><strong>Term {record.renewal_round + 1}</strong><span>Being renewed. Starts once it is re-signed.</span></li>}
            </ul>
          </>}
          <CommitteeList record={record} onSaved={committeeSaved} />
          {record.template_copy_url && !CLOSED_STATUSES.has(record.status) && <div className="inline-alert info">
            <div><strong>Drafting document</strong><p><a href={record.template_copy_url} target="_blank" rel="noreferrer">{readOnlyReviewer ? "Read in Google Docs" : "Open in Google Docs"}</a>{readOnlyReviewer ? " (read only during review)." : " — the live copy for this drafting cycle. See the Documents tab for details."}</p></div>
          </div>}
        </section>
        <aside className="panel detail-side-card">
          <div className="panel-head"><div><h2>Expiry</h2></div></div>
          {record.expiry_alert_date
            ? <div className="inline-alert info"><CalendarClock size={18} /><div><strong>{formatDate(record.expiry_alert_date)}</strong><p>On this date, six months before the end date, the Researcher is asked whether to renew it, and the Director and M&E are told.</p></div></div>
            : <EmptyState compact icon={CalendarClock} title="Not set yet" text="The expiry alert date is set once this agreement is fully executed." />}
        </aside>
      </div>}

      {activeTab === "workflow" && <section className="panel workflow-panel"><div className="panel-head"><div><h2>Lifecycle</h2><p>Every step from drafting to signature, and who acts at each one.</p></div></div><WorkflowTimeline agreement={record} /></section>}

      {activeTab === "documents" && <DocumentRepository record={record} user={user} onRecordChange={setRecord} onError={setError} onMessage={setMessage} onStale={load} />}

      {activeTab === "corrections" && <LegalReviewPanel record={record} user={user} onRecordChange={setRecord} onError={setError} onMessage={setMessage} onShowHistory={() => setSearchParams({ tab: "history" })} />}

      {activeTab === "monitoring" && <div className={`detail-grid progress-grid ${user.role === "researcher" ? "" : "single-column-grid"}`}>
        <section className="panel detail-main-card progress-main">
          <div className="panel-head">
            <div><h2>Progress reporting</h2><p>One report per quarter of the July–June financial year, due 30 days after each quarter ends.</p></div>
            {record.progress_workspace?.spreadsheet_url && <a className="secondary-button compact-button" href={record.progress_workspace.spreadsheet_url} target="_blank" rel="noreferrer"><FileSpreadsheet size={15} /> Open progress Sheet</a>}
          </div>

          <div className={`sheet-status sheet-${sheetState.tone}`}>
            <span className="sheet-status-icon"><sheetState.icon size={20} /></span>
            <div><strong>{sheetState.title}</strong><p>{sheetState.text}</p></div>
          </div>

          {schedule?.length > 0 && <div className="progress-section">
            <h3>Reporting quarters <span className="section-count">{schedule.length}</span></h3>
            <ul className="quarter-list">
              {[...schedule].reverse().map((row) => {
                const QuarterIcon = QUARTER_ICONS[row.status] || Clock3;
                return <li key={row.period} className={`quarter-${row.status}`}>
                  <span className="quarter-icon"><QuarterIcon size={16} /></span>
                  <div><strong>{row.label}</strong><span>{row.status === "in_progress" ? `Quarter ends ${formatDate(row.ends)} · report due ${formatDate(row.due_date)}` : `Due ${formatDate(row.due_date)}`}</span></div>
                  <StatusBadge tone={QUARTER_TONES[row.status]}>{quarterStatusText(row)}</StatusBadge>
                </li>;
              })}
            </ul>
          </div>}

          <div className="progress-section">
            <h3>Submitted progress <span className="section-count">{(record.progress_submissions || []).length}</span></h3>
            {(record.progress_submissions || []).length
              ? <div className="activity-timeline">
                  {record.progress_submissions.map((item) => <article key={item.id}><span className="timeline-dot" /><div><strong>{item.reporting_period} · Submission {item.sequence_number}</strong><p>{item.note || "Progress Sheet submitted for review."}</p><small>{item.submitted_by?.full_name || "Researcher"} · {formatDateTime(item.submitted_at)}</small></div></article>)}
                </div>
              : <EmptyState compact title="No submissions yet" text="Each quarterly submission will be listed here with its note and date." />}
          </div>
        </section>

        {user.role === "researcher" && <aside className="panel detail-side-card progress-side">
          <div className="panel-head"><div><h2>Submit an update</h2></div></div>
          {nextQuarter && <div className={`next-report quarter-${nextQuarter.status}`}>
            <span>Next report</span>
            <strong>{nextQuarter.label}</strong>
            <small>{nextQuarter.status === "overdue" ? `Was due ${formatDate(nextQuarter.due_date)}` : `Due ${formatDate(nextQuarter.due_date)}`}</small>
            <StatusBadge tone={QUARTER_TONES[nextQuarter.status]}>{quarterStatusText(nextQuarter)}</StatusBadge>
          </div>}
          {canSubmitProgress && progressReady
            ? <form className="form-grid single-column" onSubmit={submitProgressUpdate}>
                <p className="helper-note inline-helper"><ExternalLink size={14} /> Update the Sheet first, then submit the quarter here.</p>
                <label className="form-field"><span>Quarter *</span>
                  <select value={progressForm.reporting_period} onChange={(event) => setProgressForm({ ...progressForm, reporting_period: event.target.value })}>
                    <option value="">Choose the quarter</option>
                    {[...(schedule || [])].reverse().map((row) => <option key={row.period} value={row.period}>{row.label}{row.status === "submitted" ? " (submitted, send again)" : row.status === "overdue" ? " (overdue)" : ""}</option>)}
                  </select>
                </label>
                <label className="form-field"><span>Submission note</span><textarea rows="4" value={progressForm.note} onChange={(event) => setProgressForm({ ...progressForm, note: event.target.value })} placeholder="Optional note for Linkages and M&E" /></label>
                <button className="primary-button" disabled={submitting} type="submit">{submitting ? "Submitting…" : "Submit progress"}</button>
              </form>
            : <ol className="progress-steps">
                <li className={canSubmitProgress ? "done" : "current"}><span>{canSubmitProgress ? <Check size={13} /> : 1}</span><div><strong>Agreement fully executed</strong><small>{canSubmitProgress ? "Signed and in force." : `Currently ${statusLabel(record.status)}.`}</small></div></li>
                <li className={canSubmitProgress ? "current" : ""}><span>2</span><div><strong>Linkages sets up the progress Sheet</strong><small>{record.progress_workspace?.status === "failed" ? "Setup failed. Linkages will retry it." : "You'll be notified when it's ready."}</small></div></li>
                <li><span>3</span><div><strong>Update the Sheet each quarter</strong><small>Record activities, outputs and spending.</small></div></li>
                <li><span>4</span><div><strong>Submit it here</strong><small>Within 30 days of the quarter ending.</small></div></li>
              </ol>}
        </aside>}
      </div>}

      {activeTab === "history" && <section className="panel workflow-panel"><div className="panel-head"><div><h2>Status history</h2><p>Every status change this agreement has been through, and who made it.</p></div></div><div className="activity-timeline">{[...(record.workflow_events || [])].reverse().map((item) => <article key={item.id}><span className="timeline-dot" /><div><strong>{eventLabel(item.action)}</strong><p>{item.from_stage ? statusLabel(item.from_stage) : "Created"} → {statusLabel(item.to_stage)} · {item.actor?.full_name || "System"}</p>{item.comment && <p>{item.comment}</p>}<small>{formatDateTime(item.created_at)}</small></div></article>)}</div></section>}

      <Modal
        open={Boolean(action)}
        onClose={closeAction}
        title={action?.label || "Confirm action"}
        description={`${record.title} · ${statusLabel(record.status)}`}
        footer={<><button className="secondary-button" onClick={closeAction}>Cancel</button><button className={action?.variant === "danger" ? "danger-button" : "primary-button"} disabled={submitting || handoffBlocked || (REASON_REQUIRED.has(action?.key) && !reason.trim()) || (action?.key === "submit_to_director" && !classification)} onClick={performAction}>{submitting ? "Processing…" : `Confirm ${action?.label || "action"}`}</button></>}
      >
        {actionHelp(action?.key, record.status, isRenewing(record)) && <p className="helper-note">{actionHelp(action.key, record.status, isRenewing(record))}</p>}
        {handoffBlocked && <div className="inline-alert warning modal-alert"><AlertTriangle size={18} /><div><strong>You have unsaved agreement details</strong><p>Cancel, save the details, then submit.</p></div></div>}
        {action?.key === "submit" && <>
          <p className="helper-note">Submitting removes the partner&apos;s access to the Google Doc, and you will be able to read it but not edit it until Linkages returns it. Make sure you and the partner are done editing first.</p>
        </>}
        {action?.key === "submit_to_director" && <label className="form-field modal-field"><span>Partnership category *</span><select value={classification} onChange={(event) => setClassification(event.target.value)}><option value="">Select a category</option>{categories.map((item) => <option key={item.id} value={item.label}>{item.label}</option>)}</select><small>{startingCategory ? "Filled in from the partner the Researcher chose. Change it only if it is wrong." : "The partner's record has no type on the list yet, so choose one."}</small></label>}
        {!NO_NOTE_ACTIONS.has(action?.key) && <label className="form-field"><span>{(REASON_LABELS[action?.key] || ["Comment (optional)"])[0]}</span><textarea rows="4" value={reason} onChange={(event) => setReason(event.target.value)} maxLength="4000" placeholder={(REASON_LABELS[action?.key] || [null, "Add context for this decision."])[1]} /></label>}
        {action?.key === "return_to_researcher" && record.drafting_contact_email && <label className="form-field checkbox-field modal-choice">
          <input type="checkbox" checked={partnerInput} onChange={(event) => setPartnerInput(event.target.checked)} />
          <span>The partner needs to help with this. {record.drafting_contact_email} can edit the Google Doc until it is resubmitted.</span>
        </label>}
        {actionError && <div className="inline-alert error modal-alert-bottom" role="alert"><AlertTriangle size={18} /><div><strong>That didn&apos;t go through</strong><p>{actionError}</p></div></div>}
      </Modal>
    </>
  );
}
