// Starts the real app and uses it the way a person would: sets it up, adds
// clients, creates three invoices, closes and reopens it, then checks every
// file it made. Run with: npm run smoke  (needs a display, or xvfb-run).
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { _electron as electron, type ElectronApplication, type Page } from "playwright-core";
import ExcelJS from "exceljs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(tmpdir(), "cmt-smoke-"));
const dataFolder = join(work, "Documents", "CMT Invoices");
const shots = join(root, "out", process.env.SMOKE_LABEL ?? "smoke");
// Set CMT_APP_EXE to test an installed copy of the app instead of the dev build.
const installedExe = process.env.CMT_APP_EXE;
mkdirSync(shots, { recursive: true });

const now = new Date();
const year = String(now.getFullYear());
const prefix = `INV-${year}-${String(now.getMonth() + 1).padStart(2, "0")}-`;

// Anything the app prints or any error on a screen is kept, and shown if the test fails.
const diagnostics: string[] = [];
let app!: ElectronApplication;
let page!: Page;

async function launch(): Promise<void> {
  app = await electron.launch({
    ...(installedExe ? { executablePath: installedExe } : {}),
    args: [...(installedExe ? [] : [root]), ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
    env: { ...process.env, CMT_USER_DATA_DIR: join(work, "userData"), CMT_DEFAULT_FOLDER: dataFolder },
    timeout: 90000,
  });
  app.process().stdout?.on("data", (chunk) => diagnostics.push(`[app out] ${String(chunk).trim()}`));
  app.process().stderr?.on("data", (chunk) => {
    const text = String(chunk).trim();
    if (!/dbus|viz_main_impl|gvt1/.test(text)) diagnostics.push(`[app err] ${text}`);
  });
  page = await app.firstWindow({ timeout: 90000 });
  page.on("console", (message) => diagnostics.push(`[screen ${message.type()}] ${message.text()}`));
  page.on("pageerror", (error) => diagnostics.push(`[screen error] ${error.message}`));
  page.setDefaultTimeout(45000);
  await page.setViewportSize({ width: 1280, height: 880 });
}

const nav = (name: string) => page.getByRole("button", { name, exact: true }).click();
const notice = () => page.getByTestId("notice");
const shot = (name: string) => page.screenshot({ path: join(shots, `${name}.png`) });
const inPreview = (text: string) => page.frameLocator("iframe").getByText(text, { exact: false }).first().waitFor();

async function expectNotice(pattern: RegExp): Promise<void> {
  await notice().getByText(pattern).waitFor();
}

async function addClient(name: string, attention: string, address: string, terms?: string): Promise<void> {
  await page.getByRole("button", { name: "Add a client" }).click();
  await page.getByLabel("Company name").fill(name);
  await page.getByLabel("Attention").fill(attention);
  await page.getByLabel("Billing address").fill(address);
  if (terms) await page.getByLabel("Usual terms").selectOption({ label: terms });
  await page.getByRole("button", { name: "Save client" }).click();
  await expectNotice(/saved\./);
}

async function finalize(expectedNumber: string): Promise<void> {
  await page.getByRole("button", { name: "Finalize and save PDF" }).click();
  await page.getByRole("button", { name: "Yes, finalize" }).click();
  await page.getByRole("heading", { name: new RegExp(expectedNumber) }).waitFor();
  await expectNotice(/is finalized/);
}

try {
  await launch();

  // --- First run: choose the folder, fill in Settings ----------------------
  await page.getByRole("heading", { name: "Welcome to CMT Invoices" }).waitFor();
  await shot("1-welcome");
  await page.getByRole("button", { name: "Use my Documents folder" }).click();
  await page.getByRole("heading", { name: "Dashboard", exact: true }).waitFor();

  await nav("Settings");
  await page.getByLabel("Business name").fill("Can't Miss Talent");
  await page.getByLabel("Address and contact lines").fill("Sample Owner\n100 Sample Road\nFort Worth, TX 76000");
  await page.getByLabel("How to pay").fill("Payment by ACH or wire transfer.\nBank details are provided separately.");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expectNotice(/Settings saved/);

  // --- Clients and a saved line item ---------------------------------------
  await nav("Clients");
  await addClient("Acme Corp", "Accounts Payable", "123 Example Street\nDallas, TX 75201");
  await addClient("Bolt & Sons <LLC>", "", "500 Example Avenue\nFort Worth, TX 76102", "Net 15");
  await shot("2-clients");

  await nav("Saved items");
  await page.getByRole("button", { name: "Add a saved item" }).click();
  await page.getByLabel("Description", { exact: true }).fill("Placement fee");
  await page.getByLabel("Usual rate ($)").fill("24,000");
  await page.getByRole("button", { name: "Save item" }).click();
  await expectNotice(/kept/);

  // --- Invoice 1: one saved item, $24,000.00 --------------------------------
  await nav("Invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  await page.getByLabel("Client").selectOption({ label: "Acme Corp" });
  await page.getByLabel("Add a saved item").selectOption({ index: 1 });
  assert.equal(await page.getByTestId("total-due").innerText(), "$24,000.00");
  await inPreview("Acme Corp");
  await inPreview("$24,000.00");
  await shot("3-editor");
  await finalize(`${prefix}001`);
  await shot("4-finalized");

  // --- Invoice 2: fractions, discount and tax. Hand calculation: -----------
  // 2.5 x 33.33 = 83.325 -> 83.33 ; 3 x 19.99 = 59.97 ; subtotal 143.30
  // less 10.00 = 133.30 ; tax 8.25% = 10.99725 -> 11.00 ; total 144.30
  await page.getByRole("button", { name: "Back to invoices" }).click();
  await page.getByRole("button", { name: "New invoice" }).click();
  await page.getByLabel("Client").selectOption({ label: "Bolt & Sons <LLC>" });
  assert.equal(await page.getByLabel("Terms").inputValue(), "15", "client's usual terms fill in");
  await page.getByLabel("Description 1").fill("Hours");
  await page.getByLabel("Quantity 1").fill("2.5");
  await page.getByLabel("Rate 1").fill("33.33");
  await page.getByRole("button", { name: "Add a line" }).click();
  await page.getByLabel("Description 2").fill("Reports");
  await page.getByLabel("Quantity 2").fill("3");
  await page.getByLabel("Rate 2").fill("19.99");
  await page.getByRole("button", { name: "Add a PO number, discount or tax" }).click();
  await page.getByLabel("Discount ($)").fill("10");
  await page.getByLabel("Tax rate (%)").fill("8.25");
  assert.equal(await page.getByTestId("total-due").innerText(), "$144.30");
  await inPreview("$144.30");

  await page.getByRole("button", { name: "Save as template" }).click();
  await page.getByLabel("Template name").fill("Hourly work");
  await page.getByRole("button", { name: "Save template" }).click();
  await expectNotice(/Template "Hourly work" saved/);
  await finalize(`${prefix}002`);

  // --- Invoice 3: started from the template (lines carry over, not the discount or tax)
  await page.getByRole("button", { name: "Back to invoices" }).click();
  await page.getByLabel("New from template").selectOption({ label: "Hourly work" });
  await page.getByLabel("Description 2").waitFor();
  assert.equal(await page.getByLabel("Description 1").inputValue(), "Hours");
  assert.equal(await page.getByTestId("total-due").innerText(), "$143.30");
  await finalize(`${prefix}003`);

  // --- A draft left unfinished ----------------------------------------------
  await page.getByRole("button", { name: "Back to invoices" }).click();
  await page.getByRole("button", { name: "New invoice" }).click();
  await page.getByLabel("Client").selectOption({ label: "Acme Corp" });
  await page.getByLabel("Description 1").fill("Unfinished work");
  await page.getByLabel("Rate 1").fill("100");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expectNotice(/Draft saved/);
  await page.getByRole("button", { name: "Back to invoices" }).click();

  const rowsText = async () => (await page.getByTestId("invoice-list").locator("tbody tr").allInnerTexts()).map((row) => row.replace(/\s+/g, " "));
  const expectList = async (when: string) => {
    const rows = await rowsText();
    assert.equal(rows.length, 4, `${when}: four invoices listed`);
    assert.match(rows[0], /Draft Acme Corp .*\$100\.00 Draft/, `${when}: draft first`);
    assert.match(rows[1], new RegExp(`${prefix}003 Bolt & Sons <LLC> .*\\$143\\.30`), `${when}: 003`);
    assert.match(rows[2], new RegExp(`${prefix}002 Bolt & Sons <LLC> .*\\$144\\.30`), `${when}: 002`);
    assert.match(rows[3], new RegExp(`${prefix}001 Acme Corp .*\\$24,000\\.00`), `${when}: 001`);
  };
  await expectList("before closing");
  await shot("5-invoice-list");

  // --- Close the app and open it again: everything is still there ----------
  await app.close();
  await launch();
  await nav("Invoices");
  await page.getByTestId("invoice-list").waitFor();
  await expectList("after reopening");
  await nav("Clients");
  assert.equal(await page.getByTestId("client-list").locator("tbody tr").count(), 2, "clients survive a restart");
  await nav("Invoices");
  console.log("data survives closing and reopening");

  // --- The files on disk ----------------------------------------------------
  const pdfDir = join(dataFolder, "Invoices", year);
  const pdfs = readdirSync(pdfDir).sort();
  assert.deepEqual(pdfs, [`${prefix}001 Acme Corp.pdf`, `${prefix}002 Bolt & Sons LLC.pdf`, `${prefix}003 Bolt & Sons LLC.pdf`]);
  for (const name of pdfs) {
    const pdfText = readFileSync(join(pdfDir, name)).toString("latin1");
    assert.equal(pdfText.slice(0, 5), "%PDF-");
    const pageCount = (pdfText.match(/\/Type \/Page\b(?!s)/g) ?? []).length;
    const fonts = [...pdfText.matchAll(/\/FontName \/(?:[A-Z]{6}\+)?([A-Za-z0-9-]+)/g)].map((m) => m[1]);
    assert.equal(pageCount, 1, `${name} is one page`);
    assert.ok(fonts.includes("Inter-Regular") && fonts.includes("ArchivoBlack-Regular"), `${name} has its fonts embedded`);
  }
  console.log(`pdfs saved: ${pdfs.join(" | ")}`);

  const saved = JSON.parse(readFileSync(join(dataFolder, "data", "cmt-invoices.json"), "utf8"));
  assert.equal(saved.invoices.length, 4);
  assert.deepEqual(saved.issuedNumbers, [`${prefix}001`, `${prefix}002`, `${prefix}003`]);
  assert.equal(saved.templates.length, 1);
  const backups = readdirSync(join(dataFolder, "data", "backups"));
  assert.ok(backups.length >= 5 && backups.length <= 20, `backups kept: ${backups.length}`);
  console.log(`data file ok, ${backups.length} backups kept`);

  const ledgerPath = join(dataFolder, "Invoice Ledger.xlsx");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(ledgerPath);
  const sheet = workbook.getWorksheet("Invoices")!;
  const ledger = [2, 3, 4].map((row) => [sheet.getCell(`A${row}`).value, sheet.getCell(`B${row}`).value, sheet.getCell(`E${row}`).value]);
  assert.deepEqual(ledger, [
    [`${prefix}001`, "Acme Corp", 24000],
    [`${prefix}002`, "Bolt & Sons <LLC>", 144.3],
    [`${prefix}003`, "Bolt & Sons <LLC>", 143.3],
  ]);
  assert.equal(sheet.getCell("A5").value, null, "drafts are not in the ledger");
  console.log("ledger matches the three finalized invoices");

  // --- A finalized invoice is locked; duplicating gives a fresh draft ------
  await page.getByRole("button", { name: `${prefix}001` }).click();
  await page.getByText("This invoice is locked").waitFor();
  await inPreview("$24,000.00");
  assert.equal(await page.getByRole("button", { name: "Save draft" }).count(), 0, "no way to edit a finalized invoice");
  await page.getByRole("button", { name: "Duplicate as new draft" }).click();
  await page.getByRole("heading", { name: "Draft invoice" }).waitFor();
  assert.equal(await page.getByTestId("total-due").innerText(), "$24,000.00");
  await page.getByRole("button", { name: "Delete draft" }).click();
  await page.getByTestId("invoice-list").waitFor();

  // --- Sent, paid and void --------------------------------------------------
  await page.getByRole("button", { name: `${prefix}001` }).click();
  await page.getByRole("button", { name: "Mark sent" }).click();
  await expectNotice(/marked as sent/);
  await page.getByRole("button", { name: "Mark paid" }).click();
  await expectNotice(/marked as paid/);
  await page.getByRole("heading", { name: new RegExp(`${prefix}001`) }).getByText("Paid").waitFor();
  await page.getByRole("button", { name: "Back to invoices" }).click();
  await page.getByRole("button", { name: `${prefix}003` }).click();
  await page.getByRole("button", { name: "Void this invoice" }).click();
  await page.getByRole("button", { name: "Yes, void it" }).click();
  await expectNotice(/is voided/);
  await inPreview("VOID");
  await shot("6-voided");

  // --- Dashboard. Hand count: 001 is paid ($24,000.00), 002 is unpaid -------
  // ($144.30), 003 is void and counts nowhere.
  await nav("Dashboard");
  const stat = (id: string) => page.getByTestId(`stat-${id}`).innerText();
  assert.equal(await stat("outstanding"), "$144.30");
  assert.equal(await stat("overdue"), "$0.00");
  assert.equal(await stat("invoiced"), "$24,144.30");
  assert.equal(await stat("collected"), "$24,000.00");
  const openRows = (await page.getByTestId("open-list").locator("tbody tr").allInnerTexts()).map((row) => row.replace(/\s+/g, " "));
  assert.equal(openRows.length, 1);
  assert.match(openRows[0], new RegExp(`${prefix}002 Bolt & Sons <LLC> .*\\$144\\.30`));
  await page.locator(".chart rect[tabindex]").last().hover();
  await page.locator(".tooltip").getByText("$24,144.30").waitFor();
  await shot("7-dashboard");
  console.log("dashboard totals match the hand count");

  // --- Reports ----------------------------------------------------------------
  await nav("Reports");
  const monthName = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][now.getMonth()];
  const tableRows = async (id: string) => (await page.getByTestId(id).locator("tr").allInnerTexts()).map((row) => row.replace(/\s+/g, " ").trim());
  const monthRows = await tableRows("report-months");
  assert.ok(monthRows.includes(`${monthName} ${year} 2 $24,144.30 $24,000.00`), `month row, got: ${monthRows.join(" | ")}`);
  assert.equal(monthRows[monthRows.length - 1], "Total 2 $24,144.30 $24,000.00");
  const clientRows = await tableRows("report-clients");
  assert.deepEqual(clientRows.slice(1), [
    "Acme Corp 1 $24,000.00 $24,000.00 $0.00",
    "Bolt & Sons <LLC> 1 $144.30 $0.00 $144.30",
    "Total 2 $24,144.30 $24,000.00 $144.30",
  ]);
  await shot("8-reports");
  console.log("report totals match the hand count");

  // --- The invoice list filters ------------------------------------------------
  await nav("Invoices");
  await page.getByLabel("Filter by status").selectOption("Paid");
  assert.equal(await page.getByTestId("invoice-list").locator("tbody tr").count(), 1);
  await page.getByLabel("Filter by status").selectOption("");
  await page.getByLabel("Filter by client").selectOption("Bolt & Sons <LLC>");
  assert.equal(await page.getByTestId("invoice-list").locator("tbody tr").count(), 2);
  await page.getByLabel("Filter by client").selectOption("");

  // --- The ledger agrees with the app -----------------------------------------
  const after = new ExcelJS.Workbook();
  await after.xlsx.readFile(ledgerPath);
  const invoicesTab = after.getWorksheet("Invoices")!;
  assert.deepEqual([2, 3, 4].map((row) => invoicesTab.getCell(`F${row}`).value), ["Paid", "Finalized", "Void"]);
  assert.ok(invoicesTab.getCell("G2").value instanceof Date && invoicesTab.getCell("H2").value instanceof Date, "sent and paid dates are real dates");
  const summaryTab = after.getWorksheet("Monthly summary")!;
  assert.deepEqual(["A", "B", "C", "D"].map((column) => summaryTab.getCell(`${column}2`).value), [`${monthName} ${year}`, 2, 24144.3, 24000]);
  assert.deepEqual([summaryTab.getCell("A4").value, summaryTab.getCell("C4").value], ["Outstanding now", 144.3]);
  console.log("ledger and its summary tab agree with the app");

  // --- Restore from a backup ---------------------------------------------------
  await nav("Clients");
  await addClient("Temp Co", "", "1 Temporary Way");
  assert.equal(await page.getByTestId("client-list").locator("tbody tr").count(), 3);
  await nav("Settings");
  await page.getByRole("button", { name: "Show backups" }).click();
  const newest = page.getByTestId("backup-list").locator("li").first();
  await newest.getByRole("button", { name: "Restore" }).click();
  await newest.getByRole("button", { name: "Yes, restore" }).click();
  await expectNotice(/Backup restored/);
  await nav("Clients");
  assert.equal(await page.getByTestId("client-list").locator("tbody tr").count(), 2, "the client added after the backup is gone");
  await nav("Invoices");
  assert.equal(await page.getByTestId("invoice-list").locator("tbody tr").count(), 4, "invoices are intact after the restore");
  const restored = JSON.parse(readFileSync(join(dataFolder, "data", "cmt-invoices.json"), "utf8"));
  assert.deepEqual(restored.issuedNumbers, [`${prefix}001`, `${prefix}002`, `${prefix}003`]);
  assert.equal(restored.invoices.find((invoice: { number: string }) => invoice.number === `${prefix}001`).paidDate !== null, true);
  console.log("a backup restores cleanly");

  // Windows only: a spreadsheet open in Excel is locked. The save must still
  // go through, the app must say the ledger was skipped, and catch up later.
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
      await nav("Settings");
      await page.getByLabel("Closing line").fill("Thank you.");
      await page.getByRole("button", { name: "Save settings" }).click();
      await expectNotice(/open in another program/);
      await shot("9-ledger-open-in-excel");
      assert.equal(JSON.parse(readFileSync(join(dataFolder, "data", "cmt-invoices.json"), "utf8")).settings.closingLine, "Thank you.");
      console.log("locked ledger: the change was saved and the app said the ledger was skipped");
    } finally {
      lock.kill();
      await new Promise((resolve) => lock.on("close", resolve));
    }
    await page.getByRole("button", { name: "Save settings" }).click();
    await expectNotice(/Settings saved/);
    console.log("locked ledger: catches up after the file is closed");
  }

  // Keep copies so the files made on this machine can be opened and checked.
  for (const name of pdfs) copyFileSync(join(pdfDir, name), join(shots, name));
  copyFileSync(ledgerPath, join(shots, "Invoice Ledger.xlsx"));
  assert.ok(existsSync(join(shots, pdfs[0])));

  const reloads = await page.locator(".preview-frame").first().getAttribute("data-preview-attempt").catch(() => "n/a");
  console.log(`preview reload attempts needed: ${reloads ?? "n/a"}`);
  console.log("smoke test passed");
} catch (error) {
  console.error("SMOKE TEST FAILED. What the app reported:");
  for (const line of diagnostics.slice(-40)) console.error(`  ${line}`);
  if (page) {
    await page.screenshot({ path: join(shots, "failure.png") }).catch(() => {});
    console.error(`  [screen text] ${(await page.locator("body").innerText().catch(() => "")).slice(0, 900)}`);
  }
  throw error;
} finally {
  await app?.close().catch(() => {});
}
