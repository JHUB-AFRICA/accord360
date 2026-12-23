import { CheckCircle2, Plus, Send, Undo2, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ErrorState from "../components/ErrorState.jsx";
import { ExistingWorkComparison, existingWork } from "../components/ExistingWork.jsx";
import FormField from "../components/FormField.jsx";
import LoadingState from "../components/LoadingState.jsx";
import Modal from "../components/Modal.jsx";
import PartnerTypeFields from "../components/PartnerTypeFields.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Toast from "../components/Toast.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { actOnClearanceRequest, checkPartnerNameRelationship, checkPartnerRelationship, createPartner, listClearanceRequests, listPartners, listReferenceData, updatePartner, withdrawClearanceRequest } from "../lib/backend.js";
import { isIndustry, partnerTypeLabel } from "../lib/partnerTypes.js";
import { actionLabel, formatDate, formatDateTime, humanize } from "../lib/format.js";
import EmptyState from "../components/EmptyState.jsx";
import { statusLabel } from "../lib/workflow.js";

// Requests that are still going somewhere and can be withdrawn.
const OPEN_STATUSES = new Set(["requested", "needs_information", "director_review", "approved"]);

export default function ClearanceRequests() {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [partners, setPartners] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [countries, setCountries] = useState([]);
  const [partnerTypes, setPartnerTypes] = useState([]);
  const [industryDomains, setIndustryDomains] = useState([]);
  const [verificationFor, setVerificationFor] = useState(null);
  const [partnerForm, setPartnerForm] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(null);
  const [checks, setChecks] = useState({});
  const [withdrawing, setWithdrawing] = useState(null);
  const [withdrawNote, setWithdrawNote] = useState("");
  const requestedChecks = useRef(new Set());
  const isAdmin = user.role === "linkages_admin";
  const isDirector = user.role === "director_linkages";

  const load = useCallback(() => {
    setError("");
    Promise.all([listClearanceRequests(), listPartners(), listReferenceData("partner_country"), listReferenceData("partner_type"), listReferenceData("industry_domain")]).then(([requests, registry, countryList, typeList, domainList]) => { requestedChecks.current = new Set(); setChecks({}); setItems(requests); setPartners(registry); setCountries(countryList); setPartnerTypes(typeList); setIndustryDomains(domainList); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  // Without a saved match, preselect the registry record with the same name.
  const suggestedPartnerId = (item) => item.matched_partner?.id || partners.find((partner) => partner.name.trim().toLowerCase() === item.proposed_name.trim().toLowerCase())?.id;
  const draftFor = (item) => drafts[item.id] || { partnerId: String(suggestedPartnerId(item) || ""), comment: "" };
  const canActOn = (item) => (isAdmin ? item.status === "requested" : isDirector ? item.status === "director_review" : item.status === "needs_information");

  // Until a record is chosen, check by the name the Researcher typed.
  const checkKey = (item) => draftFor(item).partnerId || `name:${item.proposed_name}`;
  const keysToCheck = isAdmin || isDirector ? JSON.stringify([...new Set((items || []).filter(canActOn).map(checkKey))]) : "[]";
  useEffect(() => {
    JSON.parse(keysToCheck).filter((key) => !requestedChecks.current.has(key)).forEach((key) => {
      requestedChecks.current.add(key);
      const lookup = key.startsWith("name:") ? checkPartnerNameRelationship(key.slice(5)) : checkPartnerRelationship(key);
      lookup.then((result) => setChecks((all) => ({ ...all, [key]: result }))).catch(() => setChecks((all) => ({ ...all, [key]: { failed: true } })));
    });
  }, [keysToCheck, items]);
  const change = (item, key, value) => setDrafts((all) => ({ ...all, [item.id]: { ...draftFor(item), [key]: value } }));
  function openVerification(item) {
    const country = countries.find((entry) => entry.label.toLowerCase() === String(item.proposed_country || "").toLowerCase());
    setVerificationFor(item);
    setPartnerForm({ name: item.proposed_name, sector: "", partner_type: item.proposed_type || "", industry_domain: item.proposed_industry_domain || "", country_code: country?.code || "", contact_name: item.contact_name || "", contact_email: item.contact_email || "", legal_counterpart: "", liaison: item.contact_name || "", status: "active" });
  }
  function openRegistryUpdate(item, partner) {
    // Fill only the blanks; anything already recorded stays until Admin edits it.
    const unclassified = !partner.partner_type || ["Unclassified", "Institution"].includes(partner.partner_type);
    const type = (unclassified && item.proposed_type) || partner.partner_type || "";
    setVerificationFor(item);
    setPartnerForm({ id: partner.id, name: partner.name, sector: partner.sector || "", partner_type: type, industry_domain: partner.industry_domain || (unclassified && item.proposed_industry_domain) || (isIndustry(partner.partner_type) ? partner.sector || "" : ""), country: partner.country, country_code: partner.country_code || countries.find((entry) => entry.label.toLowerCase() === String(item.proposed_country || "").toLowerCase())?.code || "", contact_name: partner.contact_name || item.contact_name || "", contact_email: partner.contact_email || item.contact_email || "", legal_counterpart: partner.legal_counterpart || "", liaison: partner.liaison || "", status: partner.status });
  }
  async function createVerifiedPartner() {
    // For an industry partner, the industry is the sector. Otherwise it is
    // optional, and the type stands in for it.
    const sector = (isIndustry(partnerForm?.partner_type) ? partnerForm.industry_domain : partnerForm?.sector || "").trim() || (isIndustry(partnerForm?.partner_type) ? "" : partnerForm?.partner_type);
    if (!partnerForm?.name?.trim() || !sector || !partnerForm?.partner_type || !partnerForm?.country_code) return setError("Confirm the institution name, type (and industry) and country before verifying this Partner.");
    setSaving("create-partner"); setError("");
    try {
      const { id, ...values } = partnerForm;
      const payload = { ...values, sector, contact_email: values.contact_email || null };
      if (id) {
        const updated = await updatePartner(id, payload);
        setPartners((rows) => rows.map((row) => (row.id === updated.id ? updated : row)));
        setVerificationFor(null); setPartnerForm(null);
        setMessage("Partner record updated.");
        return;
      }
      const created = await createPartner(payload);
      setPartners((rows) => [...rows, created].sort((a, b) => a.name.localeCompare(b.name)));
      change(verificationFor, "partnerId", String(created.id));
      setVerificationFor(null); setPartnerForm(null);
      setMessage("Verified Partner profile created and matched to this clearance request.");
    } catch (e) { setError(e.message); } finally { setSaving(null); }
  }

  async function withdraw() {
    setSaving(`${withdrawing.id}:withdraw`); setError("");
    try {
      await withdrawClearanceRequest(withdrawing.id, withdrawNote.trim());
      setMessage("Request withdrawn. Linkages has been told.");
      setWithdrawing(null); setWithdrawNote("");
      load();
    } catch (e) { setError(e.message); } finally { setSaving(null); }
  }

  async function act(item, action) {
    const draft = draftFor(item);
    if (isAdmin && ["approve", "submit_to_director"].includes(action) && !draft.partnerId) return setError("Match this request to a classified Partner record before deciding.");
    if (action === "return_for_information" && !draft.comment.trim()) return setError("Write the question you want the Researcher to answer.");
    if (action === "decline" && !draft.comment.trim()) return setError("Tell the Researcher why this is being stopped, and whom to contact.");
    if (isAdmin && action === "approve" && existingWork(checks[checkKey(item)], item.id).length && !draft.comment.trim()) return setError("Say briefly why this work is different from the existing work.");
    setSaving(`${item.id}:${action}`); setError("");
    try {
      await actOnClearanceRequest(item.id, { action, matched_partner_id: draft.partnerId ? Number(draft.partnerId) : null, comment: draft.comment || null });
      setMessage(action === "approve" || action === "approve_separate" ? "Clearance approved. The researcher can now create their agreement draft." : action === "submit_to_director" ? "Sent to the Director for guidance." : action === "decline" ? "Request stopped. The researcher has been told why." : "Decision recorded.");
      setDrafts(({ [item.id]: _done, ...rest }) => rest);
      load();
    } catch (e) { setError(e.message); } finally { setSaving(null); }
  }

  if (error && !items) return <><PageHeader eyebrow="Partner clearance" title="Clearance requests" /><ErrorState message={error} onRetry={load} /></>;
  if (!items) return <LoadingState label="Loading clearance requests" />;
  // Whatever is waiting on this user comes first.
  const ordered = [...items].sort((a, b) => Number(canActOn(b)) - Number(canActOn(a)));
  return <>
    <Toast message={message} onClose={() => setMessage("")} /><Toast message={error} type="error" onClose={() => setError("")} />
    <PageHeader eyebrow={isDirector ? "Director decision queue" : isAdmin ? "Linkages intake" : "My proposal history"} title="Partner & collaboration clearances" description={isDirector ? "Review the proposal and Linkages Admin’s recommendation before deciding whether a separate agreement may proceed." : isAdmin ? "Match each proposal to a partner record, check whether a colleague is already doing the same work, then decide. Ask the Director when you need guidance." : "Review Linkages feedback, update returned proposals, and follow every decision on your submissions."} />
    <section className="relationship-queue clearance-queue">
      {ordered.map((item) => {
        const draft = draftFor(item);
        const canAct = canActOn(item);
        const partner = partners.find((entry) => String(entry.id) === draft.partnerId);
        const check = checks[checkKey(item)];
        const work = existingWork(check, item.id);
        const similar = !draft.partnerId && check?.partner_id ? check : null;
        const reply = item.status === "requested" ? item.events?.find((event) => event.action === "resubmit")?.comment : null;
        return <article className="panel relationship-case" key={item.id}>
        <header><div><span className="case-kicker">Submitted {formatDate(item.created_at)}</span><h2>{item.matched_partner?.name || item.proposed_name}</h2><p>{item.title} · requested by {item.requester?.full_name}</p></div><StatusBadge status={item.status}>{statusLabel(item.status)}</StatusBadge></header>
        <div className="relationship-case-grid"><div><strong>Proposed collaboration</strong><p>{item.purpose}</p><strong>Likely instrument</strong><p>{item.proposed_instrument || "Not specified"}</p></div><div><strong>Identity details</strong><p>{[item.proposed_country, item.proposed_type && partnerTypeLabel(item.proposed_type, item.proposed_industry_domain), item.proposed_website, item.contact_email].filter(Boolean).join(" · ") || "Using the existing partner record"}</p>{item.aliases && <p>Also known as: {item.aliases}</p>}{item.identity_evidence && <p>Evidence: {item.identity_evidence}</p>}</div></div>
        {item.admin_comment && <div className="relationship-comments"><strong>{isDirector && item.status === "director_review" ? "Linkages Admin recommendation" : reply && isAdmin ? "You asked" : "Linkages Admin feedback"}</strong><p>{item.admin_comment}</p></div>}
        {reply && <div className="relationship-comments"><strong>{isAdmin ? "Researcher’s reply" : "Your reply"}</strong><p>{reply}</p></div>}
        {item.director_comment && <div className="relationship-comments"><strong>Director decision</strong><p>{item.director_comment}</p></div>}
        {user.role === "researcher" && OPEN_STATUSES.has(item.status) && <footer className="clearance-actions"><div>
          {item.status === "needs_information" && <Link className="primary-button" to={`/agreements/new?clearance=${item.id}&edit=1`}><Send size={16} /> Reply to Linkages</Link>}
          {item.status === "approved" && <Link className="primary-button" to={`/agreements/new?clearance=${item.id}`}><CheckCircle2 size={16} /> Create agreement</Link>}
          <button type="button" className="secondary-button" disabled={Boolean(saving)} onClick={() => { setWithdrawing(item); setWithdrawNote(""); }}><XCircle size={16} /> Withdraw request</button>
        </div></footer>}
        {isAdmin && canAct && <footer className="clearance-actions"><label>Verified Partner record<select value={draft.partnerId} onChange={(e) => change(item, "partnerId", e.target.value)}><option value="">Match a verified partner…</option>{partners.map((partner) => <option value={partner.id} key={partner.id}>{partner.name} · {partner.partner_type || "Unclassified"}</option>)}</select>{similar && <button type="button" className="text-link clearance-add-partner" onClick={() => change(item, "partnerId", String(similar.partner_id))}>Looks like {similar.partner_name}. Use this record</button>}<small>Choose the correct existing profile, or verify a new profile below. This can correct the researcher’s suggested match.</small></label><button type="button" className="text-link clearance-add-partner" onClick={() => openVerification(item)}><Plus size={15} /> Verify and add new Partner</button>{partner && <button type="button" className="text-link clearance-add-partner" onClick={() => openRegistryUpdate(item, partner)}>Update this partner’s record</button>}<ExistingWorkComparison item={item} check={check} work={work} /><label>{work.length ? "Your reason, question or message" : "Question or message"}<textarea value={draft.comment} onChange={(e) => change(item, "comment", e.target.value)} placeholder={work.length ? "Say why this work is different, or tell the researcher whom to contact." : "Needed when you ask a question, stop the request or brief the Director."} /></label><div><button className="secondary-button" disabled={saving} onClick={() => act(item, "return_for_information")}><Undo2 size={16} /> Request information</button><button className="secondary-button" disabled={saving || !draft.partnerId} onClick={() => act(item, "submit_to_director")}><Send size={16} /> Ask the Director</button><button className="danger-button" disabled={saving} onClick={() => act(item, "decline")}><XCircle size={16} /> Stop request</button><button className="primary-button" disabled={saving || !draft.partnerId || !check || check.failed} onClick={() => act(item, "approve")}><CheckCircle2 size={16} /> {work.length ? "Different work, approve" : "Give green light"}</button></div></footer>}
        {isDirector && canAct && <footer className="clearance-actions"><ExistingWorkComparison item={item} check={check} work={work} /><label>Director guidance<textarea value={draft.comment} onChange={(e) => change(item, "comment", e.target.value)} placeholder="Explain the decision or coordination guidance." /></label><div><button className="secondary-button" disabled={saving} onClick={() => act(item, "decline")}><XCircle size={16} /> Decline</button><button className="primary-button" disabled={saving} onClick={() => act(item, "approve_separate")}><CheckCircle2 size={16} /> Allow separate agreement</button></div></footer>}
        {item.events?.length > 0 && <details className="clearance-history"><summary>Decision history ({item.events.length})</summary><div>{item.events.map((event) => <article key={event.id}><strong>{actionLabel(event.action)}</strong><span>{event.actor?.full_name || "System"} · {formatDateTime(event.created_at)}</span>{event.comment && <p>{event.comment}</p>}</article>)}</div></details>}
      </article>; })}
      {!items.length && <section className="panel"><EmptyState compact title="No clearance requests yet" text="Partner and collaboration clearance requests will appear here." /></section>}
    </section>
    <Modal
      open={Boolean(withdrawing)}
      onClose={() => setWithdrawing(null)}
      title="Withdraw this request?"
      description={withdrawing ? `${withdrawing.matched_partner?.name || withdrawing.proposed_name} · ${withdrawing.title}` : ""}
      footer={<><button className="secondary-button" onClick={() => setWithdrawing(null)}>Cancel</button><button className="danger-button" disabled={Boolean(saving)} onClick={withdraw}>{saving ? "Withdrawing…" : "Withdraw request"}</button></>}
    >
      <p className="helper-note">Linkages stops working on it and is told. The request stays in your history. To work with this partner later, send a new request.</p>
      <label className="form-field"><span>Reason (optional)</span><textarea rows="3" maxLength="4000" value={withdrawNote} onChange={(e) => setWithdrawNote(e.target.value)} placeholder="For example: the funding did not come through." /></label>
    </Modal>
    <Modal open={Boolean(verificationFor)} onClose={() => setVerificationFor(null)} title={partnerForm?.id ? "Update partner record" : "Verify and add Partner"} description={partnerForm?.id ? "Use the Researcher’s details to complete or correct the registry record." : "The Researcher’s answers are filled in. Confirm them, and change only what is wrong."} footer={<><button className="secondary-button" onClick={() => setVerificationFor(null)}>Cancel</button><button className="primary-button" disabled={saving === "create-partner"} onClick={createVerifiedPartner}><CheckCircle2 size={16} /> {saving === "create-partner" ? "Saving…" : partnerForm?.id ? "Save partner record" : "Verify and add Partner"}</button></>}>
      {partnerForm && <div className="form-grid"><FormField label="Official institution name" required><input value={partnerForm.name} readOnly={Boolean(partnerForm.id)} onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })} /></FormField><PartnerTypeFields label="Institution type" placeholder="Choose type…" required types={partnerTypes} domains={industryDomains} type={partnerForm.partner_type} domain={partnerForm.industry_domain} onChange={({ type, domain }) => setPartnerForm({ ...partnerForm, partner_type: type, industry_domain: domain })} />{!isIndustry(partnerForm.partner_type) && <FormField label="Sector (optional)"><input value={partnerForm.sector} onChange={(e) => setPartnerForm({ ...partnerForm, sector: e.target.value })} placeholder="e.g. Higher education" /></FormField>}<FormField label="Country" required><select value={partnerForm.country_code} onChange={(e) => setPartnerForm({ ...partnerForm, country_code: e.target.value })}><option value="">Choose country…</option>{countries.map((country) => <option value={country.code} key={country.code}>{country.label}</option>)}</select></FormField><FormField label="Contact name" hint={partnerForm.id && verificationFor?.contact_name ? `Researcher gave: ${verificationFor.contact_name}` : ""}><input value={partnerForm.contact_name} onChange={(e) => setPartnerForm({ ...partnerForm, contact_name: e.target.value })} /></FormField><FormField label="Official contact email" hint={partnerForm.id && verificationFor?.contact_email ? `Researcher gave: ${verificationFor.contact_email}` : ""}><input type="email" value={partnerForm.contact_email} onChange={(e) => setPartnerForm({ ...partnerForm, contact_email: e.target.value })} /></FormField></div>}
    </Modal>
  </>;
}
