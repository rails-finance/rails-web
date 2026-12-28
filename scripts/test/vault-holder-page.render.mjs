// Run by scripts/test/vault-holder-page.test.mjs through tsx: a vault holder's
// overview and notice over each page fixture and over changed copies of them,
// rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { VaultHolderFirstView, checkedOf } = await import("@/components/vaults/vault-holder-first-view");
const { vaultHolderNotice } = await import("@/components/vaults/vault-holder-notice");
const { vaultFlowsExplanation } = await import("@/components/vaults/vault-flows-explanation");
const { vaultAfter } = await import("@/components/vaults/vault-read-after");
const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
const { NearPriceLine } = await import("@/components/vaults/vault-timeline-row");
const { unreadPriceWords } = await import("@/lib/vaults/vault-flows");
const { VaultHolderUnread } = await import("@/components/vaults/vault-holder-unread");
const { yearnHolderTerms } = await import("@/components/vaults/yearn-holder-terms");
const { aaveHolderTerms } = await import("@/components/vaults/aave-holder-terms");
const { morphoHolderTerms } = await import("@/components/vaults/morpho-holder-terms");
const { sharesHeld, unpackEvents, vaultHolderData, vaultHolderUnread } = await import("@/lib/vaults/holder-data");

const TERMS = { yearn: yearnHolderTerms, sgho: aaveHolderTerms, morpho: morphoHolderTerms };
const h = React.createElement;
const words = (node) =>
  renderToString(node)
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const lookup = { address: "0x9630000000000000000000000000000000000001", typed: "", error: null };
const unreadPage = (why) =>
  words(
    h(
      AppRouterContext.Provider,
      { value: {} },
      h(VaultHolderUnread, { session: "yearn", vaultHref: "/v", vaultName: "yvUSDT-1", lookup, why }),
    ),
  );
const load = (name) => JSON.parse(readFileSync(new URL(`../fixtures/vault-holder/${name}.json`, import.meta.url)));

function page(name, change = (f) => f) {
  const f = change(load(name));
  const events = f.noEvents ? [] : unpackEvents(f.events);
  const daily = f.daily.map(([day, raw, block]) => ({ day, raw, block }));
  const d = f.threw ? vaultHolderUnread(f.facts) : vaultHolderData(f.facts, { ...f.timeline, events }, events, daily);
  const terms = TERMS[d.family](d);
  const coords = {
    chainId: 1,
    blockNumber: d.block,
    vault: d.vault.address,
    vaultName: d.vault.name,
    assetSymbol: d.asset.symbol,
    shareSymbol: d.vault.symbol,
    holder: d.holder,
  };
  const props = { data: d, terms, coords, priceAssets: [], priceReason: "", menu: null };
  const unit = { shareSymbol: d.vault.symbol, assetSymbol: d.asset.symbol, scale: 0 };
  return {
    overview: words(h(VaultHolderFirstView, props)),
    notice: words(h("div", null, terms.notice, vaultHolderNotice(d, coords, terms))),
    explanation: d.economics
      ? words(
          vaultFlowsExplanation(
            d.economics,
            { assetSymbol: d.asset.symbol, shareSymbol: d.vault.symbol, blockNumber: d.block },
            terms.accrual(coords),
            unreadPriceWords(d.near),
            checkedOf(d, coords, terms),
          ),
        )
      : null,
    after: events[0] ? vaultAfter(events[0], unit) : null,
    charted: d.flows != null,
    rows: d.events.rows.length,
    line: (d.flows?.shareLine?.series.points ?? []).map(([day]) => day),
    read: [...new Set([...daily.map((x) => x.day), ...events.map((e) => Math.floor(e.timestamp / 86400))])],
    today: Math.floor(f.timeline.blockTimestamp / 86400),
  };
}

const sent = { sharesDelta: "-40", shareDecimals: 0, assetDecimals: 6 };
const nearLine = (near, event = sent) => h(NearPriceLine, { event, assetSymbol: "USDC", near });

const edit = (part) => (f) => ({ ...f, facts: { ...f.facts, ...part.facts }, ...part.rest?.(f) });
console.log(
  JSON.stringify({
    yearn: page("yearn"),
    long: page("yearn-long"),
    sgho: page("sgho"),
    closed: page("morpho"),
    closedUnasked: page("sgho-closed"),
    // The transfer sent has a share price, of next to nothing: both sums are whole.
    closedPriced: page("sgho-closed", (f) => {
      const rows = f.events.rows.map((r) => (r[0] === 3 ? [...r.slice(0, 7), "1000000", ...r.slice(8)] : r));
      return { ...f, events: { ...f.events, rows } };
    }),
    // Two sent with no share price near, and all that left is one of them.
    closedTwoUnpriced: page("sgho-closed", (f) => {
      const [last, sent, ...rest] = f.events.rows;
      const half = [...sent];
      half[1] = sent[1].replace(/.$/, "9");
      half[2] = sent[2] + 1;
      const also = [...last];
      also[5] = (BigInt(last[5]) - BigInt(sent[5])).toString();
      return { ...f, events: { ...f.events, rows: [also, half, sent, ...rest] } };
    }),
    closedNoneOutPriced: page("sgho-closed", (f) => {
      const [last, sent, ...rest] = f.events.rows;
      const all = [...sent];
      all[5] = (BigInt(last[5]) + BigInt(sent[5])).toString();
      return { ...f, events: { ...f.events, rows: [all, ...rest] } };
    }),
    // The vault read's balance failed: the history's check read it.
    balanceFromHistory: page("sgho", (f) =>
      edit({ facts: { claim: null, shares: sharesHeld(null, f.timeline, f.facts.shareDecimals) } })(f),
    ),
    unreadBalance: unreadPage("balance"),
    openUnasked: page("sgho", edit({ facts: { claim: null } })),
    open: page("morpho-open"),
    unreadPrice: page("morpho-unread-price"),
    never: page("yearn", (f) => ({
      ...f,
      noEvents: true,
      facts: { ...f.facts, shares: { raw: "0", value: 0 }, claim: { raw: "0", value: 0 } },
      timeline: {
        ...f.timeline,
        reconcile: { ...f.timeline.reconcile, replayed: "0", onChain: "0" },
        coverage: { ...f.timeline.coverage, logCount: 0 },
      },
    })),
    unreconciled: page("yearn", (f) => ({
      ...f,
      noEvents: true,
      timeline: { ...f.timeline, reconcile: { ...f.timeline.reconcile, reconciled: false, replayed: "1000000" } },
    })),
    unread: page("yearn", (f) => ({
      ...f,
      noEvents: true,
      timeline: { ...f.timeline, reconcile: null, unread: "the read failed" },
    })),
    threw: page("yearn", (f) => ({ ...f, threw: true })),
    nearPrice: words(nearLine({ price: 1.1, day: 20_000, block: 1001 })),
    nearReceipt: nearLine(null).type({ ...nearLine({ price: 1.1, day: 20_000, block: 1001 }).props }).props.children[2]
      .props.info.summary,
    // One wei of an 18-decimal share, and a value under a cent.
    nearDust: words(
      nearLine({ price: 1.1, day: 20_000, block: 1001 }, { sharesDelta: "1", shareDecimals: 18, assetDecimals: 6 }),
    ),
    nearSmall: words(
      nearLine(
        { price: 1, day: 20_000, block: 1001 },
        { sharesDelta: "-100000000000", shareDecimals: 18, assetDecimals: 18 },
      ),
    ),
    noNearPrice: words(nearLine(null)),
    unreadVault: unreadPage("vault"),
    unreadRoster: unreadPage("roster"),
    unreadDecimals: unreadPage("decimals"),
    withheld: page("yearn", edit({ facts: { withheld: "Its decimals disagree." } })),
    unanswered: page("yearn", (f) =>
      edit({
        facts: {
          claim: null,
          sharePrice: null,
          maxWithdraw: null,
          totalSupply: null,
          vault: { ...f.facts.vault, endorsed: null },
        },
      })(f),
    ),
    cooldown: page("sgho", edit({ facts: { cooldown: { state: "waiting", text: "Ends 1 Jan 2027" } } })),
  }),
);
