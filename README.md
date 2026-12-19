# HIVE ERP

A web ERP for HIVE Interiors, an interior fit-out company in Bangladesh. It covers:
- the sales pipeline;
- BOQ (ported from HIVE Quant) and the Bill costing chain;
- projects, with Gantt timelines and tasks;
- purchase, inventory and approvals;
- double-entry accounts, with a sync API;
- HR and payroll, with GPS check-in.

| | |
|---|---|
| Live (Cloudflare Workers) | https://hive-erp.arafatanam.workers.dev (needs a database connected: see [§10](#10-hosting-on-cloudflare)) |
| Repository | https://github.com/arafatanam/HIVE-ERP (public, `main`) |
| Scope | [SCOPE_OF_WORK.md](SCOPE_OF_WORK.md) |
| Next session | [NEXT_STEP_PROMPT.md](NEXT_STEP_PROMPT.md) |
| Code map | `graphify-out/` (local only, git-ignored): see [§12](#12-code-map-graphify) |
| Flowchart | https://claude.ai/artifact/Cr867S2izc2sEDGpEerK7F |

---

## Contents

1. [Stack](#1-stack)
2. [Repository layout](#2-repository-layout)
3. [Running locally](#3-running-locally)
4. [Configuration](#4-configuration)
5. [Database layer](#5-database-layer)
6. [Request lifecycle, auth and permissions](#6-request-lifecycle-auth-and-permissions)
7. [The doctype framework](#7-the-doctype-framework)
8. [Cross-cutting engines](#8-cross-cutting-engines): approvals, ledgers, numbering, audit, notifications
9. [Modules](#9-modules)
10. [Hosting on Cloudflare](#10-hosting-on-cloudflare)
11. [HTTP API and integrations](#11-http-api-and-integrations)
12. [Code map (graphify)](#12-code-map-graphify)
13. [Testing](#13-testing)
14. [Conventions and rules](#14-conventions-and-rules)
15. [Known gaps](#15-known-gaps)

---

## 1. Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16.5** (App Router, Turbopack), **React 19.3**, TypeScript 5.9 | Server Components for pages, Server Actions for writes, Route Handlers for the HTTP API. In this version `params`, `searchParams` and `cookies()` are async. |
| Database | **PostgreSQL** | Locally: **PGlite** (Postgres compiled to WASM, embedded, stored in a folder). In production: any PostgreSQL, through **node-postgres** (`pg`), on Cloudflare through **Hyperdrive**. |
| Hosting | **Cloudflare Workers** via **OpenNext** (`@opennextjs/cloudflare`) | Static assets are served by Workers Assets. See §10. |
| Money | **decimal.js**, `NUMERIC` columns | Never JS floats for money. `round2` is HALF_UP. |
| PDF | **jsPDF** + **jspdf-autotable** | BOQ, summary and print layouts. |
| Excel | **ExcelJS** | Exports keep live formulas (BOQ) or plain values (reports). |
| Tests | **Vitest**, against an in-memory PGlite | `npm test`. |
| UI | Plain CSS (`src/app/globals.css`, carried over from HIVE Quant), Inter font | No component library. |

There is no ORM. All SQL is hand-written behind a four-method interface (§5).

## 2. Repository layout

```
.
├── src/
│   ├── app/                     Next.js routes
│   │   ├── (app)/               signed-in area (shared layout: sidebar, bell, reminders)
│   │   │   ├── page.tsx         dashboard
│   │   │   ├── d/[dt]/          generic list (page.tsx) and form ([id]/page.tsx) for every doctype
│   │   │   ├── boq/[id]/        BOQ editor          bill/[id]/      Bill costing editor
│   │   │   ├── projects/        timeline/[id] (Gantt + client signature), tasks (board/calendar), weekly-report
│   │   │   ├── sales/           pipeline (kanban), dashboard, designers (workload)
│   │   │   ├── accounts/        reports/[r], reconcile, year-end, sync
│   │   │   ├── inventory/stock  hr/location       me/ (self-service)    m/ (mobile check-in)
│   │   │   ├── approvals/       inbox             settings/ (company, users, roles, chains, API keys, import, audit)
│   │   │   ├── */actions.ts     Server Actions per area
│   │   │   └── error.tsx
│   │   ├── api/                 Route Handlers: v1 REST, sync/inbound, mobile, exports, files, reports
│   │   ├── print/[dt]/[id]/     print layout for any document
│   │   ├── login/               sign-in
│   │   ├── actions.ts           shared Server Actions (save/act/delete document, comments, files, login)
│   │   └── globals.css
│   ├── components/              React components; *Client/Editor/Form files are client components
│   ├── db/
│   │   ├── index.ts             DB interface + drivers (PGlite, pg Pool, pg on Workers)
│   │   ├── schema.ts            CORE tables (SQL) + syncSchema() that derives tables from doctypes
│   │   ├── seed.ts              roles, default approval chains, chart of accounts, base masters
│   │   ├── cf-sockets.ts        Workers build only: shim for `cloudflare:sockets`
│   │   └── no-pglite.ts         Workers build only: stub that replaces PGlite
│   ├── doctypes/                one file per module; each exports Doctype objects (§7)
│   │   ├── types.ts fields.ts index.ts
│   │   └── masters, sales, boq, projects, purchase, inventory, accounts, hr
│   └── lib/                     server logic (see the table in §8 and §9)
├── scripts/
│   ├── setup.ts                 `npm run db:setup`: schema, base data, optional demo data
│   └── quant/                   HIVE Quant sample data (seed.js, store.js) used by --demo and tests
├── tests/                       flow.test.ts (end-to-end document flows), more.test.ts, helpers.ts
├── reference/hive-quant/        read-only copy of the original HIVE Quant tool (to be deleted once signed off)
├── public/                      fonts, logo
├── next.config.ts               Node vs Cloudflare bundling switches (§10)
├── open-next.config.ts          OpenNext config; sets CF_BUILD=1
├── wrangler.jsonc               Worker name, flags, bindings
├── SCOPE_OF_WORK.md  NEXT_STEP_PROMPT.md  AGENTS.md (Next.js agent notes, written by `next dev`)
```

## 3. Running locally

Requirements: Node.js 22 or later (tested on 24) and npm. No database server is needed.

```sh
npm install
npm run db:setup              # schema, chart of accounts, roles, approval chains, user "admin"
npm run db:setup -- --demo    # optional: HIVE Quant samples, one user per role, leads, a running project
npm run db:setup -- --sample  # optional, for a shared test site: the demo data plus clients, suppliers, leads at every
                              # stage, projects in every status, and bills, collections and head-office costs over the
                              # last months (overhead fund history); only admin can sign in, and admin gets every role
npm run db:setup -- --fresh "Master Price List HIVE.xlsx" --confirm-wipe
                              # start over: delete every document, load the master price list (categories, items,
                              # units, rates), add one worked sample of each document, overhead 15%, admin1…admin20
npm run dev                   # http://localhost:3000
```

- **Passwords:** setup writes the admin password, and any demo passwords, to `.data/seed-logins.txt`. It never prints them. Set `SEED_PASSWORD` before the first setup to choose the admin password yourself.
- **PGlite is single-process.** Stop `npm run dev` before running `db:setup`. To test against a second database at the same time, set `PGLITE_DIR=.data/other` for both commands.
- **`--fresh`** keeps settings, the chart of accounts, units, packages, leave types, holidays and approval chains. Other users are switched off, not deleted, because the audit log names them. The admin1…admin20 passwords go to `.data/seed-logins.txt`. The price list file is client data: it stays out of git (`*.xlsx`) and is read only at setup.
- **New accounts and chains reach old databases.** When the schema changes, `seedMissing` (in `db/seed.ts`) adds any account, default account role, role or approval chain that a newer version brings. It never changes what is already there.
- **`npm run db:reset`** deletes the PGlite folder (only paths inside `.data/`) and runs setup again. It refuses to run when `DATABASE_URL` is set.

| Script | What it does |
|---|---|
| `dev` / `build` / `start` | Next.js on Node. |
| `db:setup`, `db:reset` | `tsx scripts/setup.ts [--demo] [--reset]` |
| `test` | `vitest run` |
| `typecheck` | `tsc --noEmit` |
| `cf:build` | `opennextjs-cloudflare build` → `.open-next/` (Worker + assets) |
| `cf:preview` | Build, then run the Worker locally in `workerd` |
| `deploy` | Build, then `opennextjs-cloudflare deploy` to the account `wrangler` is logged in to |

## 4. Configuration

| Name | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | env (Node), Worker secret (fallback) | PostgreSQL connection string. If unset on Node, PGlite is used. |
| `HYPERDRIVE` | Worker binding (`wrangler.jsonc`) | Preferred database connection on Cloudflare. Its `connectionString` is read per request. |
| `PGLITE_DIR` | env | PGlite folder (default `.data/pg`). |
| `SEED_PASSWORD` | env | Admin password on the first setup. Without it, a random one goes to `.data/seed-logins.txt`. |
| `CF_BUILD` | set by `open-next.config.ts` | Switches `next.config.ts` to the Cloudflare bundling mode. Do not set it by hand. |

Business settings live in the `settings` table (JSONB, key → value) and are edited in *Settings*:
- `company`: name, address, `vat_pct` (default 10), `ait_pct`, fiscal year start month (7 = July), office coordinates and radius, `work_start` and `grace_minutes`, weekend days, `ping_minutes`, `cs_threshold` (comparative statement required above this amount), `auto_top_sheet`, `overhead_pct` (share of every collection put into the overhead fund, default 10).
- `account_roles`: maps ledger roles to accounts (§8.2).
- `sync`: webhook URL, secret, on/off.
- `closed_years`
- `schema_hash`
- `reminders_ran`

Defaults are in `src/lib/core.ts` (`COMPANY_DEFAULTS`).

## 5. Database layer

`src/db/index.ts` exposes one small interface, used everywhere:

```ts
interface Q  { query<T>(sql, params?): Promise<T[]>; one<T>(sql, params?): Promise<T | null>; exec(sql): Promise<void> }
interface DB extends Q { tx<T>(fn: (q: Q) => Promise<T>): Promise<T> }
```

`db()` returns the process-wide `DB` and picks one of three drivers:

| Driver | When | Behaviour |
|---|---|---|
| `makePglite(dir)` | no `DATABASE_URL`, on Node | One embedded instance per process (cached on `globalThis` so hot reload doesn't open it twice). `tx` = `pg.transaction`. |
| `makePg(url)` | `DATABASE_URL` set, on Node | `pg.Pool` (max 10). `tx` checks out one client: `BEGIN … COMMIT` / `ROLLBACK`. |
| `makePgWorker()` | on Cloudflare Workers (`navigator.userAgent === 'Cloudflare-Workers'`) | A socket can't outlive its request, so: one `pg.Client` per request for plain queries (kept in a `WeakMap` keyed by the request's `ExecutionContext`, and closed by the runtime when the request ends), plus a fresh client for each `tx`, so concurrent queries can never land inside a transaction. The URL comes from `env.HYPERDRIVE.connectionString`, otherwise `DATABASE_URL`. |

**Type parsing** is the same for all drivers:
- `date` stays a `'YYYY-MM-DD'` string;
- `timestamp`/`timestamptz` become ISO strings;
- `int8` becomes a JS number;
- `numeric` stays an exact string, so code turns it into a decimal with `D()` before doing maths.

**Identifiers**: table and column names only ever come from doctype metadata, and pass through `ident()`, which allows only `^[a-z_][a-z0-9_]*$` and adds quotes. Values are always `$n` parameters.

### Schema

`src/db/schema.ts` holds:

- **`CORE`** (hand-written SQL):
  - users, sessions and roles: `users`, `sessions`, `roles`, `api_keys`;
  - app state: `counters`, `settings`;
  - document history: `audit_log`, `comments`, `attachments` (file bytes in `data bytea`), `notifications`, `doc_versions`;
  - approvals: `approval_chains`, `approval_requests`, `approval_actions`;
  - ledgers: `gl_entries`, `stock_ledger`, `location_pings`;
  - sync: `sync_outbox`, `sync_map`, `sync_inbound`.
- **`syncSchema(q, DOCTYPES)`**: derives every document table from the doctypes:
  1. **Base columns.** `CREATE TABLE IF NOT EXISTS` with `id`, `no`, `status`, `locked`, `created_by`, `created_at` and `updated_at`, plus a unique index on `no`.
  2. **Child tables.** Each gets `parent_id … ON DELETE CASCADE` and `idx`.
  3. **Fields.** `ALTER TABLE … ADD COLUMN IF NOT EXISTS` for every field. The SQL type follows the field type: `currency` is `numeric(18,2)`, `float` is `numeric(18,4)`, `percent` is `numeric(9,4)`, `link` is `integer`, `check` is `boolean`, `json` is `jsonb`, `date` is `date`, and everything else is `text`.
  4. **Indexes and keys.** Every `link` field gets a foreign key and an index; every `unique` field gets a unique index.

The schema is **additive only**: it never drops or retypes a column. A rename or type change needs a hand-written migration.

**When it runs:** `ready()` in `src/lib/boot.ts` hashes `CORE` + the doctype metadata (functions excluded) and compares the result with `settings.schema_hash`. Only when they differ does it run `syncSchema` in **one transaction**, then store the new hash. If the database has no users, it also seeds base data (`seedBase`: roles, chains, chart of accounts) and the admin user. On Cloudflare it refuses to seed and asks you to run `db:setup` from a computer, because a Worker can't write the password file.

`ready()` runs once per process (or per Worker isolate). It is called by `currentUser()`, the API key check and the login action. It runs only *after* the session cookie has been read, so `next build` never opens a database while prerendering.

## 6. Request lifecycle, auth and permissions

- **Sessions.**
  - Sign-in (`login` in `src/app/actions.ts`) checks the password with `scrypt`. Passwords are stored as `scrypt$<salt>$<hash>`, and the check uses `timingSafeEqual`.
  - It then stores `sha256(token)` in `sessions` with a 14-day expiry.
  - The token itself goes in an httpOnly, `SameSite=Lax` cookie called `hive_session`, marked `Secure` in production.
- **`currentUser()`** (`src/lib/auth.ts`, wrapped in React `cache`):
  - reads the cookie, then `ready()`, then looks up the session;
  - loads the user with the permissions of all their roles merged together;
  - `admin` is true for users with the Administrator role.
- **Permissions** are roles × modules × actions:
  - modules: `sales boq bill projects purchase inventory accounts hr approvals settings`;
  - actions: `view create edit delete print`.
  - `can(user, module, action)` is the only check. Admins pass every check.
  - `users.own_projects_only` limits a user to documents of projects they manage or are a member of (`myProjectsSql`, `assertCanSee`).
- **Server Actions** all go through `act(fn, [module, action])` in `src/lib/server.ts`:
  1. resolve the user;
  2. check the permission;
  3. run `fn` inside `db.tx`;
  4. map errors: a `UserError`, a unique violation or a foreign-key violation becomes a readable message; anything else is logged and becomes a generic error.

  The result is `{ ok: true, data } | { ok: false, error }`.
- **Pages** call `page(module?)`, which returns `{ q, me, user, viewer }` and redirects to `/login` or shows *no access*.
- **API keys** (`src/lib/api.ts`):
  - `Authorization: Bearer hive_<prefix>_<secret>`;
  - only the sha256 of the key is stored, and a key acts as the user who created it;
  - a browser session also works.

  `apiAct` is the API counterpart of `act`: it returns JSON, and `HttpError` carries the status code.
- **Reminders** (`src/lib/reminders.ts`):
  - run from the signed-in layout, at most once an hour;
  - cover late tasks (to the assignee and their manager), overdue lead follow-ups and late designs;
  - `notify()` takes a dedupe key, so the same reminder isn't sent twice in a day.

## 7. The doctype framework

Almost every business document is described once, as a `Doctype` object in `src/doctypes/*.ts`. The generic machinery in `src/lib/docs.ts` does everything else.

```ts
interface Doctype {
  key, table, label, plural, module, prefix?, prefixFor?(doc), titleField,
  fields: FieldDef[], children?: ChildDef[],
  approval?, amountField?, projectField?, statuses?, editableStatuses?, defaultStatus?,
  editor?        // custom editor route, e.g. '/boq/'; the generic form redirects there
  noCreate?      // created by code only (costing, PO top sheet)
  single?, order?, indexes?, showNo?, printTitle?,
  validate?(ctx, doc, old), afterSave?(ctx, doc, old), onApproved?(ctx, doc), onRejected?(ctx, doc),
  actions?: DocAction[]   // extra buttons: { key, label, show(doc,user), run(ctx,doc,input) → link? }
}
FieldDef: name, label, type (data text int float currency percent date datetime select link check json email phone),
          options, link, linkFilter, fetch, required, inList, filter, readOnly, hidden, default ('today'|'me'|value),
          calc ("qty * rate"), sum ("items.amount"), section, help, wide, unique
```

Field helpers live in `src/doctypes/fields.ts`, for example `currency()`, `link()`, `client()`, `project()` and `pdate()`. The registry is in `src/doctypes/index.ts` (`DOCTYPES`, `getDoctype`, `hasDoctype`).

**`saveDoc(ctx, key, id, { values, children, remarks, system })`** runs these steps in order:
1. **Load and check editability.** Load the old row. It is editable while not `locked` and its status is in `editableStatuses` (default Draft or Rejected). An approver on a `can_edit` step may edit a document that is *In approval*, but must give remarks.
2. **Take the input.** Copy writable fields through `normalize()`; read-only fields are skipped unless `system` is set. Apply defaults to new documents.
3. **Build child rows**, matched by `id`, so existing rows keep their identity.
4. **`compute()`** (`src/lib/calc.ts`): child formulas first, then parent `sum` fields, then parent formulas. The same function runs in the browser for live totals.
   - Formulas are compiled by a small recursive-descent parser: numbers, field names, `+ - * /`, parentheses and unary minus.
   - There is no `eval`, which Workers forbid.
   - Blank fields count as 0, and x/0 gives 0.
5. **Validate.** `checkRequired`, then `validate()`. Example: client bills fill `vat_pct` from the company settings and compute again.
6. **Number new documents** with `nextNo(prefix, date)`, which gives `PREFIX-YYYY-0001` from the `counters` table.
7. **Write** the parent and children.
8. **Record** an `audit_log` row with a field diff. For an approval edit it also saves a `doc_versions` snapshot and calls `restartAfterEdit`.
9. **`afterSave()`.**

Related functions:
- `listDocs` pages and filters a list, with search over `no`, the title field and `description` (a word anywhere in the text), status, and filter fields.
- Link fields and the BOQ's *Add item* use `components/Pick.tsx`: a box you type into, where every typed word must appear somewhere in the option's code, name or description.
- `linkOptions` and `linkLabels` feed the select boxes.
- `actionsFor` and `runAction` drive the buttons: `_submit`, `_approve`, `_reject`, `_withdraw`, `_cancel`, plus each doctype's own actions.
- `deleteDoc` deletes only documents that are still editable (Draft or Rejected, not locked).

**UI built from the metadata:**
- `/d/[dt]`: list, search, filters, pager, Excel export.
- `/d/[dt]/[id]`: form (`DocForm.tsx`) with link selects, child grids, live totals and action buttons (`ActionBar.tsx`).
- `SidePanel.tsx`: approval trail, comments with @mentions, files, versions, history.
- `/print/[dt]/[id]`: letterhead, fields, child tables, amount in words, signature blocks.

**Document types (59):**

| Module file | Doctypes |
|---|---|
| masters | party, unit, material_category, item, package, account, store, department, designation, employee |
| sales | lead, client_invoice, collection, sales_return |
| boq | analysis, boq, costing |
| projects | project, timeline, task |
| purchase | purchase_requisition, comparative_statement, purchase_order, po_top_sheet, goods_receipt, purchase_invoice, supplier_payment, purchase_return |
| inventory | store_requisition, store_issue, stock_transfer, stock_count, gate_pass, stock_revaluation |
| accounts | voucher, staff_advance, expense_claim, cheque, budget, lc |
| hr | holiday, leave_type, leave_application, attendance, movement, employee_loan, salary_adjustment, payroll_run, separation |

## 8. Cross-cutting engines

### 8.1 Approvals (`src/lib/approvals.ts`)

- **Chains.** A chain is an ordered list of steps per doctype, stored in `approval_chains`. Each step has: `{ label, role | user_id, can_edit?, min_amount? }`.
- **Submit.** `submitForApproval` copies the steps that apply, skipping any step whose `min_amount` is above `amountField`, into an `approval_requests` row. It sets the document to *In approval* and `locked`, and notifies the first step's signers.
  - With no applicable steps, the document is approved at once.
- **Sign.** `approve` and `reject` record each signature in `approval_actions` (who, when, step, comment).
  - The last approval sets *Approved*, keeps the document locked, and runs `onApproved`, which is where ledger postings happen.
  - A rejection needs a comment. It unlocks the document (*Rejected*) and runs `onRejected`.
- **Edit during approval.** If the signer of a `can_edit` step edits the document (for example, a site engineer changing quantities, or a PO signer changing the budget), the old version is kept in `doc_versions`. The round is closed, and the chain starts again from step 1 (`restartAfterEdit`).
- **Inbox.** `inbox()` feeds `/approvals` and the dashboard.

Default chains (`src/db/seed.ts`; edit them in *Settings → Approval chains*):

| Doctype | Steps |
|---|---|
| purchase_requisition | Site engineer (can edit) → Project manager → Procurement |
| comparative_statement | Procurement → Management |
| purchase_order | Procurement → Project manager (can edit: budget) |
| po_top_sheet | Management (GM) → Director |
| supplier_payment | Accounts → Management (only ≥ ৳1,00,000) |
| payroll_run | HR → Accounts → Management |
| purchase_invoice, client_invoice, expense_claim, stock_count | Accounts |
| voucher, staff_advance, budget, lc, sales_return, employee_loan, salary_adjustment, separation | Management |
| store_requisition, stock_transfer | Project manager |
| stock_revaluation | Accounts → Management |
| leave_application, movement | HR |
| gate_pass | Store |
| purchase_return | Procurement |
| goods_receipt, collection, store_issue | none (approved on submit) |

### 8.2 Ledgers (`src/lib/ledger.ts`)

- **General ledger.**
  - `postGl(q, voucher, lines)` writes balanced lines to `gl_entries`. Each line has account, debit, credit, party, project and remarks, and the function checks that debits equal credits. It also queues the voucher in `sync_outbox` (§11).
  - `reversePostings` reverses them on cancel.
- **Account roles.** Accounts are found by **role**, not by code: `acct(q, 'receivable')`, through the `account_roles` setting. That way the chart of accounts can change without touching code. The roles are:
  - cash and bank: `cash`, `bank`;
  - clients and suppliers: `receivable`, `payable`;
  - stock: `inventory`, `srnb`, `stock_adjustment`;
  - revenue and tax: `revenue`, `vat_output`, `vat_input`, `ait_payable`, `ait_receivable`;
  - costs: `project_material`;
  - payroll and staff: `salary_expense`, `salary_payable`, `salary_tax`, `staff_advance`, `staff_loan`, `employee_payable`;
  - other: `lc_margin`, `retained_earnings`.
- **Stock ledger.** `moveStock(q, voucher, { item, store, qty, rate|value, project })` writes `stock_ledger` with running balances per item and store. Receipts are valued at their rate, issues at the moving average, and the last unit out takes the remaining value. It refuses negative stock unless `allowNegative` is set. `stockBalance` reads the balance.

Postings by document, on approval:

| Document | GL accounts (roles) | Stock |
|---|---|---|
| client_invoice | Dr receivable / Cr revenue, vat_output | |
| collection | Dr the chosen cash/bank account, ait_receivable, vat_output (VAT deducted at source) / Cr receivable. Also freezes `overhead_pct` and `overhead_amount` (amount received × %) on the collection | |
| sales_return | Dr revenue, vat_output / Cr receivable | |
| goods_receipt | Dr inventory (stock items), project_material (services) / Cr srnb | in |
| purchase_invoice | Dr srnb (against a GRN) or project_material, vat_input / Cr payable, ait_payable | |
| supplier_payment | Dr payable / Cr cash/bank | |
| purchase_return | Dr payable (already billed) or srnb / Cr inventory, stock_adjustment | out |
| store_issue | Dr project_material / Cr inventory | out |
| stock_transfer | | out + in |
| stock_count, stock_revaluation | inventory ↔ stock_adjustment | adjust |
| staff_advance, expense_claim, employee_loan | staff_advance, employee_payable, staff_loan ↔ cash/bank | |
| lc | lc_margin, project_material, payable | |
| payroll_run | Dr salary_expense / Cr salary_payable, salary_tax, staff_loan; then payment from cash/bank | |
| voucher | any accounts, as typed | |
| inbound sync (§11) | lines from the other system, by account code | |

### 8.3 Other shared services (`src/lib/core.ts`)

- **Settings:** `getSetting` and `setSetting`.
- **Numbering:** `nextNo`.
- **Company settings:** `company()`.
- **Audit:** `audit()` appends to `audit_log` with a JSON diff.
- **Notifications:** `notify()` writes in-app notifications, de-duplicated. They appear in the top-bar bell.
- **Lookup:** `usersWithRole`.

## 9. Modules

| Area | Routes | Logic |
|---|---|---|
| **Sales** | `/sales/pipeline` (kanban), `/sales/dashboard`, `/sales/designers`, `/d/lead` | `doctypes/sales.ts`: stages Lead → Accept → Meeting → Design → BOQ → Win, with **Loss** (and a reason) from any stage, and *skip to BOQ*. A lead has a source (Internal, Digital marketing or Self). At Design, the coordinator sets the designer's received and due dates. *Create the BOQ* makes a BOQ with the company VAT. The dashboard lists follow-ups due today, within 30 days, and later. |
| **BOQ** | `/d/analysis`, `/d/item`, `/boq/[id]` | `lib/boq.ts` (pure maths, shared with the client): `priceOn`/`priceIn` (dated price list, unit conversion), `analysisCost`, `lineRate`, `boqCalc`, `freezeLines`, `materialNeeds`. Rules: **AIT = rate × AIT %**; **VAT = (rate + AIT) × VAT %**; VAT goes per line *or* on the summary, never both; columns that are 0 everywhere are hidden in the exports. **Locking** freezes each line's rate (a snapshot); *reprice* re-prices at today's date. `lib/boq-server.ts` loads the context; `lib/boq-export.ts` builds the BOQ PDF, the summary PDF and the BOQ Excel file (sheet formulas, summary sheet first), served from `/api/boq/[id]/{boq.pdf,summary.pdf,boq.xlsx}`. `boq/actions.ts`: `saveBoq`, `lockBoq`, `unlockBoq` (Management only, and not once a costing exists), `repriceBoq`. |
| **Bill (costing)** | `/bill/[id]` | `doctype costing`: stages Bill draft → Engineering → Procurement → Bill final → Sent to accounts, each able to send it back. Only the cost **quantity** changes (the rate stays the BOQ's); a remark is optional. Every edit is versioned, and versions can be diffed. A project can have several BOQs; its cost budget is the sum of the bills sent to accounts. **With Accounts** (`lib/invoice.ts`): the bill page shows the bill value with VAT, what has been invoiced, received and is still owed. *Advance invoice* (an amount or a %) and *Final invoice* (the bill less everything invoiced before) make client invoices; `/api/invoice/[id]` downloads the PDF with the payment position and bank details. |
| **Projects** | `/d/project`, `/projects/timeline/[id]`, `/projects/tasks`, `/projects/weekly-report` | `timeline` (`lib/schedule.ts`): each work item has a planned start and end, typed or picked, and items may overlap. Working days are counted around the project's days off (weekly days off plus single days greyed by clicking the × on a date). Items that end on the project's finish date are marked *sets finish*. Work actually done is painted by pressing and dragging along an item's row, with any number of stops and restarts; actual start, end and progress come from the paint, and each item and the project show how many working days they are ahead or behind (also stored on the project as `schedule_days`, with the forecast finish). The header has separate DATE and PROJECT DAY rows. `/api/timeline/[id]` downloads an A3 PDF for the client to sign; the signed scan or photo is uploaded back and kept. Tasks: drag-and-drop board, calendar, late and not-started lists. Weekly report (`lib/weekly.ts`): groups Completed, Ready to hand over, Running, Starting soon, Hold, plus Potential and Up-coming; exports to Excel at `/api/reports/weekly`. |
| **Purchase** | `/d/purchase_requisition` … | Requisition → comparative statement (above `cs_threshold`) → many POs per project → goods receipt → purchase invoice → supplier payment, plus returns. The **PO top sheet** collects a project's POs, is created automatically (`auto_top_sheet`), and has its own chain. |
| **Inventory** | `/inventory/stock`, `/d/store_*` | Stores (office, warehouse and site stores, with coordinates). Store requisition, issue, transfer, count, gate pass and revaluation, all on the stock ledger. |
| **Accounts** | `/accounts/reports`, `/accounts/reconcile`, `/accounts/year-end`, `/accounts/sync` | `lib/reports.ts` + `lib/account-reports.ts`: trial balance, P&L, P&L by month, balance sheet, group summary (schedules), cash flow (direct method), receipts and payments, general / party ledger, day / cash / bank book, receivable and payable ageing (FIFO), project P&L, budget vs actual, VAT and tax summary, fixed asset register. **Fixed assets** (`fixed_asset`): bought from cash or bank (or already in the books), depreciated by the reducing-balance method up to any date. **Print voucher** (`/api/voucher/[dt]/[id]`, `lib/voucher-pdf.ts`): a debit, credit, contra or journal voucher for any posted accounts document, with the amount in words and four signature boxes. Each one exports to Excel at `/api/reports/accounts/[r]`. **Overhead fund** (`/accounts/overhead`, `lib/overhead.ts`): balance (collections' frozen share minus expenses with no project), the last 12 months in and out, and a 6-month projection from approved bills not yet collected (by due date; overdue counts as this month) plus active projects' unbilled value (at the next bill date). **Reconcile** marks bank lines as cleared. **Year-end** posts `YE-<year>` (income and expense to retained earnings) and adds the year to `closed_years`. The fiscal year starts in July. |
| **HR / payroll** | `/d/employee`, `/d/payroll_run`, `/hr/pay`, `/hr/location`, `/me`, `/m` | Leave, movement, attendance, loans, salary adjustments, separation. `lib/payroll.ts` calculates the month from attendance, working days and holidays; `/hr/pay` shows one employee's pay month by month. **Earned leave** needs a cover colleague: the cover agrees, then the head of the cover's department (the Director when the applicant heads a department), then HR (`approvalSteps` on the doctype). **Conveyance**: HR keeps a fare list (`conveyance_route`: from, to, by, amount); employees pick from and to on *My page* and the amount comes from the list. Approved bills post travel cost against *Payable to employees*. **Location** (`lib/location.ts`): check-in and check-out with GPS. A project team member must be within the project site's radius (300 m by default, set on the project with *Use my current location* or a Google Maps link); others check in at the office or a store. The record is Late after `work_start` + grace. **Field tracking**: HR ticks *track location on duty* on an employee. After the person agrees in the Android app (`mobile/`, see its README), the phone sends its location every `ping_minutes` (5) between check-in and check-out, even with the app closed; points taken offline are sent later with their real time. The server refuses points from anyone who is not tracked, has not agreed or is off duty. `/hr/location` refreshes itself and shows a map, everyone on duty, and field staff whose phone has stopped sending. |
| **Module dashboards** | `/dash/[module]` | For BOQ, Bill, Projects, Purchase, Inventory, Accounts and HR (`lib/module-dash.ts`): four figures for the department's day, what waits for your approval in that module, what changed today, and each document type's count made today, in approval and in draft. Sales keeps `/sales/dashboard`. |
| **Dashboard** | `/` | KPIs (including last month's collection and the projected collection for next month), cash in and out by month (6 or 12 months; a month links to its cash flow), the overhead fund and its next months, the sales pipeline, receivable ageing, approvals waiting by type, and each active project's received-of-value, spent-of-budget and work-done meters, with late projects flagged. Charts are plain HTML (`components/Charts.tsx`), no chart library. |
| **Settings** | `/settings/*` | Company, account roles, users (roles, own-projects-only, employee link), role × module × action matrix, approval chain editor, API keys (shown once), import (HIVE Quant JSON export via `lib/quant-import.ts`; CSV for masters via `lib/csv-import.ts`, one savepoint per row with a per-row error report), audit log. |

**Files.** Attachments are stored in `attachments.data` (`bytea`, 15 MB each). They are served by `/api/files/[id]`, which checks the document's module permission and `assertCanSee`, and sends `X-Content-Type-Options: nosniff`. They are shown inline only when they are images or PDFs.

## 10. Hosting on Cloudflare

### How the build works

`npm run deploy` = `opennextjs-cloudflare build && opennextjs-cloudflare deploy`.

1. OpenNext loads `open-next.config.ts`, which sets `process.env.CF_BUILD = '1'`, then runs `next build`.
2. When `next.config.ts` sees `CF_BUILD`, it changes the bundling:
   - **`serverExternalPackages: []` and `transpilePackages: ['pg', 'pg-pool', 'pg-protocol', 'pg-cloudflare', 'rimraf']`.** Everything is bundled, because a Worker has no `node_modules`. This also avoids the symlinks OpenNext creates for external packages, which Windows doesn't allow without admin rights.
   - **`turbopack.resolveAlias`:**
     - `@electric-sql/pglite` → `src/db/no-pglite.ts`, a stub, which keeps the WASM out of the bundle;
     - `pg-cloudflare` → its real Workers build (its package exports it only under the `workerd` condition);
     - `cloudflare:sockets` → `src/db/cf-sockets.ts`, a shim. `db/index.ts` loads the real `cloudflare:sockets` with a native `import()`, marked `turbopackIgnore`, and parks it on `globalThis` for the shim.
3. OpenNext wraps the server output into `.open-next/worker.js`, and the static files into `.open-next/assets`.

Bundle size: about 9.6 MB raw, **~2 MB gzip**, which fits under the Workers free plan's 3 MB limit. `wrangler.jsonc` sets the `nodejs_compat` flag (`node:crypto` with `scrypt`, `Buffer`, streams), observability logs, and `WORKER_SELF_REFERENCE`.

On Node (`npm run dev` / `start`), none of this applies, and PGlite, pg, ExcelJS and jsPDF load from `node_modules`.

### Connecting the database (once)

The Worker needs a PostgreSQL that it can reach over the internet. Neon or Supabase (free tiers) both work. Run these yourself: the connection string is a secret and must never be committed or pasted into chat or into the code.

```sh
# 1. Create the schema and the admin user from your computer (writes .data/seed-logins.txt):
DATABASE_URL="postgres://USER:PASSWORD@HOST/DB?sslmode=require" npm run db:setup

# 2. Give Cloudflare the connection (Hyperdrive pools connections near the Worker):
npx wrangler hyperdrive create hive-erp-db --caching-disabled true --connection-string="postgres://USER:PASSWORD@HOST/DB?sslmode=require"
#    --caching-disabled matters: Hyperdrive caches reads by default, so a saved change would not show for up to a minute.
#    An existing config: npx wrangler hyperdrive update <id> --caching-disabled true
#    then add the printed id to wrangler.jsonc:
#    "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<id>" }]

# 3. Redeploy
npm run deploy
```

**Quick alternative without Hyperdrive:** run `npx wrangler secret put DATABASE_URL`. It works, but is slower: every request opens its own TLS connection.

### Deploying changes

- **From this computer:** run `npm run deploy`. `wrangler` must be logged in to the Cloudflare account; check with `npx wrangler whoami`.
- **Automatically on every push (recommended):**
  1. In the Cloudflare dashboard, go to *Workers & Pages → hive-erp → Settings → Build* and connect the GitHub repo `arafatanam/HIVE-ERP`, branch `main`.
  2. Set the build command to `npx opennextjs-cloudflare build` and the deploy command to `npx opennextjs-cloudflare deploy`.

  Every push to `main` then builds on Linux and deploys. Each deploy shows the commit it came from, and *Deployments* can roll back to any earlier version.
- **Logs:** run `npx wrangler tail hive-erp`, or open the dashboard's *Observability*.

### Testing the Worker locally

1. Serve a PGlite folder over the Postgres protocol:
   ```sh
   node node_modules/@electric-sql/pglite-socket/dist/scripts/server.js --db=.data/demo --port=5433 -m 20
   ```
2. Point the Worker at it. Put this line in `.dev.vars` (git-ignored):
   ```
   DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres?sslmode=disable
   ```
3. Build and run the Worker: `npm run cf:build`, then `npx wrangler dev --port 8787`.

PGlite-socket runs every connection through one engine, and sometimes mixes up statements when several connections are busy at once ("portal does not exist"). That's a limitation of the test harness; a real PostgreSQL doesn't do it.

### Workers runtime rules for new code

- **No `eval` or `new Function`.** Formulas use the parser in `lib/calc.ts`.
- **No filesystem writes at runtime.** Files go in the database.
- **No module-level sockets or pools.** Go through `db()`.
- **Keep the bundle under 3 MB gzip** on the free plan (10 MB on paid). Run `npx wrangler deploy --dry-run` to check the size.

### Capacity: how many users, and how to raise it

This is an estimate, not a measurement; load-test before a big roll-out. The limits come from the hosting plans, not the code:

| Part | Free plans | What it means |
|---|---|---|
| Workers requests | 100,000 a day | A busy office user makes about 300–500 requests a day (each click is a page request plus prefetches; field phones add 12 location pings an hour). That is roughly **150–250 daily users**. |
| Workers CPU | 10 ms per request | Enough for pages and lists. PDF downloads (BOQ, invoice, Gantt, voucher) and big Excel exports can go over it and fail. **This is the first limit you will hit.** |
| Database (Neon or Supabase free) | 0.5 GB storage, a small shared CPU | Hyperdrive pools the connections. About **30–60 people working at the same moment** stay fast. Attachments (signed timelines, scans) are stored in the database and fill the 0.5 GB first. |

For HIVE's size (tens to a few hundred staff), use **Workers Paid** (US$5 a month: 10 million requests and 30 s of CPU per request), and move the database to Neon Launch or Supabase Pro when it nears 0.5 GB or feels slow. Together they comfortably carry **500+ daily users and 150+ at the same moment**. Beyond that, the steps in order:

1. Give the database more compute (a plan setting), and add indexes for any slow list (`EXPLAIN` the query).
2. Move attachments from `attachments.data` to Cloudflare R2, keeping only a key in the table.
3. Cache dashboard figures for a minute (they are read far more often than they change).

## 11. HTTP API and integrations

All endpoints take an API key (`Authorization: Bearer hive_…`) or a browser session. Errors come back as `{ "error": "…" }` with a fitting status code.

| Method and path | Body / query | Result |
|---|---|---|
| `GET /api/v1/<doctype>` | `?q=&status=&page=&per=` (per ≤ 500), plus any filter field | `{ total, page, per, data }` |
| `POST /api/v1/<doctype>` | `{ values, children }` | the saved document |
| `GET /api/v1/<doctype>/<id>` | | the document, with its children |
| `PATCH /api/v1/<doctype>/<id>` | `{ values, children, remarks? }` | the saved document |
| `POST /api/v1/<doctype>/<id>/<action>` | `{ input? }` | runs `_submit`, `_approve`, `_reject` or a custom action |
| `POST /api/sync/inbound` | one voucher or an array (≤ 200): `{ id, date?, no?, narration?, lines: [{ account_code, debit?, credit?, party?, project?, remarks? }] }` | `{ results: [{ id, duplicate, … }] }`. Needs Accounts create rights. Each `id` is booked once (`sync_inbound`), and posted as `external`, so it isn't sent back out. |
| `POST /api/mobile/in`, `/out` or `/ping` | `{ lat, lng, accuracy?, note? }` | `{ ok, site: { name, inside, distance_m } }` |
| `GET /api/export/<doctype>` | the list's query string | `.xlsx` of the list |
| `GET /api/reports/accounts/<report>` | the report's query string | `.xlsx` |
| `GET /api/reports/weekly` | | `.xlsx` weekly project report |
| `GET /api/boq/<id>/boq.pdf`, `summary.pdf`, `boq.xlsx` | | BOQ exports |
| `GET /api/files/<id>` | | an attachment |

**Outbound sync** (`src/lib/sync.ts`). Every `postGl` adds a row to `sync_outbox`.

- *Accounts → Sync* ("send now", "retry failed") calls `dispatch()`. It POSTs each voucher as JSON:
  ```
  { id: "hive-<n>", kind, source, source_id, no, date,
    lines: [{ account_code, account_name, party, project, debit, credit, remarks }] }
  ```
  to the configured webhook, with the header `X-Hive-Signature: sha256=<HMAC-SHA256(body, secret)>`.
- Each request times out after 15 s, and a voucher gets up to 10 attempts.
- If the other side answers with `{ id }`, that id is saved in `sync_map`.

## 12. Code map (graphify)

`graphify-out/` holds a knowledge graph of this repo, built from the code's syntax plus a reading of the documents. It is git-ignored, so rebuild it after a fresh clone.

| File | What it is |
|---|---|
| `graphify-out/GRAPH_REPORT.md` | Communities, key hub nodes, surprising links, suggested questions. |
| `graphify-out/graph.html` | Interactive graph; open it in a browser. |
| `graphify-out/graph.json` | The data, for queries. |

Use it with the graphify skill in Claude Code:
- `/graphify query "how does a PO get approved"`
- `/graphify path "saveDoc" "postGl"`
- `/graphify explain "makePgWorker"`

After code changes, run `/graphify . --update` (it re-extracts only changed files).

## Tutorial videos

`tutorials/english/` and `tutorials/bangla/` hold one video per module (getting started, sales, BOQ, bill, projects, purchase, inventory, accounts, HR, My page, settings), with a voiceover and subtitles in a black band under the picture. They are not in git. To make them again after the screens change:

```sh
npm run build
PGLITE_DIR=.data/tut npm run db:setup -- --reset --fresh "Master Price List HIVE.xlsx" --confirm-wipe   # SEED_PASSWORD=… for admin
PGLITE_DIR=.data/tut npx next start -p 3100
TUT_PASSWORD=… node scripts/tutorials/make.mjs            # or name some: make.mjs 05-projects
```

`scripts/tutorials/modules.mjs` has each video's English and Bangla narration and what happens on screen; `lib.mjs` records it in Chrome (Playwright, `channel: 'chrome'`), voices it with edge-tts (Microsoft's online voices `en-US-AvaNeural` and `bn-BD-NabanitaNeural`, so the narration text is sent to Microsoft), and burns the subtitles with ffmpeg. `say.mjs` tells the voices how to say what the subtitles show: the Bangla voice gets the English screen words in Bengali script and acronyms letter by letter (BOQ is "বি ও কিউ"); a run lists any English word it has no spelling for. A native Bangla speaker should check the Bangla narration.

## 13. Testing

- `npm test` runs Vitest against a fresh in-memory PGlite per file (`tests/helpers.ts`: `freshDb()`, `as(q, name, roles)`):
  - `flow.test.ts`: the BOQ port, which matches HIVE Quant's grand totals for every sample project and checks the AIT/VAT rules; purchase to accounts, end to end (requisition → approvals with an edit restart → PO → top sheet → GRN → bill → payment, with the ledgers checked); payroll, with and without attendance and loans.
  - `overhead.test.ts`: the fund takes the set % of each collection, keeps it when the % changes, nets head-office spend, and projects from open bills and unbilled work.
  - `sample.test.ts`: the `--sample` data (one active login, every status, fund history that leaves project totals unchanged).
  - `more.test.ts`: demo seeding; the weekly report; CSV parsing and import; the formula parser; attachments stored as bytea; inbound sync (idempotent); trial balance, P&L and balance sheet staying balanced; ageing; every account report building; location check-in and geofence; BOQ PDF and XLSX output.
- `npm run typecheck` and `npm run build` must pass before every commit.
- A smoke test of every page (all lists, new forms, two documents per doctype, prints, exports) was run against both `next start` and the local Worker. It isn't kept in the repo. To repeat it:
  1. create a session row for a test user;
  2. request each route with the `hive_session` cookie;
  3. flag anything that isn't a 200, and any page containing Next's error markers.

## 14. Conventions and rules

- **Money.** Use `D()` (decimal.js) and `round2`, which rounds HALF_UP. Money columns are `numeric`, and values travel as strings.
- **Dates.** `'YYYY-MM-DD'` strings. Use `today()` and `addDays()` from `lib/util.ts`. The time zone is the server's; Cloudflare runs on UTC.
- **New document types** go in `src/doctypes/<module>.ts` and are registered in `index.ts`. The schema follows automatically. Prefer hooks and `actions` over new pages.
- **Writes** go through `act()` (Server Actions) or `apiAct()` (API), so they always run in one transaction with permission checks.
- **User-facing errors** use `throw new UserError('…')`.
- **Security.**
  - SQL is always parameterised, and identifiers only come from metadata.
  - Uploads are capped at 15 MB.
  - Files are served with `nosniff`.
  - Sessions and API keys are stored only as hashes.
  - Webhooks are HMAC-signed.
- **The repo is public.** Never commit any of these:
  - `.env*` or `.dev.vars` files;
  - client Excel files or real client data;
  - the `.data/`, `storage/`, `.open-next/` or `graphify-out/` folders;
  - passwords or connection strings.

  Nothing about the client's other systems (addresses, logins) belongs here either.
- **Commits.** Push finished work straight to `main`. With Workers Builds connected, every push deploys.

## 15. Known gaps

- **No client review yet**, and no real data imported. The importers have only been run on sample data.
- **The live test site** runs on Neon through Hyperdrive with `--sample` data and a single admin login. Change that password, and the Neon password, before real data goes in.
- **Overhead fund:** money out is every expense posted with no project, counted from the fund's first month; there is no separate "paid from the fund" flag yet. The projection treats project value and bill totals alike (VAT included either way).
- **Weekly report:** built from SCOPE 5.5 and not yet checked against the client's own Excel file.
- **Accounting-software sync:** tested only against itself; the real system is unknown (open question 6).
- **Android app** (`mobile/`): built with Expo's cloud build (project `@arafatanam/hive-field`); see `mobile/README.md` to build a new APK and hand it out. Test it on each phone brand in use before relying on the tracking. There is no iPhone app, no selfie at check-in and no fingerprint-machine import.
- **Bangla:** the ERP screens are in English only.
- **Notifications** are in-app only, with no email or SMS. Reminders only run when someone loads a page; a Cron Trigger would make them punctual.
- **Attachments** live in Postgres. If they grow past a few GB, move them to R2.
- **Schema changes are additive only.** Renames need a hand-written migration.
- **`reference/hive-quant/`** should be deleted once the client agrees the BOQ module matches HIVE Quant.
