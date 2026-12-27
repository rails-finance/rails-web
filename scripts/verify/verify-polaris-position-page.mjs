// Polaris: the CDP page's overview, its notices, its menu and its 404.
// ---------------------------------------------------------------------------
// The page stands on the shared position page
// (components/protocol/polaris/position-page.tsx). Checks marked "live" read
// the backend; the rest read the page's saved samples (lib/polaris-samples.mjs)
// and work each figure out from the sample's raw chain read and log rows.
//
//   (a) The position menu copies the CDP number and opens the CDP NFT on
//       Etherscan; the heading's number says the position is an NFT. Live: a
//       listing row names the market and number and carries neither button.
//   (b) Live: the NFT's Etherscan URL answers a real page. Etherscan answers
//       curl 403 either way, so this is a page.goto.
//   (c) The headlines are the entire collateral and debt. "A year at this
//       rate" is the RECORDED debt × the rate in force, the base the contract
//       accrues on, and never the entire debt × the rate. A CDP with no
//       recorded debt, or closed, states none. The export carries the figure.
//   (d) Where the live read did not answer: no placeholder is left, the six
//       figures give the reason, and the amounts are the last event's. Live:
//       the placeholders of a read held back and of one refused.
//   (e) The collateral ratio, the drop to liquidation and the price there, with
//       the ratio and that price as the last event left them, and the penalty; a
//       ratio under the minimum, defensive mode, another minimum and a debt
//       below zero each say so.
//   (f) A number nobody minted and a malformed one are a 404; a closed and a
//       liquidated CDP are not. Live: a FAILED index read is not (an outage
//       must not 404 every CDP on the explorer).
//   (h) "Not recorded yet" is the four legs netted at the feed:
//       accruedStables − accruedInterest + mintRedeemCollChange × price −
//       mintRedeemDebtChange + bcTokenGain × price. The flows' PSM line is the
//       summed PSM legs at the feed, "Stability gains" the summed stableGain,
//       and the rate's tip its primary and secondary rates. h0 proves the
//       comparison rejects a figure 1% off.
//
// Run:  BASE=http://localhost:3000 node scripts/verify/verify-polaris-position-page.mjs
//       PARTS=fixtures  the samples alone; PARTS=live  the live checks alone

import { chromium } from "./lib/browser.mjs";
import { copyPositionMarkdown } from "./lib/copy-position.mjs";
import { hostFetch } from "./lib/host.mjs";
import { formatCompact, formatDate } from "./lib/house-format.mjs";
import {
  figure,
  figuresOf,
  headline,
  inPart,
  openSample,
  OVERVIEW,
  pageText,
  parseSigned,
  polarisSample,
  readFigure,
  readNotice,
  sampleContext,
  shownText,
  signedAmount,
  summaryText,
  wad,
  wadText,
} from "./lib/polaris-samples.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

// ── restated, independent of the code under test ───────────────────────────
const polarisUrl = (market, id) => `${BASE}/sepolia/polaris/${market}/${id}`;
/** polarisCdpNftUrl restated: Etherscan's token page, scoped to one id. */
const nftUrl = (contract, id) => `https://sepolia.etherscan.io/token/${contract}?a=${id}`;
const CDP_NFT = {
  usdp: "0x1f3f4a0f65c4255d7b488816a629fbebf5269e1b",
  goldp: "0x6c6de65191929dc0f607f641642b6aadb1f91af8",
};
const pct2 = (f) => `${(f * 100).toFixed(2)}%`;
/** A ratio to one place; past 10,000% it reads ">10k%". */
const ratioText = (f) =>
  f * 100 > 10_000
    ? ">10k%"
    : `${(f * 100).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
/** A pETH price: three places under 1, two under 100, whole above. */
const priceText = (p) =>
  p < 1 ? p.toFixed(3) : p < 100 ? p.toFixed(2) : p.toLocaleString("en-US", { maximumFractionDigits: 0 });
/** The fall to liquidation, in whole percents, rounded down. */
const dropText = (icr, mcr) => `${Math.floor((1 - mcr / icr) * 100 + 1e-9)}%`;
/** Within a millionth, or the export's sixth decimal. */
const close = (got, want) => Number.isFinite(got) && Math.abs(got - want) <= Math.max(Math.abs(want) * 1e-6, 1e-6);

const FIGURES = [
  "Collateral ratio",
  "Interest rate",
  "Liquidates on a drop of",
  "Equity",
  "Against holding pETH",
  "Not recorded yet",
];
const YEARLY = "A year at this rate";
const COST_LINE = /- \*\*Interest cost at this rate:\*\* ~([\d,.]+) (\w+) per year, on the debt as recorded/;

const stubWindowOpen = (page) =>
  page.addInitScript(() => {
    window.__opened = [];
    window.open = (...args) => {
      window.__opened.push(args);
      return null;
    };
  });

console.log("Polaris: the CDP page's overview, notices, menu and 404\n");
console.log(`BASE ${BASE}\n`);

const browser = await chromium.launch();

if (inPart("fixtures")) {
  const ctx = await sampleContext(browser);

  // ── (a) the position menu ────────────────────────────────────────────────
  for (const name of ["sample", "gold"]) {
    const s = polarisSample(name);
    const page = await ctx.newPage();
    // Before any script runs, so a press's address is recorded and no tab opens.
    await stubWindowOpen(page);
    await page.goto(`${BASE}${s.path}`, { waitUntil: "domcontentloaded", timeout: 180000 });
    const menuBtn = page.getByRole("button", { name: /^Position menu|: position menu/ }).first();
    const item = (re) => page.getByRole("menuitem", { name: re }).first();
    const row = new RegExp(`^Position #${s.id}`);
    const ensureMenu = async () => {
      for (let i = 0; i < 5 && (await item(row).count()) === 0; i++) {
        await menuBtn.click();
        await page.waitForTimeout(300);
      }
    };
    await ensureMenu();
    const copyRow = new RegExp(`^Position #${s.id}.*Copy the position number`);
    check(
      `a1. ${name}: the position menu offers "Position #${s.id}, Copy the position number"`,
      (await item(copyRow).count()) > 0,
    );
    if ((await item(row).count()) > 0) {
      await item(row).click();
      await page.waitForTimeout(150);
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      await ensureMenu();
      const copied = await item(new RegExp(`^Position #${s.id}.*Copied`)).count();
      check(
        `a2. ${name}: a press says "Copied" and puts the bare number on the clipboard`,
        copied > 0 && clip === s.id,
        `label=${copied} clipboard=${JSON.stringify(clip)}`,
      );
      await page.waitForTimeout(1800);
      await ensureMenu();
      check(`a3. ${name}: "Copied" expires and the copy row returns`, (await item(copyRow).count()) > 0);
    }
    await ensureMenu();
    const nft = item(/^Position NFT.*Open it on Etherscan/);
    if (check(`a4. ${name}: the position menu offers "Position NFT, Open it on Etherscan"`, (await nft.count()) > 0)) {
      await nft.click();
      await page.waitForTimeout(300);
      const opened = await page.evaluate(() => window.__opened ?? []);
      check(
        `a5. ${name}: it opens the CDP NFT's own Etherscan page for (${s.market}, ${s.id})`,
        opened.length === 1 && opened[0][0] === nftUrl(CDP_NFT[s.market], s.id),
        JSON.stringify(opened[0]?.[0] ?? null),
      );
    }
    const heading = (await page.locator("[data-position-heading]").first().textContent()).replace(/\s+/g, " ");
    check(
      `a7. ${name}: the heading names the market and number, and says the position is an NFT its holder controls`,
      heading.includes(`${s.stable} market.`) &&
        heading.includes(`Position #${s.id}`) &&
        /The position is an NFT, and whoever holds it controls the position\./.test(heading),
      heading.slice(0, 260),
    );
    await page.close();
  }

  // ── (c), (e), (h) an open CDP's overview ─────────────────────────────────
  check("h0. the comparison rejects a figure 1% off", !close(386745.35 * 1.01, 386745.35) && close(1.71, 1.71));
  for (const name of ["sample", "gold", "settled", "defensive"]) {
    const s = polarisSample(name);
    const { chain, stable } = s;
    const f = figuresOf(s);
    const page = await openSample(ctx, s);

    const coll = await readFigure(page, headline("collateral"));
    const debt = await readFigure(page, headline("debt"));
    check(
      `c0. ${name}: the headlines are the entire collateral and the entire debt, in full`,
      coll?.exact?.value === wadText(chain.entireCollRaw) &&
        coll.exact.symbol === "pETH" &&
        coll.value.startsWith(formatCompact(wad(chain.entireCollRaw))) &&
        debt?.exact?.value === wadText(chain.entireDebtRaw) &&
        debt.exact.symbol === stable &&
        debt.value.startsWith(formatCompact(wad(chain.entireDebtRaw))),
      `${coll?.value} (${coll?.exact?.value}) · ${debt?.value} (${debt?.exact?.value})`,
    );

    const rate = await readFigure(page, figure("Interest rate"));
    check(
      `h4. ${name}: the interest rate is the one in force, its tip the primary and secondary rates`,
      rate?.value === pct2(chain.interestRate) &&
        rate.tip["Primary rate"] === pct2(chain.primaryRate) &&
        rate.tip["Secondary rate"] === pct2(chain.secondaryRate) &&
        rate.tip["Market's reserve against its debt"] === `${(chain.reserveToDebtRatio * 100).toFixed(1)}%`,
      `${rate?.value} · ${JSON.stringify(rate?.tip)}`,
    );
    const md = await copyPositionMarkdown(page);
    const line = COST_LINE.exec(md);
    if (wad(chain.recordedDebtRaw) > 0) {
      const want = `~${formatCompact(f.yearly)} ${stable}`;
      const wrong = `~${formatCompact(f.yearlyOnEntire)} ${stable}`;
      check(
        `c1. ${name}: "${YEARLY}" is the RECORDED debt × the rate (${f.yearly.toFixed(6)})`,
        rate?.tip[YEARLY] === want,
        `page ${rate?.tip[YEARLY]}`,
      );
      // At two decimals gold's two bases read alike; the export's six tell them apart.
      if (want !== wrong)
        check(`c3. ${name}: and NOT the entire debt × the rate (${wrong})`, rate?.tip[YEARLY] !== wrong);
      check(`c4. ${name}: the figure states no "$"`, rate?.tip[YEARLY] != null && !rate.tip[YEARLY].includes("$"));
      check(
        `c5. ${name}: the debt's tip states the recorded debt the cost is charged on`,
        debt?.tip["At the last event"] === `${formatCompact(wad(chain.recordedDebtRaw))} ${stable}`,
        String(debt?.tip["At the last event"]),
      );
      check(
        `c6. ${name}: the export carries the interest cost on the recorded debt`,
        line != null &&
          close(parseSigned(line[1]), f.yearly) &&
          !close(parseSigned(line[1]), f.yearlyOnEntire) &&
          line[2] === stable,
        line?.[0] ?? "line absent",
      );
    } else {
      check(
        `c7. ${name}: with no recorded debt no yearly cost is stated, and the tip says why`,
        rate != null &&
          !(YEARLY in rate.tip) &&
          /The debt recorded at the last event is zero, so no interest is building up/.test(rate.words) &&
          line == null,
        rate?.words,
      );
    }

    const icr = wad(chain.icrRaw);
    const ratio = await readFigure(page, figure("Collateral ratio"));
    check(
      `e1. ${name}: the collateral ratio is the contract's, against the ${Math.round(chain.mcr * 100)}% minimum`,
      ratio?.value === ratioText(icr) && ratio.tip["Minimum ratio"] === `${Math.round(chain.mcr * 100)}%`,
      `${ratio?.value} · minimum ${ratio?.tip["Minimum ratio"]}`,
    );
    const drop = await readFigure(page, figure("Liquidates on a drop of"));
    check(
      `e2. ${name}: the drop to liquidation, the price there and the price now`,
      drop?.value === dropText(icr, chain.mcr) &&
        drop.tip["Liquidates at"] === `${priceText((f.price * chain.mcr) / icr)} ${stable}` &&
        drop.tip["pETH price now"] === `${priceText(f.price)} ${stable}`,
      `${drop?.value} · ${JSON.stringify(drop?.tip)}`,
    );
    const [collThen, debtThen] = [wad(f.last.new_coll), wad(f.last.new_debt)];
    const then = {
      ratio: ratio?.tip["At the last event"],
      price: drop?.tip["Liquidation price at the last event"],
      penalty: drop?.tip["Penalty if liquidated"],
    };
    check(
      debtThen > 0
        ? `e10. ${name}: the tips give the ratio and the liquidation price the last event left, and the 5% penalty`
        : `e10. ${name}: the last event left no debt, so no ratio or liquidation price is given for it`,
      then.penalty === "5%" &&
        (debtThen > 0
          ? parseFloat(then.ratio?.replace(/,/g, "")).toFixed(1) ===
              (((collThen * f.priceThen) / debtThen) * 100).toFixed(1) &&
            then.price === `${priceText((debtThen * chain.mcr) / collThen)} ${stable}`
          : then.ratio === undefined && then.price === undefined),
      JSON.stringify(then),
    );
    const mark = await page.locator(`${OVERVIEW} [data-first-view-eyeball-max]`).count();
    check(`e3. ${name}: the glance marks the minimum ratio`, mark === 1, `${mark} marks`);

    const pending = await readFigure(page, figure("Not recorded yet"));
    check(
      `h1. ${name}: "Not recorded yet" is the four legs at the feed (${f.pending.toFixed(6)} ${stable})`,
      close(parseSigned(pending?.exact?.value), f.pending) &&
        pending.exact.symbol === stable &&
        pending.value === signedAmount(f.pending),
      `page ${pending?.value} (${pending?.exact?.value})`,
    );
    const psm = (await page.locator('[data-flows-outcome="psm"]').first().textContent()).replace(/\s+/g, " ");
    check(
      `h2. ${name}: the PSM shares at the latest block's price are the summed legs at the feed (${f.psmNow.toFixed(3)})`,
      psm.includes(`${signedAmount(f.psmNow, stable)} at the latest block’s feed price`),
      psm,
    );
    const gains = /- \*\*Stability gains since open:\*\* ([\d,.]+) (\w+)/.exec(md);
    check(
      `h3. ${name}: the export's stability gains are the summed stableGain (${f.life.stabilityGains.toFixed(6)})`,
      gains != null && close(parseSigned(gains[1]), f.life.stabilityGains) && gains[2] === stable,
      gains?.[0] ?? "line absent",
    );
    const mdPending = /- \*\*Pending to settle:\*\* ([+−][\d,.]+) (\w+) at the feed/.exec(md);
    check(
      `h5. ${name}: the export states the same pending figure`,
      mdPending != null && close(parseSigned(mdPending[1]), f.pending) && mdPending[2] === stable,
      mdPending?.[0] ?? "line absent",
    );

    const said = await summaryText(page);
    check(
      `e4. ${name}: the summary says the collateral, the debt, the ratio and the rate`,
      said.includes(
        `holds ${formatCompact(wad(chain.entireCollRaw))} pETH of collateral and ${formatCompact(wad(chain.entireDebtRaw))} ${stable} of debt.`,
      ) &&
        said.includes(ratioText(icr)) &&
        said.includes(pct2(chain.interestRate)),
      said,
    );
    const notice = await readNotice(page);
    if (name === "defensive")
      check(
        "e5. defensive: the notice says what the mode blocks and the ratio a new position needs",
        notice.length === 1 &&
          notice[0].id === "defensive" &&
          !notice[0].caution &&
          /borrowing, withdrawing and closing with debt are blocked/.test(notice[0].text) &&
          notice[0].text.includes(`needs ${Math.round(chain.defensiveMcr * 100)}% to open`),
        JSON.stringify(notice),
      );
    else check(`e5. ${name}: no notice`, notice.length === 0, JSON.stringify(notice));
    await page.close();
  }

  // ── (e) the states a notice or a missing figure speaks for ───────────────
  {
    const s = polarisSample("below");
    const page = await openSample(ctx, s);
    const notice = await readNotice(page);
    const drop = await readFigure(page, figure("Liquidates on a drop of"));
    const ratio = await readFigure(page, figure("Collateral ratio"));
    check(
      "e6. below: a caution says anyone can liquidate it, and the drop says the line is passed",
      notice.length === 1 &&
        notice[0].id === "below" &&
        notice[0].caution &&
        /under the 115% minimum, so anyone can liquidate this position now/.test(notice[0].text) &&
        ratio?.value === ratioText(wad(s.chain.icrRaw)) &&
        drop?.value === "past the line now" &&
        /under the minimum already/.test(drop.words),
      `${JSON.stringify(notice)} · ${ratio?.value} · ${drop?.value}`,
    );
    await page.close();
  }
  {
    const s = polarisSample("other-minimum");
    const page = await openSample(ctx, s);
    const drop = await readFigure(page, figure("Liquidates on a drop of"));
    const ratio = await readFigure(page, figure("Collateral ratio"));
    const mark = await page.locator(`${OVERVIEW} [data-first-view-eyeball-max]`).count();
    check(
      "e7. other-minimum: no drop, minimum or mark is stated, and the tip gives both ratios",
      drop?.value === "—" &&
        drop.words.includes(pct2(s.chain.mcr)) &&
        drop.words.includes("read at 115%") &&
        !("Minimum ratio" in (ratio?.tip ?? {})) &&
        mark === 0,
      `${drop?.value} · ${drop?.words}`,
    );
    await page.close();
  }
  {
    const s = polarisSample("owed");
    const owed = -wad(s.chain.entireDebtRaw);
    const page = await openSample(ctx, s);
    const debt = await readFigure(page, headline("debt"));
    const notice = await readNotice(page);
    const said = await summaryText(page);
    check(
      `e8. owed: a debt below zero reads "Owed ${formatCompact(owed)}", in the headline, the notice and the summary`,
      debt?.value === `Owed ${formatCompact(owed)}` &&
        debt.exact?.value === wadText(-BigInt(s.chain.entireDebtRaw)) &&
        notice.length === 1 &&
        notice[0].id === "owed" &&
        notice[0].text.includes(`mints ${owed} ${s.stable} to the holder`) &&
        said.includes(`it is owed ${formatCompact(owed)} ${s.stable}.`),
      `${debt?.value} · ${JSON.stringify(notice)} · ${said}`,
    );
    const absent = await page.locator(`${figure("Collateral ratio")}, ${figure("Liquidates on a drop of")}`).count();
    check("e9. owed: no collateral ratio and no drop to liquidation is stated", absent === 0, `${absent} drawn`);
    await page.close();
  }

  // ── (d) the live read did not answer ─────────────────────────────────────
  {
    const s = polarisSample("unread");
    const { last } = figuresOf(s);
    const page = await openSample(ctx, s);
    const bars = await page.locator(`${OVERVIEW} [data-first-view-pending]`).count();
    check("d4. unread: no placeholder is left on the overview", bars === 0, `${bars} placeholders`);
    const read = [];
    for (const label of FIGURES) read.push([label, await readFigure(page, figure(label))]);
    const wrong = read.filter(([, f]) => f?.value !== "—" || !/The live read did not answer/.test(f.words));
    check(
      "d5. unread: the six figures keep their places as a dash, each with the reason",
      wrong.length === 0,
      wrong.map(([l, f]) => `${l}: ${f?.value} (${f?.words})`).join("; "),
    );
    const on = formatDate(Number(last.block_timestamp));
    const coll = await readFigure(page, headline("collateral"));
    const debt = await readFigure(page, headline("debt"));
    check(
      `d6. unread: the headlines are the last event's amounts, dated ${on}`,
      coll?.exact?.value === wadText(last.new_coll) &&
        debt?.exact?.value === wadText(last.new_debt) &&
        coll.words.includes(`after the last event, on ${on}`) &&
        debt.words.includes(`after the last event, on ${on}`),
      `${coll?.exact?.value} · ${debt?.exact?.value} · ${debt?.words}`,
    );
    const notice = await readNotice(page);
    const said = await summaryText(page);
    check(
      "d7. unread: the notice and the summary say the amounts are the last event's",
      notice.length === 1 &&
        notice[0].id === "unread" &&
        notice[0].text.includes(`The live read did not answer.`) &&
        notice[0].text.includes(`since the last event, on ${on}`) &&
        said.startsWith("At the last event we hold,"),
      `${JSON.stringify(notice)} · ${said}`,
    );
    await page.close();
  }

  // ── (c7), (h3) a closed CDP ──────────────────────────────────────────────
  for (const [name, word] of [
    ["repaid", "Closed"],
    ["liquidated", "Liquidated"],
  ]) {
    const s = polarisSample(name);
    const f = figuresOf(s);
    const page = await openSample(ctx, s);
    const text = await pageText(page);
    const md = await copyPositionMarkdown(page);
    const live = await page
      .locator(
        FIGURES.filter((l) => l !== "Against holding pETH")
          .map(figure)
          .join(", "),
      )
      .evaluateAll((els) => els.map((e) => e.dataset.firstViewFigure));
    check(
      `c7. ${name}: a closed CDP states no rate, yearly cost, equity or pending figure`,
      live.length === 0 && !text.includes(YEARLY) && !COST_LINE.test(md),
      live.join(", "),
    );
    const outcome = await shownText(page.locator("[data-first-view-outcome]").first());
    const ended = formatDate(Number(f.last.block_timestamp));
    check(
      `f3. ${name}: it answers 200 and reads "${word}, ${ended}"`,
      outcome.replace(/\s/g, "") === `Outcome${word}${ended}`.replace(/\s/g, ""),
      outcome,
    );
    // The most held and owed after any event, and going into a liquidation.
    const peak = (key, before) =>
      s.rows.reduce((m, r) => {
        const n = BigInt(r.action === "liquidate" ? r[before] : r[key]);
        return n > m ? n : m;
      }, 0n);
    const coll = await readFigure(page, headline("peak-collateral"));
    const debt = await readFigure(page, headline("peak-debt"));
    check(
      `c8. ${name}: the headlines are its peak collateral and debt`,
      close(parseSigned(coll?.exact?.value), wad(peak("new_coll", "coll_before"))) &&
        close(parseSigned(debt?.exact?.value), wad(peak("new_debt", "debt_before"))),
      `${coll?.exact?.value} · ${debt?.exact?.value}`,
    );
    if (name === "repaid") {
      const gains = await readFigure(page, figure("Stability gains"));
      check(
        `h3. repaid: "Stability gains" is the summed stableGain (${f.life.stabilityGains.toFixed(6)})`,
        gains?.value === formatCompact(f.life.stabilityGains),
        `page ${gains?.value}`,
      );
    }
    await page.close();
  }

  // ── (f) a number the market never minted ─────────────────────────────────
  // A sample opened at another CDP's number, and at no number: both are
  // answered before any read.
  for (const [at, what] of [
    ["2421", "a number the sample does not hold"],
    ["abc", "a malformed number"],
  ]) {
    const page = await ctx.newPage();
    const res = await page.goto(`${polarisUrl("usdp", at)}?fixture=sample`, {
      waitUntil: "domcontentloaded",
      timeout: 180000,
    });
    await page
      .getByText("Not a position")
      .first()
      .waitFor({ state: "visible", timeout: 30000 })
      .catch(() => {});
    const body = await pageText(page);
    check(
      `f2. ${what} (/usdp/${at}) is a 404 that says it is not a position`,
      res?.status() === 404 && /Not a position/.test(body) && /has been minted on that market/.test(body),
      `${res?.status()} · ${body.slice(0, 160)}`,
    );
    await page.close();
  }
  await ctx.close();
}

if (inPart("live")) {
  const context = await browser.newContext({
    // Etherscan serves a Cloudflare interstitial to an obvious headless client.
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36",
  });

  // ── (a) live: a listing row ──────────────────────────────────────────────
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/sepolia/polaris?q=0xd2728b67d126f58d086fb0f2a626b4655de797f6`, {
      waitUntil: "domcontentloaded",
      timeout: 180000,
    });
    const row = page.locator("tr[data-position-row]").first();
    await row.waitFor({ state: "visible", timeout: 60000 }).catch(() => {});
    const rowText = (await row.innerText().catch(() => "")).replace(/\s+/g, " ");
    check(
      "a6. live: the listing row names its market and position number, and carries no copy or NFT button",
      /\b(USDp|GOLDp)\b.*\bID \d+/.test(rowText) &&
        (await row.getByRole("button", { name: "Copy position number" }).count()) === 0 &&
        (await row.getByRole("button", { name: "View the position NFT on Etherscan" }).count()) === 0,
      rowText.slice(0, 120),
    );
    await page.close();
  }

  // ── (b) live: the NFT URL resolves in a browser ──────────────────────────
  {
    const page = await context.newPage();
    const res = await page
      .goto(nftUrl(CDP_NFT.usdp, "8"), { waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => null);
    const status = res?.status() ?? 0;
    const title = await page.title().catch(() => "");
    check(
      "b. live: the CDP NFT link answers a real page in a browser (not the bot wall)",
      status >= 200 && status < 300 && !/just a moment/i.test(title),
      `${status} · ${title.slice(0, 60)}`,
    );
    await page.close();
  }

  // ── (d) live: a read held back, and one refused ──────────────────────────
  // The page is laid out unseen while the read is out, so its placeholders are
  // read behind the cover (`shown: false`).
  const PENDING = `${OVERVIEW} [data-first-view-pending]`;
  {
    const page = await context.newPage();
    await page.route("**/api/chain/polaris/position**", async (route) => {
      await new Promise((r) => setTimeout(r, 4000));
      await route.continue();
    });
    await page.goto(polarisUrl("usdp", "8"), { waitUntil: "domcontentloaded", timeout: 180000, shown: false });
    await page
      .locator(PENDING)
      .first()
      .waitFor({ state: "attached", timeout: 3500 })
      .catch(() => {});
    const early = await page.locator(PENDING).count();
    check("d1. live: with the read held 4 s, the figures it fills hold placeholders", early >= 3, `${early} held`);
    await page
      .locator(PENDING)
      .first()
      .waitFor({ state: "detached", timeout: 20000 })
      .catch(() => {});
    const late = await page.locator(PENDING).count();
    check("d2. live: once it lands, no placeholder is left", late === 0, `${late} left`);
    const rate = await readFigure(page, figure("Interest rate"));
    check(
      "d3. live: and the rate stands with its primary and secondary parts",
      /^[\d.]+%$/.test(rate?.value ?? "") &&
        /^[\d.]+%$/.test(rate.tip["Primary rate"] ?? "") &&
        /^[\d.]+%$/.test(rate.tip["Secondary rate"] ?? ""),
      `${rate?.value} · ${JSON.stringify(rate?.tip)}`,
    );
    await page.close();
  }
  {
    const page = await context.newPage();
    await page.route("**/api/chain/polaris/position**", (route) => route.abort());
    await page.goto(polarisUrl("usdp", "8"), { waitUntil: "domcontentloaded", timeout: 180000 });
    const held = await page.locator(PENDING).count();
    const notice = await readNotice(page);
    check(
      "d8. live: with the read refused, the placeholders settle and the notice says it did not answer",
      held === 0 && notice.some((n) => n.id === "unread"),
      `${held} held · ${JSON.stringify(notice)}`,
    );
    await page.close();
  }

  // ── (f) live: the index's own 404, and an outage that is not one ─────────
  {
    const page = await context.newPage();
    const res = await page.goto(polarisUrl("usdp", "999999"), { waitUntil: "domcontentloaded", timeout: 180000 });
    // The body is drawn in the browser, after the status.
    await page
      .getByText("Not a position")
      .first()
      .waitFor({ state: "visible", timeout: 30000 })
      .catch(() => {});
    const body = await pageText(page);
    check(
      "f1. live: /usdp/999999 answers a real 404 that says it is not a position",
      res?.status() === 404 && /Not a position/.test(body) && /has been minted on that market/.test(body),
      `${res?.status()} · ${body.slice(0, 200)}`,
    );
    await page.close();
  }
  for (const [id, what] of [
    ["27", "a CLOSED CDP"],
    ["175", "a LIQUIDATED CDP"],
  ]) {
    // Asked for the document alone: its status is the whole check.
    const res = await hostFetch(polarisUrl("usdp", id));
    check(`f5. live: ${what} is not a 404 (/usdp/${id})`, res.status === 200, String(res.status));
  }
  // The server's own read cannot be refused from here, so this is the half the
  // browser sees: the page still answers with the timeline it fetches refused.
  {
    const page = await context.newPage();
    await page.route("**/api/polaris/timeline**", (route) => route.fulfill({ status: 500, body: "{}" }));
    const res = await page.goto(polarisUrl("usdp", "8"), { waitUntil: "domcontentloaded", timeout: 180000 });
    check("f4. live: a failed index read is not a 404", res?.status() === 200, String(res?.status()));
    await page.close();
  }
  await context.close();
}

await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — the Polaris CDP page's overview, notices, menu and 404 hold`,
);
process.exit(failures ? 1 : 0);
