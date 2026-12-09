# HIVE ERP: scope of work

**Draft 2 · 9 December 2026 · for HIVE Interiors**

This draft reflects the client meeting of 9 December 2026. The flowchart of the same draft is the whiteboard "HIVE ERP – System Flowchart".

- **Stack:** one web application, Next.js with a PostgreSQL database, plus a small phone app for staff location tracking (see 11.3).
- **Reference ERP:** Managerium (mgm.ibos.io). The Accounts module follows its menu.
- **Existing tool:** the BOQ comes from HIVE Quant, which is already built.

Items marked **(?)** wait on an answer in [Open questions](#14-open-questions).

---

## Contents

0. [Common platform](#0-common-platform)
1. [Dashboard](#1-dashboard)
2. [Sales: lead to win or loss](#2-sales-lead-to-win-or-loss)
3. [BOQ (HIVE Quant inside the ERP)](#3-boq-hive-quant-inside-the-erp)
4. [Bill: costing, engineering and procurement checks](#4-bill-costing-engineering-and-procurement-checks)
5. [Projects, timeline (Gantt) and tasks](#5-projects-timeline-gantt-and-tasks)
6. [Purchase](#6-purchase)
7. [Inventory](#7-inventory)
8. [Approvals and signatures](#8-approvals-and-signatures)
9. [Accounts](#9-accounts)
10. [Accounting sync API](#10-accounting-sync-api)
11. [Payroll and HR](#11-payroll-and-hr)
12. [Reports](#12-reports)
13. [Data migration and go-live](#13-data-migration-and-go-live)
14. [Open questions](#14-open-questions)
15. [Not in this scope](#15-not-in-this-scope)

---

## 0. Common platform

These parts are shared by every module.

### 0.1 Users and access
- **Sign-in:** everyone signs in with their own account.
- **Roles:**
  - The roles are Management, Sales, Designer, Coordinator, Estimator (BOQ), Bill, Engineering, Procurement, Site engineer, Store, Accounts, HR / Payroll and Employee.
  - Management can add more roles.
- **Permissions:**
  - Each role is set per module and per action: view, create, edit, approve, delete or print.
  - A user can also be limited to their own projects.
- **Changes are never silent:** every change records who made it, when, and the old and new values.

### 0.2 Documents
- **Numbering:** every document (requisition, PO, bill, timeline and so on) gets an automatic number with a prefix and the year.
- **States:** a document moves through Draft → Submitted → In approval → Approved, or Rejected. Approved documents are locked.
- **Printing:** each document prints as a PDF in HIVE's format, with the signatures and dates of everyone who approved it.
- **Attachments:** photos, PDFs and drawings can be attached to any document.
- **Comments:** each document has a comment thread.
- **Versions:** a document that is sent back and edited keeps its earlier versions, with a side-by-side view of what changed.

### 0.3 Notifications
- **In the app:** a bell shows approvals waiting, tasks due, deadlines missed and mentions in comments.
- **By email:** the same alerts by email. SMS and WhatsApp could be added later **(?)**.

### 0.4 Settings and master data
- **Company:** company details, logo, financial year, currency (BDT), and VAT and AIT defaults.
- **Projects, clients and suppliers:** shared by every module.
- **Items, units and categories:** shared with HIVE Quant, so a BOQ material is the same item in Purchase and Inventory.
- **Stores and sites:** each one can have a map location, used by the geofence in 11.3.

### 0.5 Import and export
- **Excel export:** every list exports to Excel.
- **Bulk import:** masters (items, suppliers, clients, staff) can be imported from Excel.

---

## 1. Dashboard

The dashboard is the first screen after sign-in. Each user sees only the tiles their role allows.

### 1.1 Tiles
| Tile | Detail |
|---|---|
| Sales pipeline | Items due today, in the next 30 days, and in 30+ days |
| Projects | Count by status, % done, projects running late |
| Money | Client receivables, supplier payables, cash and bank balances |
| Approvals | Items waiting, by signer and by document type |
| Project economics | Project value vs cost vs profit, and BOQ budget vs actual spend |
| Stock | Stock value and low-stock items |
| People | Payroll cost this month, and staff on site right now (from location tracking) |
| Tasks | Delayed tasks and missed deadlines, by person |

### 1.2 Detail
Clicking a tile opens the list behind it.

---

## 2. Sales: lead to win or loss

### 2.1 Leads
- **Client information:** name, contact person, phone, email and address.
- **Project details:**
  - project type (residence, office, bank branch, showroom and so on);
  - site location and size;
  - expected budget;
  - notes and attachments.
- **Source:** one of three types, **Internal**, **Digital marketing** or **Self**, with a sub-source for the agency or person (for example MODAFORM, INTERFORM).
- **Concern person:** the salesperson who owns the lead.

### 2.2 Stages
Each stage has an owner, a due date and a yes/no outcome.

| Stage | What happens | Yes → | No → |
|---|---|---|---|
| **Lead** | The client is captured | Accept | Loss |
| **Accept** | The client is interested and sales sets the meeting date and time | Meeting | Loss |
| **Meeting** | The meeting is held and its outcome recorded; the client confirms | Design | Loss |
| **Design** | The coordinator assigns a designer, a received date and a due date, based on the designer's current workload | BOQ | Loss |
| **BOQ** | The BOQ is made in module 3 and sent to the client | Win | Loss |
| **Win** | The client accepts the BOQ, and a project opens (module 5) | – | – |
| **Loss** | The reason and the stage it was lost at are recorded | – | – |

- **Skip straight to BOQ:** a lead can jump from Lead to BOQ when the client already has a design from elsewhere.
- **Follow-ups:** each stage keeps a log of follow-ups (weekly or fortnightly), the client's response, comments and remarks.

### 2.3 Design coordination
- **Designer workload:** the coordinator sees each designer's load as projects in hand and their due dates.
- **Assignment:** the coordinator sets the received date and the due date per project.
- **Late designs:** a late design shows on the coordinator's and the designer's lists.

### 2.4 Sales dashboard
- **Three lists of due items:** **Today**, **Next 30 days**, and **30 days or later**.
- **Filters:** by salesperson, source and stage.
- **Charts:**
  - leads by source;
  - win/loss rate by stage;
  - pipeline value;
  - average days per stage.

### 2.5 Weekly lists (from the client's Excel report)
These lists come out of the pipeline and print as the weekly report pages.

- **Potential projects (BOQ submitted, waiting):** project, status, project value, project cost, profit, source, concern person and submission date.
- **Upcoming projects (before BOQ):**
  - project and proposed work description;
  - proposed value and estimated cost;
  - design submission status and quotation submission status;
  - source, follow-up status, client's response and concern person;
  - comments and remarks.

### 2.6 Client billing and collection
- **Billing schedule:** advance and stage bills, raised from the project's payment schedule **(?)**.
- **Collection:** cash, bank or cheque, posted to Accounts.
- **Returns:** sales returns and credit notes, with approval.

---

## 3. BOQ (HIVE Quant inside the ERP)

HIVE Quant's features move into the ERP with their current behaviour: rate analysis, price list, project BOQ, package summary, PDF and Excel exports, lock, and PIN sign-in, which is replaced by ERP accounts. The changes agreed in the meeting are below.

### 3.1 Description comes only from Analysis
- **In the Projects section, the item description can't be edited.**
- The text set in Analysis is final. When Analysis changes, the project shows the new text, unless the project is locked.

### 3.2 AIT and VAT columns
- **New columns:** the project BOQ gets two, **AIT %** and **VAT %**.
- **How they're calculated:**
  - AIT amount = rate × AIT %
  - VAT amount = (rate + AIT) × VAT %
- **Where VAT is set:** either on each analysis line, or once as a total VAT % on the package summary.
- **Display rules:** these apply to the screen, the PDF and the Excel export.

  | Line VAT | Summary VAT | What shows |
  |---|---|---|
  | set | 0 | VAT column on the lines; **no** VAT line on the package summary |
  | 0 | set | **No** VAT column on the lines; VAT line on the package summary |
  | 0 | 0 | No VAT anywhere |
  | set | set | Not allowed: the user is asked to choose one |

- **AIT** always shows as its own column when it is above 0.

### 3.3 Hand-off
- **To Bill:** a locked BOQ goes to module 4.
- **To Purchase:** the materials list and budget feed purchase requisitions (module 6).

---

## 4. Bill: costing, engineering and procurement checks

### 4.1 Steps
1. **Bill** opens the same BOQ as a costing copy and edits it to real costs (a material cost goes down, another goes up), with a remark on each change. Bill then confirms.
2. **Engineering** checks it, may edit it (quantities, specifications, costs), and confirms.
3. **Procurement** checks prices and availability and sends it back to Bill with comments.
4. **Bill** gives the final confirmation, and the bill goes to **Accounts** (module 9).

### 4.2 Rules
- **Versions:** each step saves a version. A side-by-side view shows the BOQ vs Bill, and each version vs the one before.
- **Comparison:** the bill shows BOQ value, costed value, difference and margin per package.
- **Budget:** the confirmed bill becomes the project's cost budget, used for budget vs actual.

---

## 5. Projects, timeline (Gantt) and tasks

### 5.1 Project record
- **Fields:**
  - code, name, client, site and project in-charge;
  - scope of work (interior, electrical, plumbing, built-in furniture, civil, partition, loose furniture and so on);
  - project value, project cost and approximate profit;
  - payment schedule, payment received to date and next bill submission date;
  - start, completion and expected completion dates;
  - progress by trade (for example false ceiling 100 %, paint ongoing);
  - overall % done;
  - observations and issues.
- **Status:** Potential, Upcoming, Starting soon, Running, Hold, Ready to hand over, or Completed.

### 5.2 Gantt timeline
- **One timeline per project.**
- **Rows:** work items, each with a description and quantity column.
- **Time header:** months, days, and project day 1, 2, 3 … n.
- **Confirmation date:** shown at the top right.
- **Bars:** each item has a planned bar. Daily progress updates move it when work is late or finishes early, and planned vs actual is shown.
- **Client signature:**
  - The timeline prints as a PDF for the client to sign.
  - The signed copy is uploaded, or signed on screen, and becomes the **baseline**.
- **Revisions:**
  - If the client's requirements change, a revised timeline is made and **signed again**. It becomes the new baseline.
  - Every revision is kept, with the reason for the change.

### 5.3 Tasks
- **Fields:** title, project, linked timeline item or document, assignee(s), start date, deadline, priority and checklist.
- **States:** To do → In progress → Done, with comments and attachments.
- **Late tasks:** a task past its deadline sends a reminder to the assignee and their manager.
- **Views:** list, board, calendar, and "My tasks".

### 5.4 Tasks dashboard
- **Late:** tasks running late, and tasks that missed their date.
- **Breakdown:** counts by person and by project.
- **At-risk projects:** projects with late timeline items.

### 5.5 Weekly project status report
- **Format:** generated from the project records in the same layout as the client's "Project Report" Excel.
- **Main sheet:** projects grouped as Completed / Ready to hand over / Running / Will be started soon / Hold. Columns are as in 5.1, with totals for cost, value, profit and payment received. Totals can include or leave out selected projects.
- **Other sheets:**
  - **Potential** and **Upcoming**, from Sales (2.5);
  - **Synopsis**, with the count of projects per group for the period.
- **Output:** exports to Excel and PDF, with a reporting date.

---

## 6. Purchase

### 6.1 Purchase requisition
- **Raised by:** a site or store, against a project. Items come from the project's BOQ or bill.
- **Fields:** quantity, required date and remarks.
- **Over budget:** the requisition shows the BOQ quantity and what has already been requested, and warns when a request goes over.

### 6.2 Requisition approval: 3 signers
- **Approval 1, site engineer:** may **change quantities, with remarks**. If they change anything, the requisition goes **back to the requisition stage** and is sent for approval again from step 1.
- **Approvals 2 and 3:** **(?)** who these are.
- **Rejection:** at any step, the requisition goes back to its creator with a comment.

### 6.3 Supplier quotations and comparative statement
- **Request for quotation:** sent to several suppliers.
- **Quotations:** entered as they come in.
- **Comparative statement:** puts the quotations side by side to pick a supplier (price, terms and delivery), with approval. It may be needed only above a set amount **(?)**.

### 6.4 Purchase orders
- **Several POs per project**, normally one per supplier.
- **PO signatures:** each PO is signed in turn by the **PO signer group**. One of them may **change the budget**, and a change sends the PO back to be signed again **(?)**.
- **PO status:** Pending → Approved → Partially received → Completed.

### 6.5 PO top sheet
- **Made automatically** once all of a project's POs are signed.
- **Contents:** a summary list of all the POs, showing the number, supplier, amount, and a total against the budget.
- **Signatures:** signed by a **second, different group** of signers **(?)**.
- **To Accounts:** the signed POs and the signed top sheet go to Accounts.

### 6.6 Receiving, invoice and payment
- **Receive inventory:** a goods received note, against the PO. Partial receipts are allowed, and they update stock.
- **Purchase invoice:** the supplier's bill, matched to the PO and the receipt, with approval.
- **Payment:** cash, bank or cheque, advance or against the invoice. It is posted to Accounts.
- **Purchase return:** for items that were short, damaged or wrong. It is approved, and it reduces stock and the supplier's balance.

### 6.7 Purchase dashboard and reports
- **Dashboard:** POs by status, pending approvals, and amounts due to suppliers.
- **Reports:**
  - purchase register;
  - supplier ledger;
  - PO vs received vs invoiced;
  - project purchase vs budget.

---

## 7. Inventory

- **Stores:** a head-office store plus one per site **(?)**.
- **Goods in:** stock is received against POs (6.6).
- **Store requisition from a site:** with approval, followed by a **store issue** that charges the cost to the project.
- **Transfers between stores:** request, approve, send and receive.
- **Stock count and audit:** adjustments are approved.
- **Revaluation.**
- **Gate pass:** in and out.
- **Reports:**
  - stock ledger and stock balance by store;
  - low-stock alerts;
  - use per project;
  - stock valuation.

---

## 8. Approvals and signatures

A single approval engine serves every document.

- **Signer chain per document type:** each type has its own sequence of signers (a person or a role), with an optional amount limit. For example, a director signs only above a set amount.
- **Edit rights per step:** for example, the site engineer may edit quantities, and a PO signer may edit the budget. An edit sends the document back to the start of its chain, with the remarks attached.
- **Reject at any step:** the document goes back to its creator with a comment.
- **One inbox:** everyone sees what is waiting on them, filtered by type and project.
- **On the PDF:** signatures, names and dates are printed.
- **Document types covered:**
  - requisition, comparative statement, PO, PO top sheet;
  - supplier invoice, purchase return;
  - Bill / Engineering / Procurement confirmations;
  - project timeline and its revisions;
  - store requisition, stock transfer, stock adjustment;
  - expense and advance claims;
  - salary sheet, leave;
  - sales return.
- **Management settings:** management sets the chains on a settings screen, with no code changes.

---

## 9. Accounts

Our own complete accounting module. Every other module posts to it. It mirrors the Accounts menu of the reference ERP.

### 9.1 Setup
- **Chart of accounts:** groups, ledgers and sub-ledgers.
- **Parties:** clients and suppliers as party ledgers.
- **Cost centres:** one per project.
- **Opening balances.**

### 9.2 Vouchers and journals
- **Voucher types:** payment, receipt, contra (cash ↔ bank) and journal.
- **Automatic postings:**
  - client bills and collections;
  - final bill from costing;
  - supplier invoices and payments;
  - purchase returns;
  - store issues to projects;
  - the salary journal;
  - expenses and advances.
- **Manual vouchers** have approval.

### 9.3 Expense and advance
Advances paid to staff or sites, expense claims against them, and settlement.

### 9.4 Banking
- **Fund transfer** between banks.
- **Cheque register:** cheques issued and received, with status (pending, cleared, bounced).
- **Bank reconciliation.**

### 9.5 Budget
- **Project budget:** taken from the BOQ and the confirmed bill.
- **Head-office budget:** by account.
- **Budget vs actual.**

### 9.6 Tax
- **VAT and AIT:** on sales and purchases, matching the BOQ rules (3.2).
- **Tax reports.**

### 9.7 LC
Letters of credit for imported items: opening, costs, and settlement.

### 9.8 Project accounting
Income, cost and profit per project, with progress billing vs cost.

### 9.9 Financial reports
- Trial balance, profit and loss, balance sheet and cash flow.
- General ledger and party ledgers.
- Receivables and payables, with ageing.
- Day book, cash book and bank book.
- Year-end closing.

> I could not open the client's own accounting software: the server did not respond, and I can't type passwords for you. Before the build I'll compare this list with their software screen by screen, with you signed in. Anything they use that isn't listed above gets added.

---

## 10. Accounting sync API

The client will keep using their current accounting software, so both systems must hold the same entries.

- **Our ledger is the source:** every module posts to our Accounts first (module 9).
- **Outbound:** each posted voucher, party (client or supplier), item, and payment or receipt is sent to their software through its API. Each record is marked synced, pending or failed, and failures are retried.
- **Inbound:** entries made directly in their software (for example bank charges) are pulled back on a schedule, or by webhook if their software offers it, and posted to our ledger.
- **Mapping table:** our accounts, parties and cost centres are matched to theirs, and management maintains it.
- **Sync screen:** shows the last sync time, the failed items with their errors, and a button to resend.
- **Our own API:** our ERP also offers a documented REST API with API keys, so other tools can read and post.
- **Switching off:** if they move fully to our Accounts, the sync is turned off and nothing else changes.

**Depends on:** their software having an API, and its documentation **(?)**.

---

## 11. Payroll and HR

This replaces PI software.

### 11.1 Employees
- **Records:** profile, department, designation, grade, joining date, salary structure, bank account and documents.
- **Self-service:** staff see their profile and payslips and request leave.

### 11.2 Time and attendance
- **Attendance:** taken from the location app (11.3) and from an office device if there is one.
- **Leave:** types and balances, with approval.
- **Movement:** out-of-office and site visits.
- **Calendar and shifts:** work calendar, holidays and shifts.
- **Overtime.**

### 11.3 Employee location tracking
The options are below; the recommendation follows the table.

| Option | How it works | Good for | Limits |
|---|---|---|---|
| **A. Check-in from the browser** | Staff tap *Check in* on their phone browser, and the GPS position and time are saved | No app install, cheapest | Only where they tapped; no tracking between check-ins |
| **B. Phone app with geofences** *(recommended)* | A small Android app built with the same code base. On check-in it records the position. While on duty it sends the location every 5–15 minutes. It notes automatically when someone enters or leaves a site's geofence (a set radius around the site) | Field staff and site engineers; shows "who is on which site now" and a daily route | Needs an app install and permission; iPhones limit background tracking |
| **C. Selfie with check-in** | Adds a photo to A or B | Stops one person checking in for another | Slightly slower check-in |
| **D. Fingerprint or face device at office** | The device's logs are pulled into attendance | Office staff | Office only |

**Recommendation:** B with C for field and site staff, and D for office staff if there is a device.

**Privacy rules:**
- Tracking happens only during duty hours, after the employee checks in.
- Staff can see their own data.
- Each employee gives consent once, in the app.

**Outputs:**
- a live map of who is on which site;
- a daily route per person;
- site visit logs feeding attendance and movement;
- late and absent reports.

**(?)** Whether to use check-in only or tracking across duty hours.

### 11.4 Payroll
- **Monthly payroll run:** from attendance, leave, overtime, and advance and loan deductions.
- **Salary sheet:** approved, then disbursed by bank or cash, and the salary journal is posted to Accounts.
- **Pay changes:** bonus, increment, and incentive or compensation adjustments.
- **Leaving:** separation and final settlement.
- **Reports:** payslips (PDF), and payroll, attendance and leave reports.

---

## 12. Reports

| Module | Reports |
|---|---|
| Sales | Pipeline, due lists, win/loss, source performance, weekly Potential and Upcoming |
| BOQ / Bill | BOQ vs bill, margin per package, version changes |
| Projects | Weekly status report, synopsis, timeline vs actual, late items |
| Purchase | Register, PO status, supplier ledger, project purchase vs budget |
| Inventory | Stock ledger and balance, valuation, use per project, low stock |
| Accounts | Section 9.9 |
| Payroll | Payslips, salary sheet, attendance, leave, location and route |

Every report filters by date and project, and exports to PDF and Excel.

---

## 13. Data migration and go-live

- **From HIVE Quant:** price list, analyses and projects.
- **From PI software:** staff and salary structures **(?)**.
- **From the client:** opening balances, open POs, current stock, and current projects (from the weekly Excel).
- **Training:** a short guide and a session per role.

---

## 14. Open questions

These are the same questions as on the flowchart.

1. Who are approvers 2 and 3 on a requisition?
2. Who signs each PO, and who signs the PO top sheet?
3. Who in the PO signer group may change the budget?
4. Is "Bill" the internal cost sheet, or the client's bill?
5. Location tracking: check-in at sites only, or location across all duty hours?
6. Does their accounting software have an API we can use, and who runs it?
7. How is a client billed: once at handover, or running bills as work progresses?
8. How many stores: head office only, or one per project site?
9. Keep supplier quotations and the comparative statement, or go straight from requisition to PO?
10. Are SMS or WhatsApp alerts wanted, or are in-app and email enough?

---

## 15. Not in this scope

These are in the reference ERP but were not asked for. Each can be added later.

- **Construction module:** site daily report and measurement book. The project timeline and tasks cover planning and progress.
- **Field collection:** collecting payments on site through the app.
- **Sales targets** per salesperson.
- **iPhone version** of the location app. Android is the first version.
