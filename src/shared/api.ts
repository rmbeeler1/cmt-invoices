// The small set of calls the screens can make into the app's main process.

export interface AppState {
  version: string;
  platform: string;
  /** The CMT Invoices folder, or null until one is picked. */
  dataFolder: string | null;
  /** Suggested folder, inside Documents. */
  defaultFolder: string;
}

export interface CheckResult {
  label: string;
  ok: boolean;
  detail: string;
}

export interface SpikeResult {
  ok: boolean;
  checks: CheckResult[];
}

export interface CmtApi {
  getState(): Promise<AppState>;
  useDefaultFolder(): Promise<AppState>;
  chooseFolder(): Promise<AppState>;
  openFolder(): Promise<void>;
  previewSampleInvoice(): Promise<string>;
  runSpike(): Promise<SpikeResult>;
}
