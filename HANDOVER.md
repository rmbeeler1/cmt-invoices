# CMT Invoices: handover

Last updated: December 12, 2026

This file lets another person or another AI assistant (ChatGPT included) pick
this project up cold. Part 1 is the state of the project. Part 2 is the next
steps in order. Part 3 is for an assistant helping Anna on her PC. Part 4 is
for anyone changing the code.

Nothing has to be handed to another assistant for the project to continue.
The two places another assistant is useful are Part 3 (walking Anna through an
install or a check) and, later, answering her day-to-day "how do I" questions.

## Part 1. Where things stand

**What this is.** A small Windows desktop app for Can't Miss Talent (CMT), a
boutique executive sales recruiting firm. Anna uses it on her Windows PC to
create invoice PDFs and keep track of them. About 5 invoices a month. It runs
entirely on her PC, with no account and no server.

**The plan of record** is the document "Invoicing App: MVP Plan" (a Claude
doc owned by Ryan). It defines the gates below. This file summarizes it.

| Gate | What it is | Status |
|---|---|---|
| 0. Decisions | Settle the open questions | Done, see Decisions |
| 1. Template | Invoice design as a PDF | Done. Ryan approved the look |
| 2. Risk check | Bare app: pick folder, save a sample PDF, write the ledger, install on Windows | Built. Passes on GitHub's Windows machine. **Not yet installed on Anna's PC** |
| 3. Create flow | Clients, invoice form, saved line items, invoice templates, numbering, totals, preview, finalize to PDF | Built Dec 12. Exit test passes here and on GitHub's Windows machine. Not yet seen by Anna |
| 4. Tracker, reports and ledger | Statuses, mark sent and paid, void, dashboard, monthly and by-client reports, ledger kept current, backups | Built Dec 12. Exit test passes here and on GitHub's Windows machine. Not yet seen by Anna |
| 5. Pilot | Anna creates one real invoice herself | Not started |
| 6. Go live | A full month through the app, then a retro | Not started |

**What exists today (version 0.4.0).**

- First-run setup that picks the CMT Invoices folder.
- Settings: business name, address lines, how to pay, closing line, default
  terms.
- Clients, saved line items, and invoice templates.
- The invoice editor with a live preview, drafts, and "Finalize and save
  PDF", which assigns the next number, saves the PDF and locks the invoice.
- A finalized invoice can be opened, shown in its folder, or duplicated as a
  new draft. It cannot be edited.
- The data file with a backup copy before every save (newest 20 kept), and
  the ledger spreadsheet rewritten after every change.
- Marking an invoice sent and paid (with dates, and a way to clear them),
  and voiding. Overdue is worked out from the due date.
- A dashboard: outstanding, overdue, invoiced and collected this month, a 12
  month chart, and the list of invoices waiting to be paid.
- Reports by month and by client for any year, and the same monthly summary
  as a second tab in the ledger.
- Filters on the invoice list by status and client.
- Restore from any of the 20 newest backups (Settings). A restore never frees
  up an invoice number that was already used.
- 39 automated tests on the rules (money, dates, numbering, file names, every
  data change, report totals), all passing.
- A GitHub build (`.github/workflows/build-windows.yml`) that runs on every
  push to `main` on a real Windows machine: runs the tests, opens the app and
  clicks through it, builds the installer, installs it, and clicks through
  the installed copy five times. It also holds the ledger open to confirm the
  app reports a locked file plainly.

**Known caveat, fixed Dec 12.** On GitHub's Windows machine the invoice
preview came up blank on 2 of the first 4 launches of the installed copy. The
PDF and ledger were unaffected. The preview frame is now created only once the
invoice is ready, checks itself after loading, and reloads if it is blank
(`InvoicePreview` in `src/renderer/App.tsx`). Since the fix the installed copy
has been launched 5 times in a row with no blank preview and no reload needed.
The build now does those 5 launches every time. The exact cause was never
pinned down, so if a blank preview shows up on Anna's PC, start there.

**Seeing the Windows results.** Every build publishes the screenshots, the
PDF and the ledger made on Windows to the `windows-test-output` branch.

**Not yet tested.** Saving into a Google Drive for desktop folder. The app
has only written to ordinary folders so far. The Gate 2 check on Anna's PC
(Part 3) is where this gets tested, which is why that check picks the Drive
folder.

## Decisions made

- **Who and where:** Anna, on a Windows PC. She does not use Claude.
- **Form:** desktop app (Electron + React + TypeScript), delivered as a
  Windows installer. Unsigned, so Windows shows a one-time warning. Accepted.
- **Sending:** the app does not send email. It saves the PDF and Anna
  attaches it to her own email.
- **Data:** everything lives in one folder called `CMT Invoices`, outside the
  app, so updates never touch it.
- **Google Sheets (decided Dec 12):** there is no Excel on her PC. The
  `CMT Invoices` folder goes inside Google Drive for desktop. The app keeps
  `Invoice Ledger.xlsx` current, Drive syncs it, and Anna opens it in Google
  Sheets from Drive. The ledger is output only: anything typed into it is
  overwritten on the next save. A live native Google Sheet is the fallback
  (Phase 3) if this proves clunky.
- **Reports (decided Dec 12):** the app builds them. A dashboard shows
  outstanding, overdue, invoiced and collected this month, and a 12 month
  trend. A reports screen breaks invoiced, collected and outstanding down by
  month and by client. The ledger gets a second tab with the monthly summary
  so the same numbers show in Google Sheets. Nobody builds reports by hand in
  the ledger, because the app rewrites that file.
- **Where the data lives:** the app's data file is the central record of
  every client, invoice, amount and status. The ledger is a copy made from
  it. Google Drive is only where the folder sits, for backup and so the
  ledger opens in Sheets.
- **Invoice numbers:** `INV-2026-12-001`. Year, month, then a counter that
  restarts each month. Numbers are never reused, including after a void.
- **What CMT bills:** placement fees only for now. Saved line items stay so
  other services can be added later.
- **Invoice templates:** a whole invoice setup saved under a name (terms,
  line item wording, notes) that a new invoice can start from.
- **Payment:** clients pay by ACH or wire. The invoice says so and says bank
  details are provided separately. Bank numbers are never printed on the
  invoice and never stored in this repo.
- **Business name:** there is no LLC or DBA yet, so for now invoices are from
  Can't Miss Talent with Anna named as the person to pay.

## Part 2. Next steps, in order

1. **Ryan: put Google Drive for desktop on Anna's PC** if it is not there,
   signed in to the Google account that should hold the invoices.
2. **Ryan or Anna: install the Gate 2 test build on her PC** and run the
   check in Part 3. Report back: do all three checks say OK, does the PDF look
   like the sample, and does the ledger open in Google Sheets from Drive.
   This closes Gate 2.
3. **Done Dec 12: Gate 3 built.** The exit test runs on every build: three
   invoices, totals matching a hand calculation, sequential numbers, data
   surviving a close and reopen.
4. **Done Dec 12: Gate 4 built.** The exit test on every build marks an
   invoice sent and paid, voids one, and checks the dashboard, the reports and
   the ledger against a hand count, then restores a backup.
5. **Ryan: look over the screens** (the `windows-test-output` branch has
   screenshots from the latest build) and say what should change. Still to
   check on her PC: how Google Sheets behaves when the ledger changes while
   it is open in a browser tab. Also check on her PC how Google Sheets behaves when
   the ledger changes while it is open in a browser tab.
6. **Gate 5: Anna creates one real invoice herself,** with nobody helping.
7. **Gate 6: a full month through the app,** then a short retro and a pick
   from Phase 2 (client logo on the invoice, copy-ready email text, aging
   view).

**Needed from Ryan before Gate 5** (these become the app's Settings):

- The From block exactly as it should print: name, address, phone, email.
- The wording for the "How to pay" box.
- The closing line, if "Thank you for your business." should change.

**Separate from the app: the invoice that has to go out now.** The first
client's invoice can be produced from the template without waiting for the
app. Still needed: the fee amount, the role and candidate wording for the
line item, the client's company and real billing address (or a decision to
leave the address off), and the terms. A draft exists outside this repo with
placeholder values. Related: a one-page letterhead for bank details with
blank fields for Anna to fill in herself was offered and not yet requested,
and the client's accounts payable team will likely ask for a W-9.

## Part 3. If you are helping Anna on her PC

You do not need to change any code, and please do not. Changes made on her PC
would not match the project and would be lost at the next update.

**Installing a build**

1. Ryan downloads the installer: on GitHub, open the `cmt-invoices` repo, go
   to Actions, open the latest "Build Windows installer" run with a green
   check, and download the `CMT-Invoices-Setup` artifact. It is a zip of
   about 125 MB. Unzip it to get `CMT-Invoices-Setup-<version>.exe`.
2. Copy the `.exe` to Anna's PC and run it.
3. Windows shows "Windows protected your PC". Click "More info", then
   "Run anyway". This is expected because the app is not code signed.
4. It installs for her user only, with no admin password, and adds a desktop
   shortcut called CMT Invoices. It should open on its own when the install
   finishes. If it does not, use the shortcut.

Installing a newer version over an older one is safe. Her data lives in the
`CMT Invoices` folder, not in the app.

**The check on her PC (version 0.4.0)**

1. On the welcome screen click "Choose a place" and pick her Google Drive
   folder (often `G:\My Drive`). The app creates `CMT Invoices` inside it.
   If Drive is not set up yet, "Use my Documents folder" also works.
2. Open Settings, fill in the business name and address lines, and save.
3. Open Clients and add a test client.
4. Open Invoices, click "New invoice", pick the client, add a line item, and
   click "Finalize and save PDF", then "Yes, finalize".
5. Click "Open PDF". It should match the preview. Then click "Mark sent" and
   "Mark paid" and look at the Dashboard and Reports screens.
6. In a browser, go to Google Drive, find `CMT Invoices`, and open
   `Invoice Ledger.xlsx` with Google Sheets. It should show that invoice.
7. Tell Ryan what happened. A photo of the screen is enough.

Test invoices use up real invoice numbers. For a clean start afterward,
close the app and delete the `CMT Invoices` folder before real use.

**If something goes wrong**

- A yellow message says the ledger is open in another program: the invoice
  was still saved. Close the ledger and it catches up on the next change.
- The preview on the right is blank: note it and tell Ryan. See the known
  caveat in Part 1.
- Anything else: copy the exact message on screen and send it to Ryan.


## Part 4. If you are changing the code

**Ground rules**

- One source of truth: the `main` branch of this repo. Do not develop on
  Anna's PC.
- Keep the gates. Do not start a gate until the one before it has passed its
  exit test, unless Ryan says otherwise.
- Money is whole cents, always. Dates are `YYYY-MM-DD` strings handled in
  UTC. Both are covered by tests. Keep it that way.
- Never put bank account numbers, or real client data, in this repo. Real
  invoice data for one-off renders goes in `local/`, which is git-ignored.
- Everything a person types is escaped before it reaches the invoice HTML
  (`escapeHtml` in `templates/invoice/renderInvoice.ts`).
- The screens can only call what `src/preload/index.ts` exposes. Add new
  calls there and in `src/shared/api.ts`, and validate inputs in the main
  process.

**Layout**

- `src/main/` main process: folders and files (`files.ts`), PDF export
  (`pdf.ts`), ledger (`ledger.ts`), the Gate 2 check (`spike.ts`), window and
  app wiring (`index.ts`).
- `src/preload/` the calls the screens are allowed to make.
- `src/renderer/` the screens (React).
- `src/shared/` invoice math, numbering, file names, and their tests.
- `templates/invoice/` the invoice template. The same HTML drives the
  on-screen preview and the PDF.
- `scripts/` build (`build.mjs`), click-through test (`smoke.ts`), sample
  renders (`render-sample.ts`).

**Commands**

```
npm install
npm test          unit tests
npx tsc --noEmit  type check
npm run build     build into dist/
npm start         build and open the app
npm run smoke     open the app, click through it, check the files it makes
npm run dist:win  build the Windows installer into release/ (run on Windows)
npm run sample    render the sample invoices to out/ (needs Chrome)
```

To build the installer directly on a Windows PC instead of on GitHub:
install Node.js 22, then run `npm ci` and `npm run dist:win` in the project
folder. The installer appears in `release\`.

**How a change gets to Anna**

Push to `main`. GitHub runs the tests on Windows, builds the installer,
installs it and tests the installed copy. If the run is green, the
`CMT-Invoices-Setup` artifact on that run is the installer to give her. Each
run takes about 8 minutes of GitHub Actions time. Pushes that only change
`.md` files do not trigger a build.

**Planned data layout (Gates 3 and 4)**

```
CMT Invoices/
  data/cmt-invoices.json     clients, invoices, saved line items, templates,
                             settings, every invoice number ever issued
  data/backups/              last 20 copies of the data file
  Invoices/2027/             INV-2027-01-001 Client Name.pdf
  Logos/                     CMT logo, client logos
  Invoice Ledger.xlsx        one row per invoice, rewritten by the app
```

Rules to build in: a finalized invoice is locked and is corrected by void and
reissue, a number is assigned at finalize and never reused, the data file is
written to a temporary file and swapped in so it is never half written, and
the ledger write reports a locked file plainly instead of failing.
