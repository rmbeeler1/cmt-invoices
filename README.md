# CMT Invoices

Local invoicing app for Can't Miss Talent. Runs on a Windows PC with all data
in one folder. Plan and gates: "Invoicing App: MVP Plan".

**New here? Read [HANDOVER.md](HANDOVER.md) first.** It has the current state, the next steps and how to help Anna on her PC.

## Status

Gates 1 to 4 are built: setup, clients, saved items, templates, the invoice
editor with live preview, finalize to numbered PDFs, sent and paid tracking,
voiding, a dashboard, reports, the ledger spreadsheet and backup restore.
Next is Gate 5, the pilot on Anna's PC. Every push to `main` builds and tests
it on Windows and saves the installer (Actions tab, "Build Windows
installer", artifact `CMT-Invoices-Setup`).

## What is here

- `src/main/` the app's main process: folders and files, PDF export, ledger.
- `src/preload/` the short list of calls the screens are allowed to make.
- `src/renderer/` the screens (React).
- `src/shared/` invoice math, numbering and file names, with tests.
- `templates/invoice/` the invoice template (HTML and CSS). The same output is
  used for the on-screen preview and the PDF.
- `samples/` sample invoice data, including a long invoice that tests wrapping
  and page breaks.
- `scripts/` build, sample render and the click-through test.
- `assets/` CMT logo and the bundled fonts (Inter, Archivo Black, both under
  the SIL Open Font License).

## Commands

```
npm install
npm test          invoice math, numbering and file name tests
npm run build     build the app into dist/
npm start         build and open the app
npm run smoke     open the app, click through it, check the files it makes
npm run dist:win  build the Windows installer into release/ (run on Windows)
npm run sample    render the sample invoices to out/
```

`npm run sample` needs Chrome. Set `CHROME_PATH` if it is not at
`/usr/bin/google-chrome`.
