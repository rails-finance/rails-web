// Verifies what a closed Compound V3 row states as its peaks: an account that
// only lent shows no peak debt (its last withdrawal leaves an interest tail the
// index clamps), and a genuine closed borrow still shows its peak.
//
// The label is read on both rows against one constant: "Peak debt" stands
// beside the borrower's figure and is absent from the lender's row, so a rename
// fails the presence and cannot pass the absence alone.
//
//   BASE=http://localhost:3021 node scripts/verify/verify-compound-peak-clamp.mjs
import { chromium } from "./lib/browser.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";

// lib/shared/card-vocab.ts `peakDebt` and `peakSupplied`.
const PEAK_DEBT = "Peak debt";
const PEAK_SUPPLY = "Peak supplied";

// Pure lender: supplied 3 WETH, withdrew the full balance + interest. Its peak
// borrow is the interest tail — a phantom, not a borrow.
const LENDER = "0xae11326b304410837e6499cb40e81d2f69f58e5b";
// A genuine closed WETH borrow (peak 0.1 WETH, well above the 1e14 dust).
const BORROWER = "0xd89c490984af4ae33ebb71534d65b331c9e32b60";

function assert(cond, msg) {
  if (!cond) throw new Error("ASSERT FAILED: " + msg);
  console.log("  ok:", msg);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });

/** The wallet's closed WETH rows: each side's amount and the words beside it. */
async function closedRows(wallet) {
  await page.goto(`${BASE}/ethereum/compound-v3?q=${wallet}`, { waitUntil: "networkidle", timeout: 240_000 });
  const rows = await page.locator("tr[data-position-row]").evaluateAll((trs) =>
    trs.map((tr) => {
      const text = (col) => tr.querySelector(`[data-col="${col}"]`)?.innerText.replace(/\s+/g, " ").trim() ?? "";
      return {
        row: tr.innerText,
        status: text("status"),
        supplied: text("supplied"),
        suppliedNote: text("supplied-value"),
        debt: text("debt"),
        debtNote: text("debt-value"),
      };
    }),
  );
  return rows.filter((r) => /Closed/.test(r.status) && /cWETHv3/.test(r.row));
}

console.log(`\n${LENDER}: pure lender, cWETHv3`);
const [lent, ...moreLent] = await closedRows(LENDER);
assert(lent && moreLent.length === 0, "one closed cWETHv3 row");
assert(/^3 WETH$/.test(lent.supplied), `the supply reads 3 WETH (got "${lent.supplied}")`);
assert(lent.suppliedNote === PEAK_SUPPLY, `beside it, "${PEAK_SUPPLY}" (got "${lent.suppliedNote}")`);
assert(!/\d/.test(lent.debt), `no debt figure (got "${lent.debt}")`);
assert(lent.debtNote === "", `no "${PEAK_DEBT}" on the row (got "${lent.debtNote}")`);
assert(!/e-\d/.test(lent.row), "no exponential tiny amount");

console.log(`\n${BORROWER}: genuine closed WETH borrow`);
const borrowed = (await closedRows(BORROWER)).filter((r) => r.debtNote === PEAK_DEBT);
assert(borrowed.length === 1, `one closed cWETHv3 row carries "${PEAK_DEBT}" (got ${borrowed.length})`);
assert(/^0\.10? WETH$/.test(borrowed[0].debt), `its debt reads 0.1 WETH (got "${borrowed[0].debt}")`);

await browser.close();
console.log("\nAll assertions passed.");
