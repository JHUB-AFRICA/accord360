import { ArrowLeft, CheckCircle2, Search, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ExistingWorkNotice, existingWork } from "../components/ExistingWork.jsx";
import FormField from "../components/FormField.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PartnerTypeFields from "../components/PartnerTypeFields.jsx";
import PageHeader from "../components/PageHeader.jsx";
import Toast from "../components/Toast.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { checkPartnerNameRelationship, createAgreement, createClearanceRequest, listClearanceRequests, listPartners, listReferenceData, listTemplates, resubmitClearanceRequest } from "../lib/backend.js";
import { isIndustry } from "../lib/partnerTypes.js";
import EmptyState from "../components/EmptyState.jsx";

function draftDates(months) {
  const start = new Date();
  const end = new Date(start);
  end.setMonth(end.getMonth() + Number(months || 12));
  return { start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10) };
}

export default function AgreementForm() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const clearanceId = Number(params.get("clearance"));
  const [partners, setPartners] = useState(null);
  const [clearances, setClearances] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [countries, setCountries] = useState([]);
  const [institutionTypes, setInstitutionTypes] = useState([]);
  const [industryDomains, setIndustryDomains] = useState([]);
  const [schools, setSchools] = useState([]);
  const [relationshipCheck, setRelationshipCheck] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ partnerName: "", title: "", purpose: "", instrument: "", otherInstrument: "", country: "", type: "", industryDomain: "", website: "", contactName: "", contactRole: "", contactEmail: "", draftingContactName: "", draftingContactEmail: "", aliases: "", evidence: "", termMonths: "12", responseNote: "", school: "" });

  useEffect(() => {
    Promise.all([listPartners(), listClearanceRequests(), listTemplates(), listReferenceData("partner_country"), listReferenceData("partner_type"), listReferenceData("school"), listReferenceData("industry_domain")])
      .then(([partnerList, requests, templateList, countryList, typeList, schoolList, domainList]) => {
        setPartners(partnerList);
        setClearances(requests);
        setTemplates(templateList.filter((item) => (item.is_active ?? item.status === "active") && (item.master_doc_id ?? true)));
        setCountries(countryList);
        setInstitutionTypes(typeList);
        setSchools(schoolList);
        setIndustryDomains(domainList);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  const clearance = useMemo(() => clearances?.find((item) => Number(item.id) === clearanceId) || null, [clearances, clearanceId]);
  const resubmitting = Boolean(clearanceId && clearance?.status === "needs_information");
  // Once Linkages has matched the proposal, the Researcher answers questions
  // about that partner; they are not choosing one from the registry again.
  const confirmedPartner = resubmitting ? clearance.matched_partner : null;
  const nameUnchanged = resubmitting && form.partnerName.trim().toLowerCase() === String(confirmedPartner?.name || clearance.proposed_name).trim().toLowerCase();
  const matchingPartners = useMemo(() => {
    const q = form.partnerName.trim().toLowerCase();
    return q.length < 2 ? [] : (partners || []).filter((item) => item.name.toLowerCase().includes(q)).slice(0, 5);
  }, [form.partnerName, partners]);
  const selectedPartner = useMemo(() => confirmedPartner || (partners || []).find((item) => item.name.toLowerCase() === form.partnerName.trim().toLowerCase()), [confirmedPartner, partners, form.partnerName]);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const proposedInstrument = form.instrument === "Other" ? form.otherInstrument.trim() : form.instrument;

  // Ask who already works with the institution as its name is typed, so a
  // Researcher hears about a colleague's project before writing a proposal.
  const typedName = form.partnerName.trim();
  useEffect(() => {
    setRelationshipCheck(null);
    if (nameUnchanged || typedName.length < 3) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      checkPartnerNameRelationship(typedName).then((result) => { if (active) setRelationshipCheck(result); }).catch(() => {});
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [nameUnchanged, typedName]);
  const work = existingWork(relationshipCheck, clearance?.id);
  const similarPartner = !selectedPartner && relationshipCheck?.partner_name ? relationshipCheck.partner_name : null;

  // Profiles created before schools were introduced may hold a department.
  const profileSchool = [clearance?.requester?.department, clearances?.[0]?.requester?.department, user.department].find((name) => schools.some((school) => school.label === name));
  const school = profileSchool || form.school;
  const schoolField = !profileSchool && <FormField label="Your college" required><select value={form.school} onChange={(e) => set("school", e.target.value)}><option value="">Choose your college…</option>{schools.map((item) => <option value={item.label} key={item.code}>{item.label}</option>)}</select></FormField>;

  useEffect(() => {
    if (!clearance) return;
    const customInstrument = clearance.status === "needs_information" && clearance.proposed_instrument && !["MoU", "CRA", "CA"].includes(clearance.proposed_instrument);
    setForm((current) => ({
      ...current,
      partnerName: clearance.matched_partner?.name || clearance.proposed_name || current.partnerName,
      title: clearance.title || current.title,
      purpose: clearance.purpose || current.purpose,
      instrument: current.instrument || (customInstrument ? "Other" : clearance.proposed_instrument) || "",
      otherInstrument: customInstrument ? clearance.proposed_instrument : current.otherInstrument,
      country: clearance.proposed_country || current.country,
      type: clearance.proposed_type || current.type,
      industryDomain: clearance.proposed_industry_domain || current.industryDomain,
      website: clearance.proposed_website || current.website,
      contactName: clearance.contact_name || current.contactName,
      contactRole: clearance.contact_role || current.contactRole,
      contactEmail: clearance.contact_email || current.contactEmail,
      aliases: clearance.aliases || current.aliases,
      evidence: clearance.identity_evidence || current.evidence,
      draftingContactName: current.draftingContactName || clearance.contact_name || clearance.matched_partner?.contact_name || "",
      draftingContactEmail: current.draftingContactEmail || clearance.contact_email || clearance.matched_partner?.contact_email || ""
    }));
  }, [clearance]);

  async function submitClearance(event) {
    event.preventDefault(); setError("");
    if (!form.partnerName.trim() || !form.title.trim() || form.purpose.trim().length < 10) return setError("Enter the institution, a working title, and a short description of the collaboration.");
    if (resubmitting && !form.responseNote.trim()) return setError("Write a short reply to Linkages so they can see what you have answered.");
    if (!selectedPartner && (!form.country || !form.type)) return setError("For an institution not yet in Accord360, add its country and institution type.");
    if (!selectedPartner && isIndustry(form.type) && !form.industryDomain.trim()) return setError("Say which industry the partner is in, for example ICT or Construction.");
    if (!form.contactName.trim() || !form.contactEmail.trim()) return setError("Add the name and email of your contact person for this project.");
    if (!school) return setError("Choose your college.");
    if (!selectedPartner && !countries.some((country) => country.label.toLowerCase() === form.country.trim().toLowerCase())) return setError("Select a country from the suggestions so it is recorded consistently.");
    setSubmitting(true);
    try {
      if (form.instrument === "Other" && !proposedInstrument) return setError("Specify the likely agreement instrument.");
      const payload = { matched_partner_id: selectedPartner?.id || null, proposed_name: form.partnerName.trim(), proposed_country: form.country || null, proposed_type: form.type || null, proposed_industry_domain: form.industryDomain.trim() || null, proposed_website: form.website || null, contact_name: form.contactName || null, contact_role: form.contactRole || null, contact_email: form.contactEmail || null, aliases: form.aliases || null, identity_evidence: form.evidence || null, title: form.title.trim(), purpose: form.purpose.trim(), proposed_instrument: proposedInstrument || null, school: profileSchool ? null : school };
      if (resubmitting) await resubmitClearanceRequest(clearance.id, { ...payload, response_note: form.responseNote.trim() });
      else await createClearanceRequest(payload);
      setMessage(resubmitting ? "Your reply has been sent to Linkages." : "Sent to Linkages for partner and relationship clearance.");
      setTimeout(() => navigate("/researcher"), 900);
    } catch (requestError) { setError(requestError.message); } finally { setSubmitting(false); }
  }

  async function createDraft(event) {
    event.preventDefault(); setError("");
    if (!clearance || clearance.status !== "approved" || !clearance.matched_partner) return setError("This clearance is not ready to create an agreement.");
    if (!form.instrument || !form.draftingContactEmail.trim()) return setError("Choose the agreement instrument and provide the contact email for the drafting document.");
    if (!school) return setError("Choose your college.");
    setSubmitting(true);
    try {
      const agreement = await createAgreement({ title: clearance.title, department: school, partner_id: clearance.matched_partner.id, document_type: form.instrument, term_months: Number(form.termMonths), clearance_request_id: clearance.id, drafting_contact_name: form.draftingContactName.trim() || null, drafting_contact_email: form.draftingContactEmail.trim(), field_values: {}, ...draftDates(form.termMonths) });
      navigate(`/agreements/${agreement.id}`);
    } catch (requestError) { setError(requestError.message); } finally { setSubmitting(false); }
  }

  if (!partners || !clearances) return <LoadingState label="Loading collaboration request" />;
  const drafting = Boolean(clearanceId) && !resubmitting;
  if (drafting && !clearance) return <><PageHeader eyebrow="Agreement drafting" title="Clearance not found" /><section className="panel"><EmptyState compact title="Clearance not found" text="Choose an approved clearance from your workspace before creating a draft." /></section></>;
  // Old notification links can reopen a request that has since moved on.
  if (drafting && (clearance.status !== "approved" || !clearance.matched_partner)) {
    const note = { requested: "Linkages is reviewing this request. You will be notified when there is a decision or a question for you.", director_review: "The Director is deciding whether this collaboration may proceed. You will be notified of the decision.", declined: clearance.director_comment || clearance.admin_comment || "This request was declined.", used: "This clearance has already been used to create an agreement." }[clearance.status] || "This request is not ready for drafting.";
    return <><PageHeader eyebrow="Partner clearance" title={clearance.matched_partner?.name || clearance.proposed_name} description={clearance.title} actions={<Link className="secondary-button" to="/researcher"><ArrowLeft size={17} /> Back to workspace</Link>} /><section className="panel clearance-note"><p>{note}</p>{clearance.status === "used" && clearance.created_agreement_id ? <Link className="text-link" to={`/agreements/${clearance.created_agreement_id}`}>Open agreement</Link> : <Link className="text-link" to="/clearance-requests">View request history</Link>}</section></>;
  }

  return <>
    <Toast message={message} onClose={() => setMessage("")} /><Toast message={error} type="error" onClose={() => setError("")} />
    <PageHeader eyebrow={drafting ? "Step 2 of 2 · Agreement drafting" : resubmitting ? "Partner clearance · Information requested" : "Step 1 of 2 · Partner clearance"} title={drafting ? "Create your agreement draft" : resubmitting ? "Reply to Linkages" : "Propose a collaboration"} description={drafting ? "The approved partner and collaboration scope are locked. Choose the agreement instrument and its intended duration." : resubmitting ? "Answer the question below and update any details that need correcting. Your earlier answers are already filled in." : "First, Linkages verifies the institution and checks for an existing institutional relationship."} actions={<Link className="secondary-button" to="/researcher"><ArrowLeft size={17} /> Back to workspace</Link>} />
    {drafting ? <form className="panel wizard-shell drafting-form" onSubmit={createDraft}>
      <section className="clearance-summary"><CheckCircle2 size={22} /><div><span className="clearance-summary-kicker">Clearance complete · Stage 2 of 2</span><strong>Partner clearance approved</strong><span>{clearance.matched_partner.name} · {clearance.title}</span><p>Linkages has confirmed that you may proceed. Choose the agreement instrument and intended duration below; Accord360 will then create the linked drafting workspace for this approved collaboration.</p></div></section>
      <div className="form-grid">{schoolField}<FormField label="Partner"><input value={clearance.matched_partner.name} readOnly /></FormField><FormField label="Working title"><input value={clearance.title} readOnly /></FormField><FormField label="Agreement instrument" required><select value={form.instrument} onChange={(e) => set("instrument", e.target.value)}><option value="">Choose an instrument…</option>{[...new Set([clearance.proposed_instrument, ...templates.map((template) => template.document_type)].filter(Boolean))].map((instrument) => <option key={instrument} value={instrument}>{instrument}</option>)}</select><small className="helper-note">Pre-filled from your clearance request. Change it only if the intended instrument has changed.</small></FormField><FormField label="Intended agreement duration (years)" required><input type="number" min="1" step="1" value={Number(form.termMonths) / 12} onChange={(e) => set("termMonths", String(Math.max(1, Math.round(Number(e.target.value || 1))) * 12))} /><small className="helper-note">Enter the number of years agreed with the partner. The term begins only when Linkages uploads the final signed copy.</small></FormField><FormField label="Drafting contact name"><input value={form.draftingContactName} onChange={(e) => set("draftingContactName", e.target.value)} placeholder="Name of the person collaborating on the draft" /></FormField><FormField label="Drafting contact email" required><input type="email" value={form.draftingContactEmail} onChange={(e) => set("draftingContactEmail", e.target.value)} placeholder="name@partner.org" /><small className="helper-note">Pre-filled from the clearance request. This person receives access to this draft’s Google Doc only.</small></FormField></div>
      <div className="wizard-footer"><span className="helper-note">You will complete the document details in the drafting workspace.</span><button className="primary-button" disabled={submitting}><Send size={16} /> {submitting ? "Creating…" : "Create agreement draft"}</button></div>
    </form> : <form className="panel wizard-shell clearance-form" onSubmit={submitClearance}>
      {resubmitting && <section className="clearance-feedback"><strong>Linkages needs more information</strong><p>{clearance.admin_comment || "Review and update the proposal before resubmitting."}</p></section>}
      {resubmitting && <div className="clearance-reply"><FormField label="Your reply to Linkages" required><textarea value={form.responseNote} onChange={(e) => set("responseNote", e.target.value)} placeholder="Answer the question above in your own words." maxLength="4000" /></FormField></div>}
      {!resubmitting && <section className="clearance-intro">
        <span>First stage of two</span>
        <h2>Tell us about the partner and the collaboration you have in mind.</h2>
        <p>Linkages will verify the institution and check whether a colleague is already doing the same work with them. Once this is cleared, you will return here for stage two: choosing the agreement type and duration, then creating the draft.</p>
      </section>}
      <div className="form-grid">{schoolField}<FormField label="Institution or organisation" required>{confirmedPartner ? <><input value={confirmedPartner.name} readOnly /><small className="helper-note">Identified by Linkages for this request. If this is the wrong institution, say so in your reply.</small></> : <><div className="partner-search"><Search size={17} /><input value={form.partnerName} onChange={(e) => set("partnerName", e.target.value)} placeholder="Start typing the partner's name" /></div>{!nameUnchanged && matchingPartners.length > 0 && <div className="partner-suggestions">{matchingPartners.map((partner) => <button type="button" key={partner.id} onClick={() => set("partnerName", partner.name)}><strong>{partner.name}</strong><span>{partner.partner_type || "Partner"} · {partner.country || "Country not recorded"}</span></button>)}</div>}{!nameUnchanged && selectedPartner && !work.length && <div className="partner-match-notice" aria-live="polite"><strong>Existing Partner record selected</strong><span>This institution is already in the Partner Registry. Linkages will use the verified record when reviewing your proposal.</span></div>}{similarPartner && <div className="partner-match-notice" aria-live="polite"><strong>Did you mean {similarPartner}?</strong><button type="button" className="text-link" onClick={() => set("partnerName", similarPartner)}>Use this institution</button></div>}</>}</FormField>{!nameUnchanged && work.length > 0 && <ExistingWorkNotice work={work} />}<FormField label="What do you plan to do together?" required><textarea value={form.purpose} onChange={(e) => set("purpose", e.target.value)} placeholder="Briefly describe the proposed collaboration, scope and intended outcome." maxLength="4000" /></FormField><FormField label="Working title" required><input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Climate-resilient agriculture study" /></FormField><FormField label="Likely agreement instrument"><select value={form.instrument} onChange={(e) => set("instrument", e.target.value)}><option value="">Not sure yet</option><option value="MoU">MoU</option><option value="CRA">CRA</option><option value="CA">CA</option><option value="Other">Other — specify</option></select>{form.instrument === "Other" && <input className="inline-input instrument-other" value={form.otherInstrument} onChange={(e) => set("otherInstrument", e.target.value)} placeholder="Specify the likely instrument" maxLength="120" />}</FormField></div>
      <section className="progressive-details"><h2>Your contact person for this project</h2><p>Give the person you are dealing with on this project, even if JKUAT already knows someone else at the institution.</p><div className="form-grid"><FormField label="Contact name" required><input value={form.contactName} onChange={(e) => set("contactName", e.target.value)} /></FormField><FormField label="Contact email" required><input type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} /></FormField><FormField label="Contact role"><input value={form.contactRole} onChange={(e) => set("contactRole", e.target.value)} /></FormField></div></section>
      {(!selectedPartner || resubmitting) && form.partnerName.trim().length >= 2 && <section className="progressive-details"><h2>{resubmitting ? "Partner details" : "Help Linkages verify this new institution"}</h2><p>{resubmitting ? "Add or correct anything Linkages asked about. Leave the rest as it is." : "These details are used to avoid duplicate records such as “Tokyo University” and “University of Tokyo”."}</p><div className="form-grid"><FormField label="Country" required={!selectedPartner}><input value={form.country} onChange={(e) => set("country", e.target.value)} list="country-options" placeholder="Start typing, e.g. Kenya" /><datalist id="country-options">{countries.map((country) => <option value={country.label} key={country.code} />)}</datalist><small>Choose from the approved country list.</small></FormField><PartnerTypeFields label="Institution type" placeholder="Choose institution type…" required={!selectedPartner} types={institutionTypes} domains={industryDomains} type={form.type} domain={form.industryDomain} onChange={({ type, domain }) => setForm((current) => ({ ...current, type, industryDomain: domain }))} /><FormField label="Official website"><input value={form.website} maxLength="500" onChange={(e) => set("website", e.target.value)} placeholder="e.g. www.partner.org" /></FormField><FormField label="Other names or abbreviations"><input value={form.aliases} onChange={(e) => set("aliases", e.target.value)} placeholder="e.g. UoT" /></FormField><FormField label="Identity evidence"><input value={form.evidence} onChange={(e) => set("evidence", e.target.value)} placeholder="Official website, registration reference…" /></FormField></div></section>}
      <div className="wizard-footer"><span className="helper-note">You cannot create a draft until Linkages clears this collaboration.</span><button className="primary-button" disabled={submitting}><Send size={16} /> {submitting ? "Sending…" : resubmitting ? "Send reply to Linkages" : "Submit for clearance"}</button></div>
    </form>}
  </>;
}
