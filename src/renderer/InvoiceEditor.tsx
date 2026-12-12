import { useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  computeAmounts,
  formatDate,
  formatMoney,
  formatMoneyInput,
  formatQuantity,
  parseMoney,
  parseQuantity,
  todayIso,
} from "../shared/invoiceMath.ts";
import type { DraftInput, Invoice } from "../shared/model.ts";
import { statusLabel } from "../shared/store.ts";
import { Field, InvoicePreview, TermsSelect, type AppContext } from "./ui.tsx";

interface LineForm {
  key: number;
  description: string;
  detail: string;
  quantity: string;
  rate: string;
}

interface Form {
  clientId: string;
  invoiceDate: string;
  netDays: number;
  poNumber: string;
  lines: LineForm[];
  discount: string;
  taxPercent: string;
  notes: string;
}

let nextKey = 1;
const blankLine = (): LineForm => ({ key: nextKey++, description: "", detail: "", quantity: "1", rate: "" });

function startingForm(app: AppContext, invoice: Invoice | undefined, seed: Partial<DraftInput> | undefined): Form {
  const source = invoice ?? seed ?? {};
  const lines = (source.lines ?? []).map((line) => ({
    key: nextKey++,
    description: line.description,
    detail: line.detail,
    quantity: formatQuantity(line.quantity),
    rate: formatMoneyInput(line.rateCents),
  }));
  return {
    clientId: source.clientId ?? "",
    invoiceDate: source.invoiceDate ?? todayIso(),
    netDays: source.netDays ?? app.data.settings.defaultNetDays,
    poNumber: source.poNumber ?? "",
    lines: lines.length > 0 ? lines : [blankLine()],
    discount: source.discountCents ? formatMoneyInput(source.discountCents) : "",
    taxPercent: source.taxRateBps ? String(source.taxRateBps / 100) : "",
    notes: source.notes ?? "",
  };
}

/** Turns what is typed into the form into a draft, listing anything that does not make sense. */
function readForm(form: Form, id: string | undefined): { draft: DraftInput; problems: string[] } {
  const problems: string[] = [];
  const lines = form.lines
    .filter((line) => line.description.trim() !== "" || line.detail.trim() !== "" || line.rate.trim() !== "")
    .map((line, index) => {
      const label = line.description.trim() || `line ${index + 1}`;
      const quantity = parseQuantity(line.quantity);
      const rateCents = parseMoney(line.rate);
      if (line.description.trim() === "") problems.push(`Line ${index + 1} needs a description.`);
      if (quantity === null) problems.push(`The quantity on "${label}" is not a number.`);
      if (rateCents === null) problems.push(`The rate on "${label}" is not an amount.`);
      return { description: line.description, detail: line.detail, quantity: quantity ?? 0, rateCents: rateCents ?? 0 };
    });

  let discountCents = 0;
  if (form.discount.trim() !== "") {
    const parsed = parseMoney(form.discount);
    if (parsed === null) problems.push("The discount is not an amount.");
    else discountCents = parsed;
  }
  let taxRateBps = 0;
  if (form.taxPercent.trim() !== "") {
    if (/^\d{1,2}(\.\d{1,2})?$/.test(form.taxPercent.trim())) taxRateBps = Math.round(Number(form.taxPercent) * 100);
    else problems.push("The tax rate should be a percent, like 8.25.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.invoiceDate)) problems.push("Choose an invoice date.");

  return {
    draft: {
      id,
      clientId: form.clientId,
      invoiceDate: form.invoiceDate,
      netDays: form.netDays,
      poNumber: form.poNumber,
      lines,
      discountCents,
      taxRateBps,
      notes: form.notes,
    },
    problems,
  };
}

export function InvoiceScreen({ app, id, seed }: { app: AppContext; id: string | null; seed?: Partial<DraftInput> }) {
  const invoice = id ? app.data.invoices.find((entry) => entry.id === id) : undefined;
  if (id && !invoice) {
    return (
      <section className="card empty">
        <h2>That invoice is no longer here</h2>
        <button className="secondary" onClick={() => app.go({ name: "invoices" })}>
          Back to invoices
        </button>
      </section>
    );
  }
  if (invoice && invoice.status !== "draft") return <InvoiceViewer app={app} invoice={invoice} />;
  return <InvoiceEditor app={app} invoice={invoice} seed={seed} />;
}

function InvoiceEditor({ app, invoice, seed }: { app: AppContext; invoice?: Invoice; seed?: Partial<DraftInput> }) {
  const { data, act, go, run } = app;
  const [form, setForm] = useState<Form>(() => startingForm(app, invoice, seed));
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [showExtras, setShowExtras] = useState(() => Boolean(form.discount || form.taxPercent || form.poNumber));

  const { draft, problems } = useMemo(() => readForm(form, invoice?.id), [form, invoice?.id]);
  const set = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));
  const setLine = (key: number, patch: Partial<LineForm>) =>
    setForm((current) => ({ ...current, lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) }));

  // The preview follows the form, a moment after typing stops.
  const latest = useRef(0);
  useEffect(() => {
    const ticket = ++latest.current;
    const timer = window.setTimeout(() => {
      window.cmt
        .previewDraft(draft)
        .then((html) => ticket === latest.current && setPreview(html))
        .catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draft, data.settings, data.clients]);

  const amounts = useMemo(() => {
    try {
      return computeAmounts({ lineItems: draft.lines, discountCents: draft.discountCents, taxRateBps: draft.taxRateBps });
    } catch {
      return null;
    }
  }, [draft]);

  let dueDate = "";
  try {
    dueDate = formatDate(addDays(form.invoiceDate, form.netDays));
  } catch {
    dueDate = "";
  }

  const clients = data.clients.filter((client) => !client.archived || client.id === form.clientId);

  const chooseClient = (clientId: string) => {
    const client = data.clients.find((entry) => entry.id === clientId);
    set({ clientId, netDays: client?.defaultNetDays ?? data.settings.defaultNetDays });
  };

  const addSavedItem = (itemId: string) => {
    const item = data.savedLineItems.find((entry) => entry.id === itemId);
    if (!item) return;
    const line: LineForm = { key: nextKey++, description: item.description, detail: item.detail, quantity: "1", rate: formatMoneyInput(item.rateCents) };
    setForm((current) => {
      const onlyBlank = current.lines.length === 1 && current.lines[0].description === "" && current.lines[0].rate === "";
      return { ...current, lines: onlyBlank ? [line] : [...current.lines, line] };
    });
  };

  const busyWhile = async <T,>(work: () => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  };

  /** Saves the draft and returns its id, or null if something needs fixing first. */
  const save = async (okText?: string): Promise<string | null> => {
    if (problems.length > 0) {
      app.notify({ kind: "error", text: problems[0] });
      return null;
    }
    const result = await act({ type: "saveDraft", draft }, okText);
    return result?.id ?? null;
  };

  const saveDraft = () =>
    busyWhile(async () => {
      const savedId = await save("Draft saved.");
      if (savedId && !invoice) go({ name: "invoice", id: savedId });
    });

  const askToFinalize = () => {
    if (problems.length > 0) return app.notify({ kind: "error", text: problems[0] });
    if (form.clientId === "") return app.notify({ kind: "error", text: "Choose a client before finalizing." });
    if (draft.lines.length === 0) return app.notify({ kind: "error", text: "Add at least one line item before finalizing." });
    if (!amounts) return app.notify({ kind: "error", text: "The discount is larger than the subtotal." });
    app.notify(null);
    setConfirming(true);
  };

  const finalize = () =>
    busyWhile(async () => {
      const savedId = await save();
      if (!savedId) return setConfirming(false);
      const result = await run(() => window.cmt.finalizeInvoice(savedId));
      setConfirming(false);
      if (!result) {
        if (!invoice) go({ name: "invoice", id: savedId });
        return;
      }
      app.setData(result.data);
      const done = result.data.invoices.find((entry) => entry.id === savedId);
      app.notify(
        result.warning
          ? { kind: "warning", text: result.warning }
          : { kind: "ok", text: `${done?.number ?? "Invoice"} is finalized and its PDF is saved in your Invoices folder.` },
      );
      go({ name: "invoice", id: savedId });
    });

  const saveTemplate = () =>
    busyWhile(async () => {
      if (problems.length > 0) return app.notify({ kind: "error", text: problems[0] });
      const result = await act(
        { type: "saveTemplate", template: { name: templateName ?? "", clientId: form.clientId, netDays: form.netDays, lines: draft.lines, notes: form.notes } },
        `Template "${(templateName ?? "").trim()}" saved.`,
      );
      if (result) setTemplateName(null);
    });

  const deleteDraft = () =>
    busyWhile(async () => {
      if (invoice && !(await act({ type: "deleteDraft", id: invoice.id }, "Draft deleted."))) return;
      go({ name: "invoices" });
    });

  return (
    <>
      <header className="page-header">
        <div>
          <button className="link" onClick={() => go({ name: "invoices" })}>
            Back to invoices
          </button>
          <h1>{invoice ? "Draft invoice" : "New invoice"}</h1>
        </div>
        <div className="actions">
          {invoice && (
            <button className="secondary" disabled={busy} onClick={deleteDraft}>
              Delete draft
            </button>
          )}
          <button className="secondary" disabled={busy} onClick={() => setTemplateName(templateName === null ? "" : null)}>
            Save as template
          </button>
          <button className="secondary" disabled={busy} onClick={saveDraft}>
            Save draft
          </button>
          <button className="primary" disabled={busy} onClick={askToFinalize}>
            Finalize and save PDF
          </button>
        </div>
      </header>

      {templateName !== null && (
        <div className="confirm">
          <Field label="Template name" hint="Saves the client, terms, line items and notes so a new invoice can start from them.">
            <input value={templateName} autoFocus onChange={(event) => setTemplateName(event.target.value)} placeholder="Standard placement fee" />
          </Field>
          <div className="actions">
            <button className="primary" disabled={busy || templateName.trim() === ""} onClick={saveTemplate}>
              Save template
            </button>
            <button className="secondary" onClick={() => setTemplateName(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <div className="confirm" role="alertdialog" aria-label="Finalize invoice">
          <div>
            <strong>Finalize this invoice?</strong>
            <p>
              It gets the next invoice number, its PDF is saved, and it is locked. After this it can be voided but not
              edited.
            </p>
          </div>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={finalize}>
              {busy ? "Saving..." : "Yes, finalize"}
            </button>
            <button className="secondary" disabled={busy} onClick={() => setConfirming(false)}>
              Not yet
            </button>
          </div>
        </div>
      )}

      <div className="editor">
        <section className="card form">
          <div className="grid2">
            <Field label="Client">
              <select value={form.clientId} onChange={(event) => chooseClient(event.target.value)}>
                <option value="">Choose a client...</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Invoice date">
              <input type="date" value={form.invoiceDate} onChange={(event) => set({ invoiceDate: event.target.value })} />
            </Field>
            <Field label="Terms" hint={dueDate ? `Due ${dueDate}` : undefined}>
              <TermsSelect value={form.netDays} onChange={(value) => set({ netDays: value ?? data.settings.defaultNetDays })} />
            </Field>
            {data.clients.length === 0 && (
              <div className="field">
                <span>No clients yet</span>
                <button className="secondary" onClick={() => go({ name: "clients" })}>
                  Add a client
                </button>
              </div>
            )}
          </div>

          <h2>Line items</h2>
          <div className="line-head">
            <span>Item</span>
            <span className="num">Qty</span>
            <span className="num">Rate</span>
            <span className="num">Amount</span>
            <span></span>
          </div>
          {form.lines.map((line, index) => {
            const quantity = parseQuantity(line.quantity);
            const rate = parseMoney(line.rate);
            const amount = quantity !== null && rate !== null ? computeAmounts({ lineItems: [{ description: "", quantity, rateCents: rate }] }).totalCents : null;
            return (
              <div className="line" key={line.key}>
                <input
                  aria-label={`Description ${index + 1}`}
                  placeholder="Description"
                  value={line.description}
                  onChange={(event) => setLine(line.key, { description: event.target.value })}
                />
                <div className="line-main">
                  <input
                    aria-label={`Details ${index + 1}`}
                    placeholder="Details (optional)"
                    value={line.detail}
                    onChange={(event) => setLine(line.key, { detail: event.target.value })}
                  />
                  <input
                    aria-label={`Quantity ${index + 1}`}
                    className="num"
                    title="Quantity"
                    value={line.quantity}
                    onChange={(event) => setLine(line.key, { quantity: event.target.value })}
                  />
                  <input
                    aria-label={`Rate ${index + 1}`}
                    className="num"
                    title="Rate"
                    placeholder="Rate"
                    value={line.rate}
                    onChange={(event) => setLine(line.key, { rate: event.target.value })}
                  />
                  <div className="num amount">{amount === null ? "" : formatMoney(amount)}</div>
                  <button
                    className="link"
                    aria-label={`Remove line ${index + 1}`}
                    onClick={() =>
                      setForm((current) => {
                        const lines = current.lines.filter((entry) => entry.key !== line.key);
                        return { ...current, lines: lines.length > 0 ? lines : [blankLine()] };
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
          <div className="actions">
            <button className="secondary" onClick={() => setForm((current) => ({ ...current, lines: [...current.lines, blankLine()] }))}>
              Add a line
            </button>
            {data.savedLineItems.length > 0 && (
              <select aria-label="Add a saved item" value="" onChange={(event) => addSavedItem(event.target.value)}>
                <option value="">Add a saved item...</option>
                {data.savedLineItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.description} ({formatMoney(item.rateCents)})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="totals" data-testid="totals">
            {amounts ? (
              <>
                <div>
                  <span>Subtotal</span>
                  <span>{formatMoney(amounts.subtotalCents)}</span>
                </div>
                {amounts.discountCents > 0 && (
                  <div>
                    <span>Discount</span>
                    <span>-{formatMoney(amounts.discountCents)}</span>
                  </div>
                )}
                {draft.taxRateBps > 0 && (
                  <div>
                    <span>Tax</span>
                    <span>{formatMoney(amounts.taxCents)}</span>
                  </div>
                )}
                <div className="grand">
                  <span>Total due</span>
                  <span data-testid="total-due">{formatMoney(amounts.totalCents)}</span>
                </div>
              </>
            ) : (
              <div className="bad">The discount is larger than the subtotal.</div>
            )}
          </div>

          {showExtras ? (
            <div className="grid2">
              <Field label="PO number">
                <input value={form.poNumber} onChange={(event) => set({ poNumber: event.target.value })} />
              </Field>
              <Field label="Discount ($)">
                <input className="num" value={form.discount} placeholder="0.00" onChange={(event) => set({ discount: event.target.value })} />
              </Field>
              <Field label="Tax rate (%)" hint="Leave empty for no tax.">
                <input className="num" value={form.taxPercent} placeholder="0" onChange={(event) => set({ taxPercent: event.target.value })} />
              </Field>
            </div>
          ) : (
            <button className="link" onClick={() => setShowExtras(true)}>
              Add a PO number, discount or tax
            </button>
          )}

          <Field label="Notes on the invoice">
            <textarea rows={3} value={form.notes} onChange={(event) => set({ notes: event.target.value })} />
          </Field>

          {problems.length > 0 && (
            <ul className="problems">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="card preview">
          <div className="step-label">Preview</div>
          <InvoicePreview html={preview} title="Invoice preview" />
        </section>
      </div>
    </>
  );
}

function InvoiceViewer({ app, invoice }: { app: AppContext; invoice: Invoice }) {
  const { act, go, run } = app;
  const [preview, setPreview] = useState("");
  const [sentOn, setSentOn] = useState(todayIso());
  const [paidOn, setPaidOn] = useState(todayIso());
  const [confirmVoid, setConfirmVoid] = useState(false);
  const status = statusLabel(invoice, todayIso());
  const isVoid = invoice.status === "void";

  const setDates = (sentDate: string | null, paidDate: string | null, okText: string) =>
    act({ type: "setInvoiceDates", id: invoice.id, sentDate, paidDate }, okText);

  useEffect(() => {
    window.cmt.previewInvoice(invoice.id).then(setPreview).catch(() => undefined);
  }, [invoice.id, invoice.status, invoice.updatedAt]);

  const duplicate = async () => {
    const result = await act({ type: "duplicateInvoice", id: invoice.id }, "A new draft was made from this invoice.");
    if (result?.id) go({ name: "invoice", id: result.id });
  };

  return (
    <>
      <header className="page-header">
        <div>
          <button className="link" onClick={() => go({ name: "invoices" })}>
            Back to invoices
          </button>
          <h1>
            {invoice.number} <span className={`pill ${status.toLowerCase()}`}>{status}</span>
          </h1>
        </div>
        <div className="actions">
          <button className="secondary" onClick={duplicate}>
            Duplicate as new draft
          </button>
          <button className="secondary" onClick={() => run(() => window.cmt.showInvoiceInFolder(invoice.id))}>
            Show in folder
          </button>
          <button className="primary" onClick={() => run(() => window.cmt.openInvoicePdf(invoice.id))}>
            Open PDF
          </button>
        </div>
      </header>
      <div className="viewer">
        <section className="card facts">
          <dl>
            <dt>Client</dt>
            <dd>{invoice.snapshot?.billToName}</dd>
            <dt>Invoice date</dt>
            <dd>{formatDate(invoice.invoiceDate)}</dd>
            <dt>Due</dt>
            <dd>{invoice.snapshot ? formatDate(invoice.snapshot.dueDate) : ""}</dd>
            <dt>Total</dt>
            <dd className="strong">{invoice.snapshot ? formatMoney(invoice.snapshot.totalCents) : ""}</dd>
            <dt>PDF</dt>
            <dd className="small">{invoice.pdfFile}</dd>
          </dl>
          <p className="muted small">This invoice is locked. To change it, duplicate it as a new draft.</p>

          {isVoid ? (
            <p className="strong">Voided{invoice.voidedAt ? ` on ${formatDate(invoice.voidedAt.slice(0, 10))}` : ""}. It no longer counts in any total.</p>
          ) : (
            <div className="status-actions">
              <h2>Status</h2>
              {invoice.sentDate ? (
                <p>
                  Sent on {formatDate(invoice.sentDate)}.{" "}
                  <button className="link" onClick={() => setDates(null, invoice.paidDate, "Sent date cleared.")}>
                    Clear
                  </button>
                </p>
              ) : (
                <div className="date-action">
                  <input type="date" aria-label="Sent date" value={sentOn} onChange={(event) => setSentOn(event.target.value)} />
                  <button className="secondary" onClick={() => setDates(sentOn, invoice.paidDate, `${invoice.number} marked as sent.`)}>
                    Mark sent
                  </button>
                </div>
              )}
              {invoice.paidDate ? (
                <p>
                  Paid on {formatDate(invoice.paidDate)}.{" "}
                  <button className="link" onClick={() => setDates(invoice.sentDate, null, "Paid date cleared.")}>
                    Clear
                  </button>
                </p>
              ) : (
                <div className="date-action">
                  <input type="date" aria-label="Paid date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
                  <button className="secondary" onClick={() => setDates(invoice.sentDate, paidOn, `${invoice.number} marked as paid.`)}>
                    Mark paid
                  </button>
                </div>
              )}
              {confirmVoid ? (
                <div className="void-confirm">
                  <p>Voiding cannot be undone. The number stays used and the invoice drops out of every total.</p>
                  <div className="actions">
                    <button
                      className="primary"
                      onClick={async () => {
                        await act({ type: "voidInvoice", id: invoice.id }, `${invoice.number} is voided.`);
                        setConfirmVoid(false);
                      }}
                    >
                      Yes, void it
                    </button>
                    <button className="secondary" onClick={() => setConfirmVoid(false)}>
                      Keep it
                    </button>
                  </div>
                </div>
              ) : (
                <button className="link" onClick={() => setConfirmVoid(true)}>
                  Void this invoice
                </button>
              )}
            </div>
          )}
        </section>
        <section className="card preview">
          <InvoicePreview html={preview} title="Invoice preview" />
        </section>
      </div>
    </>
  );
}
