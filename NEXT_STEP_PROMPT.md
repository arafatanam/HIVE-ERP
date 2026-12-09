# Prompt for the next session

Open Claude Code in `D:\.Ongoing\HIVE-ERP` and paste everything below the line.

---

You are starting the build of **HIVE ERP**, a web ERP for HIVE Interiors, an interior design and fit-out company in Bangladesh. The repo is `D:\.Ongoing\HIVE-ERP`, pushed to https://github.com/arafatanam/HIVE-ERP (public, branch `main`). Right now it holds the planning documents and a copy of HIVE Quant in `reference/hive-quant/`. No ERP code has been written yet.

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

1. **Start with a briefing for me.** List:
   - what changed on the board;
   - which open questions now have answers;
   - anything in SCOPE that contradicts the board.

   Then update `SCOPE_OF_WORK.md` to match, and wait for my OK.
2. **Then plan before you write code.** Use the brainstorming skill, then writing-plans. Propose:
   - **Stack details:** Next.js (App Router) + TypeScript + PostgreSQL. Pick the ORM (Prisma or Drizzle), the auth approach, the UI kit and the PDF/Excel libraries, and give one line of why for each.
   - **Database schema:** sketch it for the common platform (users, roles, permissions, audit log, attachments, the approval engine) and for each module.
   - **Build order in phases**, each one usable and demoable on its own. Suggested order:
     1. platform, auth and approvals;
     2. sales pipeline and dashboard;
     3. BOQ port with AIT/VAT;
     4. Bill chain;
     5. projects, Gantt and tasks, plus the weekly report;
     6. purchase, POs and top sheet;
     7. inventory;
     8. accounts;
     9. sync API;
     10. payroll and location app;
     11. reports, migration, go-live.
   - **How to bring HIVE Quant's data in:** its localStorage JSON export goes into Postgres.
3. **Build the phases in order.** Each phase gets:
   - migrations;
   - seed data;
   - tests for any maths: BOQ totals, AIT/VAT, approvals and accounting entries;
   - a run in the browser to check it works.

   Commit and push to `main` of HIVE-ERP after each finished phase.
4. **Rules:**
   - Money uses Decimal/NUMERIC, never floats. Currency is BDT.
   - Every document keeps its status history and audit log.
   - Never commit `.env` files, client Excel files or real client data. The repo is public.
   - Keep the UI simple and consistent. The users are office staff, not developers.

## Not done yet (do not assume otherwise)

- The HIVE Quant AIT/VAT and locked-description changes are agreed but **not coded**, neither in HIVE-Quant nor in the copy. Build them into the ERP's BOQ port, not into `reference/`.
- The narrated walkthrough video (`C:/Users/anama/Videos/HIVE-ERP-Flowchart-Walkthrough.mp4`) describes the **old draft 1** board.
- The client's accounting software has **not** been reviewed. The Accounts scope is mapped from Managerium's menus only.
- An older ERPNext attempt existed. It was deleted from GitHub and from this machine on 9 Dec 2026. Ignore any memory notes about ERPNext, Frappe, WSL benches or `hive_erp`.
