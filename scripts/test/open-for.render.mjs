// Run by scripts/test/open-for.test.mjs through tsx: the day a closed position
// closed and how long it had been open, with the count's receipt.
import "./market-loaders.mjs";
import { renderToStaticMarkup } from "react-dom/server";

const { LAST_OPENING, endedOn, openSpan } = await import("@/components/shared/first-view/card-extras");
const tip = "From the event that last opened it to the one that emptied it.";
const day = (d) => Date.parse(d) / 1000;
const life = { from: day("2024-01-24"), to: day("2025-11-17") };
const { summary, inputs, words } = openSpan(life, tip).props.info;
const say = (l, last) => renderToStaticMarkup(endedOn("17 Nov 2025", l, tip, last)).replace(/<[^>]+>/g, "");
// Liquity's deposits and stake, closed: over one life, and over a second one.
const { depositOverviewSlots, stakeOverviewSlots } = await import("@/components/protocol/liquity/v1-pool-first-view");
const { spDepositFirstViewSlots } = await import("@/components/protocol/liquity/sp-first-view");
const { LIQUITY_V2_SP } = await import("@/lib/liquity-v2/sp-deployment");
const pools = (again) => {
  const Z = BigInt(0);
  const row = {
    status: "closed",
    depositor: `0x${"1".repeat(40)}`,
    collateral_type: "WETH",
    last_timestamp: String(life.to),
    last_block: "1",
    tx_count: "2",
  };
  const p = {
    row,
    lifetime: new Proxy({}, { get: () => Z }),
    live: null,
    now: null,
    pending: false,
    pool: null,
    life: { ...life, again },
    readBlock: null,
    priceAssets: [],
    menu: null,
  };
  const text = (slots) =>
    renderToStaticMarkup(slots.summary)
      .replace(/<[^>]+>/g, "")
      .match(/2025, .*?\./)[0];
  return {
    v1: text(depositOverviewSlots(p)),
    stake: text(stakeOverviewSlots(p)),
    v2: text(spDepositFirstViewSlots({ ...p, dep: LIQUITY_V2_SP })),
  };
};
const out = {
  said: say(life),
  again: say(life, LAST_OPENING),
  undated: say({ ...life, from: 0 }, LAST_OPENING),
  day: say({ from: life.from, to: life.from + 600 }),
  unread: say(null),
  notEnded: endedOn("17 Nov 2025", { from: 1, to: null }, tip),
  pools: pools(false),
  poolsAgain: pools(true),
  summary,
  words: words.says,
  inputs: inputs.map((i) => [i.label, i.value]),
};
process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
