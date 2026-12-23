import { INDUSTRY_PARTNER_TYPE, isIndustry } from "./partnerTypes.js";

const STORAGE_KEY = "accord360_contract_mock_v1";
const TOKEN_PREFIX = "mock-token-";

const credentials = {
  "researcher@accord360.app": "Research@123",
  "linkages.admin@accord360.app": "Linkages@123",
  "director.linkages@accord360.app": "Director@123",
  "legal@accord360.app": "Legal@123",
  "me@accord360.app": "Measure@123"
};

const roleUsers = [
  [1, "Dr. Peter Mwangi", "researcher@accord360.app", "researcher", "College of Health Sciences (COHES)"],
  [3, "Jane Muthoni", "linkages.admin@accord360.app", "linkages_admin", "Directorate of Linkages (RPE)"],
  [5, "Counsel Angela Wanjiku", "legal@accord360.app", "legal", "University Legal Office"],
  [8, "Prof. Alice Njeri", "me@accord360.app", "me", "Monitoring & Evaluation"],
  [9, "Dr. Samuel Kariuki", "director.linkages@accord360.app", "director_linkages", "Directorate of Linkages (RPE)"]
];
const LINKAGES_OFFICE_ROLES = ["linkages_admin", "director_linkages"];

const now = () => new Date().toISOString();
const clone = (value) => structuredClone(value);

function user(id, name, email, role, department) {
  return { id, full_name: name, email, role, department, is_active: true, created_at: "2026-01-10T08:00:00Z" };
}

const SCHOOLS = ["College of Engineering and Technology (COETEC)", "College of Pure and Applied Sciences (COPAS)", "College of Health Sciences (COHES)", "College of Agriculture and Natural Resources (COANRE)", "College of Human Resource Development (COHRED)"];
const schoolReference = () => SCHOOLS.map((label, index) => ({ id: index + 80, category: "school", code: label.match(/\((\w+)\)/)[1], label, value: label, is_active: true, sort_order: index + 1, created_at: "2026-01-10T08:00:00Z", updated_at: "2026-01-10T08:00:00Z" }));

const referenceRows = (category, firstId, labels) => labels.map((label, index) => ({ id: firstId + index, category, code: `${category}_${index + 1}`, label, value: label, is_active: true, sort_order: index + 1, created_at: "2026-01-10T08:00:00Z", updated_at: "2026-01-10T08:00:00Z" }));
const partnerTypeReference = () => [
  ...referenceRows("partner_type", 20, ["Unclassified", "University", "National Government / GoK", "County Government", "Parastatal", INDUSTRY_PARTNER_TYPE, "Other"]),
  ...referenceRows("industry_domain", 100, ["ICT", "Construction", "Manufacturing", "Agriculture and agribusiness", "Health and pharmaceuticals", "Energy", "Finance and insurance", "Transport and logistics", "Water and environment", "Mining", "Tourism and hospitality", "Media and creative industries"])
];

// Mirrors the backend: word order and filler words do not make a new partner.
const nameKey = (name) => [...new Set(String(name || "").toLowerCase().match(/[a-z0-9]+/g) || [])].filter((word) => !["of", "the", "and", "for"].includes(word)).sort().join(" ");

function existingWorkFor(state, partner, name, actor) {
  const isLinkages = LINKAGES_OFFICE_ROLES.includes(actor.role);
  const relationships = !partner ? [] : state.agreements.filter((item) => item.partner.id === partner.id && !["archived", "expired", "renewal_closure"].includes(item.stage)).map((item) => ({ id: item.id, title: item.title, researcher_name: item.owner?.full_name || null, agreement_instrument: item.agreement_type || "Agreement", department: item.department, status: item.status, start_date: item.effective_date, end_date: item.expiry_date, ...(isLinkages ? { purpose: item.purpose || null, contact_name: item.partner.contact_name || null, contact_email: item.partner.contact_email || null } : {}) }));
  const open_clearances = state.clearance_requests.filter((item) => ["requested", "needs_information", "director_review", "approved"].includes(item.status) && ((partner && item.matched_partner?.id === partner.id) || (!item.matched_partner && nameKey(item.proposed_name) === nameKey(name)))).map((item) => ({ id: item.id, title: item.title, researcher_name: item.requester.full_name, department: item.requester.department || "Not recorded", status: item.status, ...(isLinkages ? { purpose: item.purpose, contact_name: item.contact_name, contact_email: item.contact_email } : {}) }));
  return { partner_id: partner?.id || null, partner_name: partner?.name || null, eligible: relationships.length === 0, blocking_count: relationships.length, blocking_statuses: [...new Set(relationships.map((item) => item.status))], relationships, open_clearances, message: relationships.length ? "JKUAT already has an active or pending relationship with this partner." : "No active or pending institutional relationship found." };
}

function initialState() {
  const users = roleUsers.map((row) => user(...row));
  const partners = [
    { id: 1, name: "East Africa Institute of Technology", sector: "Higher Education", partner_type: "University", country: "Kenya", contact_name: "Anne Achieng", contact_email: "anne@eait.example", legal_counterpart: "Office of Legal Affairs", liaison: "Anne Achieng", status: "active", created_at: "2026-01-12T09:00:00Z" },
    { id: 2, name: "GreenFields Manufacturing Ltd", sector: "Manufacturing", partner_type: "Industry / Private Sector", industry_domain: "Manufacturing", country: "Kenya", contact_name: "David Mutua", contact_email: "david@greenfields.example", legal_counterpart: "Company Secretary", liaison: "David Mutua", status: "under_review", created_at: "2026-02-02T09:00:00Z" },
    { id: 3, name: "Regional Health Research Centre", sector: "Health Research", partner_type: "Parastatal", country: "Uganda", contact_name: "Dr. Sarah Namusoke", contact_email: "sarah@rhrc.example", legal_counterpart: "Research Compliance Office", liaison: "Dr. Sarah Namusoke", status: "active", created_at: "2026-02-18T09:00:00Z" },
    { id: 4, name: "Sustainable Futures Foundation", sector: "Climate and Development", partner_type: "Other", country: "Tanzania", contact_name: "Neema Mushi", contact_email: "neema@sff.example", legal_counterpart: "Governance Office", liaison: "Neema Mushi", status: "additional_information_required", created_at: "2026-03-04T09:00:00Z" },
    { id: 5, name: "Nordic Digital Innovation University", sector: "Technology and Innovation", partner_type: "University", country: "Finland", contact_name: "Liisa Korhonen", contact_email: "liisa@ndiu.example", legal_counterpart: "University Legal Services", liaison: "Liisa Korhonen", status: "active", created_at: "2025-11-04T09:00:00Z" }
  ];

  const makeAgreement = (id, overrides) => ({
    id,
    reference_number: `JKUAT-MOU-2026-${String(id).padStart(4, "0")}`,
    title: "Institutional Collaboration",
    agreement_type: "MoU",
    purpose: "A sufficiently detailed collaboration purpose for frontend integration testing.",
    expected_outcomes: "Joint research outputs; Student and staff development",
    strategic_alignment: "JKUAT research, innovation and partnership objectives",
    department: "College of Engineering and Technology (COETEC)",
    stage: "initiation",
    status: "draft",
    status_color: "green",
    next_action: "Complete the request and submit for departmental approval",
    partner: partners[0],
    owner: users[0],
    initiator: users[0],
    confidentiality: "internal",
    internal_researcher: users[0].full_name,
    partner_liaison: partners[0].liaison,
    effective_date: null,
    expiry_date: null,
    signing_date: null,
    date_sent_vc: null,
    date_sent_partner: null,
    legal_review_days: null,
    days_to_expiry: null,
    documents: [],
    versions: [],
    workflow_events: [{ id: id * 10, from_stage: null, to_stage: "initiation", action: "create", comment: "Collaboration request created", created_at: "2026-01-10T08:00:00Z", actor: users[0] }],
    deliverables: [],
    values: [],
    created_at: "2026-01-10T08:00:00Z",
    updated_at: "2026-08-05T08:00:00Z",
    ...overrides
  });

  const agreements = [
    makeAgreement(1, { reference_number: "JKUAT-CRA-2026-0001", title: "Digital Agriculture Research Collaboration", agreement_type: "CRA", stage: "legal_review", status: "in_legal_review", status_color: "green", next_action: "Legal Office review in progress", legal_review_days: 4, documents: [{ id: 1, agreement_id: 1, document_type: "supporting", version: "1.2", original_name: "Working_Draft_v1.2.docx", mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size_bytes: 32000, is_official: false, confidentiality: "internal", created_at: "2026-07-28T08:00:00Z" }], workflow_events: [
      { id: 10, from_stage: null, to_stage: "initiation", action: "create", comment: "Request created", created_at: "2026-01-10T08:00:00Z", actor: users[0] },
      { id: 11, from_stage: "initiation", to_stage: "department_approval", action: "submit", comment: "Submitted", created_at: "2026-01-12T08:00:00Z", actor: users[0] },
      { id: 12, from_stage: "department_approval", to_stage: "linkages_review", action: "approve_department", comment: "Academic fit confirmed", created_at: "2026-01-15T08:00:00Z", actor: users[1] }, // TODO(spec): legacy "approver" role removed; this demo event's actor now falls back to `linkages`
      { id: 13, from_stage: "linkages_review", to_stage: "linkages_review", action: "approve_linkages", comment: "Strategic fit confirmed", created_at: "2026-01-18T08:00:00Z", actor: users[2] },
      { id: 14, from_stage: "linkages_review", to_stage: "legal_review", action: "send_legal", comment: "Sent to Legal", created_at: "2026-08-01T08:00:00Z", actor: users[2] }
    ] }),
    makeAgreement(2, { reference_number: "JKUAT-MOU-2026-0002", title: "County Innovation and Student Placement Partnership", partner: partners[1], stage: "department_approval", status: "pending_department", status_color: "yellow", next_action: "Department/faculty approval required", owner: users[0], department: "College of Engineering and Technology (COETEC)" }),
    makeAgreement(3, { reference_number: "JKUAT-CA-2026-0003", title: "Manufacturing Research Collaboration", agreement_type: "CA", partner: partners[1], stage: "dvc_approval", status: "legal_approved", status_color: "green", next_action: "DVC RPE endorsement required", workflow_events: [{ id: 30, from_stage: "legal_review", to_stage: "dvc_approval", action: "approve_legal", comment: "Legal draft approved", created_at: "2026-08-01T08:00:00Z", actor: users[2] }] }),
    makeAgreement(4, { reference_number: "JKUAT-CRA-2026-0004", title: "Climate Data and Resilience Collaboration", agreement_type: "CRA", partner: partners[3], stage: "vc_submission", status: "dvc_approved", status_color: "green", next_action: "Linkages to submit the endorsed package to VC Office", workflow_events: [{ id: 40, from_stage: "dvc_approval", to_stage: "vc_submission", action: "approve_dvc", comment: "DVC RPE endorsed", created_at: "2026-08-02T08:00:00Z", actor: users[1] }] }),
    makeAgreement(5, { reference_number: "JKUAT-MOU-2026-0005", title: "International Exchange and Joint Training MoU", partner: partners[4], stage: "validation_signing", status: "awaiting_vc_signature", status_color: "yellow", next_action: "VC Office to record signature milestone", date_sent_vc: "2026-08-01", workflow_events: [{ id: 50, from_stage: "vc_submission", to_stage: "validation_signing", action: "submit_vc", comment: "Package submitted", created_at: "2026-08-01T08:00:00Z", actor: users[2] }] }),
    makeAgreement(6, { reference_number: "JKUAT-MOU-2025-0006", title: "Artificial Intelligence Exchange Programme", partner: partners[4], stage: "active", status: "active", status_color: "green", next_action: "Submit the next six-month M&E report", effective_date: "2026-01-15", expiry_date: "2029-01-14", signing_date: "2026-01-10", documents: [{ id: 6, agreement_id: 6, document_type: "signed", version: "1.0", original_name: "Final_Signed_Agreement.pdf", mime_type: "application/pdf", size_bytes: 64000, is_official: true, confidentiality: "internal", created_at: "2026-01-10T08:00:00Z" }], deliverables: [{ id: 1, agreement_id: 6, deliverable_type: "Train postgraduate researchers", target_value: 20, actual_value: 14, reporting_period: "2026 H1", notes: "Exchange activities underway", evidence_document_id: null, last_updated_at: "2026-06-30T08:00:00Z" }], values: [{ id: 1, agreement_id: 6, value_type: "Research support", amount: 2500000, currency: "KES", source: "Signed work plan", reporting_period: "2026 H1", approved: true }] }),
    makeAgreement(7, { reference_number: "JKUAT-MOU-2026-0007", title: "Climate Innovation and Capacity Building", partner: partners[3], stage: "initiation", status: "correction_required", status_color: "yellow", next_action: "Researcher to correct and resubmit", workflow_events: [{ id: 70, from_stage: "linkages_review", to_stage: "initiation", action: "return_correction", comment: "Exact item: Project budget. Requested change: Upload the approved institutional contribution plan.", created_at: "2026-08-05T08:00:00Z", actor: users[2] }] })
  ];

  const corrections = [{
    id: 1,
    agreement_id: 7,
    agreement_reference: agreements[6].reference_number,
    agreement_title: agreements[6].title,
    partner_name: agreements[6].partner.name,
    workflow_event_id: 70,
    return_action: "return_correction",
    status: "pending",
    exact_item: "Project budget",
    requested_change: "Upload the approved institutional contribution plan.",
    details: null,
    requested_by: users[2],
    assigned_to: users[0],
    response_text: null,
    responded_by: null,
    responded_at: null,
    resolution_notes: null,
    resolved_by: null,
    resolved_at: null,
    created_at: "2026-08-05T08:00:00Z",
    updated_at: "2026-08-05T08:00:00Z"
  }];

  return {
    users,
    partners,
    agreements,
    corrections,
    notifications: [
      { id: 1, user_id: 3, event_type: "agreement.sent_to_legal", category: "action_required", severity: "info", title: "Legal review required", message: "Jane Muthoni sent Digital Agriculture Research Collaboration to Legal. Review the agreement and take the next workflow action.", actor_id: 3, actor_name: "Jane Muthoni", agreement_id: 1, agreement_title: "Digital Agriculture Research Collaboration", action_url: "/agreements/1", requires_action: true, is_read: false, read_at: null, resolved_at: null, dedupe_key: "seed:legal-review:linkages", created_at: "2026-08-05T08:00:00Z" },
      { id: 2, user_id: 1, event_type: "agreement.returned_to_researcher", category: "action_required", severity: "warning", title: "Corrections required", message: "Counsel Angela Wanjiku returned Climate Innovation and Capacity Building. Address the requested corrections and resubmit the agreement.", actor_id: 5, actor_name: "Counsel Angela Wanjiku", agreement_id: 7, agreement_title: "Climate Innovation and Capacity Building", action_url: "/agreements/7", requires_action: true, is_read: false, read_at: null, resolved_at: null, dedupe_key: "seed:correction:researcher", created_at: "2026-08-05T08:01:00Z" },
      { id: 3, user_id: 5, event_type: "agreement.sent_to_legal", category: "action_required", severity: "info", title: "Legal review required", message: "Jane Muthoni sent Digital Agriculture Research Collaboration to Legal. Review the agreement and take the next workflow action.", actor_id: 3, actor_name: "Jane Muthoni", agreement_id: 1, agreement_title: "Digital Agriculture Research Collaboration", action_url: "/agreements/1", requires_action: true, is_read: false, read_at: null, resolved_at: null, dedupe_key: "seed:legal-review:legal", created_at: "2026-08-05T08:02:00Z" },
      { id: 4, user_id: 8, event_type: "agreement.fully_executed", category: "status_update", severity: "success", title: "Agreement fully executed", message: "System fully executed Artificial Intelligence Exchange Programme. View the completed agreement.", actor_id: null, actor_name: "System", agreement_id: 6, agreement_title: "Artificial Intelligence Exchange Programme", action_url: "/agreements/6", requires_action: false, is_read: false, read_at: null, resolved_at: null, dedupe_key: "seed:executed:me", created_at: "2026-08-05T08:03:00Z" }
    ],
    audit: [{ id: 1, action: "create_agreement", object_type: "agreement", object_id: "1", old_value: null, new_value: "JKUAT-CRA-2026-0001", source_ip: "127.0.0.1", created_at: "2026-01-10T08:00:00Z", actor: users[0] }],
    partner_reviews: [],
    clearance_requests: [],
    relationship_exceptions: [],
    templates: [{ id: 1, document_type: "MoU", master_doc_id: "mock-standard-mou-master-doc", file: null, is_active: true, uploaded_by: users[0], timestamp: "2026-01-10T08:00:00Z" }],
    configuration: [],
    reference_data: [
      ...schoolReference(),
      ...["MoU", "CRA", "CA", "Other"].map((code, index) => ({ id: index + 1, category: "agreement_type", code, label: code, value: code, is_active: true, sort_order: index + 1, created_at: "2026-01-10T08:00:00Z", updated_at: "2026-01-10T08:00:00Z" })),
      ...partnerTypeReference(),
      ...[["KE", "Kenya", "Africa|East Africa"], ["DE", "Germany", "Europe|Western Europe"], ["JP", "Japan", "Asia|East Asia"], ["CN", "China", "Asia|East Asia"], ["IN", "India", "Asia|South Asia"], ["UG", "Uganda", "Africa|East Africa"], ["TZ", "Tanzania", "Africa|East Africa"], ["US", "United States", "North America|Northern America"]].map(([code, label, value], index) => ({ id: index + 40, category: "partner_country", code, label, value, is_active: true, sort_order: index + 1, created_at: "2026-01-10T08:00:00Z", updated_at: "2026-01-10T08:00:00Z" }))
    ],
    next: { user: 12, partner: 6, partner_review: 1, clearance_request: 1, clearance_event: 1, relationship_exception: 1, template: 2, agreement: 8, correction: 2, document: 20, workflow: 100, deliverable: 10, value: 10, notification: 10, audit: 10 }
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const state = JSON.parse(raw);
      state.corrections ||= [];
      state.next.correction ||= 1;
      // Templates saved by an earlier version of this mock used other fields.
      state.templates = (state.templates || []).map((item) => item.document_type ? item : { id: item.id, document_type: item.agreement_type || "MoU", master_doc_id: item.master_doc_id || `mock-master-document-${item.id}`, file: null, is_active: item.status === "active", uploaded_by: item.uploaded_by, timestamp: item.created_at });
      state.configuration ||= [];
      state.reference_data ||= [];
      state.reference_data = [...state.reference_data.filter((item) => !["school", "partner_type", "industry_domain"].includes(item.category)), ...schoolReference(), ...partnerTypeReference()];
      state.next.template ||= 1;
      state.next.notification ||= 1;
      state.next.clearance_event ||= 1;
      state.notifications ||= [];
      state.notifications = state.notifications.map((item) => ({
        event_type: item.event_type || "system",
        category: item.category || "status_update",
        severity: item.severity || item.level || "info",
        actor_id: item.actor_id ?? null,
        actor_name: item.actor_name || "System",
        agreement_title: item.agreement_title || (item.agreement_id ? state.agreements?.find((a) => a.id === item.agreement_id)?.title : null),
        action_url: item.action_url || (item.agreement_id ? `/agreements/${item.agreement_id}` : "/notifications"),
        requires_action: Boolean(item.requires_action),
        read_at: item.read_at || (item.is_read ? item.created_at : null),
        resolved_at: item.resolved_at || null,
        dedupe_key: item.dedupe_key || null,
        ...item,
        is_read: Boolean(item.read_at || item.is_read)
      }));
      return state;
    }
  } catch { /* reset below */ }
  const state = initialState();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  return state;
}

function saveState(state) { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
function fail(detail, status = 400) { return json({ detail }, status); }
function token(options) { const value = new Headers(options.headers || {}).get("Authorization") || ""; return value.startsWith("Bearer ") ? value.slice(7) : ""; }
function currentUser(state, options) { const value = token(options); const id = value.startsWith(TOKEN_PREFIX) ? Number(value.slice(TOKEN_PREFIX.length)) : NaN; return state.users.find((item) => item.id === id) || null; }
async function body(options) {
  if (!options.body) return {};
  if (options.body instanceof FormData) { const output = {}; for (const [key, value] of options.body.entries()) output[key] = value; return output; }
  if (typeof options.body === "string") { try { return JSON.parse(options.body); } catch { return {}; } }
  return options.body;
}
function addAudit(state, actor, action, objectType, objectId, oldValue = null, newValue = null) {
  state.audit.unshift({ id: state.next.audit++, action, object_type: objectType, object_id: String(objectId), old_value: oldValue, new_value: newValue, source_ip: "127.0.0.1", created_at: now(), actor: actor || null });
}

const notificationPolicy = {
  "agreement.submitted": { roles: ["linkages_admin"], category: "action_required", severity: "info", requires_action: true, title: "Agreement review required", next: "Review the submission and take the next workflow action." },
  "agreement.sent_to_legal": { roles: ["legal"], category: "action_required", severity: "info", requires_action: true, title: "Legal review required", next: "Review the agreement and take the next workflow action." },
  "agreement.returned_to_linkages": { roles: ["linkages_admin"], category: "action_required", severity: "warning", requires_action: true, title: "Agreement returned by Legal", next: "Review the Legal feedback and update the agreement." },
  "agreement.returned_to_researcher": { owner: true, category: "action_required", severity: "warning", requires_action: true, title: "Corrections required", next: "Address the requested corrections and resubmit the agreement." },
  "agreement.resubmitted": { roles: ["linkages_admin"], category: "action_required", severity: "info", requires_action: true, title: "Agreement resubmitted", next: "Review the updated submission." },
  "agreement.approved": { roles: LINKAGES_OFFICE_ROLES, category: "action_required", severity: "success", requires_action: true, title: "Agreement approved", next: "Begin the signing process." },
  "agreement.signing_started": { owner: true, category: "status_update", severity: "info", requires_action: false, title: "Signing started", next: "Track the signing process." },
  "agreement.fully_executed": { owner: true, roles: ["legal", "me"], category: "status_update", severity: "success", requires_action: false, title: "Agreement fully executed", next: "View the completed agreement." },
  "agreement.renewed": { roles: LINKAGES_OFFICE_ROLES, category: "status_update", severity: "success", requires_action: false, title: "Agreement renewed", next: "View the renewed agreement." },
  "agreement.archived": { roles: ["me"], category: "status_update", severity: "info", requires_action: false, title: "Agreement archived", next: "View the archived agreement." }
};

function emitNotification(state, eventType, agreement, actor, eventId = null) {
  const policy = notificationPolicy[eventType];
  if (!policy) return;
  const recipients = state.users.filter((candidate) => candidate.is_active && ((policy.owner && candidate.id === agreement.owner?.id) || (policy.roles || []).includes(candidate.role)) && candidate.id !== actor?.id);
  const roleSet = new Set([actor?.role].filter(Boolean));
  // Completing a workflow action resolves outstanding task notifications for the acting role.
  state.notifications.filter((item) => item.agreement_id === agreement.id && item.requires_action && !item.resolved_at && (item.user_id === actor?.id || roleSet.has(state.users.find((u) => u.id === item.user_id)?.role))).forEach((item) => { item.resolved_at = now(); item.is_read = true; item.read_at = item.read_at || item.resolved_at; });
  for (const recipient of recipients) {
    const dedupeKey = `${eventType}:${agreement.id}:${recipient.id}:${eventId || agreement.updated_at}`;
    if (state.notifications.some((item) => item.dedupe_key === dedupeKey)) continue;
    state.notifications.unshift({ id: state.next.notification++, user_id: recipient.id, event_type: eventType, category: policy.category, severity: policy.severity, title: policy.title, message: `${actor?.full_name || "System"} ${eventType.split(".")[1].replaceAll("_", " ")} for ${agreement.title}. ${policy.next}`, actor_id: actor?.id || null, actor_name: actor?.full_name || "System", agreement_id: agreement.id, agreement_title: agreement.title, action_url: `/agreements/${agreement.id}`, requires_action: policy.requires_action, is_read: false, read_at: null, resolved_at: null, dedupe_key: dedupeKey, created_at: now() });
  }
}
function scoped(state, actor) {
  if (LINKAGES_OFFICE_ROLES.includes(actor.role)) return state.agreements;
  if (actor.role === "researcher") return state.agreements.filter((item) => item.owner.id === actor.id || item.initiator?.id === actor.id);
  if (actor.role === "legal") return state.agreements.filter((item) => item.stage === "legal_review" || item.workflow_events.some((event) => event.action === "approve_legal"));
  if (actor.role === "me") return state.agreements.filter((item) => ["active", "renewal_closure"].includes(item.stage));
  return [];
}
const canEditCommittee = (item, actor) => actor.role === "researcher" && item.owner?.id === actor.id && ["fully_executed", "expired"].includes(item.status);
const withCommittee = (item, actor) => ({ ...item, committee_members: item.committee_members || [], can_edit_committee: canEditCommittee(item, actor) });
function listShape(item) {
  const { purpose, expected_outcomes, strategic_alignment, confidentiality, internal_researcher, partner_liaison, signing_date, date_sent_vc, date_sent_partner, documents, workflow_events, deliverables, values, ...list } = item;
  return list;
}

const transitionMap = {
  submit: ["department_approval", "pending_department", "yellow", "Department/faculty approval required"],
  approve_department: ["linkages_review", "pending_linkages", "yellow", "Linkages completeness and strategic-fit review"],
  return_correction: ["initiation", "correction_required", "yellow", "Researcher to correct and resubmit"],
  approve_linkages: ["linkages_review", "linkages_approved", "green", "Route the approved request to Legal Office"],
  send_legal: ["legal_review", "in_legal_review", "green", "Legal Office review in progress"],
  approve_legal: ["dvc_approval", "legal_approved", "green", "DVC RPE endorsement required"],
  approve_dvc: ["vc_submission", "dvc_approved", "green", "Linkages to submit the endorsed package to VC Office"],
  start_signing: ["awaiting_signatures", "awaiting_signatures", "yellow", "Download the approved copy, coordinate signatures, then upload the signed agreement"],
  return_dvc: ["legal_review", "dvc_returned", "yellow", "Address DVC RPE remarks and resubmit for endorsement"],
  submit_vc: ["validation_signing", "awaiting_vc_signature", "yellow", "VC Office to record signature milestone"],
  record_vc_signature: ["validation_signing", "awaiting_partner_signature", "yellow", "Await partner signature and complete execution"],
  mark_signed: ["validation_signing", "fully_signed", "green", "Complete activation information"],
  activate: ["active", "active", "green", "Update six-month M&E reports, deliverables and evidence"],
  renew: ["renewal_closure", "renewal_review", "orange", "Complete renewal decision"],
  close: ["renewal_closure", "closed", "green", "Archive completed agreement"],
  archive: ["archived", "archived", "green", "Read-only institutional record"],
  reject: ["renewal_closure", "rejected", "red", "No further action"]
};
const allowedRoles = {
  submit: ["researcher", ...LINKAGES_OFFICE_ROLES], approve_department: LINKAGES_OFFICE_ROLES, return_correction: [...LINKAGES_OFFICE_ROLES, "legal"], approve_linkages: ["linkages_admin"], send_legal: ["director_linkages"], approve_legal: ["legal"], approve_dvc: ["legal"], start_signing: LINKAGES_OFFICE_ROLES, submit_vc: LINKAGES_OFFICE_ROLES, record_vc_signature: LINKAGES_OFFICE_ROLES, mark_signed: LINKAGES_OFFICE_ROLES, activate: LINKAGES_OFFICE_ROLES, renew: LINKAGES_OFFICE_ROLES, close: LINKAGES_OFFICE_ROLES, archive: LINKAGES_OFFICE_ROLES, reject: [...LINKAGES_OFFICE_ROLES, "legal"]
};
const allowedStages = {
  submit: ["initiation"], approve_department: ["department_approval"], return_correction: ["department_approval", "linkages_review", "legal_review"], approve_linkages: ["linkages_review"], send_legal: ["linkages_review"], approve_legal: ["legal_review"], approve_dvc: ["dvc_approval"], start_signing: ["approved_for_signing"], submit_vc: ["vc_submission"], record_vc_signature: ["validation_signing"], mark_signed: ["validation_signing"], activate: ["validation_signing"], renew: ["active"], close: ["active", "renewal_closure"], archive: ["renewal_closure"], reject: ["department_approval", "linkages_review", "legal_review", "dvc_approval", "vc_submission", "validation_signing"]
};

function dashboardWorkspace(state, actor) {
  const records = scoped(state, actor);
  const queue = records.filter((item) => {
    const roleStage = { researcher: ["initiation", "active"], linkages_admin: ["linkages_review", "vc_submission", "validation_signing", "renewal_closure"], director_linkages: ["linkages_review"], legal: ["legal_review", "dvc_approval"], me: ["active"] };
    return (roleStage[actor.role] || []).includes(item.stage);
  });
  return {
    role: actor.role,
    role_label: actor.role.replaceAll("_", " "),
    eyebrow: "Role workspace",
    title: "Accord360 institutional workspace",
    description: "Contract-shaped demonstration workspace.",
    permission_summary: "The real backend enforces authentication, role checks and agreement scope.",
    capabilities: ["View authorized records", "Use documented API actions"],
    guidance: ["Open records requiring your role.", "Use only actions allowed by the current stage."],
    queue_title: "Required actions",
    queue_description: "Records are scoped to the signed-in role.",
    primary_action: ["researcher", ...LINKAGES_OFFICE_ROLES].includes(actor.role) ? { label: "New collaboration request", path: "/agreements/new" } : null,
    show_portfolio_analytics: [...LINKAGES_OFFICE_ROLES, "me"].includes(actor.role),
    metrics: [
      { label: "Authorized records", value: records.length, note: "Backend-scoped", icon: "agreements", tone: "green" },
      { label: "Required actions", value: queue.length, note: "Current queue", icon: "pending", tone: "blue" },
      { label: "Active", value: records.filter((item) => item.stage === "active").length, note: "Implementation", icon: "complete", tone: "green" },
      { label: "At risk", value: records.filter((item) => ["orange", "red"].includes(item.status_color)).length, note: "Attention", icon: "risk", tone: "orange" }
    ],
    queue: queue.slice(0, 12).map((item) => ({ id: item.id, reference_number: item.reference_number, title: item.title, partner: item.partner.name, stage: item.stage, status: item.status, status_color: item.status_color, next_action: item.next_action })),
    relationship_guidance_queue: (actor.role === "linkages_admin" || actor.role === "director_linkages" ? state.relationship_exceptions.filter((item) => item.status === (actor.role === "director_linkages" ? "director_review" : "requested")) : []).map((item) => ({ id: item.id, partner: item.partner.name, title: item.title, department: item.department, requester: item.requester.full_name, status: item.status, updated_at: item.updated_at, waiting_days: Math.max(0, Math.floor((Date.now() - new Date(item.updated_at).getTime()) / 86400000)) }))
  };
}
function dashboardStats(state, actor) {
  const records = scoped(state, actor);
  const count = (key) => [...records.reduce((map, item) => map.set(item[key], (map.get(item[key]) || 0) + 1), new Map())].map(([name, value]) => ({ name, value }));
  const values = new Map();
  records.flatMap((item) => item.values).filter((item) => item.approved).forEach((item) => values.set(item.currency, (values.get(item.currency) || 0) + Number(item.amount)));
  const categoryFor = (item) => item.partner.partner_type || "Unclassified";
  const instruments = [...new Set(records.map((item) => item.agreement_type || "Unspecified"))].sort();
  const categories = [...new Set(records.map(categoryFor))].sort();
  const matrix = categories.map((category) => {
    const row = { category, total: 0 };
    instruments.forEach((instrument) => {
      row[instrument] = records.filter((item) => categoryFor(item) === category && (item.agreement_type || "Unspecified") === instrument).length;
      row.total += row[instrument];
    });
    return row;
  });
  const active = records.filter((item) => item.stage === "active");
  const today = new Date(); const within = (days) => new Date(today.getTime() + days * 86400000);
  const isExpiring = (item, days) => item.expiry_date && new Date(item.expiry_date) >= today && new Date(item.expiry_date) <= within(days);
  const bottlenecks = [
    ["linkages_review", "With Linkages Admin"], ["legal_review", "With Legal"], ["validation_signing", "Awaiting signatures"]
  ].map(([stage, label]) => { const rows = records.filter((item) => item.stage === stage); return rows.length ? { status: rows[0].status, label, count: rows.length, delayed_count: rows.filter((item) => (today - new Date(item.updated_at)) / 86400000 >= 7).length, oldest_days: Math.max(...rows.map((item) => Math.max(0, Math.floor((today - new Date(item.updated_at)) / 86400000)))) } : null; }).filter(Boolean);
  const grouped = new Map(); active.forEach((item) => grouped.set(item.partner.id, [...(grouped.get(item.partner.id) || []), item]));
  const strategic_partners = [...grouped.values()].filter((rows) => rows.length >= 2).map((rows) => ({ partner_id: rows[0].partner.id, name: rows[0].partner.name, partner_type: rows[0].partner.partner_type, country: rows[0].partner.country, region: rows[0].partner.region || "Not classified", active_count: rows.length, instruments: [...new Set(rows.map((item) => item.agreement_type || "Unspecified"))] }));
  const portfolio = { instruments, matrix, by_partner_category: categories.map((name) => ({ name, value: records.filter((item) => categoryFor(item) === name).length })), by_agreement_instrument: instruments.map((name) => ({ name, value: records.filter((item) => (item.agreement_type || "Unspecified") === name).length })), lifecycle: { total: records.length, active: active.length, pipeline: records.filter((item) => !["active", "renewal_closure", "archived"].includes(item.stage)).length, renewal_watch: active.filter((item) => isExpiring(item, 180)).length, expiring_30: active.filter((item) => isExpiring(item, 30)).length, expiring_31_90: active.filter((item) => item.expiry_date && new Date(item.expiry_date) > within(30) && new Date(item.expiry_date) <= within(90)).length, expiring_91_180: active.filter((item) => item.expiry_date && new Date(item.expiry_date) > within(90) && new Date(item.expiry_date) <= within(180)).length, expired: records.filter((item) => item.stage === "renewal_closure").length, unclassified_partners: records.filter((item) => !item.partner.country_code || !item.partner.partner_type).length }, bottlenecks, strategic_partners };
  return { kpis: { active_partnerships: records.filter((item) => item.stage === "active").length, pipeline_volume: records.filter((item) => !["active", "renewal_closure", "archived"].includes(item.stage)).length, at_risk: records.filter((item) => ["orange", "red"].includes(item.status_color)).length, value_by_currency: [...values].map(([currency, amount]) => ({ currency, amount })) }, by_stage: count("stage"), by_type: count("agreement_type"), by_risk: count("status_color"), monthly_created: [{ month: "2026-03", count: 0 }, { month: "2026-04", count: 1 }, { month: "2026-05", count: 1 }, { month: "2026-06", count: 1 }, { month: "2026-07", count: 2 }, { month: "2026-08", count: Math.max(0, records.length - 5) }], recent_agreements: records.slice(0, 6).map((item) => ({ id: item.id, reference_number: item.reference_number, title: item.title, partner: item.partner.name, stage: item.stage, status: item.status, status_color: item.status_color, next_action: item.next_action, updated_at: item.updated_at })), portfolio };
}

const mockScorecardWeights = { deliverable_achievement: 50, evidence_completeness: 20, compliance_timeliness: 20, financial_value: 10 };
function mockScorecard(state, agreement, actor) {
  if (!agreement.deliverables.length) return { id: agreement.id, definition_id: 1, overall: 0, category: "No baseline", components: [], source_updated_at: agreement.updated_at, calculated_by: actor, created_at: now() };
  const completion = agreement.deliverables.reduce((total, item) => total + (item.target_value > 0 ? Math.min(100, item.actual_value / item.target_value * 100) : item.actual_value > 0 ? 100 : 0), 0) / agreement.deliverables.length;
  const evidence = agreement.deliverables.filter((item) => item.evidence_document_id).length / agreement.deliverables.length * 100;
  const timeliness = { green: 90, yellow: 70, orange: 45 }[agreement.status_color] || 25;
  const value = agreement.values.some((item) => Number(item.amount) > 0) ? 80 : 40;
  const scores = { deliverable_achievement: Math.round(completion), evidence_completeness: Math.round(evidence), compliance_timeliness: timeliness, financial_value: value };
  const labels = { deliverable_achievement: "Deliverable achievement", evidence_completeness: "Evidence completeness", compliance_timeliness: "Compliance and timeliness", financial_value: "Financial/resource value" };
  const components = Object.keys(mockScorecardWeights).map((key) => ({ name: labels[key], weight: mockScorecardWeights[key], score: scores[key] }));
  const overall = Math.round(components.reduce((total, item) => total + item.score * item.weight / 100, 0));
  return { id: agreement.id, definition_id: 1, overall, category: overall >= 80 ? "Strong partnership" : overall >= 60 ? "Stable partnership" : overall >= 40 ? "At-risk partnership" : "Critical attention", components, source_updated_at: agreement.updated_at, calculated_by: actor, created_at: now() };
}

export async function mockRequest(path, options = {}) {
  const state = loadState();
  state.partner_reviews ||= [];
  state.next.partner_review ||= 1;
  const method = String(options.method || "GET").toUpperCase();
  const url = new URL(path, "http://mock.local");
  const pathname = url.pathname.replace(/\/$/, "") || "/";
  const payload = await body(options);

  if (pathname === "/auth/login" && method === "POST") {
    const actor = state.users.find((item) => item.email.toLowerCase() === String(payload.email || "").toLowerCase());
    if (!actor || credentials[actor.email] !== payload.password || !actor.is_active) return fail("Invalid email or password", 401);
    return json({ access_token: `${TOKEN_PREFIX}${actor.id}`, token_type: "bearer", user: actor });
  }

  const actor = currentUser(state, options);
  if (!actor) return fail("Not authenticated", 401);

  if (pathname === "/auth/me" && method === "GET") return json(actor);
  if (pathname === "/dashboard/workspace" && method === "GET") return json(dashboardWorkspace(state, actor));
  if (pathname === "/dashboard/stats" && method === "GET") return json(dashboardStats(state, actor));

  if (pathname === "/scorecards" && method === "GET") {
    return json(scoped(state, actor).filter((item) => item.stage === "active").map((item) => ({ agreement_id: item.id, reference_number: item.reference_number, title: item.title, partner_name: item.partner.name, agreement_type: item.agreement_type, snapshot: mockScorecard(state, item, actor) })));
  }
  const scorecardRecalculateMatch = pathname.match(/^\/scorecards\/(\d+)\/recalculate$/);
  if (scorecardRecalculateMatch && method === "POST") {
    if (!["me", ...LINKAGES_OFFICE_ROLES].includes(actor.role)) return fail("Not enough permissions", 403);
    const item = scoped(state, actor).find((entry) => entry.id === Number(scorecardRecalculateMatch[1]));
    if (!item) return fail("Agreement not found", 404);
    const snapshot = mockScorecard(state, item, actor);
    addAudit(state, actor, "recalculate_scorecard", "scorecard", item.id, null, `overall=${snapshot.overall}`);
    saveState(state);
    return json({ agreement_id: item.id, reference_number: item.reference_number, title: item.title, partner_name: item.partner.name, agreement_type: item.agreement_type, snapshot });
  }
  const scorecardHistoryMatch = pathname.match(/^\/scorecards\/(\d+)\/history$/);
  if (scorecardHistoryMatch && method === "GET") {
    const item = scoped(state, actor).find((entry) => entry.id === Number(scorecardHistoryMatch[1]));
    return item ? json([mockScorecard(state, item, actor)]) : fail("Agreement not found", 404);
  }
  if (pathname === "/scorecards/definitions" && method === "GET") return json([{ id: 1, name: "Institutional collaboration scorecard", version: "1.0", weights: mockScorecardWeights, is_active: true, created_by: null, created_at: "2026-01-10T08:00:00Z", updated_at: "2026-01-10T08:00:00Z" }]);

  if (pathname === "/templates" && method === "GET") {
    const type = url.searchParams.get("document_type");
    return json(state.templates.filter((item) => !type || item.document_type === type));
  }
  if (pathname === "/templates" && method === "POST") {
    if (actor.role !== "linkages_admin") return fail("Not enough permissions", 403);
    if (!payload.document_type || !payload.master_doc_id) return fail("An agreement title and a Google Doc are required", 422);
    const created = { id: state.next.template++, document_type: payload.document_type, master_doc_id: payload.master_doc_id, file: null, is_active: false, uploaded_by: actor, timestamp: now() };
    state.templates.push(created); saveState(state); return json(created, 201);
  }
  const templateMatch = pathname.match(/^\/templates\/(\d+)\/(activate|deactivate)$/);
  if (templateMatch && method === "POST") {
    if (actor.role !== "linkages_admin") return fail("Not enough permissions", 403);
    const item = state.templates.find((entry) => entry.id === Number(templateMatch[1])); if (!item) return fail("Template not found", 404);
    if (templateMatch[2] === "activate") state.templates.forEach((entry) => { if (entry.document_type === item.document_type) entry.is_active = false; });
    item.is_active = templateMatch[2] === "activate"; saveState(state); return json(item);
  }
  if (pathname === "/configuration" && method === "GET") return LINKAGES_OFFICE_ROLES.includes(actor.role) ? json(state.configuration) : fail("Not enough permissions", 403);
  const configurationMatch = pathname.match(/^\/configuration\/([^/]+)$/);
  if (configurationMatch && method === "PATCH") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = state.configuration.find((entry) => entry.key === decodeURIComponent(configurationMatch[1])); if (!item) return fail("Configuration key not found", 404);
    Object.assign(item, payload, { updated_at: now(), updated_by: actor }); saveState(state); return json(item);
  }
  if (pathname === "/reference-data" && method === "GET") {
    const category = url.searchParams.get("category"); return json(state.reference_data.filter((item) => item.is_active && (!category || item.category === category)));
  }

  if (pathname === "/corrections" && method === "GET") {
    const visible = new Set(scoped(state, actor).map((item) => item.id));
    return json(state.corrections.filter((item) => visible.has(item.agreement_id)));
  }
  const correctionMatch = pathname.match(/^\/corrections\/(\d+)$/);
  if (correctionMatch && method === "GET") {
    const item = state.corrections.find((entry) => entry.id === Number(correctionMatch[1]));
    return item ? json(item) : fail("Correction not found", 404);
  }
  const correctionRespondMatch = pathname.match(/^\/corrections\/(\d+)\/respond$/);
  if (correctionRespondMatch && method === "POST") {
    const correction = state.corrections.find((entry) => entry.id === Number(correctionRespondMatch[1]));
    if (!correction) return fail("Correction not found", 404);
    const allowed = correction.return_action === "return_correction" ? ["researcher", ...LINKAGES_OFFICE_ROLES] : ["legal"];
    if (!allowed.includes(actor.role)) return fail("Not enough permissions", 403);
    if (correction.status !== "pending") return fail("This correction is no longer awaiting a response", 409);
    const agreement = state.agreements.find((entry) => entry.id === correction.agreement_id);
    if (agreement) Object.assign(agreement, correction.return_action === "return_correction" ? { stage: "department_approval", status: "pending_department", next_action: "Department/faculty approval required" } : { stage: "dvc_approval", status: "legal_approved", next_action: "DVC RPE endorsement required" });
    Object.assign(correction, { status: "responded", response_text: payload.response_text, responded_by: actor, responded_at: now(), updated_at: now() });
    saveState(state); return json(correction);
  }
  const correctionResolveMatch = pathname.match(/^\/corrections\/(\d+)\/resolve$/);
  if (correctionResolveMatch && method === "POST") {
    const correction = state.corrections.find((entry) => entry.id === Number(correctionResolveMatch[1]));
    if (!correction) return fail("Correction not found", 404);
    if (correction.status !== "responded") return fail("A correction can only be resolved after a response", 409);
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role) && actor.role !== correction.requested_by.role && !(LINKAGES_OFFICE_ROLES.includes(actor.role) && LINKAGES_OFFICE_ROLES.includes(correction.requested_by.role))) return fail("Not enough permissions", 403);
    Object.assign(correction, { status: "resolved", resolution_notes: payload.resolution_notes, resolved_by: actor, resolved_at: now(), updated_at: now() });
    saveState(state); return json(correction);
  }

  if (pathname === "/users" && method === "GET") return LINKAGES_OFFICE_ROLES.includes(actor.role) ? json(state.users) : fail("Not enough permissions", 403);
  if (pathname === "/users/researchers" && method === "GET") return LINKAGES_OFFICE_ROLES.includes(actor.role) ? json(state.users.filter((item) => item.role === "researcher" && item.is_active)) : fail("Not enough permissions", 403);
  if (pathname === "/users" && method === "POST") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    if (state.users.some((item) => item.email.toLowerCase() === String(payload.email).toLowerCase())) return fail("Email already exists", 409);
    const created = { id: state.next.user++, full_name: payload.full_name, email: String(payload.email).toLowerCase(), role: payload.role || "researcher", department: payload.department || null, is_active: true, created_at: now() };
    state.users.push(created); credentials[created.email] = payload.password; addAudit(state, actor, "create_user", "user", created.id, null, `role=${created.role}`); saveState(state); return json(created, 201);
  }
  const userMatch = pathname.match(/^\/users\/(\d+)$/);
  if (userMatch && method === "PATCH") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = state.users.find((entry) => entry.id === Number(userMatch[1])); if (!item) return fail("User not found", 404);
    Object.assign(item, payload); addAudit(state, actor, "update_user", "user", item.id, null, JSON.stringify(payload)); saveState(state); return json(item);
  }

  if (pathname === "/partners" && method === "GET") {
    const visible = scoped(state, actor);
    return json(state.partners.map((partner) => {
      const agreements = visible.filter((item) => item.partner.id === partner.id);
      const pendingClearances = state.clearance_requests.filter((item) => item.matched_partner?.id === partner.id && ["requested", "needs_information", "director_review"].includes(item.status) && (actor.role !== "researcher" || item.requester.id === actor.id));
      const instruments = [...agreements.reduce((counts, item) => counts.set(item.agreement_type || "Unspecified", (counts.get(item.agreement_type || "Unspecified") || 0) + 1), new Map())];
      return { ...partner, classification_complete: Boolean(partner.country_code && partner.region && partner.partner_type && partner.partner_type !== "Unclassified"), total_agreements: agreements.length, active_agreements: agreements.filter((item) => item.stage === "active").length, pipeline_agreements: agreements.filter((item) => !["active", "renewal_closure", "archived"].includes(item.stage)).length, pending_clearance_requests: pendingClearances.length, agreement_instruments: instruments.map(([name, count]) => `${count} ${name}`) };
    }));
  }
  if (pathname === "/partners" && method === "POST") {
    if (!["researcher", ...LINKAGES_OFFICE_ROLES].includes(actor.role)) return fail("Not enough permissions", 403);
    if (state.partners.some((item) => item.name === payload.name)) return fail("Partner already exists", 409);
    if (isIndustry(payload.partner_type) && !payload.industry_domain?.trim()) return fail("Say which industry the partner is in, for example ICT or Construction", 409);
    const country = state.reference_data.find((item) => item.category === "partner_country" && item.code === payload.country_code);
    const [region, sub_region] = String(country?.value || "|").split("|");
    const created = { id: state.next.partner++, name: payload.name, sector: payload.sector, partner_type: payload.partner_type || "Unclassified", industry_domain: isIndustry(payload.partner_type) ? payload.industry_domain.trim() : null, country: country?.label || payload.country || "Not classified", country_code: country?.code || null, region: region || null, sub_region: sub_region || null, classification_complete: Boolean(country && payload.partner_type && payload.partner_type !== "Unclassified"), contact_name: payload.contact_name || null, contact_email: payload.contact_email || null, legal_counterpart: payload.legal_counterpart || null, liaison: payload.liaison || null, status: payload.status || "active", created_at: now() };
    state.partners.push(created); addAudit(state, actor, "create_partner", "partner", created.id, null, created.name); saveState(state); return json(created, 201);
  }
  if (pathname === "/partners/clearance-requests" && method === "GET") {
    const rows = actor.role === "researcher" ? state.clearance_requests.filter((item) => item.requester.id === actor.id) : state.clearance_requests;
    return json(rows);
  }
  if (pathname === "/partners/clearance-requests" && method === "POST") {
    if (actor.role !== "researcher") return fail("Not enough permissions", 403);
    const matched_partner = state.partners.find((item) => item.id === Number(payload.matched_partner_id)) || null;
    if (!matched_partner && isIndustry(payload.proposed_type) && !payload.proposed_industry_domain?.trim()) return fail("Say which industry the partner is in, for example ICT or Construction", 409);
    const created = { id: state.next.clearance_request++, matched_partner, requester: actor, proposed_name: payload.proposed_name, proposed_country: payload.proposed_country || null, proposed_type: payload.proposed_type || null, proposed_industry_domain: isIndustry(payload.proposed_type) ? payload.proposed_industry_domain || null : null, proposed_website: payload.proposed_website || null, contact_name: payload.contact_name || null, contact_role: payload.contact_role || null, contact_email: payload.contact_email || null, aliases: payload.aliases || null, identity_evidence: payload.identity_evidence || null, title: payload.title, purpose: payload.purpose, proposed_instrument: payload.proposed_instrument || null, status: "requested", admin_comment: null, director_comment: null, reviewed_by: null, created_agreement_id: null, events: [{ id: state.next.clearance_event++, action: "submit", from_status: null, to_status: "requested", comment: null, actor, created_at: now() }], created_at: now(), updated_at: now() };
    state.clearance_requests.unshift(created); saveState(state); return json(created, 201);
  }
  const clearanceResubmitMatch = pathname.match(/^\/partners\/clearance-requests\/(\d+)$/);
  if (clearanceResubmitMatch && method === "PUT") {
    const item = state.clearance_requests.find((entry) => entry.id === Number(clearanceResubmitMatch[1])); if (!item) return fail("Clearance request not found", 404);
    if (actor.role !== "researcher" || item.requester.id !== actor.id || item.status !== "needs_information") return fail("Only the requesting Researcher can update a clearance returned for information", 409);
    const { response_note, matched_partner_id, ...values } = payload;
    const sent_partner = state.partners.find((entry) => entry.id === Number(matched_partner_id)) || null;
    // A reply keeps the match Linkages made unless it names another partner.
    const keepMatch = item.matched_partner && (!sent_partner || sent_partner.id === item.matched_partner.id);
    const from = item.status; Object.assign(item, { ...values, matched_partner: keepMatch ? item.matched_partner : sent_partner, proposed_name: keepMatch ? item.proposed_name : sent_partner?.name || payload.proposed_name, status: "requested", reviewed_by: null, updated_at: now() });
    item.events ||= []; item.events.unshift({ id: state.next.clearance_event++, action: "resubmit", from_status: from, to_status: "requested", comment: response_note || "Researcher updated the proposal in response to Linkages feedback.", actor, created_at: now() }); saveState(state); return json(item);
  }
  const clearanceWithdrawMatch = pathname.match(/^\/partners\/clearance-requests\/(\d+)\/withdraw$/);
  if (clearanceWithdrawMatch && method === "POST") {
    const item = state.clearance_requests.find((entry) => entry.id === Number(clearanceWithdrawMatch[1])); if (!item) return fail("Clearance request not found", 404);
    if (actor.role !== "researcher") return fail("Not enough permissions", 403);
    if (item.requester.id !== actor.id || !["requested", "needs_information", "director_review", "approved"].includes(item.status)) return fail("This request cannot be withdrawn", 409);
    const from = item.status; item.status = "withdrawn";
    item.events ||= []; item.events.unshift({ id: state.next.clearance_event++, action: "withdraw", from_status: from, to_status: "withdrawn", comment: payload.comment || null, actor, created_at: now() });
    saveState(state); return json(item);
  }
  const clearanceActionMatch = pathname.match(/^\/partners\/clearance-requests\/(\d+)\/action$/);
  if (clearanceActionMatch && method === "POST") {
    const item = state.clearance_requests.find((entry) => entry.id === Number(clearanceActionMatch[1])); if (!item) return fail("Clearance request not found", 404);
    const partner = state.partners.find((entry) => entry.id === Number(payload.matched_partner_id));
    const clearancePartner = partner || item.matched_partner;
    if (payload.action === "approve" && clearancePartner && !String(payload.comment || "").trim()) {
      const work = existingWorkFor(state, clearancePartner, clearancePartner.name, actor);
      if (work.relationships.length || work.open_clearances.some((entry) => entry.id !== item.id)) return fail("Someone at JKUAT already works, or has asked to work, with this partner. Say briefly why this work is different before approving", 409);
    }
    if (payload.action === "decline" && actor.role === "linkages_admin" && !String(payload.comment || "").trim()) return fail("Tell the Researcher why this request is being stopped, and whom to contact", 409);
    if (payload.action === "return_for_information" && actor.role === "linkages_admin" && item.status === "requested") Object.assign(item, { status: "needs_information", matched_partner: clearancePartner, admin_comment: payload.comment || null, reviewed_by: actor });
    else if (payload.action === "approve" && actor.role === "linkages_admin" && item.status === "requested" && (partner || item.matched_partner)) Object.assign(item, { status: "approved", matched_partner: partner || item.matched_partner, admin_comment: payload.comment || null, reviewed_by: actor });
    else if (payload.action === "submit_to_director" && actor.role === "linkages_admin" && item.status === "requested") Object.assign(item, { status: "director_review", matched_partner: partner || item.matched_partner, admin_comment: payload.comment || null, reviewed_by: actor });
    else if (payload.action === "approve_separate" && actor.role === "director_linkages" && item.status === "director_review") Object.assign(item, { status: "approved", director_comment: payload.comment || null, reviewed_by: actor });
    else if (payload.action === "decline" && actor.role === "linkages_admin" && item.status === "requested") Object.assign(item, { status: "declined", admin_comment: payload.comment, reviewed_by: actor });
    else if (payload.action === "decline" && actor.role === "director_linkages" && item.status === "director_review") Object.assign(item, { status: "declined", director_comment: payload.comment || null, reviewed_by: actor });
    else return fail("This action is not allowed for this clearance", 409);
    item.events ||= []; item.events.unshift({ id: state.next.clearance_event++, action: payload.action, from_status: actor.role === "linkages_admin" ? "requested" : "director_review", to_status: item.status, comment: payload.comment || null, actor, created_at: now() });
    item.updated_at = now(); saveState(state); return json(item);
  }
  if (pathname === "/partners/relationship-check" && method === "GET") {
    const name = url.searchParams.get("name") || "";
    return json(existingWorkFor(state, state.partners.find((item) => nameKey(item.name) === nameKey(name)) || null, name, actor));
  }
  const relationshipCheckMatch = pathname.match(/^\/partners\/(\d+)\/relationship-check$/);
  if (relationshipCheckMatch && method === "GET") {
    const partner = state.partners.find((item) => item.id === Number(relationshipCheckMatch[1])); if (!partner) return fail("Partner not found", 404);
    return json(existingWorkFor(state, partner, partner.name, actor));
  }
  if (pathname === "/partners/relationship-exceptions" && method === "GET") {
    const rows = actor.role === "researcher" ? state.relationship_exceptions.filter((item) => item.requester.id === actor.id) : state.relationship_exceptions;
    return json(rows);
  }
  if (pathname === "/partners/relationship-exceptions" && method === "POST") {
    if (actor.role !== "researcher") return fail("Not enough permissions", 403);
    const partner = state.partners.find((item) => item.id === Number(payload.partner_id)); if (!partner) return fail("Partner not found", 404);
    const created = { id: state.next.relationship_exception++, partner, requester: actor, title: payload.title, agreement_instrument: payload.agreement_instrument, department: payload.department, reason: payload.reason, status: "requested", admin_comment: null, director_comment: null, reviewed_by: null, created_agreement_id: null, created_at: now(), updated_at: now() };
    state.relationship_exceptions.unshift(created); saveState(state); return json(created, 201);
  }
  const relationshipActionMatch = pathname.match(/^\/partners\/relationship-exceptions\/(\d+)\/action$/);
  if (relationshipActionMatch && method === "POST") {
    const item = state.relationship_exceptions.find((entry) => entry.id === Number(relationshipActionMatch[1])); if (!item) return fail("Relationship exception not found", 404);
    const note = String(payload.comment || "").trim();
    if (payload.action === "resubmit" && actor.role === "researcher" && item.requester.id === actor.id && item.status === "returned_to_researcher") Object.assign(item, { status: "requested", reason: note, admin_comment: null, reviewed_by: null });
    else if (payload.action === "return_to_researcher" && actor.role === "linkages_admin" && item.status === "requested") Object.assign(item, { status: "returned_to_researcher", admin_comment: note, reviewed_by: actor });
    else if (payload.action === "submit_to_director" && actor.role === "linkages_admin" && item.status === "requested") Object.assign(item, { status: "director_review", admin_comment: note, reviewed_by: actor });
    else if (payload.action === "approve" && actor.role === "director_linkages" && item.status === "director_review") Object.assign(item, { status: "approved", director_comment: note, reviewed_by: actor });
    else if (payload.action === "decline" && actor.role === "director_linkages" && item.status === "director_review") Object.assign(item, { status: "declined", director_comment: note, reviewed_by: actor });
    else return fail("This action is not allowed for the current exception status or your role", 409);
    item.updated_at = now(); saveState(state); return json(item);
  }
  const partnerMatch = pathname.match(/^\/partners\/(\d+)$/);
  if (partnerMatch && method === "PUT") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = state.partners.find((entry) => entry.id === Number(partnerMatch[1])); if (!item) return fail("Partner not found", 404);
    Object.assign(item, payload); addAudit(state, actor, "update_partner", "partner", item.id, null, item.name); saveState(state); return json(item);
  }
  const partnerReviewsMatch = pathname.match(/^\/partners\/(\d+)\/reviews$/);
  if (partnerReviewsMatch && method === "GET") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = state.partners.find((entry) => entry.id === Number(partnerReviewsMatch[1]));
    if (!item) return fail("Partner not found", 404);
    return json(state.partner_reviews.filter((entry) => entry.partner_id === item.id));
  }
  const partnerReviewMatch = pathname.match(/^\/partners\/(\d+)\/review$/);
  if (partnerReviewMatch && method === "POST") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = state.partners.find((entry) => entry.id === Number(partnerReviewMatch[1]));
    if (!item) return fail("Partner not found", 404);
    if (item.status === payload.status) return fail("The partner already has this status", 409);
    if (!String(payload.reason || "").trim()) return fail("A review reason is required", 422);
    const review = { id: state.next.partner_review++, partner_id: item.id, reviewer: actor, old_status: item.status, new_status: payload.status, reason: payload.reason.trim(), created_at: now() };
    item.status = payload.status;
    state.partner_reviews.unshift(review);
    addAudit(state, actor, "review_partner", "partner", item.id, review.old_status, `${review.new_status}: ${review.reason}`);
    saveState(state);
    return json(review, 201);
  }

  if (pathname === "/agreements" && method === "GET") {
    let records = scoped(state, actor);
    const search = url.searchParams.get("search")?.toLowerCase();
    if (search) records = records.filter((item) => [item.title, item.reference_number, item.partner.name].some((value) => value.toLowerCase().includes(search)));
    for (const key of ["stage", "status", "agreement_type", "department"]) { const value = url.searchParams.get(key); if (value) { const values = value.split(","); records = records.filter((item) => values.includes(item[key])); } }
    const partnerType = url.searchParams.get("partner_type"); if (partnerType) records = records.filter((item) => item.partner.partner_type === partnerType);
    const countryCode = url.searchParams.get("country_code"); if (countryCode) records = records.filter((item) => item.partner.country_code === countryCode);
    const region = url.searchParams.get("region"); if (region) records = records.filter((item) => item.partner.region === region);
    const partnerId = url.searchParams.get("partner_id"); if (partnerId) records = records.filter((item) => item.partner.id === Number(partnerId));
    const expiryFrom = url.searchParams.get("expiry_from"); if (expiryFrom) records = records.filter((item) => item.expiry_date && item.expiry_date >= expiryFrom);
    const expiryTo = url.searchParams.get("expiry_to"); if (expiryTo) records = records.filter((item) => item.expiry_date && item.expiry_date <= expiryTo);
    return json(records.map(listShape));
  }
  if (pathname === "/agreements" && method === "POST") {
    if (!["researcher", ...LINKAGES_OFFICE_ROLES].includes(actor.role)) return fail("Only Researchers and Linkages officers can create collaboration requests", 403);
    const partner = state.partners.find((item) => item.id === Number(payload.partner_id)); if (!partner) return fail("Partner not found", 404);
    let owner = actor;
    if (LINKAGES_OFFICE_ROLES.includes(actor.role)) { owner = state.users.find((item) => item.id === Number(payload.researcher_user_id) && item.role === "researcher" && item.is_active); if (!owner) return fail("The assigned Researcher must be an active JKUAT Researcher account", 400); }
    const id = state.next.agreement++;
    const created = { id, reference_number: `JKUAT-${String(payload.agreement_type).replace(/[^a-z0-9]/gi, "").toUpperCase()}-2026-${String(id).padStart(4, "0")}`, title: payload.title, agreement_type: payload.agreement_type, purpose: payload.purpose, expected_outcomes: payload.expected_outcomes || null, strategic_alignment: payload.strategic_alignment || null, department: payload.department, stage: "initiation", status: "draft", status_color: "green", next_action: "Complete the request and submit for departmental approval", partner, owner, initiator: actor, confidentiality: payload.confidentiality || "internal", internal_researcher: payload.internal_researcher || owner.full_name, partner_liaison: payload.partner_liaison || null, effective_date: payload.effective_date || null, expiry_date: payload.expiry_date || null, signing_date: null, date_sent_vc: null, date_sent_partner: null, legal_review_days: null, days_to_expiry: null, documents: [], workflow_events: [{ id: state.next.workflow++, from_stage: null, to_stage: "initiation", action: "create", comment: "Collaboration request created", created_at: now(), actor }], deliverables: [], values: [], created_at: now(), updated_at: now() };
    state.agreements.push(created); addAudit(state, actor, "create_agreement", "agreement", id, null, created.reference_number); saveState(state); return json(created, 201);
  }
  const driveRetryMatch = pathname.match(/^\/agreements\/(\d+)\/drive\/retry$/);
  if (driveRetryMatch && method === "POST") {
    const item = scoped(state, actor).find((entry) => entry.id === Number(driveRetryMatch[1]));
    if (!item) return fail("Agreement not found", 404);
    if (item.drive_status !== "failed") return fail("The Google Doc is not waiting for a retry", 409);
    Object.assign(item, { drive_status: "ready", drive_error: null }); saveState(state); return json(withCommittee(item, actor));
  }
  const driveAccessMatch = pathname.match(/^\/agreements\/(\d+)\/drive-access(?:\/reconcile)?$/);
  if (driveAccessMatch && (method === "GET" || method === "POST")) {
    const item = scoped(state, actor).find((entry) => entry.id === Number(driveAccessMatch[1]));
    if (!item) return fail("Agreement not found", 404);
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const result = item.drive_access_status || { status: item.status, synchronized: true, needs_repair: false, inherited_permissions_present: false, checked_at: now(), added: [], adopted: [], removed: [], unchanged: [] };
    if (method === "POST") { result.status = item.status; result.synchronized = true; result.needs_repair = false; result.checked_at = now(); item.drive_access_status = result; saveState(state); }
    return json(result);
  }
  const agreementMatch = pathname.match(/^\/agreements\/(\d+)$/);
  if (agreementMatch && method === "GET") { const item = scoped(state, actor).find((entry) => entry.id === Number(agreementMatch[1])); return item ? json(withCommittee(item, actor)) : fail("Agreement not found", 404); }
  if (agreementMatch && method === "PATCH") {
    const item = scoped(state, actor).find((entry) => entry.id === Number(agreementMatch[1])); if (!item) return fail("Agreement not found", 404);
    Object.assign(item, payload, { updated_at: now() }); addAudit(state, actor, "update_agreement", "agreement", item.id, null, JSON.stringify(payload)); saveState(state); return json(item);
  }
  const signingCopyMatch = pathname.match(/^\/agreements\/(\d+)\/signing-copy$/);
  if (signingCopyMatch && method === "GET") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = scoped(state, actor).find((entry) => entry.id === Number(signingCopyMatch[1]));
    if (!item) return fail("Agreement not found", 404);
    if (!["approved_for_signing", "awaiting_signatures"].includes(item.status)) return fail("Signing copy is not available at this stage", 400);
    const format = url.searchParams.get("format");
    if (!["pdf", "docx"].includes(format)) return fail("Signing copy format must be PDF or Word", 400);
    const filename = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "agreement"}-signing-copy.${format}`;
    return new Response(new Blob([`Mock ${format.toUpperCase()} signing copy for ${item.title}`]), { status: 200, headers: { "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename="${filename}"` } });
  }
  const transitionMatch = pathname.match(/^\/agreements\/(\d+)\/transition$/);
  if (transitionMatch && method === "POST") {
    const item = scoped(state, actor).find((entry) => entry.id === Number(transitionMatch[1])); if (!item) return fail("Agreement not found", 404);
    const action = payload.action; if (!transitionMap[action]) return fail("Unsupported workflow action", 422);
    if (!allowedRoles[action]?.includes(actor.role)) return fail(`Role '${actor.role}' cannot perform '${action}'`, 403);
    if (!allowedStages[action]?.includes(item.stage)) return fail(`Action '${action}' is not valid while the agreement is in '${item.stage}'`, 400);
    if (["return_correction", "return_dvc", "reject", "close"].includes(action) && !String(payload.comment || "").trim()) return fail("A reason/comment is required for this action", 400);
    if (action === "activate") { const missing = []; if (!item.signing_date) missing.push("signing date"); if (!item.effective_date) missing.push("effective date"); if (!item.expiry_date) missing.push("expiry date"); if (!item.internal_researcher) missing.push("internal Researcher"); if (!item.partner_liaison) missing.push("partner liaison"); if (!item.deliverables.length) missing.push("at least one M&E deliverable target"); if (!item.documents.some((doc) => doc.document_type === "signed" && doc.is_official)) missing.push("official signed agreement document"); if (missing.length) return fail(`Activation requires: ${missing.join(", ")}`, 400); }
    const from = item.stage; const [stage, status, color, nextAction] = transitionMap[action]; Object.assign(item, { stage, status, status_color: color, next_action: nextAction, updated_at: now() }); if (action === "submit_vc" && !item.date_sent_vc) item.date_sent_vc = new Date().toISOString().slice(0, 10); if (action === "mark_signed" && !item.signing_date) item.signing_date = new Date().toISOString().slice(0, 10);
    const event = { id: state.next.workflow++, from_stage: from, to_stage: stage, action, comment: payload.comment || null, created_at: now(), actor };
    item.workflow_events.push(event);
    const eventType = action === "submit"
      ? (item.workflow_events.some((entry) => entry.action === "return_correction") ? "agreement.resubmitted" : "agreement.submitted")
      : ({ send_legal: "agreement.sent_to_legal", return_correction: "agreement.returned_to_researcher", return_dvc: "agreement.returned_to_linkages", approve_legal: "agreement.approved", submit_vc: "agreement.signing_started", renew: "agreement.renewed", archive: "agreement.archived" }[action]);
    if (eventType) emitNotification(state, eventType, item, actor, event.id);
    if (["return_correction", "return_dvc"].includes(action)) {
      state.corrections.push({ id: state.next.correction++, agreement_id: item.id, agreement_reference: item.reference_number, agreement_title: item.title, partner_name: item.partner.name, workflow_event_id: event.id, return_action: action, status: "pending", exact_item: payload.exact_item || "Workflow return", requested_change: payload.requested_change || payload.comment, details: payload.details || null, requested_by: actor, assigned_to: action === "return_correction" ? item.owner : null, response_text: null, responded_by: null, responded_at: null, resolution_notes: null, resolved_by: null, resolved_at: null, created_at: now(), updated_at: now() });
    }
    addAudit(state, actor, `workflow_${action}`, "agreement", item.id, from, stage); saveState(state); return json(item);
  }

  const docsListMatch = pathname.match(/^\/agreements\/(\d+)\/documents$/);
  if (docsListMatch && method === "GET") { const item = scoped(state, actor).find((entry) => entry.id === Number(docsListMatch[1])); return item ? json(item.documents) : fail("Agreement not found", 404); }
  if (docsListMatch && method === "POST") {
    const item = scoped(state, actor).find((entry) => entry.id === Number(docsListMatch[1])); if (!item) return fail("Agreement not found", 404);
    const file = payload.file; if (!file) return fail("file is required", 422);
    const document = { id: state.next.document++, agreement_id: item.id, document_type: payload.document_type || "supporting", version: payload.version || "1.0", original_name: file.name || "uploaded-file", mime_type: file.type || "application/octet-stream", size_bytes: Number(file.size || 0), is_official: String(payload.is_official).toLowerCase() === "true", confidentiality: payload.confidentiality || "internal", created_at: now() };
    item.documents.push(document); addAudit(state, actor, "upload_document", "document", document.id, null, document.original_name); if (document.document_type === "signed" && document.is_official) emitNotification(state, "agreement.fully_executed", item, actor, document.id); saveState(state); return json(document, 201);
  }
  const versionsMatch = pathname.match(/^\/agreements\/(\d+)\/versions$/);
  if (versionsMatch && method === "POST") {
    if (!LINKAGES_OFFICE_ROLES.includes(actor.role)) return fail("Not enough permissions", 403);
    const item = scoped(state, actor).find((entry) => entry.id === Number(versionsMatch[1]));
    if (!item) return fail("Agreement not found", 404);
    if (item.status !== "awaiting_signatures") return fail("Final upload is only available while awaiting signatures", 400);
    if (item.versions?.length) return fail("The final signed agreement is already locked", 409);
    const file = payload.file;
    const extension = file?.name?.toLowerCase().split(".").pop();
    if (!file || !["pdf", "docx"].includes(extension)) return fail("Only PDF or DOCX files are allowed", 415);
    if (Number(file.size || 0) > 25 * 1024 * 1024) return fail("The signed file must be 25 MB or smaller", 413);
    const version = { id: state.next.document++, file: `mock/${file.name}`, original_filename: file.name, content_type: file.type || (extension === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), byte_size: Number(file.size || 0), is_final: true, status_at_time: "fully_executed", timestamp: now(), uploaded_by: actor };
    item.versions = [version];
    item.status = "fully_executed";
    item.stage = "active";
    item.documents.push({ id: version.id, agreement_id: item.id, document_type: "signed", version: "1.0", original_name: file.name, mime_type: version.content_type, size_bytes: version.byte_size, is_official: true, confidentiality: "internal", created_at: version.timestamp });
    emitNotification(state, "agreement.fully_executed", item, actor, version.id);
    if (item.owner && !item.committee_members?.length) state.notifications.unshift({ id: state.next.notification++, user_id: item.owner.id, event_type: "agreement.committee_needed", category: "action_required", severity: "info", title: "Add the agreement committee", message: `${item.title} is signed. Add the names and emails of its committee members.`, actor_id: actor.id, actor_name: actor.full_name, agreement_id: item.id, agreement_title: item.title, action_url: `/agreements/${item.id}`, requires_action: true, is_read: false, read_at: null, resolved_at: null, dedupe_key: `agreement.committee_needed:${item.id}`, created_at: now() });
    saveState(state);
    return json(item);
  }
  const committeeMatch = pathname.match(/^\/agreements\/(\d+)\/committee$/);
  if (committeeMatch && method === "PUT") {
    const item = scoped(state, actor).find((entry) => entry.id === Number(committeeMatch[1])); if (!item) return fail("Agreement not found", 404);
    if (actor.role !== "researcher") return fail("Only the agreement's Researcher can record its committee", 403);
    if (!canEditCommittee(item, actor)) return fail("The committee can be recorded once the agreement is signed, and until it is archived", 409);
    if (!payload.members?.length) return fail("Add at least one committee member", 422);
    item.committee_members = payload.members.map((member, index) => ({ id: item.id * 100 + index, name: member.name, email: member.email }));
    state.notifications.filter((entry) => entry.agreement_id === item.id && entry.event_type === "agreement.committee_needed" && !entry.resolved_at).forEach((entry) => { entry.resolved_at = now(); entry.is_read = true; entry.read_at ||= entry.resolved_at; });
    addAudit(state, actor, "save_committee", "agreement", item.id, null, String(payload.members.length)); saveState(state); return json(withCommittee(item, actor));
  }
  const downloadMatch = pathname.match(/^\/agreements\/(\d+)\/documents\/(\d+)\/download$/);
  if (downloadMatch && method === "GET") { const item = scoped(state, actor).find((entry) => entry.id === Number(downloadMatch[1])); const document = item?.documents.find((entry) => entry.id === Number(downloadMatch[2])); return document ? new Response(new Blob([`Mock file: ${document.original_name}`]), { status: 200, headers: { "Content-Type": document.mime_type || "application/octet-stream", "Content-Disposition": `attachment; filename="${document.original_name}"` } }) : fail("Document not found", 404); }
  const versionDownloadMatch = pathname.match(/^\/agreements\/(\d+)\/versions\/(\d+)\/download$/);
  if (versionDownloadMatch && method === "GET") { const item = scoped(state, actor).find((entry) => entry.id === Number(versionDownloadMatch[1])); const version = item?.versions?.find((entry) => entry.id === Number(versionDownloadMatch[2])); return version ? new Response(new Blob([`Mock file: ${version.original_filename}`]), { status: 200, headers: { "Content-Type": version.content_type || "application/octet-stream", "Content-Disposition": `attachment; filename="${version.original_filename}"` } }) : fail("Version not found", 404); }

  const deliverableCreateMatch = pathname.match(/^\/agreements\/(\d+)\/deliverables$/);
  if (deliverableCreateMatch && method === "POST") { const item = scoped(state, actor).find((entry) => entry.id === Number(deliverableCreateMatch[1])); if (!item) return fail("Agreement not found", 404); const created = { id: state.next.deliverable++, agreement_id: item.id, ...payload, target_value: Number(payload.target_value || 0), actual_value: Number(payload.actual_value || 0), last_updated_at: now() }; item.deliverables.push(created); addAudit(state, actor, "create_deliverable", "deliverable", created.id, null, created.deliverable_type); saveState(state); return json(created, 201); }
  const deliverableUpdateMatch = pathname.match(/^\/agreements\/(\d+)\/deliverables\/(\d+)$/);
  if (deliverableUpdateMatch && method === "PUT") { const item = scoped(state, actor).find((entry) => entry.id === Number(deliverableUpdateMatch[1])); const deliverable = item?.deliverables.find((entry) => entry.id === Number(deliverableUpdateMatch[2])); if (!deliverable) return fail("Deliverable not found", 404); Object.assign(deliverable, payload, { target_value: Number(payload.target_value || 0), actual_value: Number(payload.actual_value || 0), last_updated_at: now() }); addAudit(state, actor, "update_deliverable", "deliverable", deliverable.id, null, deliverable.deliverable_type); saveState(state); return json(deliverable); }
  const valueMatch = pathname.match(/^\/agreements\/(\d+)\/values$/);
  if (valueMatch && method === "POST") { const item = scoped(state, actor).find((entry) => entry.id === Number(valueMatch[1])); if (!item) return fail("Agreement not found", 404); const created = { id: state.next.value++, agreement_id: item.id, ...payload, amount: Number(payload.amount || 0), currency: String(payload.currency || "KES").toUpperCase(), approved: actor.role === "me" ? false : Boolean(payload.approved) }; item.values.push(created); addAudit(state, actor, "create_value_record", "value_record", created.id, null, `${created.currency} ${created.amount}`); saveState(state); return json(created, 201); }

  if (pathname === "/notifications/unread-count" && method === "GET") return json({ count: state.notifications.filter((item) => item.user_id === actor.id && !item.is_read).length });
  if (pathname === "/notifications" && method === "GET") {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 20)));
    const unreadOnly = url.searchParams.get("unread_only") === "true";
    const category = url.searchParams.get("category");
    let items = state.notifications.filter((item) => item.user_id === actor.id && (!unreadOnly || !item.is_read) && (!category || item.category === category)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
    const cursor = url.searchParams.get("cursor");
    if (cursor) { try { const decoded = JSON.parse(decodeURIComponent(cursor)); items = items.filter((item) => String(item.created_at) < decoded.created_at || (item.created_at === decoded.created_at && item.id < decoded.id)); } catch { return fail("Invalid cursor", 400); } }
    const page = items.slice(0, limit);
    const last = page.at(-1);
    const next_cursor = items.length > limit && last ? encodeURIComponent(JSON.stringify({ created_at: last.created_at, id: last.id })) : null;
    return json({ items: page, next_cursor });
  }
  const readMatch = pathname.match(/^\/notifications\/(\d+)\/(read|unread)$/);
  if (readMatch && method === "POST") { const item = state.notifications.find((entry) => entry.id === Number(readMatch[1]) && entry.user_id === actor.id); if (!item) return fail("Notification not found", 404); item.is_read = readMatch[2] === "read"; item.read_at = item.is_read ? (item.read_at || now()) : null; saveState(state); return json(item); }
  if (pathname === "/notifications/read-all" && method === "POST") { const timestamp = now(); state.notifications.filter((item) => item.user_id === actor.id && !item.is_read).forEach((item) => { item.is_read = true; item.read_at = timestamp; }); saveState(state); return json({ updated: true }); }

  if (pathname === "/reports/audit" && method === "GET") return LINKAGES_OFFICE_ROLES.includes(actor.role) ? json(state.audit.slice(0, Number(url.searchParams.get("limit") || 100))) : fail("Not enough permissions", 403);
  if (pathname === "/reports/portfolio" && method === "GET") {
    const records = scoped(state, actor);
    const active = records.filter((item) => item.stage === "active" && !["expired", "archived", "closed"].includes(item.status));
    const pipeline = records.filter((item) => ["initiation", "department_approval", "linkages_review", "legal_review", "dvc_approval", "vc_submission", "validation_signing"].includes(item.stage));
    const distribution = (key) => Object.entries(records.reduce((result, item) => { const value = key === "partner_sector" ? item.partner.sector : item[key]; result[value] = (result[value] || 0) + 1; return result; }, {})).map(([name, value]) => ({ name, value }));
    return json({ totals: { total_partnerships: records.length, active_agreements: active.length, pipeline: pipeline.length, at_risk: records.filter((item) => ["orange", "red"].includes(item.status_color)).length }, by_stage: distribution("stage"), by_type: distribution("agreement_type"), by_sector: distribution("partner_sector"), by_department: distribution("department"), value_by_currency: [], records: records.map((item) => ({ id: item.id, reference_number: item.reference_number, title: item.title, agreement_type: item.agreement_type, partner: item.partner.name, sector: item.partner.sector, department: item.department, owner: item.owner.full_name, stage: item.stage, status: item.status, expiry_date: item.expiry_date, days_to_expiry: item.days_to_expiry })) });
  }
  if (pathname === "/reports/export.pdf" && method === "GET") return new Response(new Blob(["Mock Accord360 portfolio PDF"]), { status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="accord360-portfolio.pdf"' } });
  if (pathname === "/reports/export.xlsx" && method === "GET") return new Response(new Blob(["Mock Accord360 portfolio Excel"]), { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="accord360-portfolio.xlsx"' } });
  if (pathname === "/reports/ai-summary" && method === "POST") return json({ summary: `The authorized portfolio contains ${scoped(state, actor).length} agreement records. This summary requires human review.`, source: "authorized_portfolio_snapshot", requires_human_review: true });
  if (pathname === "/reports/agreements.csv" && method === "GET") { const records = scoped(state, actor); const csv = ["Reference,Title,Type,Partner,Stage,Status", ...records.map((item) => [item.reference_number, item.title, item.agreement_type, item.partner.name, item.stage, item.status].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","))].join("\n"); return new Response(csv, { status: 200, headers: { "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="accord360-agreements.csv"' } }); }

  return fail("Route not found", 404);
}
