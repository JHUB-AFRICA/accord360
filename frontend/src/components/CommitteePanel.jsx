import { Plus, UsersRound, X } from "lucide-react";
import { useRef, useState } from "react";
import { saveCommittee } from "../lib/backend.js";
import { isEmail, parsePeople } from "../lib/people.js";

const isBlank = (row) => !row.name.trim() && !row.email.trim();

function CommitteeForm({ record, onSaved, onCancel }) {
  const nextKey = useRef(0);
  const row = (person = {}, focus = false) => ({ key: nextKey.current++, name: person.name || "", email: person.email || "", focus });
  const [rows, setRows] = useState(() => (record.committee_members.length ? record.committee_members : [{}, {}, {}]).map((person) => row(person)));
  const [problems, setProblems] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const filled = rows.filter((item) => !isBlank(item)).length;

  function change(key, patch) {
    setRows((all) => all.map((item) => (item.key === key ? { ...item, ...patch } : item)));
    setProblems(({ [key]: _fixed, ...rest }) => rest);
  }
  const addRow = () => setRows((all) => [...all, row({}, true)]);
  const removeRow = (key) => setRows((all) => (all.length > 1 ? all.filter((item) => item.key !== key) : [row({}, true)]));

  // Pasting a list fills a row for each person. One name or one email on its
  // own pastes as usual.
  function paste(event, key) {
    const text = event.clipboardData.getData("text");
    const people = parsePeople(text);
    if (!people.length || (people.length === 1 && !(people[0].name && people[0].email))) return;
    event.preventDefault();
    const added = people.map((person) => row(person));
    setRows((all) => {
      const at = all.findIndex((item) => item.key === key);
      const keep = (item) => !isBlank(item);
      return [...all.slice(0, at + 1).filter(keep), ...added, ...all.slice(at + 1).filter(keep)];
    });
    setProblems({});
  }

  function enter(event, index) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (index === rows.length - 1 && !isBlank(rows[index])) addRow();
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    const members = rows.filter((item) => !isBlank(item));
    if (!members.length) return setError("Add at least one committee member.");
    const found = {};
    const seen = new Set();
    members.forEach((item) => {
      const email = item.email.trim().toLowerCase();
      if (item.name.trim().length < 2) found[item.key] = "Add this person's name.";
      else if (!email) found[item.key] = "Add this person's email.";
      else if (!isEmail(email)) found[item.key] = "Check this email address.";
      else if (seen.has(email)) found[item.key] = "This email is already in the list.";
      seen.add(email);
    });
    setProblems(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      onSaved(await saveCommittee(record.id, members.map((item) => ({ name: item.name.trim(), email: item.email.trim() }))));
    } catch (requestError) {
      setError(requestError.message);
      setSaving(false);
    }
  }

  return <form className="committee-form" onSubmit={save} noValidate>
    <p className="helper-note">Already have a list? Copy it from an email, Word or Excel and paste it into any box. The rows fill in for you.</p>
    <div className="committee-rows">
      <div className="committee-row committee-labels" aria-hidden="true"><span>Full name</span><span>Email</span></div>
      {rows.map((item, index) => <div className="committee-row" key={item.key}>
        <input className="inline-input" aria-label={`Member ${index + 1} full name`} autoFocus={item.focus} value={item.name} maxLength="160" placeholder="e.g. Dr. Jane Wanjiru" onChange={(event) => change(item.key, { name: event.target.value })} onPaste={(event) => paste(event, item.key)} onKeyDown={(event) => enter(event, index)} />
        <input className="inline-input" type="email" aria-label={`Member ${index + 1} email`} aria-invalid={Boolean(problems[item.key])} value={item.email} maxLength="200" placeholder="name@example.org" onChange={(event) => change(item.key, { email: event.target.value })} onPaste={(event) => paste(event, item.key)} onKeyDown={(event) => enter(event, index)} />
        <button type="button" className="icon-button" aria-label={`Remove member ${index + 1}`} onClick={() => removeRow(item.key)}><X size={17} /></button>
        {problems[item.key] && <p className="field-error" role="alert">{problems[item.key]}</p>}
      </div>)}
    </div>
    <button type="button" className="text-link committee-add" onClick={addRow}><Plus size={15} /> Add another member</button>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="renewal-actions">
      {onCancel && <button type="button" className="secondary-button" disabled={saving} onClick={onCancel}>Cancel</button>}
      <button className="primary-button" disabled={saving}>{saving ? "Saving…" : filled ? `Save ${filled} member${filled === 1 ? "" : "s"}` : "Save committee"}</button>
    </div>
  </form>;
}

// Shown to the Researcher above everything else until the committee is saved.
export function CommitteeRequest({ record, onSaved }) {
  if (!record.can_edit_committee || record.committee_members.length) return null;
  return <section className="panel renewal-panel">
    <div className="panel-head"><div><h2><UsersRound size={18} /> Add the agreement committee</h2><p>This agreement is signed. Who is on its committee? We only need each person&apos;s name and email, and nothing is sent to them.</p></div></div>
    <CommitteeForm record={record} onSaved={onSaved} />
  </section>;
}

// The saved committee, on the Overview tab for everyone who can open the agreement.
export function CommitteeList({ record, onSaved }) {
  const [editing, setEditing] = useState(false);
  const members = record.committee_members;
  if (!members.length) {
    const waiting = !record.can_edit_committee && ["fully_executed", "expired"].includes(record.status);
    return waiting ? <><h3 className="subsection-title">Agreement committee</h3><p className="helper-note">The Researcher has not added the committee members yet.</p></> : null;
  }
  return <>
    <div className="committee-head"><h3 className="subsection-title">Agreement committee</h3>{record.can_edit_committee && !editing && <button type="button" className="text-link" onClick={() => setEditing(true)}>Edit members</button>}</div>
    {editing
      ? <CommitteeForm record={record} onCancel={() => setEditing(false)} onSaved={(updated) => { setEditing(false); onSaved(updated); }} />
      : <ul className="terms-list">{members.map((member) => <li key={member.id}><strong>{member.name}</strong><a className="text-link" href={`mailto:${member.email}`}>{member.email}</a></li>)}</ul>}
  </>;
}
