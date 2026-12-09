# HIVE Quant

Bills of quantities, rate analysis and material prices for **HIVE Interiors**. It runs entirely in the browser and is hosted on Cloudflare Workers (static assets).

## Sign-in and panels

Everyone signs in with a personal 6-digit PIN before anything is shown. Each PIN belongs to one person with a staff ID and an access level, and every change is recorded under that person's name in **Management → Activity log**.

| Panel | What happens there |
|---|---|
| **Procurement** | Keep the material price list current. Every price change records who made it and its effective date (today or later, never backdated). |
| **Management** | Build and duplicate analyses, unlock issued projects, manage material categories, packages, units, team access, the activity log and company settings. |
| **Projects** | Create projects, add packages, pick analysis codes, write descriptions, enter quantities, then **Print and lock**. Edits save automatically; a floating bar offers Undo and Save as a checkpoint. |

| Access | Panels | Can manage PINs |
|---|---|---|
| Developer (`251126`, fixed in code, cannot be changed) | All | Yes |
| Owner, Ziyad Karim (`000000` to start) | All | Yes, including his own |
| Management & Projects | Management, Projects | No |
| Procurement | Procurement | No |

Demonstration staff: Tanvir Hasan `111111` and Nusrat Jahan `222222` (Procurement), Rakib Hossain `333333` (Management & Projects).

## How the numbers work

- **Analysis** follows HIVE's Excel sheet. Each analysis has a unique code (P1, P2…), a "taking" quantity (for example 100 sft), materials priced from the price list, and labor and other charges typed in. **Rate = sub total ÷ taking quantity.**
- **Material codes** are assigned automatically from the category prefix: `GYP-001`, `MTF-002`. Codes never change and are never reused.
- **Units** are each defined against another unit ("1 cm = 10 mm"). Units of the same type convert automatically. Deleting a unit that others depend on asks what to compare them with instead. Units in use cannot be deleted.
- **Projects** use material prices from the project date. Line numbers follow the SL format: package 1, item 1 → `1.01`.
- **Excel export** follows `BoQ_format.xlsx`: Package Summary, one sheet per package (named like the sample, e.g. `Civil & Interior`, with the contractor note in row 2), Analysis, then a price list of only the materials the project uses. Cells are linked by formulas and styled: bold titles, coloured headers, borders and accounting number format.
- **Print and lock** downloads two PDFs (bill of quantities and package summary) and locks the project. Rates freeze at that moment and never change, even when prices change later. Only Management can unlock a project. Frozen rates stay frozen after unlocking unless someone chooses "Update to today's prices".

## Data storage

This version saves all data, including the activity log, in the browser's local storage on each computer. Data does **not** sync between computers or people. Use **Management → Settings → Download backup** regularly, and **Restore backup** to move data to another computer. Restoring a backup keeps the current activity log.

PINs are checked in the browser, so this is a convenience lock, not real security: anyone who opens the page source can read them. Moving data and sign-in to the server (Cloudflare D1 with a Worker) is the next step.

## Run locally

Any static file server works. The app uses ES modules, so open it over http rather than as a file:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy on Cloudflare Workers

The Worker is named `hive-quant` and is configured in `wrangler.jsonc`. It serves the repository root as static assets; `.assetsignore` keeps repo-only files (README, `.git`, `graphify-out`, config) off the site.

- **Automatic:** the GitHub repository is connected in Cloudflare (Workers & Pages → hive-quant → Settings → Build), so every push to `main` deploys.
- **Manual:** `npx wrangler login` once, then `npx wrangler deploy`.
- **Local preview:** `npx wrangler dev`.

## Project structure

```
index.html            App shell
wrangler.jsonc        Cloudflare Worker config (name, assets)
css/app.css           Styles (HIVE palette: #FAF6F1, #F5F0EA, #16100C, orange #FF931D; Inter)
js/app.js             Panels, dialogs and events
js/store.js           Data, units, pricing maths, locking, amount in words
js/exports.js         PDF (jsPDF + AutoTable) and Excel (SheetJS) exports
js/seed.js            Starting data from BoQ_format.xlsx, plus demonstration data
assets/               Logo, favicon, Inter font files for PDFs
vendor/               jsPDF 2.5.1, jsPDF-AutoTable 3.8.2, xlsx-js-style 1.2.0 (SheetJS 0.18.5 with cell styles), bundled with licenses
```

## Licenses

Inter is under the SIL Open Font License (`assets/fonts/Inter-LICENSE.txt`). Bundled libraries keep their own licenses in `vendor/`.
