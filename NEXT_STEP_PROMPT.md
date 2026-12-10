# Prompt for the next session

Open Claude Code in `D:\.Ongoing\HIVE-ERP` and paste everything below the line.

---

You are continuing **HIVE ERP**, a web ERP for HIVE Interiors, an interior design and fit-out company in Bangladesh. The repo is `D:\.Ongoing\HIVE-ERP`, pushed to https://github.com/arafatanam/HIVE-ERP (public, branch `main`).

**The first full build is done (Dec 2026).** Every module in SCOPE has working code: Next.js 16 + TypeScript + PostgreSQL (PGlite locally), a doctype framework, an approval engine, general and stock ledgers, the BOQ port with AIT/VAT and PDF/Excel exports, the Bill chain, Gantt timelines with client signatures, tasks, the weekly report, purchase, inventory, accounts with reports and year-end, a sync API, payroll/HR with GPS check-in, and a REST API. It is hosted on **Cloudflare Workers** at https://hive-erp.arafatanam.workers.dev (OpenNext build, `npm run deploy`), but **no production database is connected yet**. `README.md` is the full technical reference: architecture, database layer, doctype framework, approvals, ledgers, API and the Cloudflare setup. A code map is in `graphify-out/`, which is git-ignored; rebuild it with `/graphify .` if it's missing. This phase is **connect the database, review with the client, fill the gaps, and go live**.

## Read these first, in this order

1. **`SCOPE_OF_WORK.md`** in this repo, draft 2 of 9 Dec 2026.
   - It covers every module, section 0 to 15.
   - It is the source of truth for what to build.
   - Items marked **(?)** wait on the client's answers in section 14.
2. **The flowchart whiteboard**, a claude.ai artifact (slug `5ff05694-296f-481d-980e-f11cc3bf0d4a`, https://claude.ai/artifact/Cr867S2izc2sEDGpEerK7F).
   - Read it with the claude-artifacts tools: `db_get board/meta`, then `db_list elements/`.
   - The board holds about 211 elements: containers, shapes, text and arrows.
   - Colour key: blue = document or step, yellow = approval, green = comes from HIVE Quant, white = report or output.
   - The client may have edited the board since 9 Dec. Look in the **"Open questions"** group for answers typed over the grey placeholder text. Also read the artifact's comments (`read_all_comments`).
   - **Compare the board with SCOPE_OF_WORK.md**, and list every difference and every answered question for me before you change anything.
   - **The board is public.** Never write server addresses, logins or client money figures onto it. If you write to it, set `shared_live: "public"`, keep each `db_write` to 50 ops or fewer, and pass `ifVersion` for any existing doc.
3. **HIVE Quant**, copied into this repo at **`reference/hive-quant/`** (a snapshot of HIVE-Quant commit `c3f96a6`; the live tool stays in its own repo, https://github.com/arafatanam/HIVE-Quant, and keeps running until the ERP replaces it). It is the existing BOQ tool, written in plain JS with no framework and saved to localStorage. It becomes the ERP's BOQ module.
   - **Work only from the copy in this repo.** Don't pull from or edit the HIVE-Quant repo. The copy is read-only source to port: the ERP's BOQ is rewritten in Next.js/TypeScript from it, and it can be opened in a browser (`reference/hive-quant/index.html`) to see how the screens behave. Once the BOQ port is done and matches it, delete `reference/` in its own commit.
   - The deploy config was left out of the copy, so it can't be deployed by mistake.
   - `js/store.js`: data model and maths (packages, analysis, projects; `vat = round2(sub * p.vat/100)`).
   - `js/app.js`: the screens (Analysis, Projects, Summary, and so on). Users sign in with a PIN, and every change goes to an activity log.
   - `js/exports.js`: the BOQ PDF, summary PDF and BOQ Excel export (`boqPdf`, `summaryPdf`, `boqXlsx`). The client's Excel layout must be kept.
   - `js/seed.js`: sample data.
   - Before you read the source, run `/graphify` on `reference/hive-quant` to map it. Keep `graphify-out/` out of git; it is already in `.gitignore`. Run it again on the whole repo once real ERP code exists.
4. **The reference ERP**, Managerium at https://mgm.ibos.io/.
   - The ERP copies its structure, especially the Accounts menu in SCOPE section 9.
   - You cannot type passwords. If you need to see a screen, ask me to sign in in Chrome first.
   - The client also uses separate accounting software. Its address and login are **not** in this repo, on purpose. Ask me for them, and have me sign in.

## What has been agreed (short version; the details are in SCOPE)

- **Sales pipeline:** Lead → Accept → Meeting → Design → BOQ → Win.
  - Every lead has a source: Internal, Digital marketing or Self.
  - A "no" at any stage ends the lead as **Loss**, with a reason.
  - A lead can skip to BOQ when the client already has a design.
  - At Design, the coordinator sets a received date and a due date for the designer, based on that designer's workload.
  - The sales dashboard has three task lists: due today, within 30 days, and 30+ days.
- **BOQ changes**, to be made both in HIVE Quant and in the ERP's BOQ:
  - In Projects, the item description is locked and comes only from Analysis.
  - New **AIT %** and **VAT %** columns. `AIT amount = rate × AIT%`. `VAT = (rate + AIT) × VAT%`.
  - VAT is set either per Analysis line or once in the package summary.
  - If the summary VAT is 0, hide VAT everywhere, the PDF included.
  - If every line VAT is 0 and the summary VAT is set, hide the per-line VAT column in the Excel and the PDF.
- **Costing chain:** BOQ → **Bill**, which edits the same BOQ to real costs, then:
  - Bill confirms and sends it to **Engineering**, who checks, can edit, and confirms.
  - Engineering sends it to **Procurement**, who checks it and sends it back to Bill.
  - Bill gives the final confirmation and sends it to **Accounts**.
  - Each step can send it back. Keep a version history of every edit.
- **Purchase:** requisition → 3-signer approval → (supplier quotations and comparative statement, see question 9) → many POs per project → receive → invoice → payment, plus purchase returns.
  - The site engineer can change quantities, which sends the requisition back for approval again.
  - Each PO is signed by a group. A PO signer may change the budget, which sends the PO back to be signed again.
  - A **PO top sheet**, a summary of all of a project's POs, is generated automatically and signed by a second group.
- **Approvals engine:** one reusable chain for requisitions, POs, top sheets, Bill and timelines.
  - Each chain has ordered signers, and each signature records who, when and what.
  - Any change to an approved document resets its signatures.
- **Projects:**
  - A Gantt chart for every project. The project confirmation date shows at the top right.
  - The header rows show days, months, and project days 1..n.
  - The rows show description and quantity.
  - The client signs the timeline, and signs again after any change.
  - The tasks dashboard shows delayed tasks and tasks not started on time.
  - The weekly project report copies the client's Excel. Its sheets are Report (grouped Completed, Ready to hand over, Running, Starting soon, Hold), Potential, Up-coming and Synopsis; the columns are listed in SCOPE 5.5.
- **Accounts:**
  - The ERP has its own full accounting module (SCOPE 9).
  - Every other module posts into it.
  - It also syncs with the client's existing accounting software through an API (SCOPE 10). Whether that software has an API is still open question 6.
- **Payroll/HR:**
  - Attendance and payroll.
  - Location tracking, recommended as an Android app: check-in with GPS, a location ping every 5–15 minutes on duty, site geofences, and an optional selfie at check-in. Office staff can use a fingerprint machine instead. See SCOPE 11.3.

## How to work

0. **Connect production (ask me first).** Follow README §10 *Connecting the database*.
   - I create the PostgreSQL database (Neon or Supabase) and run the commands that contain the connection string myself. Never ask me to paste it into chat.
   - You then add the Hyperdrive id to `wrangler.jsonc` and run `npm run deploy`.
   - Ask whether I have connected the GitHub repo to Cloudflare *Workers Builds*, so that every push to `main` deploys.
1. **Get it running and look at it.**
   - Stop any running dev server, then run `npm install`, `npm run db:setup -- --demo` and `npm run dev`.
   - The logins are in `.data/seed-logins.txt`. Never print them or paste them anywhere. Ask me to sign in, or create a session for testing.
   - Run `npm test`, `npm run build` and `npm run cf:build`. All three must pass before and after every change.
   - Code must also run on Cloudflare Workers (README §10 *Workers runtime rules*): no `eval`/`new Function`, no filesystem writes, no module-level sockets, and the bundle stays under 3 MB gzip.
2. **Brief me.** Before you change anything, list:
   - what changed on the board;
   - which open questions now have answers;
   - where the code differs from SCOPE or the board.

   Then wait for my OK.
3. **Work in small steps.** Each step gets a test for any maths it touches (money, approvals, ledgers), a check in the browser, and a commit pushed to `main`.
4. **Rules:**
   - Money uses decimal.js and NUMERIC, never floats. The currency is BDT.
   - New documents are new doctypes in `src/doctypes/`. Reuse the generic pages and the approval engine; don't write a page per document.
   - Every document keeps its status history and audit log.
   - Never commit `.env*` or `.dev.vars` files, client Excel files, `.data/`, `.open-next/`, `graphify-out/`, connection strings or real client data. The repo is public.
   - Keep the UI simple and consistent. The users are office staff, not developers.

## Not done yet (do not assume otherwise)

- **Nobody from the client has used it yet.** Screens, labels and approval chains all need their review.
- **Real data has not been imported.** The importers exist (*Settings → Import*: the HIVE Quant JSON export and CSV for masters such as parties, items, accounts, employees and projects), but they have only been run on sample data.
- **The weekly report** follows the columns in SCOPE 5.5. It has not been checked against the client's own Excel file.
- **Sync with the client's accounting software** works only against its own tests. Nobody has reviewed that software, and whether it has an API is still open question 6.
- **Location tracking** is on the web: the `/m` page and `POST /api/mobile/...`. There is no Android app, no background tracking when the browser is closed, no selfie at check-in and no fingerprint-machine import.
- **No email or SMS.** Notifications show only inside the app.
- **The live Worker has no database.** Connecting it is step 0 above. Backups come from the Postgres provider; switch them on and check that a restore works.
- **Reminders only run when someone loads a page.** A Cloudflare Cron Trigger would make them run on time.
- **Attachments are stored in Postgres** (bytea, 15 MB each). Move them to R2 if they grow past a few GB.
- `reference/hive-quant/` is still there. Delete it in its own commit once the client agrees the BOQ module matches HIVE Quant.
- An older ERPNext attempt existed. It was deleted on 9 Dec 2026. Ignore any memory notes about ERPNext, Frappe, WSL benches or `hive_erp`.
