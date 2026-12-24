# Shyam Residency CRM: design and contract

Real-estate (flat sales) CRM. Static site on GitHub Pages (`/docs`) -> Google Apps Script web app -> Google Sheet.
No build step, no runtime dependencies except Google Identity Services. Vanilla ES modules, Node 20+ for tests (`node --test`).
The repo is PUBLIC: never put real customer names, phones, emails, sheet IDs or secrets in it. Demo data is invented; demo phones use 90000000NN.

## 1. File ownership (never edit another owner's files)

- **A, backend**: `apps-script/{Core.js,Store.js,Auth.js,Code.js,Setup.js,appsscript.json}`, `docs/demo/seed.js`, `docs/demo/core.js` (generated), `scripts/sync-core.mjs`, `tests/core.test.mjs`, `tests/backend.test.mjs`, `tests/setup.test.mjs`, `package.json`
- **B, screens**: `docs/index.html`, `docs/css/app.css`, `docs/js/{app.js,ui.js,store.js,format.js}`, `docs/js/views/{dashboard,today,leads,pipeline,lead,visits,bookings}.js`, `docs/favicon.svg`, `tests/format.test.mjs`
- **C, access + WhatsApp + admin**: `docs/js/{config.js,api.js,auth.js,whatsapp.js}`, `docs/js/views/{signin,admin}.js`, `tests/{whatsapp,api}.test.mjs`, `README.md`, `SETUP.md`

## 2. Data (sheet tab -> columns, in this order; header row 1 has these exact keys)

Every value is a string unless noted. Dates `YYYY-MM-DD`. Timestamps ISO UTC. Empty = `""` (never "NA").

- **Leads**: id, date, source, location, name, mobile, email, requirement, budget, assignedTo (staff email), status, deadReason, remark, interest, nextAction, createdAt, updatedAt
- **Visits**: id, leadId, date, visitType, attendees, flatShown, feedback, objection, interest, createdBy, createdAt, updatedAt
- **FollowUps**: id, leadId, dueDate, remark, done (boolean), outcome, doneAt, createdBy, createdAt, updatedAt
- **Bookings**: id, leadId, flatNo, flatType, ratePerSqft, tokenAmount, tokenDate, status (`Token received|Agreement done|Cancelled`), notes, createdBy, createdAt, updatedAt
- **Activity**: id, at, by (email), leadId, type, detail
- **Staff**: email, name, role (`admin|staff`), mobile, active (boolean)
- **Templates**: id, name, body, active (boolean)
- **Settings**: key, value (value = JSON array string). Keys: sources, requirements, statuses, deadReasons, visitTypes, interestLevels

IDs: leads continue `SRP-001`; others `V-`, `F-`, `B-`, `A-`, `T-` + 4-digit sequence. Allocate from the max existing number, under the lock.
Statuses: New, Called, WIP, Site Visit Planned, Site Visit Done, Booked, Dead. These seven are fixed in code (settings.save rejects changes to `statuses`).

## 3. API

`POST <API_URL>`, header `Content-Type: text/plain;charset=utf-8` (avoids CORS preflight), body `{action, idToken, payload}`.
Reply always HTTP 200 JSON: `{ok:true,data}` or `{ok:false,error:{code,message}}`.
Codes: UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, VALIDATION, DUPLICATE, CONFLICT, BUSY, SERVER. Messages are plain English shown to users. SERVER never leaks internals.

| action | payload | data |
|---|---|---|
| bootstrap | {} | {me, today, lists, templates, staff, leads, visits, followUps, bookings} |
| lead.save | {lead, allowDuplicate?} | {lead} |
| visit.save | {visit} | {visit, lead} |
| followUp.save | {followUp} | {followUp} |
| booking.save | {booking} | {booking, lead} |
| lead.history | {leadId} | {activity:[...]} newest first |
| whatsapp.log | {leadId, templateId} | {activity} |
| staff.save (admin) | {staff} | {staff} |
| template.save (admin) | {template} | {template} |
| settings.save (admin) | {key, values:[string]} | {key, values} |
| activity.list (admin) | {limit?} | {activity} |

Rules:
- `*.save` upserts: no id = create, id = patch of only the supplied known fields. Never accept id, createdBy, createdAt, updatedAt or activity from the client on create. No delete actions.
- Edits must send the row's last seen `updatedAt`; mismatch -> CONFLICT ("Someone else changed this. Refresh and try again.").
- Every active person sees and changes all leads and can reassign them, only to active staff. A new lead belongs to its creator unless another owner is chosen. bootstrap picks up rows typed into the Leads tab that have a mobile or name but no id (Core.adoptTypedLeads): they get an id, date, status New and one Activity row. Flow: New (to call) -> Called (details to fill) -> WIP. A child row's leadId cannot change after creation.
- `staff` in bootstrap: all rows, but only admins receive colleagues' mobile numbers. `templates`: staff get active only.
- Lead validation: name required; mobile normalised to a 10-digit Indian number (strip +91/0/spaces), or 8-15 digits with leading `+` for foreign; either mobile or remark required; email format; status in list; Dead requires deadReason; field length max 5000.
- Duplicate mobile (compare across ALL leads) -> DUPLICATE unless allowDuplicate. The message names the existing lead.
- visit.save with date <= today moves lead New/Called/WIP/Site Visit Planned -> Site Visit Done; future date moves New/Called/WIP -> Site Visit Planned. Interest copied to lead when set. booking.save not Cancelled sets lead Booked; cancelling sets it to WIP.
- An admin cannot deactivate or demote the last active admin.
- Each write appends one Activity row (detail = short human text naming changed fields).

`Core.js` is PURE (no Google globals) so it runs in Apps Script, Node and the browser demo:
`var CRMCore = (function(){ ... return { handle, SCHEMA, DEFAULT_SETTINGS, DEFAULT_TEMPLATES, normaliseMobile }; })();`
`CRMCore.handle(store, ctx, action, payload)` returns data or throws `{code,message}`. `ctx = {email, now: ISO string, today: 'YYYY-MM-DD'}`.
store: `{all(tab) -> array of plain objects, insert(tab, obj), update(tab, keyField, keyValue, obj)}`. Synchronous.
handle looks up ctx.email in Staff (case-insensitive, active) itself; missing -> FORBIDDEN.
`scripts/sync-core.mjs` copies Core.js to `docs/demo/core.js` with a generated banner; a test fails if they differ.

Apps Script: doPost holds a script lock (write actions, 20 s, else BUSY). Auth.js verifies the ID token through `https://oauth2.googleapis.com/tokeninfo?id_token=` and checks aud = script property CLIENT_ID, iss, exp, email_verified; cache by SHA-256 of the token for min(5 min, remaining life). Store.js reads by header name, writes plain-text format and prefixes `'` to strings starting with = + - @ so nothing becomes a formula, and undoes it on read. Convert any Date cells back to ISO strings in Asia/Kolkata.
Setup.js: container-bound. `setup()` is idempotent: creates missing tabs + headers + default settings/templates, never makes anyone an admin, then imports from tab `Sales Tracking` once (flag in script properties). Never edits or deletes the original tabs. Setup also adds a "CRM" menu (onOpen) with "Set up / repair" and "Set client ID".

Legacy `Sales Tracking`: row 1 = group titles, row 2 = headers, data from row 3. Columns A-AA: Date(dd.mm.yyyy or Date), Lead ID, Lead Source, Location, Customer Name, Mobile Number, Email, Requirement, Budget, Assigned To (a staff NAME), Status, Dead Reason, Remark, Follow-Up Date, Fup Remarks Before Site-Visit, Visit Date, Visit Type, Attendees, Flat Shown, Customer feedback, Main objection, Interest level, Next Action, Status(2), Dead Reason(2), Next follow date, Nxt Fup till booking Remarks. Duplicate headers: use positions, not names.
Visit Date/Type/Attendees may hold several newline-separated values, one per visit -> one Visits row each; feedback/objection text is NOT split, it goes whole on the last visit. "NA" -> "". Booked if either status contains "book" (creates a Bookings row; notes = Status(2) + AA text; leave flatNo empty). Dead if either is "dead". If AA text exists for non-booked leads append it to remark. Next follow date -> open FollowUp. Unknown assignee names map to an active admin; if there is none, setup imports nothing and lists the names to add. The original name is kept in the Activity import row. Rows with no customer name are skipped. Nothing may be silently lost: unparseable dates go to remark text. setup() returns and logs a summary of counts.

## 4. Front-end module interfaces

- `config.js`: `export const CONFIG = {API_URL:'', CLIENT_ID:'', PROJECT_NAME:'Shyam Residency'}`. Empty API_URL, or `?demo=1` in the URL, = demo mode.
- `api.js`: `export async function call(action, payload)` returns data, throws `ApiError {code,message}`; `export const isDemo`. Demo mode loads `demo/core.js` (classic script) + `demo/seed.js` and runs CRMCore against an in-memory store persisted to sessionStorage (`try/catch`). Real mode: 30 s timeout, network failure code NETWORK, never auto-retries writes.
- `demo/seed.js`: `export function seed(todayISO)` returns {tabName: rows} with ~24 leads, relative dates (some overdue, today, upcoming), 3 staff (1 admin), all statuses. Demo emails `*@example.com`; admin is `admin@example.com`, staff `staff1@example.com`, `staff2@example.com`.
- `auth.js`: `init()`, `getToken()` (null if expired; token in memory only), `signOut()`, `renderButton(el)`, `onChange(fn)`, `setDemoUser(email)`, `currentDemoEmail()`. On UNAUTHENTICATED the app shows sign-in without losing typed form data where practical.
- `store.js`: `state` (bootstrap data), `load()`, `subscribe(fn)`, `save(action,payload)` calls the API and merges returned rows into state, lookups `leadById, staffName, visitsFor, followUpsFor, bookingFor`.
- `ui.js`: `h(tag, props, ...children)` DOM builder (text via textContent only, NO innerHTML with data anywhere), `toast(msg, kind)`, `openDialog({title, body, actions})` using `<dialog>`, `formDialog({title, fields, values, submitLabel, onSubmit})` where field = {name,label,type:text|tel|email|date|number|select|textarea|checkbox,options,required,hint}; shows errors inline, keeps input on failure, disables submit while saving; `icon(name)`, `emptyState(...)`.
- Each view: `export function render(container, params)`; may return a cleanup function.
- `whatsapp.js`: `openWhatsApp(lead)` (template picker dialog with editable preview, then opens `https://wa.me/<digits>?text=` with `noopener`, then logs whatsapp.log), pure helpers `waNumber(mobile)` (10 digits -> 91 prefix) and `fillTemplate(body, vars)`. Placeholders: {name} {staff} {project} {requirement} {visitDate} {flat}. An unfilled placeholder blocks opening with a clear message. UI says "WhatsApp opened", never "sent". The window must be opened synchronously in the click.
- Routes (hash): `#/`, `#/calls`, `#/today`, `#/leads`, `#/pipeline`, `#/lead/SRP-001`, `#/visits`, `#/bookings`, `#/admin` (admin only).

## 5. Visual direction

A working sales desk, used mostly on phones between site visits. Calm, dense, quick. Light and dark (prefers-color-scheme + toggle).
CSS variables on `:root`: `--bg --surface --surface-2 --text --muted --line --accent --accent-text --ok --warn --danger --info --radius`. Accent is a deep marigold from the original sheet used sparingly (primary action, active nav), over cool neutral slate; dark green for Booked. System font stack, tabular numerals. No gradients, glass, emoji or decorative cards-in-cards.
Class vocabulary shared by B and C: `.btn .btn-primary .btn-quiet .btn-danger .card .table .field .badge .badge--{new,wip,planned,done,booked,dead} .tabs .toolbar .stack .row .muted .empty`.
Desktop: left sidebar. Phone (<768px): bottom nav with 5 items, tables become lists, tap targets 44px. Everything keyboard usable with visible focus; pipeline drag has a "Move to" select alternative. WCAG AA contrast. No horizontal page scroll at 360px.
Today screen is the heart: overdue, due today, next 7 days; one tap to Call (`tel:`), WhatsApp, Mark done (asks outcome and optional next follow-up date).
