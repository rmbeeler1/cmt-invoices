import { useState } from "react";
import { Field, linesToText, TermsSelect, textToLines, type AppContext } from "./ui.tsx";

export function SettingsScreen({ app }: { app: AppContext }) {
  const { data, state, act, run } = app;
  const [form, setForm] = useState(() => ({
    businessName: data.settings.businessName,
    fromLines: linesToText(data.settings.fromLines),
    paymentInstructions: data.settings.paymentInstructions,
    closingLine: data.settings.closingLine,
    defaultNetDays: data.settings.defaultNetDays,
  }));
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  const save = () =>
    act(
      {
        type: "saveSettings",
        settings: { ...form, fromLines: textToLines(form.fromLines) },
      },
      "Settings saved.",
    );

  return (
    <>
      <header className="page-header">
        <h1>Settings</h1>
        <div className="actions">
          <button className="primary" onClick={save}>
            Save settings
          </button>
        </div>
      </header>

      <div className="split even">
        <section className="card form">
          <h2>What prints on every invoice</h2>
          <Field label="Business name">
            <input value={form.businessName} onChange={(event) => set({ businessName: event.target.value })} placeholder="Can't Miss Talent" />
          </Field>
          <Field label="Address and contact lines" hint="One line per row: who to pay, address, phone, email.">
            <textarea rows={5} value={form.fromLines} onChange={(event) => set({ fromLines: event.target.value })} />
          </Field>
          <Field label="How to pay" hint="Printed in the How to pay box. Do not put bank account numbers here.">
            <textarea rows={4} value={form.paymentInstructions} onChange={(event) => set({ paymentInstructions: event.target.value })} />
          </Field>
          <Field label="Closing line" hint="Printed at the bottom. Leave empty for none.">
            <input value={form.closingLine} onChange={(event) => set({ closingLine: event.target.value })} />
          </Field>
          <Field label="Default terms">
            <TermsSelect value={form.defaultNetDays} onChange={(value) => set({ defaultNetDays: value ?? 30 })} />
          </Field>
        </section>

        <section className="card form">
          <h2>Where invoices are kept</h2>
          <div className="folder">{state.dataFolder}</div>
          <p className="muted">
            Clients, invoices, PDFs and the ledger spreadsheet all live in this folder. Back it up by keeping it inside
            Google Drive.
          </p>
          <div className="actions">
            <button className="secondary" onClick={() => void window.cmt.openFolder()}>
              Open the folder
            </button>
            <button
              className="secondary"
              onClick={async () => {
                const next = await run(window.cmt.chooseFolder);
                if (next) app.setState(next);
              }}
            >
              Use a different folder
            </button>
          </div>
          <p className="muted small">
            Choosing a different folder does not move anything. The app starts using whatever is in the folder you pick.
          </p>
        </section>
      </div>
    </>
  );
}
