import { Check, Copy, ExternalLink, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import ErrorState from "../components/ErrorState.jsx";
import FormField from "../components/FormField.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";
import { activateTemplate, createTemplate, deactivateTemplate, getTemplateSharing, listTemplates } from "../lib/backend.js";
import EmptyState from "../components/EmptyState.jsx";

const AGREEMENT_TITLES = ["MoU", "CRA", "CA", "Progress Report", "Other"];
const isSheet = (type) => type.trim().toLowerCase().startsWith("progress");

// The Doc id from a pasted Google Docs or Sheets link, or the id on its own.
function parseGoogleDocId(value) {
  const text = value.trim();
  const id = text.match(/\/d\/([a-zA-Z0-9_-]{15,})/)?.[1] || text.match(/[?&]id=([a-zA-Z0-9_-]{15,})/)?.[1];
  return id || (/^[a-zA-Z0-9_-]{15,}$/.test(text) ? text : "");
}

const docUrl = (template) => `https://docs.google.com/${isSheet(template.document_type) ? "spreadsheets" : "document"}/d/${template.master_doc_id}/edit`;

// Templates in use first, then by title.
const inOrder = (templates) => [...templates].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.document_type.localeCompare(b.document_type) || b.id - a.id);

export default function Templates() {
  const [templates, setTemplates] = useState(null);
  const [title, setTitle] = useState("MoU");
  const [customTitle, setCustomTitle] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(null);
  const [activateNow, setActivateNow] = useState(true);
  const [shareWith, setShareWith] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    setError("");
    listTemplates({ includeArchived: true }).then(setTemplates).catch((requestError) => setError(requestError.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { getTemplateSharing().then((info) => setShareWith(info?.service_account_email || "")).catch(() => {}); }, []);

  function copyShareEmail() {
    navigator.clipboard?.writeText(shareWith).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  }

  const documentType = title === "Other" ? customTitle.trim() : title;

  async function add(event) {
    event.preventDefault();
    setError("");
    if (documentType.length < 2) return setError("Enter the agreement title.");
    const master_doc_id = parseGoogleDocId(link);
    if (!master_doc_id) return setError("Paste the full link from the Google Doc's address bar.");
    setBusy("add");
    try {
      let created = await createTemplate({ document_type: documentType, master_doc_id });
      if (activateNow && !created.is_active) created = await activateTemplate(created.id);
      setTemplates((current) => [created, ...current.map((item) => (created.is_active && item.document_type === created.document_type ? { ...item, is_active: false } : item))]);
      setLink("");
      setCustomTitle("");
      setTitle("MoU");
      setMessage(created.is_active ? `${created.document_type} template added and now in use.` : `${created.document_type} template added. Activate it when Researchers should start using it.`);
    } catch (requestError) { setError(requestError.message); } finally { setBusy(null); }
  }

  async function toggle(template) {
    setError("");
    setBusy(template.id);
    try {
      const updated = template.is_active ? await deactivateTemplate(template.id) : await activateTemplate(template.id);
      // Only one template per title is in use, so activating one stops the other.
      setTemplates((current) => current.map((item) => {
        if (item.id === updated.id) return updated;
        return updated.is_active && item.document_type === updated.document_type ? { ...item, is_active: false } : item;
      }));
      setMessage(`${updated.document_type} template ${updated.is_active ? "activated" : "deactivated"}.`);
    } catch (requestError) { setError(requestError.message); } finally { setBusy(null); }
  }

  const header = <PageHeader eyebrow="Templates" title="Agreement templates" description="Choose an agreement title, paste its Google Doc link, then activate it." />;
  if (!templates) return <>{header}{error ? <ErrorState message={error} onRetry={load} /> : <LoadingState label="Loading templates" />}</>;

  return <>
    <Toast message={message} onClose={() => setMessage("")} />
    <Toast message={error} type="error" onClose={() => setError("")} />
    {header}

    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Add a template</h2></div></div>
      <form className="data-panel-body" onSubmit={add}>
        <div className="form-grid">
          <FormField label="Agreement title" required>
            <select value={title} onChange={(event) => setTitle(event.target.value)}>{AGREEMENT_TITLES.map((item) => <option key={item} value={item}>{item}</option>)}</select>
            {title === "Other" && <input className="inline-input" aria-label="Name of the agreement" value={customTitle} maxLength="120" onChange={(event) => setCustomTitle(event.target.value)} placeholder="e.g. Research Collaboration Agreement" />}
          </FormField>
          <FormField label={isSheet(documentType) ? "Google Sheet link" : "Google Doc link"} required hint={shareWith ? undefined : "Share it with the Accord 360 service account as Editor first."}>
            <input value={link} onChange={(event) => setLink(event.target.value)} placeholder={`https://docs.google.com/${isSheet(documentType) ? "spreadsheets" : "document"}/d/…`} />
          </FormField>
        </div>
        {shareWith && <div className="share-with-note"><span>Before adding, share the Doc with this account as <b>Editor</b>:</span><code>{shareWith}</code><button type="button" className="secondary-button compact-button" onClick={copyShareEmail}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button></div>}
        <label className="checkbox-row"><input type="checkbox" checked={activateNow} onChange={(event) => setActivateNow(event.target.checked)} /> Make it the active template for this title</label>
        <div className="form-actions-right"><button className="primary-button" disabled={busy === "add"}><Plus size={16} /> {busy === "add" ? "Adding…" : "Add template"}</button></div>
      </form>
    </section>

    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Your templates</h2><p>Researchers use the active one for each title.</p></div></div>
      <div className="data-panel-body">
        {templates.length ? <ul className="terms-list template-list">{inOrder(templates).map((template) => <li key={template.id}>
          <div><strong>{template.document_type}</strong><span>{template.master_doc_id ? `Added by ${template.uploaded_by?.full_name || "Accord360"}` : "No Google Doc linked"}</span></div>
          <StatusBadge tone={template.is_active ? "green" : "slate"}>{template.is_active ? "Active" : "Inactive"}</StatusBadge>
          {template.master_doc_id && <a className="text-link" href={docUrl(template)} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>}
          <button className="secondary-button compact-button" disabled={busy === template.id || (!template.is_active && !template.master_doc_id)} onClick={() => toggle(template)}>{template.is_active ? "Deactivate" : "Activate"}</button>
        </li>)}</ul> : <EmptyState compact title="No templates yet" text="Add the first one above." />}
      </div>
    </section>
  </>;
}
