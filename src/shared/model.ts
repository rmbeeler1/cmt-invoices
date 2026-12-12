// The shape of everything the app stores in data/cmt-invoices.json.

export interface Settings {
  businessName: string;
  /** Address and contact lines printed under the business name. */
  fromLines: string[];
  paymentInstructions: string;
  /** Line printed at the bottom of every invoice. Empty hides it. */
  closingLine: string;
  defaultNetDays: number;
}

export interface Client {
  id: string;
  name: string;
  attention: string;
  addressLines: string[];
  email: string;
  /** null means use the default terms from Settings. */
  defaultNetDays: number | null;
  notes: string;
  archived: boolean;
}

export interface SavedLineItem {
  id: string;
  description: string;
  detail: string;
  rateCents: number;
}

export interface InvoiceLine {
  description: string;
  detail: string;
  quantity: number;
  rateCents: number;
}

/** A whole invoice setup saved under a name, to start new invoices from. */
export interface InvoiceTemplate {
  id: string;
  name: string;
  /** Empty string means no client is preset. */
  clientId: string;
  netDays: number | null;
  lines: InvoiceLine[];
  notes: string;
}

export type InvoiceStatus = "draft" | "finalized" | "void";

/** What was printed, frozen at the moment an invoice is finalized. */
export interface InvoiceSnapshot {
  fromName: string;
  fromLines: string[];
  billToName: string;
  billToAttention: string;
  billToLines: string[];
  paymentInstructions: string;
  closingLine: string;
  dueDate: string;
  subtotalCents: number;
  totalCents: number;
}

export interface Invoice {
  id: string;
  status: InvoiceStatus;
  /** Assigned at finalize. Drafts have none. */
  number: string | null;
  clientId: string;
  /** YYYY-MM-DD */
  invoiceDate: string;
  netDays: number;
  poNumber: string;
  lines: InvoiceLine[];
  discountCents: number;
  taxRateBps: number;
  notes: string;
  snapshot: InvoiceSnapshot | null;
  /** PDF path relative to the CMT Invoices folder. */
  pdfFile: string | null;
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
  sentDate: string | null;
  paidDate: string | null;
  voidedAt: string | null;
}

export interface DataFile {
  schemaVersion: 1;
  settings: Settings;
  clients: Client[];
  savedLineItems: SavedLineItem[];
  templates: InvoiceTemplate[];
  invoices: Invoice[];
  /** Every invoice number ever issued, voided ones included. Never reused. */
  issuedNumbers: string[];
}

/** What the invoice form sends when saving a draft. */
export interface DraftInput {
  id?: string;
  clientId: string;
  invoiceDate: string;
  netDays: number;
  poNumber: string;
  lines: InvoiceLine[];
  discountCents: number;
  taxRateBps: number;
  notes: string;
}

export type ClientInput = Omit<Client, "id" | "archived"> & { id?: string };
export type SavedLineItemInput = Omit<SavedLineItem, "id"> & { id?: string };
export type TemplateInput = Omit<InvoiceTemplate, "id"> & { id?: string };

export type Action =
  | { type: "saveSettings"; settings: Settings }
  | { type: "saveClient"; client: ClientInput }
  | { type: "archiveClient"; id: string; archived: boolean }
  | { type: "deleteClient"; id: string }
  | { type: "saveSavedItem"; item: SavedLineItemInput }
  | { type: "deleteSavedItem"; id: string }
  | { type: "saveTemplate"; template: TemplateInput }
  | { type: "deleteTemplate"; id: string }
  | { type: "saveDraft"; draft: DraftInput }
  | { type: "deleteDraft"; id: string }
  | { type: "duplicateInvoice"; id: string }
  /** Sets or clears the dates an invoice was sent and paid. null clears. */
  | { type: "setInvoiceDates"; id: string; sentDate: string | null; paidDate: string | null }
  | { type: "voidInvoice"; id: string };
