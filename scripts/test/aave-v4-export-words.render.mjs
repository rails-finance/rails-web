// The sentences aave-v4-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { AaveV4EventExplainer } = await import("@/components/protocol/aave-v4/aave-v4-event-explainer");
const { InSentence } = await import("@/components/shared/in-sentence");
const { aaveV4ExportEvents } = await import("@/lib/aave-v4/export-events");
const { aaveV4PositionOwner, aaveV4WithoutOthersLists } = await import("@/lib/aave-v4/other-owner");
const { prefetchHealthFactorAround } = await import("@/lib/aave-v4/use-health-factor-around");
const { expandAaveV4Swaps } = await import("@/lib/aave-v4/swaps");
const { tidyLine } = await import("@/lib/shared/sentence-words");

const DIR = "scripts/fixtures/aave-v4-position-page/";
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
const text = (html) => tidyLine(html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#x27);/g, (_, k) => ENTITY[k]));
/** The page's bullets, one string each. */
const drawn = (el) =>
  renderToStaticMarkup(h(InSentence, null, el))
    .split(/<span[^>]*>•<\/span>/)
    .slice(1)
    .map((s) => text(s.replace(/<h4[\s\S]*$/, "")));

/** The event with other data. */
const as = (e, data) => ({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } });
const GATEWAY = `0x${"9".repeat(40)}`;
/** The event as its fixture has it, sent by others, and as each kind of swap. */
function shapes(e) {
  const d = e.context.data;
  const out = [e, as(e, { caller: GATEWAY }), as(e, { caller: GATEWAY, txFrom: GATEWAY })];
  if (!d.swap) {
    if (d.eventType === "supply") out.push(as(e, { alsoToggledCollateral: true }));
    for (const enabled of [true, false])
      out.push(as(e, { eventType: "collateral_toggle", enabled, amount: undefined }));
    return out;
  }
  for (const kind of ["debt_swap", "repay_with_collateral", "leverage"]) out.push(as(e, { swap: { ...d.swap, kind } }));
  // A buy order whose settlement was read: its refund, and a flash loan's fee.
  const buy = { ...d.swap, sell: { ...d.swap.sell, amount: "4.9", raw: "4900000000000000000" } };
  for (const flashLoan of [
    null,
    { lender: GATEWAY, borrower: GATEWAY, asset: buy.sell.token, amount: buy.sell.raw, premium: "2500000000000000" },
  ])
    out.push(
      as(e, {
        swap: {
          ...buy,
          cow: {
            kind: "buy",
            surplus: "97500000000000000",
            surplusToken: buy.sell.token,
            feeBp: 30,
            settleOffset: 0,
            call: "direct",
            feeGap: "0",
            signedFee: "0",
            flashLoan,
            flashRead: true,
            limit: { sell: "5000000000000000000", buy: buy.buy.raw, fee: "0", amount: "5000000000000000000" },
            partiallyFillable: false,
            executedAmount: buy.buy.raw,
          },
        },
      }),
    );
  return out;
}

/** What the spoke answers: nothing, then each side of each line the words turn on. */
const wad = (hf) => (hf == null ? null : String(BigInt(Math.round(hf * 1e6)) * BigInt(10) ** BigInt(12)));
const READS = [null, [1.8, true, true], [1.03, false, true], [1.0005, false, false], [null, true, false]];
let answer = null;
globalThis.fetch = async (url) =>
  Response.json(answer(Number(new URL(url, "http://x").searchParams.get("reserve") ?? -1)));

const rows = [];
const kinds = new Set();
let block = 30_000_000;
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { wallet, timeline } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const merged = aaveV4WithoutOthersLists(timeline.events, wallet);
  for (const events of new Set([merged, expandAaveV4Swaps(merged)]))
    for (const e of events)
      for (const shape of shapes(e))
        for (const [i, read] of READS.entries()) {
          // Each its own block, so each read is its own answer.
          const event = { ...shape, blockNumber: ++block };
          const ctx = event.context.data;
          const siblings = events.filter((x) => x.txHash === e.txHash).map((x) => (x === e ? event : x));
          const more = i % 2 ? { previousRate: 0.01, debtLifeInterest: 12.5 } : {};
          if (read && ctx.eventType !== "collateral_toggle") {
            const [after, was, is] = read;
            answer = (reserveId) => ({
              before: { block: block - 1, wad: wad(1.9) },
              after: { block, wad: wad(after) },
              collateral: { before: was, after: is },
              reserveId,
            });
            const owner = aaveV4PositionOwner(ctx, event.wallet);
            prefetchHealthFactorAround(ctx.spokeAddress, owner, block, ctx.reserveSymbol, ctx.reserveId);
            await new Promise((r) => setTimeout(r));
          }
          const of = (v) => new Map(v == null ? [] : [[event.id, v]]);
          const [said] = aaveV4ExportEvents({
            rows: [event],
            numberOf: () => 1,
            siblings: new Map([[event.txHash, siblings]]),
            previousRates: of(more.previousRate),
            debtLifeInterest: of(more.debtLifeInterest),
          });
          kinds.add(ctx.swap?.kind ?? ctx.eventType);
          rows.push({
            id: `${f} ${ctx.swap?.kind ?? ctx.eventType}, read ${i}`,
            page: drawn(h(AaveV4EventExplainer, { ctx, event, siblings, ...more })),
            words: said.sentences,
            notLoaded: said.notLoaded,
            asked: ctx.eventType !== "collateral_toggle",
            read: read != null,
          });
        }
}

process.stdout.write(
  JSON.stringify({
    count: rows.length,
    kinds: [...kinds],
    empty: rows.filter((r) => r.page.length === 0).map((r) => r.id),
    differ: rows.filter((r) => JSON.stringify(r.page) !== JSON.stringify(r.words)).slice(0, 3),
    // Marked where the card asks for a health factor and has none yet.
    marked: rows.filter((r) => r.notLoaded !== (r.asked && !r.read)).map((r) => r.id),
    distinct: new Set(rows.flatMap((r) => r.words)).size,
    close: rows.filter((r) => r.words.some((w) => /health factor/i.test(w))).length,
  }),
);
