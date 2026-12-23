# Linkages Portfolio, Partner Intelligence and Executive Workspaces

**Status:** The Partner & Relationship Clearance policy below is agreed for
implementation. Other items remain planning work until explicitly approved.

## Purpose

Create one dependable institutional-partnership information foundation that
supports operational workflow, portfolio management, monitoring and executive
oversight without duplicating or contradicting data between workspaces.

The shared principle is:

```text
Partner profile = who the external institution is
Agreement = the legal relationship with that institution
Workspace = a role-specific view of the same authorised data
```

## Current foundation already implemented

- Separate **Linkages Admin** and **Director of Linkages** roles.
- Researcher → Linkages Admin → Director → Legal workflow gate.
- Admin classification before an agreement can reach the Director.
- Agreement instrument captured from the agreement request (for example MoU,
  CRA, CA).
- Director portfolio matrix and charts with drill-down to the agreement
  register.
- Agreement-register filtering by partner category and agreement instrument.

The Director page should be named **Director of Linkages Workspace** rather
than “Approval workspace.”

## Shared information model to establish

### 1. Partner master data

The Partner Registry becomes the authoritative source for partner identity and
classification.

| Field | Purpose | Data rule |
|---|---|---|
| Verified legal name | Identifies the institution | One canonical value |
| Known aliases | Prevents duplicate partner records | Reviewed by Linkages |
| Partner type | University, County Government, National Government / GoK, Industry, Research Institution, NGO / Development Partner, International Organisation, Other | Controlled list |
| Country | Partner's legal/home country | ISO country code selected from a searchable list |
| Region and sub-region | Enables geographic reporting | Derived from country; not free text |
| Optional identity evidence | Registration number, official domain, institution code | Used for de-duplication where available |
| Verification / enrichment status | Shows whether reporting fields are complete | Linkages-managed |

Country is the source of truth. For example, selecting **Japan** automatically
sets **Asia** and **East Asia**. Users do not manually type a region.

The registry is owned by Linkages. Researchers may propose an institution but
must never directly create, merge, or edit a canonical Partner record.

### 2. Agreement data

| Field | Purpose |
|---|---|
| Partner | Links the agreement to the verified partner profile |
| Agreement instrument | MoU, CRA, Contract, NDA, LoI, other approved instrument |
| Workflow and lifecycle status | Shows current responsibility and whether the relationship is live |
| Dates | Supports expiry, active status and trend reporting |
| Partner classification snapshot (future) | Preserves country/type at execution for historical reporting if required |

## Reporting language

Use the following terms consistently:

- **Partner type**: who the external organisation is.
- **Country / region**: where the partner is legally based.
- **Agreement instrument**: the legal framework, such as an MoU or CRA.
- **Portfolio**: all authorised agreements in a selected scope.
- **Active portfolio**: agreements in force and not expired/archived.
- **Pipeline**: agreements still moving through review or signing.

This enables questions such as:

> How many active MoUs does JKUAT have with Asian universities?

The answer is calculated from:

```text
partner type = University
partner region = Asia
agreement instrument = MoU
agreement lifecycle = active (or all, if explicitly selected)
```

## Planned capabilities and sequence

### Phase 0 — Initial relationship baseline

Before the system prevents duplicate institutional relationships, Linkages
must create a reliable baseline from the agreements it already holds. The
initial import is an **agreement register import**, from which the first
Partner Registry is formed; it is not a separate registry that the office must
already possess.

1. Collect all currently active agreements and all agreements still in review,
   approval, signing, or execution.
2. Extract the external institution from each agreement and group likely
   duplicate names for Linkages review.
3. Create one canonical Partner profile for each verified institution, retain
   known aliases, and link every imported agreement to it.
4. Record each agreement's real lifecycle status and dates. Existing live or
   pending agreements are the records that must block a new direct request.
5. Reconcile the baseline with Linkages before enabling hard duplicate-request
   enforcement. Historical/expired agreements can be backfilled progressively
   afterwards.

An incomplete baseline cannot reliably prevent duplicates: an active agreement
that was never imported is invisible to the safeguard.

### Phase 1 — Taxonomy and partner data quality

1. Confirm the final controlled partner-type and agreement-instrument lists.
2. Add country selection and derived region/sub-region to the Partner Registry.
3. Add verified legal name, aliases and duplicate-review support.
4. Create a Linkages data-quality queue for incomplete or potentially duplicate
   partners.
5. Backfill existing partners progressively; do not invalidate existing
   agreements.

**Usability rule:** existing records remain usable. Missing information is
shown as **Not classified** rather than hidden from reports.

### Phase 2 — Agreement Register and Partner Registry intelligence

1. Add Agreement Register filters for partner type, country/region, agreement
   instrument, lifecycle/workflow status, department and dates.
2. Show partner type and country/region in the register where useful.
3. Add partner registry summary columns/cards:
   - total agreements;
   - active agreements;
   - pipeline agreements;
   - instruments held with that partner;
   - latest agreement activity.
4. Make every count drill into a pre-filtered agreement list.

### Phase 3 — Institutional Relationship Guard

**Agreed policy: Partner & Relationship Clearance.** A researcher must obtain
Linkages clearance before an agreement draft is generated. This replaces any
flow in which a researcher can directly add a Partner or start a draft solely
because an automated name search found no match.

```text
Search and suggested matches
  -> researcher selects a likely Partner, or says none is correct
  -> progressive identity evidence is collected when needed
  -> researcher submits a clearance request (no Partner or Agreement is created)
  -> Linkages Admin verifies identity and existing relationships
  -> approved one-time clearance
  -> researcher generates the linked Agreement draft
```

#### Researcher experience

1. The researcher begins by typing an institution name. The system searches
   verified names and aliases and shows possible matches as suggestions.
2. Selecting a suggestion does **not** assert that an agreement exists; the
   registry is an institution directory, while linked Agreement records tell
   the system whether a relationship is live.
3. If no suggestion is correct, progressively reveal a proposed-partner form:
   official/legal institution name, country, organisation type, official
   website, contact name/title/official email, and any known aliases,
   registration number, or institutional identifier.
4. The researcher submits a **clearance request**, not a Partner creation and
   not an Agreement request. No agreement draft is available at this stage.

#### Linkages Admin decision

Linkages Admin performs the human verification that an automated name match
cannot safely make, using the submitted evidence, existing agreements,
canonical names, aliases, official web domains, and institutional records.

| Finding | Admin outcome |
|---|---|
| Existing Partner; no live/pending agreement | Link the clearance to the existing Partner and approve it. |
| Existing Partner; live/pending agreement | Send the same clearance, including the proposed scope, to the Director for relationship guidance. The researcher never sees the other agreement's contents. |
| Genuinely new institution | Create the verified canonical Partner profile, record aliases/evidence, link it to the clearance, then approve it. |
| Identity or evidence uncertain | Return the clearance for clarification; do not create a duplicate Partner record. |

#### Enforcement and exception controls

- Blocking statuses are Admin review, Director review, Legal review, signing,
  and fully executed agreements that have not expired. Expired and archived
  agreements remain historical records and normally do not block a new request.
- An approved clearance is one-time, bound to the requesting researcher and
  verified Partner, and is consumed by the first agreement draft it authorises.
  It cannot be reused for another institution or agreement.
- A live relationship uses the controlled clearance workflow: researcher
  describes the proposed work -> Linkages Admin verifies the partner and routes
  it -> Director decides whether a separate agreement may proceed. One
  approved clearance is linked to one resulting agreement.
- The backend enforces clearance consumption when creating the agreement. UI
  messages and search suggestions are guidance, not the security boundary.
- Researchers see only a non-sensitive indication that JKUAT has an existing
  relationship unless their authorised role permits more detail.

### Phase 4 — Director of Linkages Workspace

**Implementation status (December 2026):** initial dashboard intelligence is
implemented: active/pipeline/expiry snapshot, partner-category × instrument
composition, six-month request trend, workflow bottlenecks, multi-agreement
partner concentration, classification health, and authorised register
drill-downs. Country/region composition, returned-work ageing, signing
thresholds, and progress-update health remain future refinements.

**Agreed role boundary:** the Director is the final Linkages decision-maker,
not an operational administrator. Linkages Admin owns ordinary agreement
edits, Partner verification and data-quality work, templates, signing
coordination, and registry maintenance. The Director may view and drill into
authorised information, return work to Linkages Admin with a required comment,
approve an Admin-classified agreement for Legal review, and approve or decline
Relationship Exception Requests. The Director must be the only Linkages role
able to send an agreement to Legal.

Evolve the current portfolio panel into a decision dashboard:

1. Portfolio snapshot: total, active, pipeline, awaiting Director decision,
   awaiting Legal, ready for signing, expiring soon.
2. Relationship composition: partner type × agreement instrument, country and
   region views.
3. Bottlenecks: time in Admin/Director/Legal stages, returned work and stalled
   signing.
4. Strategic relationships: partners with multiple active agreements,
   multiple instruments and highest portfolio concentration.
5. Portfolio health: expiry risk, inactive agreements, missing progress
   updates and incomplete partner data.
6. Drill-down from every number/chart into the authorised agreement register.

#### Agreed attention signals

- **Renewal Watch:** an active agreement enters this category six months
  before expiry. The term supplied in the request starts counting only when the
  final signed copy is uploaded; its upload date is the activation date used to
  calculate expiry. The dashboard should distinguish 0–30, 31–90, and 91–180
  days to expiry, alongside expired agreements awaiting renewal or closure.
- **Workflow Delays:** an agreement is flagged after it has spent more than
  seven days in its current workflow stage. The clock starts at the stage
  transition and must not reset when an unrelated edit or note updates the
  agreement. Delays are grouped by the responsible stage: Linkages Admin,
  Director decision, Legal review, or signing.

### Phase 5 — M&E Workspace

Reuse the same partner and agreement classifications, but focus on delivery:

- progress-report completion and overdue reports;
- outcomes/performance by partner type, country/region and instrument;
- expiry and renewal risk;
- agreements with no recent activity;
- overlapping commitments with the same partner;
- data-quality exceptions that affect monitoring.

### Phase 6 — DVC Dashboard (future, read-only)

The DVC dashboard is deliberately not an operational workspace. It will be a
read-only executive view of authorised aggregates and permitted drill-downs:

- portfolio size, active agreements and pipeline;
- strategic distribution by partner type, country/region and instrument;
- top institutional relationships;
- trends, bottlenecks and expiry risk;
- approved relationship exceptions;
- high-level performance/outcome indicators when M&E data is available.

No workflow actions, approvals, edits or document controls are included for
the DVC role.

## Non-negotiable robustness safeguards

- Use controlled values and backend validation for partner type, country and
  agreement instrument.
- Store ISO country codes; derive region/sub-region from maintained reference
  data.
- Maintain a visible **Unknown / Not classified** reporting bucket.
- Audit all classification changes and relationship-exception decisions.
- Use partner identity checks, aliases and review queues to reduce duplicate
  partner records.
- Index common reporting/filter fields as data grows.
- Apply existing role and agreement-scope controls to all lists, counts and
  drill-downs.
- Treat historical snapshots as a later enhancement if reports must preserve
  the classification that existed when an agreement was executed.

## Decisions required before implementation

1. Confirm the final partner-type list and whether GoK and County Government
   must always be separate.
2. Confirm the final agreement-instrument list.
3. Confirm which agreement statuses block a new researcher request.
4. Confirm whether all repeats require Director approval or whether defined
   cases may be handled by Linkages Admin.
5. Confirm which details of an existing relationship a researcher may see when
   their request is blocked.
6. Confirm whether partner classification is required before Admin → Director
   hand-off, before Legal hand-off, or at both points.
7. Confirm the historical-reporting policy: current partner profile only, or
   agreement-level classification snapshots at execution.

## Implementation boundary

Do not begin any phase in this document until the product owner says **OK** to
the selected phase and its policy decisions.
