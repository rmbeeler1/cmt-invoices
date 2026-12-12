import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AppState, CmtApi, SpikeResult } from "../shared/api.ts";

declare global {
  interface Window {
    cmt: CmtApi;
  }
}

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [result, setResult] = useState<SpikeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.cmt.getState().then(setState).catch((e) => setError(String(e)));
    window.cmt.previewSampleInvoice().then(setPreview).catch((e) => setError(String(e)));
  }, []);

  const run = async <T,>(action: () => Promise<T>, onDone: (value: T) => void) => {
    setBusy(true);
    setError(null);
    try {
      onDone(await action());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const hasFolder = Boolean(state?.dataFolder);

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>CMT Invoices</h1>
          <p className="muted">Test build {state?.version ?? ""}. This version only checks that the basics work on this computer.</p>
        </div>
        <div className="muted small">{state?.platform ?? ""}</div>
      </header>

      <main className="columns">
        <div className="steps">
          <section className="card">
            <div className="step-label">Step 1</div>
            <h2>Choose where invoices are kept</h2>
            <p>
              Everything the app creates goes into one folder called CMT Invoices. Keeping it inside Google Drive or
              OneDrive backs it up automatically.
            </p>
            <div className="folder" data-testid="folder-path">
              {hasFolder ? state!.dataFolder : "No folder chosen yet"}
            </div>
            <div className="actions">
              <button
                className={hasFolder ? "secondary" : "primary"}
                disabled={busy}
                onClick={() => run(window.cmt.useDefaultFolder, setState)}
              >
                Use my Documents folder
              </button>
              <button className="secondary" disabled={busy} onClick={() => run(window.cmt.chooseFolder, setState)}>
                Choose another place
              </button>
            </div>
            {state && !hasFolder && <p className="muted small">Documents option: {state.defaultFolder}</p>}
          </section>

          <section className="card">
            <div className="step-label">Step 2</div>
            <h2>Create a test invoice</h2>
            <p>Saves the sample invoice on the right as a PDF and writes the ledger spreadsheet. Nothing real is created.</p>
            <div className="actions">
              <button
                className="primary"
                disabled={busy || !hasFolder}
                onClick={() => run(window.cmt.runSpike, setResult)}
              >
                {busy ? "Working..." : "Create test invoice"}
              </button>
              {hasFolder && (
                <button className="secondary" disabled={busy} onClick={() => void window.cmt.openFolder()}>
                  Open the folder
                </button>
              )}
            </div>

            {result && (
              <div className={`result ${result.ok ? "ok" : "bad"}`} data-testid="result">
                <div className="result-title">{result.ok ? "Everything worked" : "Something did not work"}</div>
                <ul>
                  {result.checks.map((check) => (
                    <li key={check.label} className={check.ok ? "ok" : "bad"}>
                      <span className="mark">{check.ok ? "OK" : "Failed"}</span>
                      <span>
                        <strong>{check.label}</strong>
                        <span className="detail">{check.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {error && <div className="result bad">{error}</div>}
          </section>
        </div>

        <section className="card preview">
          <div className="step-label">Preview</div>
          <h2>Sample invoice</h2>
          <InvoicePreview html={preview} />
        </section>
      </main>
    </div>
  );
}

// The invoice page is 8.5 inches wide. The preview shrinks the whole page to
// fit the space available, so it always shows edge to edge like a sheet of paper.
const PAGE_WIDTH = 864; // 8.5in sheet plus the gray border around it, in pixels

function InvoicePreview({ html }: { html: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: PAGE_WIDTH, height: 600 });
  // On Windows the invoice frame has been seen to come up blank now and then.
  // After each load the frame is checked, and reloaded if it is empty.
  const [attempt, setAttempt] = useState(0);

  useLayoutEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => setAttempt(0), [html]);

  const checkLoaded = (frame: HTMLIFrameElement) => {
    const loaded = Boolean(frame.contentDocument?.querySelector(".sheet"));
    if (!loaded && attempt < 5) {
      console.warn(`invoice preview came up blank, reloading (attempt ${attempt + 1})`);
      window.setTimeout(() => setAttempt((n) => n + 1), 150);
    }
  };

  // Guard against a zero-size panel (for example while the window is minimized).
  const scale = Math.max(0.1, Math.min(1, size.width / PAGE_WIDTH));
  return (
    <div className="preview-frame" ref={frameRef} data-preview-length={html.length} data-preview-attempt={attempt}>
      {/* The frame is only created once the invoice is ready. It cannot run
          scripts or follow links; it only displays the page. */}
      {html !== "" && (
        <iframe
          key={attempt}
          title="Sample invoice preview"
          sandbox="allow-same-origin"
          srcDoc={html}
          onLoad={(event) => checkLoaded(event.currentTarget)}
          style={{
            width: PAGE_WIDTH,
            height: size.height / scale,
            transform: `scale(${scale})`,
          }}
        />
      )}
    </div>
  );
}
