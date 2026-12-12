// Starts the real app, clicks through it like a person would, and checks the
// files it creates. Run with: npm run smoke  (needs a display, or xvfb-run).
import { copyFileSync, mkdtempSync, readFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { _electron as electron } from "playwright-core";
import ExcelJS from "exceljs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(tmpdir(), "cmt-smoke-"));
const dataFolder = join(work, "Documents", "CMT Invoices");
const shots = join(root, "out", "smoke");
mkdirSync(shots, { recursive: true });

const app = await electron.launch({
  args: [root, ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
  env: { ...process.env, CMT_USER_DATA_DIR: join(work, "userData"), CMT_DEFAULT_FOLDER: dataFolder },
  timeout: 90000,
});

try {
  const page = await app.firstWindow({ timeout: 90000 });
  page.setDefaultTimeout(60000);
  await page.setViewportSize({ width: 1180, height: 860 });
  await page.getByRole("heading", { name: "CMT Invoices" }).waitFor();
  await page.frameLocator("iframe").getByText("INVOICE", { exact: true }).waitFor();
  await page.screenshot({ path: join(shots, "1-first-launch.png") });

  await page.getByRole("button", { name: "Use my Documents folder" }).click();
  await page.getByTestId("folder-path").getByText("CMT Invoices").waitFor();

  await page.getByRole("button", { name: "Create test invoice" }).click();
  await page.getByTestId("result").waitFor();
  await page.screenshot({ path: join(shots, "2-after-test-invoice.png") });
  assert.match(await page.getByTestId("result").innerText(), /Everything worked/);

  // The files really exist and are what they claim to be.
  const year = String(new Date().getFullYear());
  const pdfs = readdirSync(join(dataFolder, "Invoices", year)).filter((name) => name.endsWith(".pdf"));
  assert.equal(pdfs.length, 1, "one PDF saved");
  const pdf = readFileSync(join(dataFolder, "Invoices", year, pdfs[0]));
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");

  const ledgerPath = join(dataFolder, "Invoice Ledger.xlsx");
  assert.ok(existsSync(ledgerPath), "ledger saved");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(ledgerPath);
  const sheet = workbook.getWorksheet("Invoices")!;
  assert.equal(sheet.getCell("A1").value, "Invoice number");
  assert.equal(sheet.getCell("B2").value, "Sample Client Co.");
  assert.equal(sheet.getCell("E2").value, 24000);
  assert.ok(sheet.getCell("C2").value instanceof Date, "invoice date is a real date");

  // Running it twice must not fail or duplicate anything.
  await page.getByRole("button", { name: "Create test invoice" }).click();
  await page.waitForTimeout(1500);
  assert.match(await page.getByTestId("result").innerText(), /Everything worked/);
  assert.equal(readdirSync(join(dataFolder, "Invoices", year)).length, 1, "no stray files left behind");

  // Keep copies so the files made on this machine can be opened and checked.
  copyFileSync(join(dataFolder, "Invoices", year, pdfs[0]), join(shots, "invoice-made-by-app.pdf"));
  copyFileSync(ledgerPath, join(shots, "Invoice Ledger.xlsx"));

  console.log(`smoke test passed\n  pdf: ${join(dataFolder, "Invoices", year, pdfs[0])}\n  ledger: ${ledgerPath}`);
} finally {
  await app.close();
}
