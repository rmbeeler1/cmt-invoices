import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  computeAmounts,
  formatDate,
  formatMoney,
  formatQuantity,
  formatTerms,
  lineAmountCents,
} from "./invoiceMath.ts";

test("line amount: whole quantity", () => {
  assert.equal(lineAmountCents({ description: "", quantity: 1, rateCents: 2400000 }), 2400000);
  assert.equal(lineAmountCents({ description: "", quantity: 3, rateCents: 1999 }), 5997);
});

test("line amount: fractional quantity rounds half up to the cent", () => {
  // 2.5 x $33.33 = $83.325 -> $83.33
  assert.equal(lineAmountCents({ description: "", quantity: 2.5, rateCents: 3333 }), 8333);
  // 0.125 x $100.01 = $12.50125 -> $12.50
  assert.equal(lineAmountCents({ description: "", quantity: 0.125, rateCents: 10001 }), 1250);
  // 1.1 x $0.10 would be 0.11000000000000001 in floats
  assert.equal(lineAmountCents({ description: "", quantity: 1.1, rateCents: 10 }), 11);
});

test("line amount: rejects fractional cents and negative quantity", () => {
  assert.throws(() => lineAmountCents({ description: "", quantity: 1, rateCents: 10.5 }));
  assert.throws(() => lineAmountCents({ description: "", quantity: -1, rateCents: 100 }));
});

test("amounts: subtotal, discount, tax, total", () => {
  const result = computeAmounts({
    lineItems: [
      { description: "a", quantity: 1, rateCents: 2400000 },
      { description: "b", quantity: 1, rateCents: 750000 },
    ],
  });
  assert.equal(result.subtotalCents, 3150000);
  assert.equal(result.discountCents, 0);
  assert.equal(result.taxCents, 0);
  assert.equal(result.totalCents, 3150000);

  const withExtras = computeAmounts({
    lineItems: [{ description: "a", quantity: 1, rateCents: 100000 }],
    discountCents: 10000,
    taxRateBps: 825,
  });
  // taxable $900.00 x 8.25% = $74.25
  assert.equal(withExtras.taxCents, 7425);
  assert.equal(withExtras.totalCents, 97425);
});

test("amounts: tax rounds half up", () => {
  // $10.10 x 8.25% = $0.833250 -> $0.83 ; $0.60 x 8.25% = 4.95 cents -> 5
  assert.equal(computeAmounts({ lineItems: [{ description: "", quantity: 1, rateCents: 1010 }], taxRateBps: 825 }).taxCents, 83);
  assert.equal(computeAmounts({ lineItems: [{ description: "", quantity: 1, rateCents: 60 }], taxRateBps: 825 }).taxCents, 5);
});

test("amounts: discount cannot exceed subtotal", () => {
  assert.throws(() =>
    computeAmounts({ lineItems: [{ description: "", quantity: 1, rateCents: 100 }], discountCents: 101 }),
  );
});

test("money formatting", () => {
  assert.equal(formatMoney(0), "$0.00");
  assert.equal(formatMoney(5), "$0.05");
  assert.equal(formatMoney(2450000), "$24,500.00");
  assert.equal(formatMoney(123456789), "$1,234,567.89");
  assert.equal(formatMoney(-150), "-$1.50");
});

test("quantity formatting", () => {
  assert.equal(formatQuantity(1), "1");
  assert.equal(formatQuantity(2.5), "2.5");
  assert.equal(formatQuantity(0.125), "0.125");
});

test("due dates across month end and year end", () => {
  assert.equal(addDays("2026-12-15", 30), "2027-01-14");
  assert.equal(addDays("2026-12-12", 30), "2027-01-11");
  assert.equal(addDays("2027-01-31", 30), "2027-03-02");
  assert.equal(addDays("2028-02-01", 30), "2028-03-02"); // leap year
  assert.equal(addDays("2027-06-10", 0), "2027-06-10");
  assert.equal(addDays("2027-03-13", 15), "2027-03-28"); // across US clock change
});

test("date handling rejects bad input", () => {
  assert.throws(() => addDays("2027-02-30", 1));
  assert.throws(() => addDays("12/15/2026", 30));
  assert.throws(() => addDays("2027-01-01", 1.5));
});

test("date and terms formatting", () => {
  assert.equal(formatDate("2027-01-11"), "January 11, 2027");
  assert.equal(formatDate("2026-12-01"), "December 1, 2026");
  assert.equal(formatTerms(30), "Net 30");
  assert.equal(formatTerms(0), "Due on receipt");
});
