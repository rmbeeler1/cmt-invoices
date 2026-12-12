import { useState } from "react";
import { formatMoney, formatMoneyInput, formatTerms, parseMoney } from "../shared/invoiceMath.ts";
import { Field, type AppContext } from "./ui.tsx";

interface ItemForm {
  id?: string;
  description: string;
  detail: string;
  rate: string;
}

export function SavedScreen({ app }: { app: AppContext }) {
  const { data, act, go } = app;
  const [form, setForm] = useState<ItemForm | null>(null);
  const set = (patch: Partial<ItemForm>) => setForm((current) => (current ? { ...current, ...patch } : current));

  const saveItem = async () => {
    if (!form) return;
    const rateCents = parseMoney(form.rate || "0");
    if (rateCents === null) return app.notify({ kind: "error", text: "The rate is not an amount." });
    const item = { id: form.id, description: form.description, detail: form.detail, rateCents };
    if (await act({ type: "saveSavedItem", item }, "Saved line item kept.")) setForm(null);
  };

  return (
    <>
      <header className="page-header">
        <h1>Saved items</h1>
      </header>

      <div className="split">
        <section className="card flush">
          <div className="card-head">
            <div>
              <h2>Saved line items</h2>
              <p className="muted">Things you bill often. Add one to an invoice with a single pick.</p>
            </div>
            <button className="primary" onClick={() => setForm({ description: "", detail: "", rate: "" })}>
              Add a saved item
            </button>
          </div>
          {data.savedLineItems.length > 0 && (
            <table className="list" data-testid="saved-item-list">
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="num">Rate</th>
                </tr>
              </thead>
              <tbody>
                {data.savedLineItems.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setForm({ id: item.id, description: item.description, detail: item.detail, rate: formatMoneyInput(item.rateCents) })}
                  >
                    <td>
                      <span className="strong">{item.description}</span>
                      {item.detail && <div className="muted small">{item.detail}</div>}
                    </td>
                    <td className="num">{formatMoney(item.rateCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {form && (
          <section className="card form">
            <h2>{form.id ? "Edit saved item" : "New saved item"}</h2>
            <Field label="Description">
              <input value={form.description} autoFocus onChange={(event) => set({ description: event.target.value })} placeholder="Placement fee" />
            </Field>
            <Field label="Details" hint="Optional second line under the description.">
              <input value={form.detail} onChange={(event) => set({ detail: event.target.value })} />
            </Field>
            <Field label="Usual rate ($)" hint="You can change it on each invoice.">
              <input className="num" value={form.rate} onChange={(event) => set({ rate: event.target.value })} placeholder="0.00" />
            </Field>
            <div className="actions">
              <button className="primary" onClick={saveItem}>
                Save item
              </button>
              <button className="secondary" onClick={() => setForm(null)}>
                Cancel
              </button>
              {form.id && (
                <button
                  className="link"
                  onClick={async () => {
                    if (await act({ type: "deleteSavedItem", id: form.id! }, "Saved line item removed.")) setForm(null);
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          </section>
        )}
      </div>

      <section className="card flush">
        <div className="card-head">
          <div>
            <h2>Invoice templates</h2>
            <p className="muted">
              A whole invoice setup saved under a name. Make one from any draft with "Save as template", then start new
              invoices from it.
            </p>
          </div>
        </div>
        {data.templates.length > 0 && (
          <table className="list" data-testid="template-list">
            <thead>
              <tr>
                <th>Template</th>
                <th>Client</th>
                <th>Terms</th>
                <th>Line items</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.templates.map((template) => (
                <tr key={template.id}>
                  <td className="strong">{template.name}</td>
                  <td>{data.clients.find((client) => client.id === template.clientId)?.name ?? <span className="muted">Any</span>}</td>
                  <td>{template.netDays === null ? "Default" : formatTerms(template.netDays)}</td>
                  <td>{template.lines.map((line) => line.description).join(", ")}</td>
                  <td className="num">
                    <button
                      className="link"
                      onClick={() =>
                        go({
                          name: "invoice",
                          id: null,
                          nonce: Date.now(),
                          seed: { clientId: template.clientId, netDays: template.netDays ?? undefined, lines: template.lines, notes: template.notes },
                        })
                      }
                    >
                      Use
                    </button>{" "}
                    <button className="link" onClick={() => act({ type: "deleteTemplate", id: template.id }, "Template removed.")}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
