import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AppState, CmtApi, MutationResult } from "../shared/api.ts";
import type { Action, DataFile, DraftInput } from "../shared/model.ts";
import { formatTerms } from "../shared/invoiceMath.ts";

declare global {
  interface Window {
    cmt: CmtApi;
  }
}

export type Screen =
  | { name: "dashboard" }
  | { name: "reports" }
  | { name: "invoices" }
  | { name: "invoice"; id: string | null; seed?: Partial<DraftInput>; nonce?: number }
  | { name: "clients" }
  | { name: "saved" }
  | { name: "settings" };

export interface Notice {
  kind: "ok" | "warning" | "error";
  text: string;
}

/** What every screen gets: the data, and the ways to change it or move around. */
export interface AppContext {
  state: AppState;
  data: DataFile;
  go: (screen: Screen) => void;
  /** Saves a change. Shows any problem and returns null if it did not save. */
  act: (action: Action, okText?: string) => Promise<MutationResult | null>;
  /** Runs any other call, showing a problem if it fails. */
  run: <T>(work: () => Promise<T>) => Promise<T | null>;
  setData: (data: DataFile) => void;
  setState: (state: AppState) => void;
  notify: (notice: Notice | null) => void;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

const COMMON_TERMS = [0, 15, 30, 45, 60, 90];

export function TermsSelect(props: {
  value: number | null;
  onChange: (value: number | null) => void;
  /** Adds a first option meaning "use the default". */
  defaultLabel?: string;
}) {
  const options = [...COMMON_TERMS];
  if (props.value !== null && !options.includes(props.value)) options.push(props.value);
  return (
    <select
      value={props.value === null ? "" : String(props.value)}
      onChange={(event) => props.onChange(event.target.value === "" ? null : Number(event.target.value))}
    >
      {props.defaultLabel && <option value="">{props.defaultLabel}</option>}
      {options.sort((a, b) => a - b).map((days) => (
        <option key={days} value={days}>
          {formatTerms(days)}
        </option>
      ))}
    </select>
  );
}

export function linesToText(lines: string[]): string {
  return lines.join("\n");
}

export function textToLines(text: string): string[] {
  return text.split("\n").map((line) => line.trim()).filter((line) => line !== "");
}

// The invoice page is 8.5 inches wide. The preview shrinks the whole page to
// fit the space available, so it always shows edge to edge like a sheet of paper.
const PAGE_WIDTH = 864; // 8.5in sheet plus the gray border around it, in pixels

export function InvoicePreview({ html, title }: { html: string; title: string }) {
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
          title={title}
          sandbox="allow-same-origin"
          srcDoc={html}
          onLoad={(event) => checkLoaded(event.currentTarget)}
          style={{ width: PAGE_WIDTH, height: size.height / scale, transform: `scale(${scale})` }}
        />
      )}
    </div>
  );
}
