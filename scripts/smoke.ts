// Starts the real app, clicks through it like a person would, and checks the
// files it creates. Run with: npm run smoke  (needs a display, or xvfb-run).
import { copyFileSync, mkdtempSync, readFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { _electron as electron } from "playwright-core";
import ExcelJS from "exceljs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(tmpdir(), "cmt-smoke-"));
const dataFolder = join(work, "Documents", "CMT Invoices");
const shots = join(root, "out", process.env.SMOKE_LABEL ?? "smoke");
// Set CMT_APP_EXE to test an installed copy of the app instead of the dev build.
const installedExe = process.env.CMT_APP_EXE;
mkdirSync(shots, { recursive: true });

const app = await electron.launch({
  ...(installedExe ? { executablePath: installedExe } : {}),
  args: [...(installedExe ? [] : [root]), ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
  env: { ...process.env, CMT_USER_DATA_DIR: join(work, "userData"), CMT_DEFAULT_FOLDER: dataFolder },
  timeout: 90000,
});

// Anything the app prints or any error on a screen is kept, and shown if the test fails.
const diagnostics: string[] = [];
app.process().stdout?.on("data", (chunk) => diagnostics.push(`[app out] ${String(chunk).trim()}`));
app.process().stderr?.on("data", (chunk) => diagnostics.push(`[app err] ${String(chunk).trim()}`));
let page: Awaited<ReturnType<typeof app.firstWindow>> | undefined;

try {
  page = await app.firstWindow({ timeout: 90000 });
  page.on("console", (message) => diagnostics.push(`[screen ${message.type()}] ${message.text()}`));
  page.on("pageerror", (error) => diagnostics.push(`[screen error] ${error.message}`));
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
  const pdfText = pdf.toString("latin1");
  const pageCount = (pdfText.match(/\/Type \/Page\b(?!s)/g) ?? []).length;
  const fonts = [...pdfText.matchAll(/\/FontName \/(?:[A-Z]{6}\+)?([A-Za-z0-9-]+)/g)].map((m) => m[1]);
  console.log(`pdf pages: ${pageCount}, fonts embedded: ${fonts.join(", ")}`);
  assert.equal(pageCount, 1, "the sample invoice fits on one page");
  assert.ok(fonts.includes("Inter-Regular"), "Inter is embedded in the PDF");
  assert.ok(fonts.includes("ArchivoBlack-Regular"), "Archivo Black is embedded in the PDF");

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

  // Windows only: a spreadsheet open in Excel is locked. The app must say so
  // plainly, leave the old file intact, and work again once it is closed.
  if (process.platform === "win32") {
    const lock = spawn("powershell", [
      "-NoProfile",
      "-Command",
      `$f=[System.IO.File]::Open('${ledgerPath.replace(/'/g, "''")}','Open','ReadWrite','None'); Write-Output locked; Start-Sleep -Seconds 60`,
    ]);
    await new Promise<void>((resolve, reject) => {
      lock.stdout.on("data", (chunk) => String(chunk).includes("locked") && resolve());
      lock.on("error", reject);
      setTimeout(() => reject(new Error("could not lock the ledger for the test")), 30000);
    });
    try {
      await page.getByRole("button", { name: "Create test invoice" }).click();
      await page.getByText("Something did not work").waitFor();
      const text = await page.getByTestId("result").innerText();
      assert.match(text, /open in another program/, "locked ledger gives a plain message");
      await page.screenshot({ path: join(shots, "3-ledger-open-in-excel.png") });
      console.log("locked ledger: app reported it plainly");
    } finally {
      lock.kill();
      await new Promise((resolve) => lock.on("close", resolve));
    }
    await page.getByRole("button", { name: "Create test invoice" }).click();
    await page.getByText("Everything worked").waitFor();
    console.log("locked ledger: works again after the file is closed");
  }

  // Keep copies so the files made on this machine can be opened and checked.
  copyFileSync(join(dataFolder, "Invoices", year, pdfs[0]), join(shots, "invoice-made-by-app.pdf"));
  copyFileSync(ledgerPath, join(shots, "Invoice Ledger.xlsx"));

  const reloads = await page.locator(".preview-frame").getAttribute("data-preview-attempt");
  console.log(`preview reload attempts needed: ${reloads}`);
  console.log(`smoke test passed\n  pdf: ${join(dataFolder, "Invoices", year, pdfs[0])}\n  ledger: ${ledgerPath}`);
} catch (error) {
  console.error("SMOKE TEST FAILED. What the app reported:");
  for (const line of diagnostics.slice(-40)) console.error(`  ${line}`);
  if (page) {
    await page.screenshot({ path: join(shots, "failure.png") }).catch(() => {});
    const frame = page.locator(".preview-frame");
    console.error(
      `  [preview] html length ${await frame.getAttribute("data-preview-length").catch(() => "?")}, ` +
        `reload attempts ${await frame.getAttribute("data-preview-attempt").catch(() => "?")}, ` +
        `iframes on screen ${await page.locator("iframe").count().catch(() => "?")}`,
    );
    console.error(`  [screen text] ${(await page.locator("body").innerText().catch(() => "")).slice(0, 600)}`);
  }
  throw error;
} finally {
  await app.close();
}
