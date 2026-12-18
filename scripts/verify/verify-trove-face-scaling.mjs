// verify-trove-face-scaling — a Liquity V2 trove card's live figures explain
// their integer as a contract's return value (TO-DO-ui-jobs §34, item 1).
// Since ui-jobs 1061 no Trove page draws the card, so only the wire checks
// run (see "The page" below).
//
// The collateral, debt and rate on a trove card come from
// TroveManager.getLatestTroveData() once the live read lands. Their receipts
// had no scaling sentence, and the only sentence the receipt could draw began
// "The log stores this as…", which is false of a call. `ProvScaling.from`
// now says which, and the card passes the read's own integers.
//
// The expected integers come from the wire, not from the page:
// `/api/trove/state/<collateral>/<troveId>` is the read the card makes, and its
// `entireRaw` / `annualInterestRateRaw` fields are what the sentence must
// quote. The subject is discovered at run time from the open WETH roster, so
// the check cannot go green on a trove that was closed since it was written.
//
// Usage:
//   BASE=http://localhost:3000 node scripts/verify/verify-trove-face-scaling.mjs
// Against the deployed preview (dev.rails.finance), the bypass header rides
// every request and the browser context — see lib/host.mjs.

import { BASE, hostFetch } from "./lib/host.mjs";

const fails = [];
function check(name, cond, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) fails.push(name);
}

// ── The subject: an open WETH trove with debt, from the roster ──────────────
const roster = await hostFetch(`${BASE}/api/troves?collateralType=WETH&status=open&limit=20`)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
const rows = Array.isArray(roster?.data) ? roster.data : [];
const subject = rows.find((t) => t?.id && Number(t?.debt?.current ?? 0) > 0) ?? rows[0];
check("an open WETH trove is on the roster", subject != null, `${rows.length} rows`);
if (!subject) {
  console.log(`\n${fails.length} FAILURE(S)`);
  process.exit(1);
}
const troveId = String(subject.id);
const path = `/ethereum/liquity-v2/trove/WETH/${troveId}`;
console.log(`  subject: ${path}`);

const wire = await hostFetch(`${BASE}/api/trove/state/WETH/${troveId}`)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
const state = wire?.data;
const expected = {
  collateral: state?.collateral?.entireRaw,
  debt: state?.debt?.entireRaw,
  rate: state?.rates?.annualInterestRateRaw,
};
check(
  "the trove-state read answers with its three integers",
  Object.values(expected).every((x) => typeof x === "string" && /^\d+$/.test(x)),
  JSON.stringify(expected),
);

// ── The page: retired (ui-jobs 1061) ────────────────────────────────────────
// The collateral, debt and rate receipts were the position card's, with the
// card's Explanation pane. Liquity V2's full page draws no card and its first
// view's figures carry no receipt, so no Trove page draws them: the three
// per-figure checks are retired. The wire checks above still run.
console.log(fails.length ? `\n${fails.length} FAILURE(S)` : "\nALL CHECKS PASSED");
process.exitCode = fails.length ? 1 : 0;
