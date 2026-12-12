import { useState } from "react";
import type { BackupInfo } from "../shared/api.ts";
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
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);

  const showBackups = async () => setBackups(await run(window.cmt.listBackups));
  const restore = async (name: string) => {
    const result = await run(() => window.cmt.restoreBackup(name));
    setRestoring(null);
    if (!result) return;
    app.setData(result.data);
    app.notify(result.warning ? { kind: "warning", text: result.warning } : { kind: "ok", text: "Backup restored. What you had before was saved as a new backup." });
    setBackups(await run(window.cmt.listBackups));
  };
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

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

          <h2>Backups</h2>
          <p className="muted">
            A copy of your data is kept before every change, the newest 20. Restoring one brings back the clients and
            invoices as they were then. Invoice numbers already used are never handed out again.
          </p>
          {backups === null ? (
            <div className="actions">
              <button className="secondary" onClick={showBackups}>
                Show backups
              </button>
            </div>
          ) : backups.length === 0 ? (
            <p className="muted">No backups yet.</p>
          ) : (
            <ul className="backups" data-testid="backup-list">
              {backups.map((backup) => (
                <li key={backup.name}>
                  <span>
                    <span className="strong">{when(backup.savedAt)}</span>
                    <span className="muted small">
                      {" "}
                      {backup.invoices} invoices, {backup.clients} clients
                    </span>
                  </span>
                  {restoring === backup.name ? (
                    <span className="actions">
                      <button className="primary" onClick={() => restore(backup.name)}>
                        Yes, restore
                      </button>
                      <button className="secondary" onClick={() => setRestoring(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button className="link" onClick={() => setRestoring(backup.name)}>
                      Restore
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
