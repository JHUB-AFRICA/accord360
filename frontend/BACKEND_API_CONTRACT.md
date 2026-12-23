# Accord360 Frontend Integration Contract

The detailed source of truth is [`API_ENDPOINTS.md`](./API_ENDPOINTS.md). This document explains how the frontend uses that contract.

## Contract boundary

All real backend calls are implemented in `src/lib/backend.js`. UI pages import named functions from that module rather than assembling endpoint paths themselves.

## Exact naming corrections

| Frontend operation | Implemented backend route |
|---|---|
| Workspace dashboard | `GET /dashboard/workspace` |
| Portfolio statistics (incl. `recently_executed`, `ending_soon`) | `GET /dashboard/stats` |
| Researcher directory | `GET /users/researchers` |
| Partner identity extras | `GET /partners` rows include `website` and `aliases` (nullable), taken from the partner's latest approved or used clearance request |
| Update partner | `PUT /partners/{partner_id}` |
| Review partner | `POST /partners/{partner_id}/review` and `GET /partners/{partner_id}/reviews` |
| Existing-partner preflight | `GET /partners/{partner_id}/relationship-check` |
| Partner & collaboration clearance | `GET/POST /partners/clearance-requests`, `PUT /partners/clearance-requests/{id}`, `POST /partners/clearance-requests/{id}/action` |
| Relationship guidance | `GET/POST /partners/relationship-exceptions`, `POST /partners/{id}/action` |
| Template library | `GET /templates`, `GET /templates/fields`, `GET /templates/sharing` (Linkages Admin: `{ service_account_email }` to share master Docs with), `POST /templates`, `POST /templates/{template_id}/activate`, `POST /templates/{template_id}/deactivate`, `GET /templates/{template_id}/download` |
| Configuration | `GET/POST /configuration`, `PATCH /configuration/{key}` |
| Reference data | `GET /reference-data`, `POST/PATCH /reference-data` |
| Perform workflow action | `POST /agreements/{agreement_id}/transition` with `{ action, comment, partner_input_required? }` |
| Filter agreement type | Query parameter `agreement_type` |
| User and record IDs | Integers |
| Audit report | `GET /reports/audit` |
| Agreement export | `GET /reports/agreements.csv` |
| Portfolio report | `GET /reports/portfolio` |
| Researcher progress update | `POST /agreements/{agreement_id}/progress-updates` |
| M&E progress read view | `GET /progress-updates` |
| Generated reports | `GET /reports/export.pdf`, `GET /reports/export.xlsx`, `POST /reports/ai-summary` |
| Google Drive access health | `GET /agreements/{id}/drive-access` |
| Google Drive access repair | `POST /agreements/{id}/drive-access/reconcile` (Linkages only) |
| Retry background Google Doc setup | `POST /agreements/{id}/drive/retry` (Researcher owner or Linkages Admin; agreement fields `drive_status`, `drive_error`) |
| Notification timeline | `GET /notifications` with cursor, unread, and category filters |
| Notification unread count | `GET /notifications/unread-count` |
| Notification read state | `POST /notifications/{id}/read`, `POST /notifications/{id}/unread`, `POST /notifications/read-all` |

## Agreement type values

The current backend accepts only:

- `MoU`
- `CRA`
- `CA`
- `Other`

The frontend does not submit `MoA` until the backend schema is changed.

## Role-scoped Phase 4 UI

The authenticated UI exposes four workspaces only: `researcher`, `linkages`,
`legal`, and `me`.

- Researcher: own agreements, dynamic FieldDefinition-driven intake, and
  quarterly progress notes for fully executed or expired agreements. No file
  upload controls are rendered.
- Linkages: all agreements, template management, placeholder validation,
  authoring guide, corrected drafts, and signing workflow.
- Legal: all agreements and version-scoped comments. No file upload controls
  are rendered or authorized.
- M&E: portfolio progress/expiry view and Update/Archive actions only for
  expired agreements.

## Workflow actions

The frontend submits only these transition actions:

- `submit`
- `approve_department`
- `return_correction`
- `approve_linkages`
- `send_legal`
- `approve_legal`
- `approve_dvc`
- `return_dvc`
- `submit_vc`
- `record_vc_signature`
- `mark_signed`
- `activate`
- `renew`
- `close`
- `archive`
- `reject`

The frontend applies role and state visibility for usability. The backend remains the security authority.

### Returning to the Researcher

- `return_to_researcher` requires `comment`; the Researcher receives it.
- `partner_input_required: true` is accepted only with `return_to_researcher`. It lets the drafting contact edit the Google Doc until the agreement is resubmitted.
- Researchers may `PATCH /agreements/{agreement_id}` with `title`, `department` (school), `term_months`, `start_date` and `end_date`, only in `draft_generated` and `returned_to_researcher`.
- Researchers have read-only Google Doc access in every other status.
- For Researchers, `classification_note` and the comments of internal hand-offs are returned as `null`.

## Multipart document uploads

The general agreement-version upload flow is restricted by the backend status
matrix. Legal is never an upload role. Linkages handles legal draft, corrected
draft and final signed uploads through the version endpoint; the Researcher
intake form does not accept files.

Where a legacy document endpoint remains available, the frontend sends
`FormData` with:

- `file`
- `document_type`
- `version`
- `confidentiality`
- `is_official`

It does not set `Content-Type` manually, allowing the browser to supply the multipart boundary.

## Physical signing flow

After Legal approval, Linkages may download the unchanged signing copy with:

- `GET /agreements/{agreement_id}/signing-copy?format=pdf`
- `GET /agreements/{agreement_id}/signing-copy?format=docx`

The authenticated backend verifies the Google Doc has not changed since Legal's
approval. Linkages uploads the physically signed file through
`POST /agreements/{agreement_id}/versions`; only PDF and DOCX files up to 25 MiB
are accepted. The resulting immutable version is downloaded through
`GET /agreements/{agreement_id}/versions/{version_id}/download` by Linkages,
Legal, M&E, and the owning Researcher.

## Unsupported backend capabilities

No production request is sent to:

- `/dashboard`
- `/directory/researchers`
- `/auth/forgot-password`
- `/auth/register-partner`
- `/me/reports`
- `/agreements/{id}/actions/{action}`

Correction records are implemented through `GET /corrections`,
`GET /corrections/{id}`, `POST /corrections/{id}/respond`, and
`POST /corrections/{id}/resolve`.

Template, configuration and reference-data routes are implemented and are
centralized in `src/lib/backend.js`.

Partner workspace routes are implemented through invitation acceptance at
`POST /auth/partner-invitations/{token}/accept`, then `GET /partner/me`,
`GET /partner/agreements`, and the partner-scoped document download route.

The related UI either maps to implemented agreement data or clearly displays that backend support is pending.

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

## Agreement committee and partner types

- `PUT /agreements/{id}/committee` with `{ members: [{ name, email }] }` replaces the committee. Researcher (own agreement) only, once signed. Detail returns `committee_members` and `can_edit_committee`; the page shows the form from those, never from the role.
- `GET /reference-data?category=industry_domain` lists the industries. Partners carry `industry_domain` and clearance requests `proposed_industry_domain`, both required for `Industry / Private Sector`.


## DVC RPE (read-only executive)

Role `dvc_rpe` lands on `/executive` (`pages/ExecutiveOverview.jsx`), built only from `GET /dashboard/workspace`, `GET /dashboard/stats` and `GET /reports/agreements.csv`. It can open agreements read-only (no Documents/Review tabs); the backend returns no actions, no Doc link, and `403` on version downloads.
