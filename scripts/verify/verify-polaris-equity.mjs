// Polaris: equity, the figure against holding pETH, and what a closed or
// liquidated CDP states of its life.
// ---------------------------------------------------------------------------
// Reads the CDP page's saved samples (lib/polaris-samples.mjs) and works each
// figure out from the sample's raw chain read and log rows. Checks:
//
//   1. An open CDP's "Equity" is entireColl × pethInDebt − entireDebt, a debt
//      below zero adding to it; its tip gives the collateral's value; the
//      export states the same figure and that it is not a profit.
//   2. Equity is a valuation: no "P&L", "profit" or "%" stands on the figure or
//      in its tip, none of the first two on the page, and its receipt says what
//      a profit would need.
//   3. "Against holding pETH" is (collateral now + withdrawn + surplus − escrow
//      lost − deposited) + (borrowed + minted − repaid − debt now) ÷ price, and
//      its share of the pETH deposited, on open and closed CDPs.
//   4. A repaid CDP states no equity; its interest charged is the rows' sum, and
//      the export gives each part of its life in both units and says the
//      difference is the realised outcome.
//   5. A liquidated CDP states the collateral seized, the debt cleared and what
//      was left for the holder, in the overview, the notice and the export.
//
// 1x proves the comparison rejects a figure 1% off.
//
// Run:  BASE=http://localhost:3000 node scripts/verify/verify-polaris-equity.mjs

import { chromium } from "./lib/browser.mjs";
import { copyPositionMarkdown } from "./lib/copy-position.mjs";
import { formatCompact } from "./lib/house-format.mjs";
import {
  figure,
  figuresOf,
  openSample,
  pageText,
  parseSigned,
  polarisSample,
  readFigure,
  readNotice,
  receiptOf,
  sampleContext,
  signedAmount,
  wad,
} from "./lib/polaris-samples.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

/** Equity is drawn from the amount and the price as shown (six and four
 *  decimals), so it is held to two cents or a hundredth of a percent. */
const nearEquity = (got, want) => Number.isFinite(got) && Math.abs(got - want) <= Math.max(0.02, Math.abs(want) * 1e-4);
/** To the export's sixth decimal, or a millionth. */
const near = (got, want) => Number.isFinite(got) && Math.abs(got - want) <= Math.max(1e-6, Math.abs(want) * 1e-6);
const shareText = (f) =>
  `${f < 0 ? "−" : "+"}${Math.abs(f * 100).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const VERDICT = /P&L|profit/i;

console.log("Polaris: equity, against holding pETH, and a closed CDP's life\n");
console.log(`BASE ${BASE}\n`);

const browser = await chromium.launch();
const ctx = await sampleContext(browser);

check("1x. the comparison rejects a figure 1% off", !nearEquity(19.83 * 1.01, 19.83) && !near(0.0255 * 1.01, 0.0255));

/** "Against holding pETH" in the overview and in the export. */
async function checkHolding(name, page, md, f) {
  const held = await readFigure(page, figure("Against holding pETH"));
  check(
    `3a. ${name}: "Against holding pETH" is the terms summed (${f.holding.toFixed(6)} pETH), with its share of the deposits`,
    near(parseSigned(held?.exact?.value), f.holding) &&
      held.exact.symbol === "pETH" &&
      held.value === signedAmount(f.holding) &&
      held.tip["Of the pETH deposited"] === shareText(f.holdingShare),
    `page ${held?.value} (${held?.exact?.value}) · ${held?.tip["Of the pETH deposited"]}`,
  );
  const line = /- \*\*Against holding pETH:\*\* ([+−][\d.,]+) pETH \(([+−][\d.,]+%) of pETH deposited\)/.exec(md);
  check(
    `3b. ${name}: the export states the same figure and share`,
    line != null && Math.abs(parseSigned(line[1]) - f.holding) <= 0.00005 && line[2] === shareText(f.holdingShare),
    line?.[0] ?? "line absent",
  );
}

// ── 1, 2, 3. open CDPs ───────────────────────────────────────────────────────
for (const name of ["sample", "gold", "settled", "below", "owed"]) {
  const s = polarisSample(name);
  const f = figuresOf(s);
  const page = await openSample(ctx, s);
  const equity = await readFigure(page, figure("Equity"));
  check(
    `1a. ${name}: "Equity" is entireColl × pethInDebt − entireDebt (${f.equity.toFixed(4)} ${s.stable})`,
    nearEquity(parseSigned(equity?.exact?.value), f.equity) &&
      equity.exact.symbol === s.stable &&
      equity.value === formatCompact(f.equity),
    `page ${equity?.value} (${equity?.exact?.value})`,
  );
  const worth = f.equity + wad(s.chain.entireDebtRaw);
  check(
    `1b. ${name}: its tip gives the collateral's value (${worth.toFixed(2)})`,
    equity?.tip["Collateral's value"] === `${formatCompact(worth)} ${s.stable}`,
    String(equity?.tip["Collateral's value"]),
  );
  const said = equity ? [equity.label, equity.value, equity.words, ...Object.entries(equity.tip).flat()].join(" ") : "";
  check(
    `2a. ${name}: the figure and its tip carry no "P&L", "profit" or "%"`,
    said !== "" && !/%/.test(said) && !VERDICT.test(said),
    said,
  );
  const verdict = VERDICT.exec(await pageText(page));
  check(`2b. ${name}: the page says neither "P&L" nor "profit"`, verdict == null, verdict?.[0]);

  const md = await copyPositionMarkdown(page);
  const line = /\*\*Equity at the feed:\*\*\s*([−-]?[\d,]+(?:\.\d+)?)\s*(\w+)[^)]*not a profit\)/.exec(md);
  check(
    `1c. ${name}: the export carries the equity line with the same figure, "not a profit"`,
    line != null && nearEquity(parseSigned(line[1]), f.equity) && line[2] === s.stable,
    line ? `${line[1]} ${line[2]}` : "line absent",
  );
  await checkHolding(name, page, md, f);

  if (name === "sample" || name === "gold") {
    const receipt = await receiptOf(page, figure("Equity"));
    check(
      `2c. ${name}: the receipt says it values the position at this block, and what a profit would need`,
      /It values the position at this block; a profit would need a price for each of the holder's deposits\./.test(
        receipt ?? "",
      ),
      (receipt ?? "no receipt").slice(0, 200),
    );
  }
  await page.close();
}

// ── 4. a repaid CDP's life ───────────────────────────────────────────────────

/** The export's Lifetime lines, as numbers. */
function lifeInExport(md) {
  const pair = (label) => {
    const m = new RegExp(`- \\*\\*${label}:\\*\\* ([\\d,.]+) / ([\\d,.]+) (\\w+)`).exec(md);
    return m ? [parseSigned(m[1]), parseSigned(m[2])] : [NaN, NaN];
  };
  const one = (label) => parseSigned(new RegExp(`- \\*\\*${label}:\\*\\* ([\\d,.]+)`).exec(md)?.[1]);
  const psm = /- \*\*Net PSM shares:\*\* \+([\d,.]+) \/ −([\d,.]+) pETH; \+([\d,.]+) \/ −([\d,.]+) /.exec(md) ?? [];
  const [deposited, withdrawn] = pair("Deposited / withdrawn");
  const [borrowed, repaid] = pair("Borrowed / repaid");
  return {
    deposited,
    withdrawn,
    borrowed,
    repaid,
    interest: one("Interest charged"),
    stabilityGains: one("Stability gains since open"),
    reward: one("Reward pETH added"),
    collIn: parseSigned(psm[1]),
    collOut: parseSigned(psm[2]),
    debtIn: parseSigned(psm[3]),
    debtOut: parseSigned(psm[4]),
  };
}
const lifeMisses = (md, life) =>
  Object.entries(lifeInExport(md.slice(md.indexOf("## Lifetime")))).flatMap(([leg, got]) =>
    near(got, life[leg]) ? [] : [`${leg} ${got}, wanted ${life[leg]}`],
  );

for (const name of ["repaid", "liquidated"]) {
  const s = polarisSample(name);
  const f = figuresOf(s);
  const page = await openSample(ctx, s);
  const n = name === "repaid" ? 4 : 5;
  check(`${n}a. ${name}: a closed CDP states no "Equity"`, (await readFigure(page, figure("Equity"))) == null);
  const interest = await readFigure(page, figure("Interest charged"));
  check(
    `${n}b. ${name}: "Interest charged" is the rows' accruedInterest summed (${f.life.interest.toFixed(6)})`,
    interest?.value === formatCompact(f.life.interest),
    `page ${interest?.value}`,
  );
  const md = await copyPositionMarkdown(page);
  const misses = lifeMisses(md, f.life);
  check(
    `${n}c. ${name}: the export states each part of its life, in its own unit`,
    misses.length === 0,
    misses.join("; "),
  );
  check(
    `${n}d. ${name}: the export says the difference in each unit is the realised outcome, and names the basis it leaves open`,
    /realised outcome/i.test(md) && /\bbasis\b/i.test(md),
  );
  await checkHolding(name, page, md, f);

  if (f.liquidation) {
    const taken = wad(f.liquidation.coll_liquidated);
    const cleared = wad(f.liquidation.debt_liquidated);
    const left = wad(f.liquidation.coll_surplus);
    const read = async (label) => (await readFigure(page, figure(label)))?.value;
    const shown = [await read("Collateral seized"), await read("Debt cleared"), await read("Left for the holder")];
    check(
      `5e. ${name}: the overview states the seizure, the debt cleared and what was left (${taken.toFixed(3)} / ${cleared.toFixed(3)} / ${left.toFixed(3)})`,
      shown.join("|") === [taken, cleared, left].map(formatCompact).join("|"),
      shown.join(" · "),
    );
    const line = /- \*\*Liquidated:\*\* ([\d,.]+) pETH taken, ([\d,.]+) (\w+) cleared/.exec(md);
    check(
      `5f. ${name}: the export carries both figures`,
      line != null && near(parseSigned(line[1]), taken) && near(parseSigned(line[2]), cleared),
      line?.[0] ?? "line absent",
    );
    const notice = await readNotice(page);
    const amount = left.toLocaleString("en-US", { maximumFractionDigits: 3 });
    // The sample holds no read of the claims, and the notice says so.
    check(
      `5g. ${name}: the notice says ${amount} pETH was left, and that its claim has not been read`,
      notice.some((l) => l.id === "surplus-left" && l.text.includes(`left ${amount} pETH for the holder`)) &&
        notice.some((l) => l.id === "surplus-claim-unread"),
      JSON.stringify(notice),
    );
  }
  await page.close();
}

await ctx.close();
await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — Polaris's equity, against-holding and lifetime figures hold`,
);
process.exit(failures ? 1 : 0);
