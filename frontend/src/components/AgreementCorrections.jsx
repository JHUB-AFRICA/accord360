import { useEffect, useState } from "react";
import { listReferenceData, updateAgreement } from "../lib/backend.js";
import { formatDateTime, humanize } from "../lib/format.js";
import FormField from "./FormField.jsx";

// The note left by whoever handed the agreement over at its latest step.
export function HandoffNote({ record, title }) {
  const latest = [...(record.workflow_events || [])].sort((a, b) => b.id - a.id)[0];
  if (!latest?.comment || latest.to_stage !== record.status) return null;
  return <section className="handoff-note">
    <strong>{title || `Note from ${latest.actor?.full_name || "the previous step"}`}</strong>
    <p>{latest.comment}</p>
    <small>{latest.actor?.full_name || "Accord360"} · {humanize(latest.action)} · {formatDateTime(latest.created_at)}</small>
  </section>;
}

// Title, duration and school live in Accord360, not in the Google Doc, so the
// Researcher corrects them here while the agreement is in their hands.
export function AgreementDetailsForm({ record, onSaved, onError, onUnsavedChange }) {
  const [schools, setSchools] = useState([]);
  const [saving, setSaving] = useState(false);
  const initial = { title: record.title, years: record.term_months ? String(record.term_months / 12) : "", start_date: record.start_date || "", end_date: record.end_date || "", department: record.department || "" };
  const [form, setForm] = useState(initial);
  useEffect(() => { listReferenceData("school").then((items) => setSchools(items.map((item) => item.label))).catch(() => {}); }, []);
  useEffect(() => { setForm(initial); }, [record.id, record.title, record.term_months, record.start_date, record.end_date, record.department]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const changed = Object.keys(initial).some((key) => form[key] !== initial[key]);

  useEffect(() => { onUnsavedChange(changed); return () => onUnsavedChange(false); }, [changed, onUnsavedChange]);

  async function save(event) {
    event.preventDefault();
    if (form.title.trim().length < 3) return onError("Enter the agreement title.");
    const changes = {};
    if (form.title.trim() !== record.title) changes.title = form.title.trim();
    if (form.department !== record.department) changes.department = form.department;
    if (record.term_months) {
      const months = Math.round(Number(form.years) * 12);
      if (!months || months < 1) return onError("Enter the agreement duration in years.");
      if (months !== record.term_months) changes.term_months = months;
    } else {
      if (form.start_date !== record.start_date) changes.start_date = form.start_date;
      if (form.end_date !== record.end_date) changes.end_date = form.end_date;
    }
    setSaving(true);
    try { onSaved(await updateAgreement(record.id, changes)); }
    catch (error) { onError(error.message); }
    finally { setSaving(false); }
  }

  return <section className="panel agreement-action-card">
    <div className="panel-head"><div><h2>Agreement details</h2><p>Correct these here if they are wrong. Saving does not submit the agreement or change the Google Doc.</p></div></div>
    <form className="form-grid" onSubmit={save}>
      <FormField label="Agreement title" required className="full-span"><input value={form.title} onChange={(event) => set("title", event.target.value)} maxLength="300" /></FormField>
      {record.term_months
        ? <FormField label="Duration (years)" required hint="Starts on the day Linkages uploads the signed copy."><input type="number" min="0.5" step="any" value={form.years} onChange={(event) => set("years", event.target.value)} /></FormField>
        : <><FormField label="Start date" required><input type="date" value={form.start_date} onChange={(event) => set("start_date", event.target.value)} required /></FormField><FormField label="End date" required><input type="date" value={form.end_date} onChange={(event) => set("end_date", event.target.value)} required /></FormField></>}
      <FormField label="College" required><select value={form.department} onChange={(event) => set("department", event.target.value)}>{[...new Set([form.department, ...schools].filter(Boolean))].map((name) => <option key={name}>{name}</option>)}</select></FormField>
      <div className="full-span agreement-action-footer"><button className="secondary-button" type="submit" disabled={saving || !changed}>{saving ? "Saving…" : "Save details"}</button></div>
    </form>
  </section>;
}
