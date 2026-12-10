# HIVE ERP

ERP for HIVE Interiors. It covers:

- the sales pipeline;
- BOQ (ported from HIVE Quant) and the Bill costing chain;
- projects, with Gantt, tasks and the weekly report;
- purchase, inventory and approvals;
- accounts, with a sync API;
- payroll and HR, with location check-in.

Built with Next.js 16 (App Router), TypeScript and PostgreSQL. Money uses decimal.js and NUMERIC columns; the currency is BDT.

- [SCOPE_OF_WORK.md](SCOPE_OF_WORK.md): every module and its parts.
- [NEXT_STEP_PROMPT.md](NEXT_STEP_PROMPT.md): the prompt for the next Claude Code session.
- [reference/hive-quant/](reference/hive-quant/): the original HIVE Quant tool that the BOQ was ported from.
- Flowchart: https://claude.ai/artifact/Cr867S2izc2sEDGpEerK7F

## Run it

```sh
npm install
npm run db:setup              # creates the schema, the chart of accounts and the "admin" user
npm run db:setup -- --demo    # optional: sample BOQs, one demo user per role, leads, a running project
npm run dev                   # http://localhost:3000
```

Setup writes the admin password, and any demo passwords, to `.data/seed-logins.txt`; it never prints them. To choose the admin password yourself, set `SEED_PASSWORD` before the first setup.

### Database

- With no `DATABASE_URL`, the app uses **PGlite**, an embedded PostgreSQL, stored in `.data/pg` (or in `PGLITE_DIR`).
- Only one process can open PGlite at a time. **Stop `npm run dev` before you run `db:setup`.**
- For production, set `DATABASE_URL=postgres://...` and run `npm run db:setup` once.
- `npm run db:reset` deletes the local PGlite folder and sets it up again. It refuses to run when `DATABASE_URL` is set.

### Environment

| Variable | Use |
|---|---|
| `DATABASE_URL` | PostgreSQL connection. Leave it out to use local PGlite. |
| `PGLITE_DIR` | Folder for the local database (default `.data/pg`). |
| `STORAGE_DIR` | Where attachments are stored (default `storage/`). |
| `SEED_PASSWORD` | Admin password for the first setup. |

### Scripts

- `npm run dev`, `npm run build`, `npm start`
- `npm test`: vitest, on a fresh database
- `npm run typecheck`

## How it is built

- **Doctypes** (`src/doctypes/`) describe every kind of document: fields, child tables, list columns, approval, statuses, and what happens when it is approved. One set of generic pages (`/d/<doctype>`) lists, edits, prints and exports all of them. BOQ, Bill, timelines and tasks have their own editors.
- **Approvals**: each doctype has chains, chosen by amount, set in *Settings → Approval chains*. If a step that is allowed to edit changes the document, the chain starts again.
- **Ledgers**: an approval posts to the general ledger (`postGl`) and to the stock ledger (`moveStock`).
- **Reports**: *Accounts → Reports* has the trial balance, P&L, balance sheet, ledgers, ageing, project P&L, budget vs actual, tax and cash flow. Every report exports to Excel.
- **Permissions**: roles × modules × actions, set in *Settings → Roles*. Every page and server action checks them.
- **BOQ rules**:
  - AIT = rate × AIT %.
  - VAT = (rate + AIT) × VAT %.
  - VAT goes either on each line or on the summary, never both.
  - Locking a BOQ freezes its rates.

## API

Create a key in *Settings → API keys*. The key acts as its user and has that user's rights. Send it as `Authorization: Bearer hive_...`.

| Endpoint | Use |
|---|---|
| `GET /api/v1/<doctype>?q=&status=&page=&per=` | List documents. |
| `POST /api/v1/<doctype>` | Create a document. Body: `{ values, children }`. |
| `GET /api/v1/<doctype>/<id>` | Read a document. |
| `PATCH /api/v1/<doctype>/<id>` | Update a document. |
| `POST /api/v1/<doctype>/<id>/<action>` | Run an action (`_submit`, `_approve`, ...). |
| `POST /api/sync/inbound` | The accounting software posts its vouchers here: `{ id, date, narration, lines: [{ account_code, debit, credit }] }`. Each voucher id is booked only once. |
| `POST /api/mobile/in`, `/out` or `/ping` | Phone check-in. Body: `{ lat, lng, accuracy? }`. |

**Outbound sync**: every ledger posting is queued. *Accounts → Sync* sends each one to your webhook. The `X-Hive-Signature` header carries an HMAC-SHA256 of the body, made with the shared secret.

## Rules for this repo

The repo is public. Never commit:

- `.env` files;
- client Excel files or real client data;
- the `.data/` or `storage/` folders.
