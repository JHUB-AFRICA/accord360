# Accord360 Backend API Reference

This document describes the API that is currently implemented by this backend.
It is the source of truth for frontend integration. Do not use an endpoint from
an older frontend contract unless it is listed here.

## 1. Base URL and conventions

When running locally:

```text
http://127.0.0.1:8000/api
```

The FastAPI interactive documentation is available at:

```text
http://127.0.0.1:8000/docs
```

All routes below are relative to `/api`. For example, `GET /users` means:

```text
GET http://127.0.0.1:8000/api/users
```

Authenticated requests must include:

```http
Authorization: Bearer <access_token>
```

JSON requests should include `Content-Type: application/json`. Date values use
`YYYY-MM-DD`; timestamps are ISO 8601 values.

Common response statuses:

- `200` successful read/update
- `201` successful creation/upload
- `400` invalid business input
- `401` missing, invalid, or expired token
- `403` authenticated user lacks permission
- `404` record or route not found
- `409` duplicate/conflicting record
- `413` uploaded file exceeds 25 MB
- `422` request failed Pydantic validation
- `502` object-storage failure

Errors normally have this shape:

```json
{"detail": "Human-readable explanation"}
```

## Partner & Collaboration Clearance

### `POST /partners/clearance-requests`

Researchers submit a proposed collaboration before an agreement draft is
created. A request may point to a suggested registry partner, or provide new
institution identity evidence (country, type, website, official contact and
aliases).

### `GET /partners/clearance-requests`

Researchers receive their own requests; Linkages Admin and the Director receive
the institutional queue. Each request includes its visible decision history.

### `PUT /partners/clearance-requests/{request_id}`

Only the owning Researcher may update and resubmit a request in
`needs_information`. The original Linkages feedback and all prior decisions
remain in the request history. The optional `response_note` is the Researcher's
answer to Linkages and is stored as the comment on the `resubmit` event. A
partner already matched by Linkages is kept unless a different
`matched_partner_id` is sent.

### `POST /partners/clearance-requests/{request_id}/action`

Linkages Admin may return a request for information, approve it, decline it
(`comment` required), or submit it to the Director for guidance. Approval needs
a `comment` explaining why the work is different when another agreement or open
clearance exists for the partner. The Director may approve a separate agreement
or decline it. An approved clearance is consumed
by the first linked agreement draft.

## Relationship guidance for existing partners

### `GET /partners/relationship-check?name=`

The same response as below for a typed institution name. Word order and filler
words are ignored, so "Tokyo University" finds "University of Tokyo".
`partner_id` and `partner_name` are null when no registry record matches.

### `GET /partners/{partner_id}/relationship-check`

Lists `relationships` (agreements) and `open_clearances` (proposals without an
agreement yet) with researcher, title, school (`department`) and status.
Linkages roles also receive `purpose`, `contact_name` and `contact_email`.

The result informs people; it does not block a proposal. Linkages decides
whether the work is the same. It never returns agreement documents, legal
comments or financial terms.

### `POST /partners/relationship-exceptions`

Researchers request guidance for a distinct proposed agreement. The request
contains `partner_id`, `title`, `agreement_instrument`, `department`, and a
`reason` explaining why a separate instrument is needed.

### `GET /partners/relationship-exceptions`

Researchers receive only their own requests. Linkages Admin and the Director
receive the institutional queue.

### `POST /partners/relationship-exceptions/{exception_id}/action`

Allowed actions are role- and status-gated: a Researcher may `resubmit` a
returned request; Linkages Admin may `return_to_researcher` or
`submit_to_director`; and the Director may `approve` or `decline`. An approval
is single-use and only permits the exact partner, title, template, and
department recorded in the request.

## 2. Instructional AI assistant

### `POST /ai/chat`

Requires a valid bearer token. Sends a message to the L-ALPMS instructional
assistant and maintains temporary context for the returned `session_id`.

Request:

```json
{
  "session_id": "optional-existing-session-id",
  "message": "How do I submit an agreement for approval?"
}
```

Response:

```json
{
  "session_id": "generated-or-existing-session-id",
  "message": "..."
}
```

The session is held in backend memory, is isolated to the authenticated user,
expires after inactivity, and is lost when the backend process restarts. If
Gemini is not configured, the endpoint returns `503`.

### `DELETE /ai/chat/{session_id}`

Requires a valid bearer token. Immediately clears the authenticated user's
temporary chat session and returns `204 No Content`.

## 3. Roles

The backend recognizes exactly these role values:

```text
researcher
linkages_admin
director_linkages
legal
me
dvc_rpe
```

`dvc_rpe` (DVC Research, Production & Extension) is read-only executive
oversight: it can list and open every agreement, view dashboards and reports,
and export the register CSV. It has no workflow actions (`available_actions`
is always empty), `template_copy_url` is always `null`, and agreement version
downloads return `403`.

Frontend route guards are not security controls. The backend applies
authentication, role checks, and agreement scope on every protected route.

## 3. Public health routes

### `GET /health`

This route is outside `/api`.

```http
GET http://127.0.0.1:8000/health
```

Response:

```json
{"status": "healthy", "environment": "development"}
```

### `GET /`

This route is outside `/api` and returns basic application information.

## 4. Authentication

### `POST /auth/login`

No token required.

Request:

```json
{
  "email": "admin@example.com",
  "password": "password"
}
```

Response:

```json
{
  "access_token": "<jwt>",
  "token_type": "bearer",
  "user": {
    "id": 1,
    "full_name": "System Administrator",
    "email": "admin@example.com",
    "role": "admin",
    "department": null,
    "is_active": true,
    "created_at": "2026-01-01T12:00:00"
  }
}
```

The `id` is an integer. Do not assume frontend mock IDs such as `usr-1`.

### `GET /auth/me`

Requires a valid token. Returns the authenticated `user` object shown above.

## 5. Users and administration

### `GET /users`

Requires `admin`. Returns `UserOut[]`.

### `GET /users/researchers`

Requires `admin`, `linkages`, or `director_linkages`. Returns active researcher
accounts eligible to be assigned as Researchers. The response uses `UserOut[]`.

### `POST /users`

Requires `admin`.

Request:

```json
{
  "full_name": "Jane Muthoni",
  "email": "jane@example.com",
  "password": "AtLeast8Characters",
  "role": "researcher",
  "department": "Computing"
}
```

`role` must be one of the role values in section 2. `password` must be at least
8 characters. Returns the created `UserOut` with status `201`.

### `PATCH /users/{user_id}`

Requires `admin`.

Request fields are optional:

```json
{
  "full_name": "Updated Name",
  "role": "linkages",
  "department": "Directorate of Linkages",
  "is_active": true
}
```

Returns the updated `UserOut`.

## 6. Partners

### `GET /partners`

Requires a valid token. Returns `PartnerOut[]`. `website` and `aliases`
(nullable) come from the partner's latest approved or used clearance request.

Each partner contains:

```json
{
  "id": 1,
  "name": "Example University",
  "sector": "Education",
  "partner_type": "Industry / Private Sector",
  "industry_domain": "ICT",
  "country": "Kenya",
  "contact_name": "Contact Person",
  "contact_email": "contact@example.org",
  "legal_counterpart": "Legal Office",
  "liaison": "Partner Liaison",
  "status": "active",
  "created_at": "2026-01-01T12:00:00"
}
```

### `POST /partners`

Requires `researcher`, `linkages`, or `director_linkages`.

Request fields:

```json
{
  "name": "Example University",
  "sector": "Education",
  "partner_type": "Industry / Private Sector",
  "industry_domain": "ICT",
  "country": "Kenya",
  "contact_name": "Contact Person",
  "contact_email": "contact@example.org",
  "legal_counterpart": "Legal Office",
  "liaison": "Partner Liaison",
  "status": "active"
}
```

Only `name` and `sector` are required by validation. `partner_type` is one of the
active `partner_type` reference-data labels. `industry_domain` is required when it
is `Industry / Private Sector` (a label from the `industry_domain` reference data,
or any other text) and is cleared for every other type. A partner may keep a type
that has since been retired, but cannot be moved to one. Returns `PartnerOut` with
status `201`; duplicate/conflicting records return `409`.

### `PUT /partners/{partner_id}`

Requires `linkages` or `director_linkages`. Uses the same request body as
`POST /partners` and returns the updated `PartnerOut`.

## 7. Templates and configuration

### `GET /templates`

Requires authentication. Returns template rows with `document_type`,
`master_doc_id`, active state and uploader metadata. Only Linkages can manage
templates. `GET /templates/fields` returns the configured `FieldDefinition` rows.

### `GET /templates/sharing`

Linkages Admin only. Returns `{"service_account_email": "..."}`: the Google
account a master Doc or Sheet must be shared with (as Editor) before it is
added as a template. `null` when Google Drive is not configured.

### `POST /templates`

Requires `linkages_admin`. Uses form data with `document_type` and
`master_doc_id`, the id of the master Google Doc (a Google Sheet for Progress
Report), shared with the service account as Editor. The API still accepts an
optional reference `file`; the Templates page no longer offers it.

### `POST /templates/{template_id}/activate` and `/deactivate`

Requires `linkages`. Activation atomically deactivates any other active
template for the same document type. Templates are never hard-deleted.

### `GET /templates/{template_id}/download`

Requires authentication and returns the authorized template file.

### `GET/POST /configuration` and `PATCH /configuration/{key}`

Configuration reads and writes are Linkages-scoped in the rebuilt four-role
workflow. Values are audited and only editable values can be changed.

### `GET /reference-data`

Requires authentication and returns active reference values, optionally filtered
by category. `POST /reference-data` and `PATCH /reference-data/{item_id}` require
`admin`.

## 8. Agreements

Agreement responses include nested `partner`, `owner`, and, for detail
responses, `documents`, `workflow_events`, `deliverables`, and `values`.
Agreement responses also include `template_id` when a versioned template was
selected during drafting.

### `GET /agreements`

Requires a valid token. Results are scoped to the authenticated user and role.

Supported query parameters:

```text
search=<title/reference/partner text>
status=<status>
partnership_category=<controlled partner type>
agreement_instrument=<MoU|CRA|CA|Other>
partner_type=<controlled partner type>
country_code=<ISO country code>
region=<derived region>
department=<department>
partner_id=<partner id>
expiry_from=<YYYY-MM-DD>
expiry_to=<YYYY-MM-DD>
```

Example:

```text
GET /agreements?status=legal_review&partner_type=University
```

Returns `AgreementListOut[]`:

```json
{
  "id": 12,
  "reference_number": "JKUAT-MOU-2026-0012",
  "title": "Research Collaboration",
  "agreement_type": "MoU",
  "department": "Computing",
  "stage": "legal_review",
  "status": "under_review",
  "status_color": "orange",
  "next_action": "Legal review required",
  "partner": {},
  "owner": {},
  "effective_date": "2026-01-01",
  "expiry_date": "2028-01-01",
  "legal_review_days": 4,
  "days_to_expiry": 514,
  "created_at": "2026-01-01T12:00:00",
  "updated_at": "2026-01-02T12:00:00"
}
```

### `POST /agreements`

Requires `researcher`, `linkages`, or `director_linkages`.

Request:

```json
{
  "title": "Research Collaboration",
  "agreement_type": "MoU",
  "purpose": "A sufficiently detailed purpose description.",
  "expected_outcomes": "Expected outcomes",
  "strategic_alignment": "Strategic alignment",
  "department": "Computing",
  "partner_id": 1,
  "researcher_user_id": 2,
  "confidentiality": "internal",
  "internal_researcher": "Jane Muthoni",
  "partner_liaison": "Partner Contact",
  "effective_date": "2026-01-01",
  "expiry_date": "2028-01-01"
}
```

`agreement_type` must be `MoU`, `CRA`, `CA`, or `Other`. `purpose` must be at
least 10 characters. Linkages roles must provide an active researcher
`researcher_user_id`; researchers become the owner automatically.

Returns `AgreementDetailOut` with status `201`.

### `GET /agreements/{agreement_id}`

Requires a valid token and agreement visibility. Returns `AgreementDetailOut`.

### `PATCH /agreements/{agreement_id}`

Requires a valid token and edit permission. Send only fields being changed:

```json
{
  "title": "Updated title",
  "purpose": "Updated purpose with enough detail.",
  "expected_outcomes": "Updated outcomes",
  "strategic_alignment": "Updated alignment",
  "department": "Computing",
  "confidentiality": "confidential",
  "internal_researcher": "Jane Muthoni",
  "partner_liaison": "Partner Contact",
  "effective_date": "2026-01-01",
  "expiry_date": "2028-01-01",
  "signing_date": "2026-02-01",
  "date_sent_vc": "2026-01-20",
  "date_sent_partner": "2026-01-25",
  "assigned_approver_id": 3,
  "assigned_linkages_id": 4,
  "legal_reviewer_id": 5,
  "next_action": "Awaiting partner signature"
}
```

Researchers may edit only their permitted request fields. VC Office may edit
only signing-related fields. Returns `AgreementDetailOut`.

### `POST /agreements/{agreement_id}/transition`

Requires a valid token, agreement visibility, and permission for the current
workflow stage.

Request:

```json
{
  "action": "approve_department",
  "comment": "Department review completed."
}
```

Supported actions:

```text
submit
approve_department
return_correction
approve_linkages
send_legal
approve_legal
approve_dvc
return_dvc
submit_vc
record_vc_signature
mark_signed
activate
renew
close
archive
reject
```

`comment` is optional in the schema but required by some workflow actions.
Returns the updated `AgreementDetailOut`.

## 8. Agreement documents

### `GET /agreements/{agreement_id}/documents`

Requires agreement visibility. Returns only documents the user is allowed to
download.

### `POST /agreements/{agreement_id}/documents`

Requires agreement visibility and document-upload permission. Use
`multipart/form-data`, not JSON.

Required file field:

```text
file=<binary file>
```

Optional form fields:

```text
document_type=supporting
version=1.0
confidentiality=internal
is_official=false
```

Allowed confidentiality values are `public`, `internal`, and `confidential`.
Allowed file extensions are `pdf`, `doc`, `docx`, `xls`, `xlsx`, `csv`, `png`,
`jpg`, `jpeg`, and `txt`. Maximum size is 25 MB. Returns `DocumentOut` with
status `201`.

### `GET /agreements/{agreement_id}/documents/{document_id}/download`

Requires permission to download the specific document. Returns the file as a
download response. The frontend should send the bearer token when requesting
this URL.

### `GET /agreements/{agreement_id}/drive-access`

Requires Linkages access to the agreement. Performs a read-only health check
of the live Google Doc permissions and returns whether direct managed access
is synchronized, whether inherited permissions are present, and any missing,
stale, or incorrectly-roled managed users.

### Background Google Doc setup

`POST /agreements` (and the Director approving a renewal) returns at once with
`drive_status: "pending"` and `template_copy_url: null`. The Doc is copied and
shared in the background (`app/modules/agreements/drive_setup.py`), moving
through `pending` → `creating_doc` → `sharing` → `ready`, or `failed` with a
plain-language `drive_error`. Every agreement response carries `drive_status`
and `drive_error`. Until the status is `ready`, every transition except
`withdraw`/`close` returns `409`. Failed setups are retried automatically every
30 seconds (up to 5 attempts); setups interrupted by a restart are resumed.

### `POST /agreements/{agreement_id}/drive/retry`

Retry a `failed` Doc setup now. Allowed for the agreement's Researcher and
Linkages Admin (`403` otherwise); `409` unless `drive_status` is `failed`.
Returns `AgreementDetailOut`.

### `POST /agreements/{agreement_id}/drive-access/reconcile`

Requires Linkages access. Reconciles direct Google Drive permissions against
the agreement's current workflow status. Required users are added before
stale managed users are removed, so the operation is safe to retry after a
transient Drive failure. Inherited or unrelated permissions are preserved.

### Physical signing endpoints

After Legal approval, Linkages can download an unchanged signing copy with
`GET /agreements/{agreement_id}/signing-copy?format=pdf` or
`GET /agreements/{agreement_id}/signing-copy?format=docx`. The backend compares
the Google Doc's current modification time with the Legal approval snapshot and
returns `409` if the document changed.

Linkages uploads the physically signed agreement with
`POST /agreements/{agreement_id}/versions`. Only valid PDF and DOCX files up to
25 MiB are accepted. The resulting immutable version is downloaded with
`GET /agreements/{agreement_id}/versions/{version_id}/download` by Linkages,
Legal, M&E, and the owning Researcher.

## 9. Monitoring and evaluation

### `POST /agreements/{agreement_id}/progress-updates`

Requires the authenticated user to be the agreement's Researcher. The
agreement must be `fully_executed` or `expired`.

Request:

```json
{
  "quarter": "2026-Q1",
  "notes": "Progress update notes"
}
```

Returns `ProgressUpdateOut` with status `201`. Other roles and agreements in
earlier workflow statuses receive `400` or `403`.

### `GET /progress-updates`

Requires the `me` role and returns all progress updates, optionally filtered by
`agreement_id`. Researchers do not use this portfolio read endpoint.

### `POST /agreements/{agreement_id}/deliverables`

Requires agreement visibility and M&E update permission.

Request:

```json
{
  "deliverable_type": "Joint research output",
  "target_value": 4,
  "actual_value": 2,
  "reporting_period": "2026 H1",
  "notes": "Progress notes",
  "evidence_document_id": 14
}
```

`target_value` and `actual_value` must be non-negative. Evidence documents must
belong to the same agreement. Returns `DeliverableOut` with status `201`.

### `PUT /agreements/{agreement_id}/deliverables/{deliverable_id}`

Uses the same body and permission rules as the create route. Returns the
updated `DeliverableOut`.

### `POST /agreements/{agreement_id}/values`

Requires agreement visibility and value-record permission.

Request:

```json
{
  "value_type": "Research funding",
  "amount": 125000,
  "currency": "KES",
  "source": "Signed grant",
  "reporting_period": "2026 H1",
  "approved": true
}
```

Returns `ValueRecordOut` with status `201`. M&E-created values are stored as
unapproved regardless of the submitted `approved` value.

## 10. Dashboard

Both dashboard routes require a valid token and apply the user’s agreement
scope.

### `GET /dashboard/workspace`

Returns role-specific workspace configuration, metrics, and queue records:

```json
{
  "role": "admin",
  "role_label": "System Administrator",
  "eyebrow": "Technical administration",
  "title": "Access and system administration",
  "description": "...",
  "permission_summary": "...",
  "capabilities": ["Manage users", "Assign roles"],
  "guidance": ["..."],
  "queue_title": "Recent records for administrative visibility",
  "queue_description": "...",
  "primary_action": null,
  "show_portfolio_analytics": true,
  "metrics": [],
  "queue": []
}
```

### `GET /dashboard/stats`

Returns chart-ready portfolio statistics:

```json
{
  "kpis": {
    "active_partnerships": 3,
    "pipeline_volume": 5,
    "at_risk": 1,
    "value_by_currency": [{"currency": "KES", "amount": 125000.0}]
  },
  "by_stage": [{"name": "Legal Review", "value": 2}],
  "by_type": [{"name": "MoU", "value": 4}],
  "by_risk": [{"name": "Orange", "value": 1}],
  "monthly_pipeline": [{"month": "Aug 2026", "count": 2}],
  "recent_agreements": [],
  "recently_executed": [{"id": 1, "title": "…", "partner": "…", "status": "fully_executed", "department": "…", "agreement_instrument": "MoU", "end_date": "2027-12-23", "executed_on": "2026-12-23"}],
  "ending_soon": [{"id": 2, "title": "…", "partner": "…", "status": "fully_executed", "department": "…", "agreement_instrument": "CRA", "end_date": "2027-03-01", "days_left": 68}]
}
```

`recently_executed` lists the six latest fully executed agreements;
`ending_soon` lists in-force agreements ending within 180 days (both scoped to
the caller's visible agreements).

There is currently **no** `GET /dashboard` route. A frontend calling that path
will receive `404 Not Found`. The frontend must call `/dashboard/workspace`
and/or `/dashboard/stats`, and map their response fields correctly.

## 11. Notifications

### `GET /notifications`

Requires a valid token. Returns the authenticated user’s notifications in a
cursor-paginated `{ items, next_cursor }` envelope. Optional query parameters
are `limit` (1–100, default 50), `cursor`, `unread_only=true`, and `category`.

### `POST /notifications/{notification_id}/read`

Requires ownership of the notification. Marks it as read and returns the
updated `NotificationOut`.

### `GET /notifications/unread-count`

Requires a valid token. Returns `{ "count": number }` for the authenticated
user.

### `POST /notifications/{notification_id}/unread`

Requires ownership of the notification. Marks it unread and returns the
updated `NotificationOut`.

### `POST /notifications/read-all`

Requires a valid token. Marks all of the authenticated user’s notifications
read and returns `{ "updated": number }`.

## 12. Reports and audit

### `GET /reports/agreements.csv`

Requires a valid token. Returns a scoped CSV download.

Supported query parameters:

```text
stage
status
agreement_type
department
partner_sector
expiry_from=YYYY-MM-DD
expiry_to=YYYY-MM-DD
```

The result is scoped by the authenticated user. The response includes a
`Content-Disposition` filename.

### `GET /reports/portfolio`

Returns a filter-aware portfolio snapshot scoped to the authenticated user's
authorized agreements, including totals, distributions, approved value totals
and visible agreement rows.

### `GET /reports/export.pdf` and `GET /reports/export.xlsx`

Generate filter-aware portfolio exports from the same authorization scope and
record audit events.

### `POST /reports/ai-summary`

Accepts portfolio filters as JSON and returns a server-generated narrative from
the authorized portfolio snapshot. The response marks the result as requiring
human review.

### `GET /reports/audit`

Requires `admin`, `auditor`, `executive`, or `director_linkages`.

Optional query parameter:

```text
limit=100
```

`limit` must be between 1 and 500. Returns `AuditLogOut[]`.

### External partner workspace

`POST /auth/partner-invitations/{token}/accept` accepts a single-use,
expiring invitation and creates a `partner` account. Authenticated partner
users use `GET /partner/me`, `GET /partner/agreements`,
`GET /partner/agreements/{agreement_id}`, and the partner-scoped document
download route. Confidential documents are never exposed to partner users;
internal agreement routes reject the partner role.

## Agreement ownership and personal visibility

Each agreement records `owner_id` for the assigned Researcher and `initiator_id`
for the user who created the request. Researcher/researcher accounts can only
list and open agreements where they are the owner or initiator. Linkages and
Director of Linkages accounts retain the office-wide operational view. This
scope is enforced by the backend query and detail authorization checks, not
only by frontend filtering.

## Historical data review

Linkages users can review imported historical records through:

- `GET /data-review/summary`
- `GET /data-review?status=pending_review`
- `GET /data-review/{agreement_id}`
- `PATCH /data-review/{agreement_id}`
- `POST /data-review/{agreement_id}/verify`

Imported records retain source-row metadata and remain marked `pending_review`
until a Linkages reviewer corrects the record and verifies it. Corrections and
verification actions are written to the audit log.

## Persisted scorecards

`GET /scorecards` returns authorized active-agreement snapshots. M&E and
Linkages roles can create immutable snapshots with
`POST /scorecards/{agreement_id}/recalculate`; history is available through
`GET /scorecards/{agreement_id}/history`. Definitions are read and administered
through `GET/POST /scorecards/definitions`.

## 13. Frontend integration example

```js
const API_URL = "http://127.0.0.1:8000/api";

async function api(path, options = {}) {
  const token = localStorage.getItem("accord360_token");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || `Request failed (${response.status})`);
  }
  return response.status === 204 ? null : response.json();
}

const workspace = await api("/dashboard/workspace");
const stats = await api("/dashboard/stats");
const agreements = await api("/agreements?stage=legal_review");
```

For uploads, pass `FormData` and do not manually set its `Content-Type`; the
browser must add the multipart boundary.

## 14. Routes expected by the newer frontend but not currently implemented

The following paths are present in some frontend code/contracts but are not
currently exposed by this backend:

```text
GET /directory/researchers
GET /corrections
GET /corrections/{id}
POST /corrections/{id}/respond
POST /corrections/{id}/resolve
POST /auth/forgot-password
```

Frontend developers must either use the implemented routes in this document,
or coordinate a backend change before integrating these paths. A `404` means
the route is not implemented; a `401` means the route exists but the request
did not include a valid token; a `403` means the token’s role is insufficient.

## 15. Important current naming differences

Use these backend names exactly:

| Frontend assumption | Backend implementation |
|---|---|
| `GET /dashboard` | `GET /dashboard/workspace` and `GET /dashboard/stats` |
| `GET /directory/researchers` | `GET /users/researchers` |
| `PATCH /partners/{id}` | `PUT /partners/{id}` |
| `POST /agreements/{id}/actions/{action}` | `POST /agreements/{id}/transition` with `{ "action": "...", "comment": "..." }` |
| `agreement_type` query value named `type` | `agreement_type` |
| string user IDs | integer user IDs |

When the frontend needs a route or response shape that is not listed as
implemented above, it should not silently fall back to mock data in production.
The API contract should be updated jointly and tested against `/docs`.

## Returning an agreement to the Researcher

`POST /agreements/{id}/transition` with `return_to_researcher` requires a
`comment`, which the Researcher receives. `partner_input_required: true` also
gives the drafting contact edit access to the Google Doc until it is
resubmitted. Researchers may `PATCH` `title`, `department` (school),
`term_months` and dates only in `draft_generated` and `returned_to_researcher`;
in every other status they have read-only access to the Google Doc. Notes from
internal hand-offs are returned as `null` to Researchers.

## Stopping work that will not go ahead

- `withdraw` (Researcher, own agreement): from `draft_generated`, `returned_to_researcher`, `linkages_admin_review`, `director_linkages_review` or `legal_review`, to `withdrawn`.
- `close` (Linkages Admin from `draft_generated`, `returned_to_researcher` or `linkages_admin_review`; Director from `director_linkages_review`), to `closed`.
- Both require `comment`, are final, keep the record and history, make the Google Doc read-only, and no longer count as existing work with the partner.
- `POST /partners/clearance-requests/{id}/withdraw` with `{ comment? }`: the requesting Researcher withdraws a `requested`, `needs_information`, `director_review` or `approved` request (status `withdrawn`).
- Researchers are notified when their agreement goes to Legal, is approved, and when signing starts.
- `resubmit` requires `comment`: the Researcher says briefly what they changed.

## Renewal decision and archiving

- `POST /agreements/{id}/renewal-decision` with `{ action, comment? }`, open in the last six months of a `fully_executed` agreement and while it is `expired`:
  - Researcher (own agreement): `request_renewal` or `no_renewal`, comment required.
  - M&E: `remind` (no answer yet), `refer_to_director` (comment required).
  - Director: `approve_renewal`, or `decline_renewal` (comment required).
- Agreements return `renewal_state` (`renewal_requested`, `renewal_not_wanted`, `referred_to_director`, `renewal_approved`, `renewal_declined` or `null`) and `renewal_window_open`.
- `archive` (M&E, from `expired`) is allowed only after `decline_renewal`. The old `renew` transition is removed.
- `GET /agreements` and `GET /reports/agreements.csv` accept `researcher_id` and `financial_year` (the July to June year that starts in that year, by start date).
- `GET /users/researchers` is open to M&E; `include_inactive=true` adds researchers who have left.

### Renewal journey

- `approve_renewal` starts the renewal on the same record: the term in force is saved in `terms`, `renewal_round` goes up by one, the Researcher and partner get a fresh copy of the Google Doc, and the agreement goes to `draft_generated`. From there it follows the usual path (Linkages, Director, Legal, signing).
- While `renewal_round > 0` and the agreement is not yet signed, it is a renewal: the earlier term stays in force until `end_date`.
- `POST /agreements/{id}/versions` keeps one signed copy per term (`term_number` on each version). Uploading the re-signed copy starts the new term the day after the current one ends, or today if it has already ended, and adds it to `terms`.
- `withdraw` or `close` during a renewal stops only the renewal. The agreement returns to `fully_executed` (or `expired` if its end date has passed) with `renewal_state = renewal_declined`, so M&E archives it once it ends.
- Agreement detail adds `terms: [{ number, start_date, end_date, signed_version_id }]`. Lists and the dashboard queue add `renewal_round`.

## Quarterly progress reports and open tasks

- Quarters follow the JKUAT financial year (Q1 July–September … Q4 April–June); `reporting_period` is `FY2026/27 Q1` style. A report is due 30 days after its quarter ends. Only quarters from `PROGRESS_REPORTS_FROM` (default 2026-07-01) are owed.
- `GET /agreements/{id}/progress-schedule` → `[{ period, label, starts, ends, due_date, status, days_overdue }]`, status one of `submitted`, `overdue`, `due_soon` (within 14 days of the due date), `open`, `in_progress`.
- `GET /progress-schedule/overdue` → overdue reports on the agreements the user can see, each with `agreement_id`, `title`, `partner_name`, `researcher_name`.
- `POST /agreements/{id}/progress-submissions` now requires `reporting_period` to be one of the agreement's quarters (400 otherwise), and resolves that quarter's reminders.
- The daily check (run hourly, once per day) sends the Researcher a `progress.due` task two weeks before the due date and a `progress.overdue` task after it; M&E gets `progress.overdue_watch` for information.
- `GET /notifications?open_tasks=true` lists only unresolved action notifications (the dashboards' "Needs your attention" strip).

## Agreement committee

- Uploading the first signed copy (`POST /agreements/{id}/versions`) gives the Researcher an `agreement.committee_needed` open task. Nothing is blocked while it is open.
- `PUT /agreements/{id}/committee` with `{ members: [{ name, email }] }` (1 to 50, no repeated emails) replaces the whole list, closes the task and returns `AgreementDetailOut`. Only the agreement's Researcher may call it, once the agreement is signed and until it is archived, withdrawn or closed (`409` otherwise). Members are not emailed and get no Drive access.
- Agreement detail adds `committee_members: [{ id, name, email }]` and `can_edit_committee`.
- Clearance requests accept and return `proposed_industry_domain`, required when a partner that is not in the registry yet is proposed as `Industry / Private Sector`.
- An agreement's `partnership_category` uses the `partner_type` list. It is filled in from the partner when the agreement is created. Linkages Admin can correct it with `PATCH /agreements/{id}`; `submit_to_director` records who confirmed it.
- `proposed_website` is free text (up to 500 characters). Linkages returns the request for information if it does not lead to the partner.
