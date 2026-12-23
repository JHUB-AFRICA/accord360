class MemoryStorage {
  #data = new Map();
  getItem(key) { return this.#data.has(key) ? this.#data.get(key) : null; }
  setItem(key, value) { this.#data.set(key, String(value)); }
  removeItem(key) { this.#data.delete(key); }
  clear() { this.#data.clear(); }
}

globalThis.localStorage = new MemoryStorage();
const { mockRequest } = await import("../src/lib/mockApi.js");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, { token, method = "GET", body, form } = {}) {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let requestBody;
  if (form) requestBody = form;
  else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    requestBody = JSON.stringify(body);
  }
  const response = await mockRequest(path, { method, headers, body: requestBody });
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : await response.text();
  return { response, payload };
}

const accounts = [
  ["researcher", "researcher@accord360.app", "Research@123"],
  ["linkages_admin", "linkages.admin@accord360.app", "Linkages@123"],
  ["director_linkages", "director.linkages@accord360.app", "Director@123"],
  ["legal", "legal@accord360.app", "Legal@123"],
  ["me", "me@accord360.app", "Measure@123"]
];
const sessions = {};
for (const [role, email, password] of accounts) {
  const login = await request("/auth/login", { method: "POST", body: { email, password } });
  assert(login.response.status === 200, `${role} login failed`);
  assert(login.payload.user.role === role, `${role} response role mismatch`);
  assert(Number.isInteger(login.payload.user.id), `${role} ID must be an integer`);
  sessions[role] = login.payload.access_token;
  const me = await request("/auth/me", { token: sessions[role] });
  assert(me.response.status === 200 && me.payload.role === role, `${role} /auth/me failed`);
  const workspace = await request("/dashboard/workspace", { token: sessions[role] });
  const stats = await request("/dashboard/stats", { token: sessions[role] });
  assert(workspace.response.status === 200 && workspace.payload.role === role, `${role} workspace failed`);
  assert(stats.response.status === 200 && stats.payload.kpis, `${role} stats failed`);
}

// Templates are an agreement title and a Google Doc; one per title is active.
const template = await request("/templates", { token: sessions.linkages_admin, method: "POST", body: { document_type: "MoU", master_doc_id: "contract-test-master-doc" } });
assert(template.response.status === 201 && template.payload.is_active === false, "POST /templates failed");
await request(`/templates/${template.payload.id}/activate`, { token: sessions.linkages_admin, method: "POST" });
const templates = await request("/templates?document_type=MoU", { token: sessions.linkages_admin });
assert(templates.payload.filter((item) => item.is_active).map((item) => item.id).join() === String(template.payload.id), "Only one template per title may be active");

const badLogin = await request("/auth/login", { method: "POST", body: { email: "researcher@accord360.app", password: "wrong" } });
assert(badLogin.response.status === 401, "Invalid login must return 401");

const adminUsers = await request("/users", { token: sessions.linkages_admin });
assert(adminUsers.response.status === 200 && adminUsers.payload.length === 5, "GET /users failed");
const researchers = await request("/users/researchers", { token: sessions.linkages_admin });
assert(researchers.response.status === 200 && researchers.payload.every((item) => item.role === "researcher"), "GET /users/researchers failed");

const partners = await request("/partners", { token: sessions.researcher });
assert(partners.response.status === 200 && partners.payload.length > 0, "GET /partners failed");
const createdPartner = await request("/partners", { token: sessions.researcher, method: "POST", body: { name: "Contract Test Institution", sector: "Education", partner_type: "Institution", country: "Kenya", status: "active" } });
assert(createdPartner.response.status === 201, "POST /partners failed");
const updatedPartner = await request(`/partners/${createdPartner.payload.id}`, { token: sessions.linkages_admin, method: "PUT", body: { ...createdPartner.payload, status: "under_review" } });
assert(updatedPartner.response.status === 200 && updatedPartner.payload.status === "under_review", "PUT /partners/:id failed");

// Clearance hand-off: a reply keeps the partner match made by Linkages.
const proposal = { proposed_name: "Contract Test Inst.", title: "Joint study", purpose: "A joint study of soil health." };
const clearance = await request("/partners/clearance-requests", { token: sessions.researcher, method: "POST", body: proposal });
assert(clearance.response.status === 201, "POST clearance failed");
const clearancePath = `/partners/clearance-requests/${clearance.payload.id}`;
const returned = await request(`${clearancePath}/action`, { token: sessions.linkages_admin, method: "POST", body: { action: "return_for_information", matched_partner_id: createdPartner.payload.id, comment: "Who signs?" } });
assert(returned.payload.status === "needs_information" && returned.payload.matched_partner?.id === createdPartner.payload.id, "Return must keep the match");
const replied = await request(clearancePath, { token: sessions.researcher, method: "PUT", body: { ...proposal, matched_partner_id: null, response_note: "The Registrar signs." } });
assert(replied.payload.status === "requested" && replied.payload.matched_partner?.id === createdPartner.payload.id, "Reply must not erase the match");
assert(replied.payload.events[0].comment === "The Registrar signs.", "Reply must be recorded");
const cleared = await request(`${clearancePath}/action`, { token: sessions.linkages_admin, method: "POST", body: { action: "approve" } });
assert(cleared.payload.status === "approved", "Clear partner approval failed");
// A second proposal is noticed even when the institution's name is worded differently.
const overlap = await request("/partners/relationship-check?name=Institution%20of%20Contract%20Test", { token: sessions.researcher });
assert(overlap.payload.partner_id === createdPartner.payload.id && overlap.payload.open_clearances.length === 1, "Overlap must be found by name");
assert(!("contact_email" in overlap.payload.open_clearances[0]), "Researchers must not receive contact details");
const second = await request("/partners/clearance-requests", { token: sessions.researcher, method: "POST", body: { ...proposal, matched_partner_id: createdPartner.payload.id } });
const secondPath = `/partners/clearance-requests/${second.payload.id}/action`;
const unexplained = await request(secondPath, { token: sessions.linkages_admin, method: "POST", body: { action: "approve" } });
assert(unexplained.response.status === 409, "Approving overlapping work needs a reason");
const stopped = await request(secondPath, { token: sessions.linkages_admin, method: "POST", body: { action: "decline", comment: "Please contact Dr. Mwangi." } });
assert(stopped.payload.status === "declined", "Linkages Admin must be able to stop a request");

// An industry partner has to say which industry.
const industryPartner = { name: "Contract Test Industry", sector: "ICT", partner_type: "Industry / Private Sector" };
assert((await request("/partners", { token: sessions.linkages_admin, method: "POST", body: industryPartner })).response.status === 409, "Industry domain must be required");
assert((await request("/partners", { token: sessions.linkages_admin, method: "POST", body: { ...industryPartner, industry_domain: "ICT" } })).payload.industry_domain === "ICT", "Industry domain must be kept");

const agreementList = await request("/agreements?agreement_type=CRA", { token: sessions.linkages_admin });
assert(agreementList.response.status === 200 && agreementList.payload.every((item) => item.agreement_type === "CRA"), "Agreement query contract failed");
const createdAgreement = await request("/agreements", { token: sessions.researcher, method: "POST", body: { title: "Contract Integration Agreement", agreement_type: "MoU", purpose: "A detailed purpose that passes backend validation.", expected_outcomes: "One tested integration", strategic_alignment: "Digital transformation", department: "Public Health", partner_id: 1, confidentiality: "internal" } });
assert(createdAgreement.response.status === 201 && Number.isInteger(createdAgreement.payload.id), "POST /agreements failed");
const submitted = await request(`/agreements/${createdAgreement.payload.id}/transition`, { token: sessions.researcher, method: "POST", body: { action: "submit", comment: "Ready for review" } });
assert(submitted.response.status === 200 && submitted.payload.stage === "department_approval", "Submit transition failed");

const form = new FormData();
form.append("file", new Blob(["test document"], { type: "application/pdf" }), "Contract_Test.pdf");
form.append("document_type", "supporting");
form.append("version", "1.0");
form.append("confidentiality", "internal");
form.append("is_official", "false");
const uploaded = await request(`/agreements/${createdAgreement.payload.id}/documents`, { token: sessions.researcher, method: "POST", form });
assert(uploaded.response.status === 201 && uploaded.payload.original_name === "Contract_Test.pdf", "Multipart document upload failed");
const downloaded = await request(`/agreements/${createdAgreement.payload.id}/documents/${uploaded.payload.id}/download`, { token: sessions.researcher });
assert(downloaded.response.status === 200, "Document download failed");

const facultyApproved = await request("/agreements/2/transition", { token: sessions.linkages_admin, method: "POST", body: { action: "approve_department", comment: "Academic fit confirmed" } });
assert(facultyApproved.response.status === 200 && facultyApproved.payload.stage === "linkages_review", "Faculty transition failed");
const linkagesApproved = await request("/agreements/2/transition", { token: sessions.linkages_admin, method: "POST", body: { action: "approve_linkages", comment: "Strategic fit confirmed" } });
assert(linkagesApproved.response.status === 200 && linkagesApproved.payload.status === "linkages_approved", "Linkages approval failed");
const sentLegal = await request("/agreements/2/transition", { token: sessions.director_linkages, method: "POST", body: { action: "send_legal", comment: "Complete package" } });
assert(sentLegal.response.status === 200 && sentLegal.payload.stage === "legal_review", "Send Legal failed");
const legalApproved = await request("/agreements/2/transition", { token: sessions.legal, method: "POST", body: { action: "approve_legal", comment: "Legal draft approved" } });
assert(legalApproved.response.status === 200 && legalApproved.payload.stage === "dvc_approval", "Legal approval failed");
const dvcApproved = await request("/agreements/2/transition", { token: sessions.legal, method: "POST", body: { action: "approve_dvc", comment: "Endorsed" } });
assert(dvcApproved.response.status === 200 && dvcApproved.payload.stage === "vc_submission", "DVC endorsement failed");
const submittedVc = await request("/agreements/2/transition", { token: sessions.linkages_admin, method: "POST", body: { action: "submit_vc", comment: "Submitted to VC Office" } });
assert(submittedVc.response.status === 200 && submittedVc.payload.status === "awaiting_vc_signature", "VC submission failed");
const vcSigned = await request("/agreements/2/transition", { token: sessions.linkages_admin, method: "POST", body: { action: "record_vc_signature", comment: "VC signed" } });
assert(vcSigned.response.status === 200 && vcSigned.payload.status === "awaiting_partner_signature", "VC signature transition failed");
const fullySigned = await request("/agreements/2/transition", { token: sessions.linkages_admin, method: "POST", body: { action: "mark_signed", comment: "Partner signed" } });
assert(fullySigned.response.status === 200 && fullySigned.payload.status === "fully_signed", "Partner signature transition failed");

const signedForm = new FormData();
signedForm.append("file", new Blob(["signed"], { type: "application/pdf" }), "Final_Signed_Agreement.pdf");
signedForm.append("document_type", "signed");
signedForm.append("version", "1.0");
signedForm.append("confidentiality", "internal");
signedForm.append("is_official", "true");
const signedDocument = await request("/agreements/2/documents", { token: sessions.linkages_admin, method: "POST", form: signedForm });
assert(signedDocument.response.status === 201 && signedDocument.payload.is_official, "Official signed document upload failed");
const activationInfo = await request("/agreements/2", { token: sessions.linkages_admin, method: "PATCH", body: { effective_date: "2026-09-01", expiry_date: "2029-08-31", partner_liaison: "David Mutua" } });
assert(activationInfo.response.status === 200, "Agreement activation update failed");
const baseline = await request("/agreements/2/deliverables", { token: sessions.linkages_admin, method: "POST", body: { deliverable_type: "Submit implementation work plan", target_value: 1, actual_value: 0, reporting_period: "Activation baseline", notes: "Initial target", evidence_document_id: null } });
assert(baseline.response.status === 201, "Deliverable creation failed");
const activated = await request("/agreements/2/transition", { token: sessions.linkages_admin, method: "POST", body: { action: "activate", comment: "Activation checklist complete" } });
assert(activated.response.status === 200 && activated.payload.stage === "active", "Activation transition failed");

const updatedDeliverable = await request(`/agreements/2/deliverables/${baseline.payload.id}`, { token: sessions.me, method: "PUT", body: { ...baseline.payload, actual_value: 1 } });
assert(updatedDeliverable.response.status === 200 && updatedDeliverable.payload.actual_value === 1, "Deliverable update failed");
const value = await request("/agreements/2/values", { token: sessions.me, method: "POST", body: { value_type: "Research funding", amount: 125000, currency: "KES", source: "Signed grant", reporting_period: "2026 H1", approved: true } });
assert(value.response.status === 201 && value.payload.approved === false, "M&E value approval rule failed");

const notifications = await request("/notifications", { token: sessions.linkages_admin });
assert(notifications.response.status === 200 && Array.isArray(notifications.payload.items) && Object.prototype.hasOwnProperty.call(notifications.payload, "next_cursor"), "GET /notifications envelope failed");
const unreadCount = await request("/notifications/unread-count", { token: sessions.linkages_admin });
assert(unreadCount.response.status === 200 && Number.isInteger(unreadCount.payload.count), "GET /notifications/unread-count failed");
if (notifications.payload.items.length) {
  const notificationId = notifications.payload.items[0].id;
  const read = await request(`/notifications/${notificationId}/read`, { token: sessions.linkages_admin, method: "POST" });
  assert(read.response.status === 200 && read.payload.is_read && read.payload.read_at, "Notification read failed");
  const unread = await request(`/notifications/${notificationId}/unread`, { token: sessions.linkages_admin, method: "POST" });
  assert(unread.response.status === 200 && !unread.payload.is_read && unread.payload.read_at === null, "Notification unread failed");
  const readAll = await request("/notifications/read-all", { token: sessions.linkages_admin, method: "POST" });
  assert(readAll.response.status === 200, "Notification read-all failed");
}
const csv = await request("/reports/agreements.csv?stage=active", { token: sessions.linkages_admin });
assert(csv.response.status === 200, "CSV export failed");
const audit = await request("/reports/audit?limit=100", { token: sessions.linkages_admin });
assert(audit.response.status === 200 && Array.isArray(audit.payload), "Audit report failed");

const unsupported = await request("/dashboard", { token: sessions.linkages_admin });
assert(unsupported.response.status === 404, "Unsupported /dashboard route must remain unavailable");

console.log("Accord360 exact-contract mock smoke test passed.");

// Pasted lists become people, whatever they were copied from.
const { parsePeople } = await import("../src/lib/people.js");
const expectedPeople = JSON.stringify([{ name: "Dr. Jane Wanjiru", email: "jane@x.org" }, { name: "Peter Otieno", email: "peter@y.org" }]);
for (const text of ["Name\tEmail\nDr. Jane Wanjiru\tjane@x.org\nPeter Otieno\tpeter@y.org", "Dr. Jane Wanjiru <jane@x.org>; Peter Otieno <peter@y.org>", "1. Dr. Jane Wanjiru - jane@x.org\n2. Peter Otieno, peter@y.org", "Dr. Jane Wanjiru, jane@x.org, Peter Otieno, peter@y.org"]) {
  assert(JSON.stringify(parsePeople(text)) === expectedPeople, `Pasted list misread: ${JSON.stringify(parsePeople(text))}`);
}
assert(parsePeople("Peter Otieno\tpeter@partner")[0].email === "peter@partner", "A mistyped email must stay in the email box");
console.log("Template, partner type and committee list checks passed.");
