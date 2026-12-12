import { useCallback, useEffect, useMemo, useState } from "react";
import type { AppState } from "../shared/api.ts";
import type { Action, DataFile } from "../shared/model.ts";
import { ClientsScreen } from "./Clients.tsx";
import { DashboardScreen } from "./Dashboard.tsx";
import { ReportsScreen } from "./Reports.tsx";
import { InvoiceScreen } from "./InvoiceEditor.tsx";
import { InvoicesScreen } from "./Invoices.tsx";
import { SavedScreen } from "./Saved.tsx";
import { SettingsScreen } from "./Settings.tsx";
import type { AppContext, Notice, Screen } from "./ui.tsx";

const NAV: { name: Screen["name"]; label: string }[] = [
  { name: "dashboard", label: "Dashboard" },
  { name: "invoices", label: "Invoices" },
  { name: "clients", label: "Clients" },
  { name: "saved", label: "Saved items" },
  { name: "reports", label: "Reports" },
  { name: "settings", label: "Settings" },
];

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [data, setData] = useState<DataFile | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: "dashboard" });
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    window.cmt.getState().then(setState).catch((error) => setNotice({ kind: "error", text: message(error) }));
  }, []);

  // The data is loaded once a folder is known, and again if the folder changes.
  useEffect(() => {
    if (!state?.dataFolder) return;
    window.cmt.getData().then(setData).catch((error) => setNotice({ kind: "error", text: message(error) }));
  }, [state?.dataFolder]);

  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (error) {
      setNotice({ kind: "error", text: message(error) });
      return null;
    }
  }, []);

  const act = useCallback(
    (action: Action, okText?: string) =>
      run(async () => {
        const result = await window.cmt.mutate(action);
        setData(result.data);
        setNotice(result.warning ? { kind: "warning", text: result.warning } : okText ? { kind: "ok", text: okText } : null);
        return result;
      }),
    [run],
  );

  const go = useCallback((next: Screen) => setScreen(next), []);

  const context = useMemo<AppContext | null>(
    () => (state && data ? { state, data, go, act, run, setData, setState, notify: setNotice } : null),
    [state, data, go, act, run],
  );

  if (!state) return <div className="centered">{notice ? notice.text : "Starting..."}</div>;

  if (!state.dataFolder) {
    return (
      <div className="centered">
        <section className="card setup">
          <h1>Welcome to CMT Invoices</h1>
          <p>
            First, choose where invoices are kept. Everything the app creates goes into one folder called CMT Invoices.
            Keeping it inside Google Drive backs it up and lets you open the ledger in Google Sheets.
          </p>
          <div className="actions">
            <button className="primary" onClick={() => run(window.cmt.chooseFolder).then((next) => next && setState(next))}>
              Choose a place
            </button>
            <button className="secondary" onClick={() => run(window.cmt.useDefaultFolder).then((next) => next && setState(next))}>
              Use my Documents folder
            </button>
          </div>
          <p className="muted small">Documents option: {state.defaultFolder}</p>
          {notice && <div className={`notice ${notice.kind}`}>{notice.text}</div>}
        </section>
      </div>
    );
  }

  if (state.dataError) {
    return (
      <div className="centered">
        <section className="card setup">
          <h1>The invoice data could not be opened</h1>
          <p>{state.dataError}</p>
          <div className="actions">
            <button className="secondary" onClick={() => void window.cmt.openFolder()}>
              Open the folder
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!context) return <div className="centered">{notice ? notice.text : "Loading..."}</div>;

  const current = screen.name === "invoice" ? "invoices" : screen.name;
  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand">CMT Invoices</div>
        {NAV.map((item) => (
          <button
            key={item.name}
            className={`nav-item${current === item.name ? " active" : ""}`}
            onClick={() => {
              setNotice(null);
              setScreen({ name: item.name } as Screen);
            }}
          >
            {item.label}
          </button>
        ))}
        <div className="sidebar-foot">Version {state.version}</div>
      </nav>
      <main className="page">
        {notice && (
          <div className={`notice ${notice.kind}`} role="status" data-testid="notice">
            <span>{notice.text}</span>
            <button className="link" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        )}
        {screen.name === "dashboard" && <DashboardScreen app={context} />}
        {screen.name === "reports" && <ReportsScreen app={context} />}
        {screen.name === "invoices" && <InvoicesScreen app={context} />}
        {screen.name === "invoice" && (
          <InvoiceScreen key={`${screen.id ?? "new"}-${screen.nonce ?? 0}`} app={context} id={screen.id} seed={screen.seed} />
        )}
        {screen.name === "clients" && <ClientsScreen app={context} />}
        {screen.name === "saved" && <SavedScreen app={context} />}
        {screen.name === "settings" && <SettingsScreen app={context} />}
      </main>
    </div>
  );
}
