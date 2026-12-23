# UI polish audit — 2026-12-23

Viewport 1568×665 (desktop) unless stated. Every item gets fixed in one pass; tick when verified in the browser.

## Root cause of the "content on the edge" family
`frontend/src/styles.css` (802 lines, many single lines of 2–9k chars) gives the base `.panel` **no padding** (line 190). Padding is added per component: `.panel-head { padding: 19px 20px 0 }` (line 196), `.data-panel-body { padding: 0 20px 20px }` (line 753, used by only 2 pages), and one-off rules such as `.review-layout > .panel`. Any panel content that isn't wrapped in `.panel-head`/`.data-panel-body` therefore touches the border: A1, D6, D8, PT5, DR1, DR3, LG5, RE1. `.panel-head` alone is defined 7 times. Fix centrally: default `.panel` padding token + an explicit full-bleed variant for edge-to-edge tables, plus one spacing scale (G8, A4) and one empty-state component (G4, PT9).

## Public: Landing page (`/`)
- [x] L1 Section content left edges don't line up: hero 201px, white sections 231px, grey (`.public-section` alt) 238px, footer 210px. One shared container width/padding.
- [x] L2 "Supported collaboration instruments": 3 cards in a 4-col grid → empty 4th slot on the right.
- [x] L3 Instruments listed (MoU / Memorandum of Agreement / CRA) don't match the app's instruments (MoU / CRA / CA / Other).
- [x] L4 Lifecycle: 7 step cards in a 5-col grid → orphan row of 2 with 3 empty slots.
- [x] L5 "Exception path" callout is centred and narrower than the step grid above it; should align left with the grid.
- [x] L6 FAQ grid: opening one item stretches its row neighbour into a tall empty box (needs `align-items: start`). Native ▶ markers unstyled.
- [x] L7 Green "Access your workspace" CTA band touches the grey section above (0px gap) and is wider than the content column (starts ~119px vs 136px).
- [x] L8 Footer still says "Demonstration data for prototype purposes".

## Public: auth & account-state pages
- [x] P1 `/forgot-password` is unstyled: card pinned to the left edge, logo text overlapping ("360 / ACCORD360 / JKUAT PARTNERSHIPS"), raw browser input, developer copy ("The current backend does not expose a password-reset endpoint…").
- [x] P2 Account-state cards (`/verify-email`, `/pending-review`, `/suspended`, `/password-reset-success`, `/access-denied`, 404): icon and kicker label sit side-by-side off-centre, kicker dropped below the icon baseline — should stack centred.
- [x] P3 Login left panel uses a green "A" placeholder logo; landing/app use the JKUAT crest.
- [x] P4 Login inputs: autofill background stops ~10px short of the field's right edge (input narrower than its wrapper).

## Linkages Admin dashboard (`/linkages/admin`)
- [x] A1 "New partner & collaboration clearances" panel has 0px padding — empty text "No partner clearances are waiting for you." sits flush on the left edge and 7px from the bottom. Uses a plain-text empty state while every other panel uses the icon empty state.
- [x] A2 5 KPI cards in a 4-col grid → "Expired" orphaned alone on row 2.
- [x] A3 KPI icons don't match meaning: Portfolio uses a warning triangle, Approved by Legal a gauge.
- [x] A4 Gaps between stacked panels inconsistent: 18, 18, 36, 36, 36, 40px.
- [x] A5 Four empty queue panels (~165px each) stacked — lots of dead space; compact empty state when count is 0.
- [x] A7 (all dashboards) Panel-to-panel spacing should come from one stack gap token.
- [x] A6 "Agreements by status" bar colour (dark green) doesn't match the brand lime used elsewhere; 12 rotated x-labels are cramped.

## Agreement register (`/agreements`)
- [x] R1 Filter panel inner padding (~12px) tighter than the Records panel header (20px); filter row 2 has "All researchers" / "All financial years" stretched to half-width each while row 1 has 7 equal selects — uneven grid.
- [x] R2 "Reference" column shows the title in tiny grey text, smaller and lighter than the partner name — the agreement title should be the primary (link) text; header should read "Agreement".
- [x] R3 Developer copy: "Search and filter records scoped by the authenticated backend role", "Backend-enforced role and agreement scope".

## Agreement detail (`/agreements/:id`)
- [x] D1 Sticky summary strip leaves a gap under the topbar when scrolled — content (e.g. "Google Drive access" heading) shows through above it; it also covers the top of content beneath.
- [x] D2 Summary strip: long school name wraps to 3 lines ("College Of Engineering And Technology (COETEC)") making the strip tall; title-casing bug ("Of", "And").
- [x] D3 Overview repeats every field already shown in the summary strip (status, school, researcher, dates).
- [x] D4 Overview still shows "Drafting document — the live copy for this drafting cycle" after the agreement is fully executed.
- [x] D5 Workflow tab: every step's subtitle is the placeholder "Workflow status"; "The nine-status Accord 360 workflow" is jargon; terminal "Fully executed" uses a spinner/refresh icon instead of a check; timeline card is full-width with content hugging the left (80% empty).
- [x] D6 Documents tab: the signed-file `.document-row` card sits 1px from the panel's left/right/bottom edges (`.data-panel` padding 0) → doubled borders, no breathing room.
- [x] D7 Documents tab: badge shows raw enum "Final_Locked".
- [x] D8 Review tab: both `.legal-comparison-panel` cards have 0 padding — "Review" / "Hand-off history" headings and timeline dots touch the left and top edges.
- [x] D9 Review tab hand-off labels are title-cased enums ("Send To Legal", "Submit To Director", "Return To Linkages Admin").
- [x] D10 Progress tab (non-researcher): progress panel takes 2/3 width with an empty right column; the "will be prepared…" message is set in a larger font than everything else; "Submitted progress" empty state has a stray vertical timeline line.
- [x] D11 Status history and Review hand-off history are near-duplicate timelines.

## Partners (`/partners`, `/partners/:id`, `/partners/:id/verify`)
- [x] PT1 Partner detail heading sizes are inconsistent on one page: "Institution overview"/"Data readiness" 24px, "Agreement history" 14.4px, "Primary contact"/"Portfolio" 12.16px.
- [x] PT2 Partner detail "Agreement history": REFERENCE column is blank for every row.
- [x] PT3 Partner detail field "Status: active" lowercase while the badge says "Active".
- [x] PT4 Website and "also known as" captured at clearance are not shown anywhere on the partner profile.
- [x] PT5 Verify page "Accountability trail / Review decision history" panel has 0px padding — kicker + heading flush on the left edge, 6px from top.
- [x] PT6 Verify page developer copy: "The backend currently exposes partner master data but not a dedicated verification-evidence endpoint." and "…creates an agreement with researcher_user_id. It is not a partner-profile field in the current API."
- [x] PT7 Verify page "Institutional record" card stretched to the right column's height → bottom half empty.
- [x] PT8 Verify page offers "Mark active" on a partner that is already Active.
- [x] PT9 Empty-state sentences ("No review decisions…", "will be prepared…") render at ~15-16px, larger than surrounding body text (13px) — one empty-state style everywhere.

## Partner clearances (`/clearance-requests`)
- [x] CL1 "Proposed collaboration" text and the "Likely instrument" label below it have no spacing between them.
- [x] CL2 Status "Used" is internal jargon (→ "Agreement created").
- [x] CL3 Decision history entries show raw verbs ("Approve", "Submit").

## Global layout
- [x] G1 Main content width jumps between 1257px and 1272px depending on whether the page scrolls (scrollbar appears) → cards shift sideways when a <details> opens or data loads. Use `scrollbar-gutter: stable`.

## Templates (`/templates`)
- [x] T1 "Share it with the Accord 360 service account as Editor" — doesn't show the service-account email to share with (copyable).
- [x] T2 Form doesn't clear after adding; new templates default to Inactive.

## Help (`/help`)
- [x] H1 Search box and article grid only use the left ~half of the page (≈670px of 1257px) — right half empty.
- [x] H2 Article copy is outdated (mentions uploading intake/legal drafts and in-app Legal comments; the app now drafts in Google Docs).
- [x] G2 Topbar search appears on some pages and not others (hidden on Partners, Researchers, Templates, Notifications…) → the topbar layout changes between pages.
- [x] G3 Pages reachable but missing from the role's sidebar (no active nav item when on them): Admin → `/monitoring`, `/researchers`, `/relationship-exceptions`, `/reports`.
- [x] G4 Three different empty-state styles: (a) icon + bold title + caption, (b) plain small grey sentence centred, (c) icon inline-left of text (`/relationship-exceptions`), plus (d) unpadded plain text (clearance panel). Unify on (a), compact variant for dashboards.
- [x] G5 Notifications dropdown: header says "0 unread" yet every item shows a coloured dot that reads as "unread"; "Mark all read" still active at 0; list scrollbar sits flush against the dropdown edge.
- [~] G6 (partial: chosen date echoed in app format; the native picker keeps the browser locale) Date inputs render US "mm/dd/yyyy" (Reports expiry filters) — app formats dates "23 Dec 2026" elsewhere.

## M&E dashboard (as seen by Admin)
- [x] M1 Count badge appears on "Overdue progress reports" only, not on "Ready to archive"/"Expiry watch".
- [x] M2 Search sits alone in its own card between KPIs and panels — wasted band.

## Researchers (`/researchers`) & Relationship guidance (`/relationship-exceptions`)
- [x] RS1 Relationship guidance empty state is a short inline row inside a tall card (style (c) above).

## Reports (`/reports`)
- [x] RP1 "Partner sector" is a free-text input while partner type is a fixed list everywhere else.
- [x] RP2 "1 agreement match the current filters" grammar.

## Director dashboard (`/linkages/director`)
- [x] DR1 Same 0-padding clearance panel as A1.
- [x] DR2 Two KPI rows in different visual styles (row 1 large with icons; row 2 smaller, no icons, tinted). "Approved by Legal" uses a different icon here than on the Admin dashboard.
- [x] DR3 Portfolio composition table: runs 1px from the panel's left/right edges while the header above is padded 20px; 21px empty strip under the table; category shown in ALL CAPS ("UNIVERSITY").
- [x] DR4 Chart colours inconsistent (dark green bars, blue bars, green line); single-category horizontal bar chart is very tall with one fat bar.
- [x] DR5 "Workflow delays" / "Strategic relationships" use the plain-sentence empty state (style b).
- [x] DR6 "Awaiting Director decision" — the Director's actual work queue — is the last panel at the very bottom, below charts and a reading guide.
- [x] DR7 Section-heading icons sit above the text baseline (e.g. "Partners and agreement instruments", "Renewal watch").
- [x] G7 Legal and M&E sidebars have no Help link (Admin, Director, Researcher do).
- [x] G8 Gaps between page sections vary page-to-page: header→first block 22px; then 14/15/16/18/36/40px between blocks. One spacing scale.

## Legal (`/legal`, `/legal/queue`, `/legal/:id`)
- [x] LG1 **Data bug**: Review queue lists the Fully Executed agreement and counts it as "In Legal review 1 / Within 21-day SLA 1"; Legal dashboard says the queue is empty. "Legal approved" shows 0 though Legal approved it.
- [x] LG2 Queue "Owner / Researcher" shows "Unknown initiator" although the researcher is known.
- [x] LG3 Queue copy "Backend workflow records", "available within your server-enforced scope"; page has no subtitle unlike every other page.
- [x] LG4 Legal's agreement view offers "Open in Google Docs" after Legal's Drive access has been revoked.
- [x] LG5 Same 0-padding Review/Hand-off panels as D8.

## Researcher (`/researcher`, `/agreements/new`, `/clearance-requests`)
- [x] RE1 Home: the agreements table card has no header/title — table header row sits on the card's top edge (the clearance card above has a title).
- [x] RE2 Sidebar says "My agreements", page title says "My collaborations".
- [x] RE3 Topbar identity shows the truncated department ("College of Engineering and Technol…") where other roles show their role.
- [x] RE4 Propose form: single-line input and the textarea beside it have different heights → row looks misaligned.
- [x] RE5 Progress tab shows "Submit an update" form even though no progress sheet exists.

## Responsive (≤ 750px)
- [x] MB1 KPI cards stack one per row at ~130px each → 4 KPIs fill 1.5 screens; use 2 columns on phones.
- [x] MB2 Agreement register: 9 full-width filter selects stack before the first record (≈2 screens of scrolling) — collapse into a "Filters" toggle.
- [x] MB3 Agreement summary strip at tablet width hides 4 of 7 fields (dates disappear) yet keeps an empty 221px 4th column.
- [x] MB4 Login on mobile: the hero image panel fills the first screen; the sign-in form is below the fold.
- [x] MB5 Page side padding 16px on phones while cards have 20px inner padding — fine, but topbar title wraps to 2 lines ("Monitoring & Evaluation / Workspace").

## Dialogs
- [x] DL1 Signed-scan upload uses a native `window.confirm()` instead of the app's dialog component.

## Fix pass (2026-12-23)

All items above were fixed in one pass. Most come from a single CSS "polish layer" at the end of `frontend/src/styles.css` (spacing tokens `--panel-pad` / `--stack-gap`, default panel padding, full-bleed tables with padded first/last cells, one empty state plus a compact variant, `scrollbar-gutter: stable`). The rest are page-level JSX and copy changes.

Verified in the browser for all five roles, the public pages, a 400px phone frame and a 900px tablet frame. `npm run check` and `npm run test:mock` both pass.

Notes:
- G6: native date inputs still show the browser's locale format; the chosen date is echoed next to the label in app format ("23 Dec 2026").
- D11: Review now shows only the latest hand-off and links to Status history, which is the single full trail.
- PT4: website and other names come from the partner's cleared clearance request (`website` / `aliases` on `GET /partners`).
- T1: new `GET /templates/sharing` (Linkages Admin) returns the service-account email.
- LG1: the Legal queue now filters on `status == legal_review`; it used to send an ignored `stage` param and listed every agreement. The four unused legacy modes of `WorkflowQueue` were removed.
- DL1: the signed-upload confirm is now an in-app dialog. It was not clicked through again because no agreement is currently awaiting signatures.
