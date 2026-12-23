import { Activity, Archive, CalendarClock, Hourglass, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AttentionStrip from "../components/AttentionStrip.jsx";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import KpiCard from "../components/KpiCard.jsx";
import LoadingState from "../components/LoadingState.jsx";
import Modal from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { decideRenewal, listAgreements, listOverdueProgress, listProgressSubmissions, transitionAgreement } from "../lib/backend.js";
import { formatDate, formatDateTime } from "../lib/format.js";
import { endsText, isRenewing, renewalLabel, renewalTone } from "../lib/renewal.js";
import { humanize } from "../lib/format.js";
import EmptyState from "../components/EmptyState.jsx";
import { statusLabel } from "../lib/workflow.js";

// M&E keeps the records and watches the dates: what is ending, what has
// ended, and what the Director has cleared for archiving. The full register
// is under "All agreements".
export default function Monitoring() {
  const { user } = useAuth();
  const isMe = user.role === "me";
  const [records, setRecords] = useState(null);
  const [progressUpdates, setProgressUpdates] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [pending, setPending] = useState(null); // { item, kind: "archive" | "refer" }
  const [note, setNote] = useState("");
  const [modalError, setModalError] = useState("");
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setError("");
    try {
      const [agreements, updates, late] = await Promise.all([
        listAgreements(),
        isMe ? listProgressSubmissions() : Promise.resolve([]),
        listOverdueProgress().catch(() => [])
      ]);
      setRecords(agreements);
      setProgressUpdates(updates);
      setOverdue(late);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [isMe]);

  useEffect(() => { load(); }, [load]);

  async function remind(item) {
    setBusyId(item.id); setError("");
    try { await decideRenewal(item.id, "remind"); setMessage(`Reminder sent to ${item.researcher_name || "the Researcher"}.`); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusyId(null); }
  }

  async function confirmPending() {
    const { item, kind } = pending;
    if (kind === "refer" && !note.trim()) return setModalError("Tell the Director why the Researcher cannot answer.");
    setBusyId(item.id); setModalError("");
    try {
      if (kind === "archive") await transitionAgreement(item.id, "archive", note.trim() || null);
      else await decideRenewal(item.id, "refer_to_director", note.trim());
      setMessage(kind === "archive" ? `${item.title} archived.` : `${item.title} passed to the Director.`);
      setPending(null); setNote("");
      await load();
    } catch (requestError) { setModalError(requestError.message); } finally { setBusyId(null); }
  }

  const matches = useCallback((item) => {
    const query = search.trim().toLowerCase();
    return !query || [item.title, item.partner_name, item.department, item.researcher_name].some((value) => String(value || "").toLowerCase().includes(query));
  }, [search]);

  const watch = useMemo(() => (records || []).filter((item) => (item.renewal_window_open || item.renewal_state === "renewal_approved") && item.renewal_state !== "renewal_declined" && matches(item))
    .sort((a, b) => (a.days_to_expiry ?? 0) - (b.days_to_expiry ?? 0)), [records, matches]);
  const toArchive = useMemo(() => (records || []).filter((item) => item.renewal_state === "renewal_declined" && ["fully_executed", "expired"].includes(item.status) && matches(item))
    .sort((a, b) => (a.days_to_expiry ?? 0) - (b.days_to_expiry ?? 0)), [records, matches]);

  const agreementCell = { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><strong>{item.title}</strong><span>{item.partner_name} · {item.researcher_name || "No researcher"}</span></div> };
  const endsCell = { key: "end_date", label: "End date", render: (item) => <div className="stacked-cell"><strong>{formatDate(item.end_date)}</strong><span>{endsText(item)}</span></div> };
  const stop = (handler) => (event) => { event.stopPropagation(); handler(); };

  const watchColumns = [
    agreementCell,
    endsCell,
    { key: "renewal_state", label: "Renewal", render: (item) => <StatusBadge tone={renewalTone(item.renewal_state)}>{renewalLabel(item.renewal_state)}</StatusBadge> },
    { key: "action", label: "Follow up", render: (item) => isMe && !item.renewal_state
      ? <div className="inline-actions">
          <button className="secondary-button compact-button" disabled={busyId === item.id} onClick={stop(() => remind(item))}>Remind</button>
          <button className="secondary-button compact-button" disabled={busyId === item.id} onClick={stop(() => { setPending({ item, kind: "refer" }); setNote(""); setModalError(""); })}>Pass to Director</button>
        </div>
      : <span className="muted-cell">{item.renewal_state === "renewal_approved" ? (isRenewing(item) ? `Being renewed: ${statusLabel(item.status)}` : "Being renewed") : item.renewal_state ? "With the Director" : "Waiting for the Researcher"}</span> }
  ];
  const overdueColumns = [
    { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><strong>{item.title}</strong><span>{item.partner_name} · {item.researcher_name || "No researcher"}</span></div> },
    { key: "period", label: "Quarter", render: (item) => <div className="stacked-cell"><strong>{item.period}</strong><span>{item.label}</span></div> },
    { key: "due_date", label: "Was due", render: (item) => <div className="stacked-cell"><strong>{formatDate(item.due_date)}</strong><span>{item.days_overdue} day{item.days_overdue === 1 ? "" : "s"} late</span></div> }
  ];
  const archiveColumns = [
    agreementCell,
    endsCell,
    { key: "action", label: "", render: (item) => item.status === "expired"
      ? (isMe ? <button className="danger-button compact-button" disabled={busyId === item.id} onClick={stop(() => { setPending({ item, kind: "archive" }); setNote(""); setModalError(""); })}><Archive size={15} /> Archive</button> : <span className="muted-cell">Ready</span>)
      : <span className="muted-cell">After it ends</span> }
  ];

  if (error && !records) return <><PageHeader eyebrow="Monitoring & evaluation" title="M&E dashboard" /><ErrorState message={error} onRetry={load} /></>;
  if (!records) return <LoadingState label="Loading agreements for monitoring" />;

  const inForce = records.filter((item) => item.status === "fully_executed").length;
  const ending = records.filter((item) => item.status === "fully_executed" && item.renewal_window_open).length;
  const expired = records.filter((item) => item.status === "expired").length;
  const readyToArchive = records.filter((item) => item.status === "expired" && item.renewal_state === "renewal_declined").length;

  return <>
    <Toast message={message} onClose={() => setMessage("")} />
    <Toast message={error} type="error" onClose={() => setError("")} />
    <PageHeader eyebrow="Monitoring & evaluation" title="M&E dashboard" description="Agreements in their last six months, those that have ended, and those the Director has cleared for archiving. Every record is under All agreements." actions={<div className="search-field header-search"><Search size={18} /><input aria-label="Search monitoring records" placeholder="Search title, partner, researcher or college…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>} />
    {isMe && <AttentionStrip />}
    <section className="kpi-grid" style={{ "--kpi-cols": 4 }}>
      <KpiCard label="In force" value={inForce} tone="green" icon={Activity} to="/agreements?status=fully_executed" />
      <KpiCard label="Ending within 6 months" value={ending} tone="orange" icon={CalendarClock} />
      <KpiCard label="Expired" value={expired} tone="red" icon={Hourglass} to="/agreements?status=expired" />
      <KpiCard label="Ready to archive" value={readyToArchive} tone="slate" icon={Archive} />
    </section>

    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Ready to archive <span className="queue-count">{toArchive.length}</span></h2><p>The Director decided not to renew these. Archive each one once it has ended.</p></div></div>
      <DataTable columns={archiveColumns} rows={toArchive} onRowClick={(item) => navigate(`/agreements/${item.id}`)} emptyTitle="Nothing to archive" emptyText="Agreements appear here when the Director decides not to renew them." compactEmpty />
    </section>

    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Expiry watch <span className="queue-count">{watch.length}</span></h2><p>Agreements in their last six months, or already ended, that still need a renewal decision. Remind a Researcher who has not answered, or pass it to the Director.</p></div></div>
      <DataTable columns={watchColumns} rows={watch} onRowClick={(item) => navigate(`/agreements/${item.id}`)} emptyTitle="Nothing is ending soon" emptyText="Agreements appear here six months before their end date." compactEmpty />
    </section>

    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Overdue progress reports <span className="queue-count">{overdue.length}</span></h2><p>Quarterly reports are due 30 days after each quarter of the July–June financial year. Researchers are reminded two weeks before.</p></div></div>
      <DataTable columns={overdueColumns} rows={overdue.filter(matches)} onRowClick={(item) => navigate(`/agreements/${item.agreement_id}?tab=monitoring`)} emptyTitle="No overdue reports" emptyText="Every report that has fallen due has been submitted." compactEmpty />
    </section>

    {isMe && <section className="panel data-panel">
      <div className="panel-head"><div><h2>Quarterly progress updates</h2><p>Submissions from Researchers on signed agreements.</p></div></div>
      <div className="data-panel-body">
        {progressUpdates.length
          ? <div className="activity-timeline">{progressUpdates.map((item) => <article key={item.id}><span className="timeline-dot" /><div><strong>{item.reporting_period} · Submission {item.sequence_number}</strong><p>{item.note || "Progress Sheet submitted for review."}</p><small>{item.submitted_by?.full_name || "Unknown"} · {formatDateTime(item.submitted_at)}</small></div></article>)}</div>
          : <EmptyState compact title="No progress updates yet" text="Submitted quarterly updates will appear here." />}
      </div>
    </section>}

    <Modal
      open={Boolean(pending)}
      onClose={() => setPending(null)}
      title={pending?.kind === "archive" ? "Archive this agreement?" : "Pass the renewal decision to the Director?"}
      description={pending ? `${pending.item.title} · ${pending.item.partner_name}` : ""}
      footer={<><button className="secondary-button" onClick={() => setPending(null)}>Cancel</button><button className={pending?.kind === "archive" ? "danger-button" : "primary-button"} disabled={Boolean(busyId)} onClick={confirmPending}>{pending?.kind === "archive" ? "Archive" : "Pass to Director"}</button></>}
    >
      <p className="helper-note">{pending?.kind === "archive" ? "The Director decided not to renew it. Archiving files it as finished: it stays in the records, read-only, and can always be found." : "Use this when the Researcher cannot answer, for example because they have left JKUAT. The Director decides without them."}</p>
      <label className="form-field"><span>{pending?.kind === "archive" ? "Archive note (optional)" : "Why can't the Researcher answer? *"}</span><textarea rows="3" maxLength="4000" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      {modalError && <p className="field-error" role="alert">{modalError}</p>}
    </Modal>
  </>;
}
