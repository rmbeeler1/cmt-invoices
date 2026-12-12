// All changes to the app's data go through here. Each function takes the
// current data and returns new data, checking and cleaning what it is given.
// Nothing in this file touches the disk, so every rule can be tested directly.

import { addDays, computeAmounts, type InvoiceAmounts } from "./invoiceMath.ts";
import { nextInvoiceNumber } from "./numbering.ts";
import type {
  Action,
  Client,
  DataFile,
  DraftInput,
  Invoice,
  InvoiceLine,
  InvoiceSnapshot,
  Settings,
} from "./model.ts";

/** An error whose message is written for the person using the app. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export interface Context {
  newId: () => string;
  /** Full timestamp, ISO format. */
  now: string;
  /** Today's date on this computer, YYYY-MM-DD. */
  today: string;
}

export interface Change {
  data: DataFile;
  id?: string;
}

export function emptyData(): DataFile {
  return {
    schemaVersion: 1,
    settings: {
      businessName: "",
      fromLines: [],
      paymentInstructions: "",
      closingLine: "Thank you for your business.",
      defaultNetDays: 30,
    },
    clients: [],
    savedLineItems: [],
    templates: [],
    invoices: [],
    issuedNumbers: [],
  };
}

/** Reads a data file from disk, filling in anything a newer version added. */
export function parseDataFile(raw: unknown): DataFile {
  const value = raw as Partial<DataFile> | null;
  if (!value || typeof value !== "object" || value.schemaVersion !== 1) {
    throw new Error("The data file is not in a format this version understands.");
  }
  const base = emptyData();
  for (const key of ["clients", "savedLineItems", "templates", "invoices", "issuedNumbers"] as const) {
    if (value[key] !== undefined && !Array.isArray(value[key])) {
      throw new Error(`The data file is damaged (${key}).`);
    }
  }
  return {
    schemaVersion: 1,
    settings: { ...base.settings, ...(value.settings ?? {}) },
    clients: value.clients ?? [],
    savedLineItems: value.savedLineItems ?? [],
    templates: value.templates ?? [],
    invoices: (value.invoices ?? []).map((invoice) => ({
      ...invoice,
      sentDate: invoice.sentDate ?? null,
      paidDate: invoice.paidDate ?? null,
      voidedAt: invoice.voidedAt ?? null,
    })),
    issuedNumbers: value.issuedNumbers ?? [],
  };
}

// ---- cleaning what the screens send --------------------------------------

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").trim().slice(0, max);
}

function textLines(value: unknown, maxLines = 8, max = 120): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((line) => text(line, max)).filter((line) => line !== "").slice(0, maxLines);
}

function wholeNumber(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new UserError(`${label} is not a valid number.`);
  }
  return value;
}

function netDays(value: unknown): number {
  return wholeNumber(value, 0, 365, "Terms");
}

function isoDate(value: unknown, label: string): string {
  try {
    return addDays(String(value), 0);
  } catch {
    throw new UserError(`${label} is not a valid date.`);
  }
}

function cleanLines(value: unknown): InvoiceLine[] {
  if (!Array.isArray(value)) return [];
  const lines: InvoiceLine[] = [];
  for (const raw of value.slice(0, 100)) {
    const description = text(raw?.description, 200);
    const detail = text(raw?.detail, 1000);
    if (description === "" && detail === "") continue; // a blank row is just dropped
    if (description === "") throw new UserError("Every line item needs a description.");
    const quantity = Number(raw?.quantity);
    if (!Number.isFinite(quantity) || quantity < 0 || quantity > 1_000_000) {
      throw new UserError(`The quantity on "${description}" is not valid.`);
    }
    lines.push({
      description,
      detail,
      quantity: Math.round(quantity * 1000) / 1000,
      rateCents: wholeNumber(raw?.rateCents, 0, 100_000_000_000, `The rate on "${description}"`),
    });
  }
  return lines;
}

function cleanSettings(value: Settings): Settings {
  return {
    businessName: text(value?.businessName, 120),
    fromLines: textLines(value?.fromLines),
    paymentInstructions: text(value?.paymentInstructions, 1000),
    closingLine: text(value?.closingLine, 200),
    defaultNetDays: netDays(value?.defaultNetDays),
  };
}

function requireId<T extends { id: string }>(list: T[], id: unknown, what: string): T {
  const found = list.find((entry) => entry.id === id);
  if (!found) throw new UserError(`That ${what} could not be found.`);
  return found;
}

function upsert<T extends { id: string }>(list: T[], entry: T): void {
  const index = list.findIndex((existing) => existing.id === entry.id);
  if (index === -1) list.push(entry);
  else list[index] = entry;
}

// ---- actions --------------------------------------------------------------

export function applyAction(current: DataFile, action: Action, ctx: Context): Change {
  const data = structuredClone(current);

  switch (action.type) {
    case "saveSettings":
      data.settings = cleanSettings(action.settings);
      return { data };

    case "saveClient": {
      const input = action.client;
      const name = text(input?.name, 120);
      if (name === "") throw new UserError("A client needs a name.");
      const existing = input.id ? requireId(data.clients, input.id, "client") : null;
      const client: Client = {
        id: existing?.id ?? ctx.newId(),
        name,
        attention: text(input.attention, 120),
        addressLines: textLines(input.addressLines),
        email: text(input.email, 200),
        defaultNetDays: input.defaultNetDays === null ? null : netDays(input.defaultNetDays),
        notes: text(input.notes, 2000),
        archived: existing?.archived ?? false,
      };
      upsert(data.clients, client);
      return { data, id: client.id };
    }

    case "archiveClient":
      requireId(data.clients, action.id, "client").archived = Boolean(action.archived);
      return { data };

    case "deleteClient": {
      requireId(data.clients, action.id, "client");
      if (data.invoices.some((invoice) => invoice.clientId === action.id)) {
        throw new UserError("This client has invoices, so it cannot be deleted. Archive it instead.");
      }
      data.clients = data.clients.filter((client) => client.id !== action.id);
      for (const template of data.templates) if (template.clientId === action.id) template.clientId = "";
      return { data };
    }

    case "saveSavedItem": {
      const input = action.item;
      const description = text(input?.description, 200);
      if (description === "") throw new UserError("A saved line item needs a description.");
      const id = input.id ? requireId(data.savedLineItems, input.id, "saved line item").id : ctx.newId();
      upsert(data.savedLineItems, {
        id,
        description,
        detail: text(input.detail, 1000),
        rateCents: wholeNumber(input.rateCents, 0, 100_000_000_000, "The rate"),
      });
      return { data, id };
    }

    case "deleteSavedItem":
      requireId(data.savedLineItems, action.id, "saved line item");
      data.savedLineItems = data.savedLineItems.filter((item) => item.id !== action.id);
      return { data };

    case "saveTemplate": {
      const input = action.template;
      const name = text(input?.name, 80);
      if (name === "") throw new UserError("A template needs a name.");
      const id = input.id ? requireId(data.templates, input.id, "template").id : ctx.newId();
      if (data.templates.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) {
        throw new UserError(`There is already a template called "${name}".`);
      }
      const clientId = text(input.clientId, 80);
      if (clientId !== "") requireId(data.clients, clientId, "client");
      upsert(data.templates, {
        id,
        name,
        clientId,
        netDays: input.netDays === null ? null : netDays(input.netDays),
        lines: cleanLines(input.lines),
        notes: text(input.notes, 2000),
      });
      return { data, id };
    }

    case "deleteTemplate":
      requireId(data.templates, action.id, "template");
      data.templates = data.templates.filter((template) => template.id !== action.id);
      return { data };

    case "saveDraft": {
      const input = action.draft;
      const existing = input.id ? requireId(data.invoices, input.id, "invoice") : null;
      if (existing && existing.status !== "draft") {
        throw new UserError("This invoice is finalized and can no longer be changed. Void it and create a new one instead.");
      }
      const clientId = text(input.clientId, 80);
      if (clientId !== "") requireId(data.clients, clientId, "client");
      const invoice: Invoice = {
        id: existing?.id ?? ctx.newId(),
        status: "draft",
        number: null,
        clientId,
        invoiceDate: isoDate(input.invoiceDate, "The invoice date"),
        netDays: netDays(input.netDays),
        poNumber: text(input.poNumber, 60),
        lines: cleanLines(input.lines),
        discountCents: wholeNumber(input.discountCents ?? 0, 0, 100_000_000_000, "The discount"),
        taxRateBps: wholeNumber(input.taxRateBps ?? 0, 0, 5000, "The tax rate"),
        notes: text(input.notes, 2000),
        snapshot: null,
        pdfFile: null,
        createdAt: existing?.createdAt ?? ctx.now,
        updatedAt: ctx.now,
        finalizedAt: null,
        sentDate: null,
        paidDate: null,
        voidedAt: null,
      };
      upsert(data.invoices, invoice);
      return { data, id: invoice.id };
    }

    case "deleteDraft": {
      const invoice = requireId(data.invoices, action.id, "invoice");
      if (invoice.status !== "draft") throw new UserError("Only drafts can be deleted. A finalized invoice is voided instead.");
      data.invoices = data.invoices.filter((entry) => entry.id !== action.id);
      return { data };
    }

    case "duplicateInvoice": {
      const source = requireId(data.invoices, action.id, "invoice");
      const copy: Invoice = {
        ...structuredClone(source),
        id: ctx.newId(),
        status: "draft",
        number: null,
        invoiceDate: ctx.today,
        snapshot: null,
        pdfFile: null,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        finalizedAt: null,
        sentDate: null,
        paidDate: null,
        voidedAt: null,
      };
      data.invoices.push(copy);
      return { data, id: copy.id };
    }

    case "setInvoiceDates": {
      const invoice = requireId(data.invoices, action.id, "invoice");
      if (invoice.status !== "finalized") {
        throw new UserError(invoice.status === "void" ? "A voided invoice cannot be marked sent or paid." : "Finalize the invoice first.");
      }
      invoice.sentDate = action.sentDate === null ? null : isoDate(action.sentDate, "The sent date");
      invoice.paidDate = action.paidDate === null ? null : isoDate(action.paidDate, "The paid date");
      invoice.updatedAt = ctx.now;
      return { data, id: invoice.id };
    }

    case "voidInvoice": {
      const invoice = requireId(data.invoices, action.id, "invoice");
      if (invoice.status === "draft") throw new UserError("A draft is deleted, not voided.");
      if (invoice.status === "void") throw new UserError("This invoice is already voided.");
      if (invoice.paidDate) throw new UserError("This invoice is marked paid. Clear the paid date before voiding it.");
      invoice.status = "void";
      invoice.voidedAt = ctx.now;
      invoice.updatedAt = ctx.now;
      return { data, id: invoice.id };
    }
  }
}

/**
 * Puts a backup in place of the current data. Every invoice number issued so
 * far stays used, so going back in time can never hand out a number twice.
 */
export function restoreFrom(current: DataFile, backup: DataFile): DataFile {
  const data = structuredClone(backup);
  data.issuedNumbers = [...new Set([...backup.issuedNumbers, ...current.issuedNumbers])].sort();
  return data;
}

// ---- finalize -------------------------------------------------------------

function amountsOrExplain(invoice: Pick<Invoice, "lines" | "discountCents" | "taxRateBps">): InvoiceAmounts {
  try {
    return computeAmounts({ lineItems: invoice.lines, discountCents: invoice.discountCents, taxRateBps: invoice.taxRateBps });
  } catch {
    throw new UserError("The discount is larger than the subtotal.");
  }
}

/**
 * Locks a draft: gives it the next invoice number and freezes what will be
 * printed. From here the invoice can only be voided, never edited.
 */
export function finalizeInvoice(current: DataFile, id: string, ctx: Context): { data: DataFile; invoice: Invoice } {
  const data = structuredClone(current);
  const invoice = requireId(data.invoices, id, "invoice");
  if (invoice.status !== "draft") throw new UserError("This invoice has already been finalized.");
  if (data.settings.businessName === "") {
    throw new UserError("Add your business name in Settings before finalizing an invoice.");
  }
  if (invoice.clientId === "") throw new UserError("Choose a client before finalizing.");
  const client = requireId(data.clients, invoice.clientId, "client");
  if (invoice.lines.length === 0) throw new UserError("Add at least one line item before finalizing.");
  const amounts = amountsOrExplain(invoice);

  invoice.number = nextInvoiceNumber(invoice.invoiceDate, data.issuedNumbers);
  data.issuedNumbers.push(invoice.number);
  invoice.status = "finalized";
  invoice.finalizedAt = ctx.now;
  invoice.updatedAt = ctx.now;
  invoice.snapshot = {
    fromName: data.settings.businessName,
    fromLines: [...data.settings.fromLines],
    billToName: client.name,
    billToAttention: client.attention,
    billToLines: [...client.addressLines],
    paymentInstructions: data.settings.paymentInstructions,
    closingLine: data.settings.closingLine,
    dueDate: addDays(invoice.invoiceDate, invoice.netDays),
    subtotalCents: amounts.subtotalCents,
    totalCents: amounts.totalCents,
  };
  return { data, invoice };
}

// ---- reading --------------------------------------------------------------

/** What an invoice prints: the frozen snapshot if finalized, live details if a draft. */
export function printDetails(data: DataFile, invoice: Pick<Invoice, "clientId" | "invoiceDate" | "netDays" | "snapshot">): InvoiceSnapshot {
  if (invoice.snapshot) return invoice.snapshot;
  const client = data.clients.find((entry) => entry.id === invoice.clientId);
  let dueDate = invoice.invoiceDate;
  try {
    dueDate = addDays(invoice.invoiceDate, invoice.netDays);
  } catch {
    // a half-typed date in the form: leave the due date as typed
  }
  return {
    fromName: data.settings.businessName || "Your business name",
    fromLines: data.settings.fromLines,
    billToName: client?.name ?? "Choose a client",
    billToAttention: client?.attention ?? "",
    billToLines: client?.addressLines ?? [],
    paymentInstructions: data.settings.paymentInstructions,
    closingLine: data.settings.closingLine,
    dueDate,
    subtotalCents: 0,
    totalCents: 0,
  };
}

export function invoiceTotalCents(invoice: Invoice): number {
  if (invoice.snapshot) return invoice.snapshot.totalCents;
  try {
    return computeAmounts({ lineItems: invoice.lines, discountCents: invoice.discountCents, taxRateBps: invoice.taxRateBps }).totalCents;
  } catch {
    return 0;
  }
}

export type StatusLabel = "Draft" | "Finalized" | "Sent" | "Paid" | "Overdue" | "Void";

/** The status shown to the user. Overdue is worked out from the due date. */
export function statusLabel(invoice: Invoice, today: string): StatusLabel {
  if (invoice.status === "draft") return "Draft";
  if (invoice.status === "void") return "Void";
  if (invoice.paidDate) return "Paid";
  if (invoice.snapshot && today > invoice.snapshot.dueDate) return "Overdue";
  return invoice.sentDate ? "Sent" : "Finalized";
}

export function clientName(data: DataFile, invoice: Invoice): string {
  if (invoice.snapshot) return invoice.snapshot.billToName;
  return data.clients.find((client) => client.id === invoice.clientId)?.name ?? "";
}

/** Draft invoices first (newest first), then numbered invoices, newest number first. */
export function sortedInvoices(data: DataFile): Invoice[] {
  return [...data.invoices].sort((a, b) => {
    if ((a.number === null) !== (b.number === null)) return a.number === null ? -1 : 1;
    if (a.number && b.number) return b.number.localeCompare(a.number);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
