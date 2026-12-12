// The calls the screens can make into the app's main process.
import type { Action, DataFile, DraftInput } from "./model.ts";

export interface AppState {
  version: string;
  platform: string;
  /** The CMT Invoices folder, or null until one is picked. */
  dataFolder: string | null;
  /** Suggested folder, inside Documents. */
  defaultFolder: string;
  /** Set when the data file exists but could not be read. Nothing is saved while this is set. */
  dataError: string | null;
}

export interface MutationResult {
  data: DataFile;
  /** Id of the record that was created or changed, when there is one. */
  id?: string;
  /** Something that did not stop the save but the user should know about. */
  warning?: string;
}

export interface BackupInfo {
  name: string;
  /** When the copy was made, ISO timestamp. */
  savedAt: string;
  invoices: number;
  clients: number;
}

export interface CmtApi {
  getState(): Promise<AppState>;
  useDefaultFolder(): Promise<AppState>;
  chooseFolder(): Promise<AppState>;
  openFolder(): Promise<void>;
  getData(): Promise<DataFile>;
  mutate(action: Action): Promise<MutationResult>;
  /** HTML of an invoice as it would print, from what is in the form right now. */
  previewDraft(draft: DraftInput): Promise<string>;
  /** HTML of a saved invoice. */
  previewInvoice(id: string): Promise<string>;
  /** Locks the invoice, gives it a number and saves the PDF. */
  finalizeInvoice(id: string): Promise<MutationResult>;
  openInvoicePdf(id: string): Promise<void>;
  showInvoiceInFolder(id: string): Promise<void>;
  listBackups(): Promise<BackupInfo[]>;
  /** Puts a backup in place of the current data. The current data is backed up first. */
  restoreBackup(name: string): Promise<MutationResult>;
}

/** How results travel between the main process and the screens. */
export type Reply<T> = { ok: true; value: T } | { ok: false; message: string };
