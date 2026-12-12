# CMT Invoices

Local invoicing app for Can't Miss Talent. Runs on a Windows PC with all data
in one folder. Plan and gates: "Invoicing App: MVP Plan".

## Status

Gate 1 (invoice template) is built and waiting on sign-off. There is no app
yet, only the template and the invoice math.

## What is here

- `templates/invoice/` the invoice template (HTML and CSS). The same output is
  used for the on-screen preview and the PDF.
- `src/shared/` invoice math: money in whole cents, due dates, formatting, and
  its tests.
- `samples/` sample invoice data, including a long invoice that tests wrapping
  and page breaks.
- `scripts/render-sample.ts` renders the samples to PDF in `out/`.
- `assets/` CMT logo and the bundled fonts (Inter, Archivo Black, both under
  the SIL Open Font License).

## Commands

```
npm install
npm test          run the invoice math tests
npm run sample    render the sample invoices to out/
```

`npm run sample` needs Chrome. Set `CHROME_PATH` if it is not at
`/usr/bin/google-chrome`.
