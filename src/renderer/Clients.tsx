import { useState } from "react";
import type { Client, ClientInput } from "../shared/model.ts";
import { Field, linesToText, TermsSelect, textToLines, type AppContext } from "./ui.tsx";

interface ClientForm {
  id?: string;
  name: string;
  attention: string;
  address: string;
  email: string;
  defaultNetDays: number | null;
  notes: string;
}

const blank: ClientForm = { name: "", attention: "", address: "", email: "", defaultNetDays: null, notes: "" };

const toForm = (client: Client): ClientForm => ({
  id: client.id,
  name: client.name,
  attention: client.attention,
  address: linesToText(client.addressLines),
  email: client.email,
  defaultNetDays: client.defaultNetDays,
  notes: client.notes,
});

export function ClientsScreen({ app }: { app: AppContext }) {
  const { data, act } = app;
  const [form, setForm] = useState<ClientForm | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const set = (patch: Partial<ClientForm>) => setForm((current) => (current ? { ...current, ...patch } : current));

  const clients = [...data.clients]
    .filter((client) => showArchived || !client.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  const editing = form?.id ? data.clients.find((client) => client.id === form.id) : undefined;
  const archivedCount = data.clients.filter((client) => client.archived).length;

  const save = async () => {
    if (!form) return;
    const client: ClientInput = {
      id: form.id,
      name: form.name,
      attention: form.attention,
      addressLines: textToLines(form.address),
      email: form.email,
      defaultNetDays: form.defaultNetDays,
      notes: form.notes,
    };
    if (await act({ type: "saveClient", client }, `${form.name.trim()} saved.`)) setForm(null);
  };

  return (
    <>
      <header className="page-header">
        <h1>Clients</h1>
        <div className="actions">
          <button className="primary" onClick={() => setForm({ ...blank })}>
            Add a client
          </button>
        </div>
      </header>

      <div className="split">
        <section className="card flush">
          {clients.length === 0 ? (
            <div className="empty">
              <h2>No clients yet</h2>
              <p>Add the companies you invoice. Their address and terms fill in on each new invoice.</p>
            </div>
          ) : (
            <table className="list" data-testid="client-list">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Attention</th>
                  <th>Address</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr key={client.id} onClick={() => setForm(toForm(client))}>
                    <td>
                      <button className="link strong" onClick={() => setForm(toForm(client))}>
                        {client.name}
                      </button>
                      {client.archived && <span className="pill void">Archived</span>}
                    </td>
                    <td>{client.attention}</td>
                    <td>{client.addressLines.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {archivedCount > 0 && (
            <div className="table-foot">
              <button className="link" onClick={() => setShowArchived(!showArchived)}>
                {showArchived ? "Hide archived clients" : `Show ${archivedCount} archived`}
              </button>
            </div>
          )}
        </section>

        {form && (
          <section className="card form">
            <h2>{form.id ? "Edit client" : "New client"}</h2>
            <Field label="Company name">
              <input value={form.name} autoFocus onChange={(event) => set({ name: event.target.value })} />
            </Field>
            <Field label="Attention" hint="Who the invoice is addressed to, for example Accounts Payable.">
              <input value={form.attention} onChange={(event) => set({ attention: event.target.value })} />
            </Field>
            <Field label="Billing address" hint="One line per row, as it should print.">
              <textarea rows={3} value={form.address} onChange={(event) => set({ address: event.target.value })} />
            </Field>
            <Field label="Billing email" hint="For your reference. It does not print on the invoice.">
              <input value={form.email} onChange={(event) => set({ email: event.target.value })} />
            </Field>
            <Field label="Usual terms">
              <TermsSelect value={form.defaultNetDays} onChange={(value) => set({ defaultNetDays: value })} defaultLabel="Use my default terms" />
            </Field>
            <Field label="Private notes">
              <textarea rows={2} value={form.notes} onChange={(event) => set({ notes: event.target.value })} />
            </Field>
            <div className="actions">
              <button className="primary" onClick={save}>
                Save client
              </button>
              <button className="secondary" onClick={() => setForm(null)}>
                Cancel
              </button>
              {editing && (
                <>
                  <button
                    className="secondary"
                    onClick={async () => {
                      if (await act({ type: "archiveClient", id: editing.id, archived: !editing.archived })) setForm(null);
                    }}
                  >
                    {editing.archived ? "Restore" : "Archive"}
                  </button>
                  <button
                    className="link"
                    onClick={async () => {
                      if (await act({ type: "deleteClient", id: editing.id }, `${editing.name} deleted.`)) setForm(null);
                    }}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
