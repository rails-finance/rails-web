// A Fluid position's copy (ui-jobs 1244): the page's overview and what is under
// it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is fluid-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, section, told } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/fluid-position-page");
const family = await copies("fluid-export.dom.tsx", "fluid");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const read = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  return copy(as, { ...read, ...cut?.(read) });
}

for (const name of [
  "sample",
  "first-borrow",
  "supply-only",
  "repaid",
  "reopened",
  "shares",
  "past",
  "no-price",
  "unpriced",
])
  test(`${name}: the newest events carry their sentences, under the overview`, opts, async () => {
    const md = await copyOf(name);
    const rows = md.match(/^\| \d+ \| /gm).length;
    assert.equal(told(md).length, Math.min(20, rows));
  });

test(
  "an open position keeps the oracle's price and the vault's totals, and repeats no overview figure",
  opts,
  async () => {
    const beside = section(await copyOf("sample"), "Balances and vault");
    assert.match(beside, /1 WBTC = 84,725\.339701 USDC/);
    assert.doesNotMatch(beside, /\*\*(Collateral:|Debt|The vault's limits|Vault rates)/);
  },
);

test("a vault total that was not read says so, and never 0", opts, async () => {
  const vault = async (as, supply, borrow) => {
    const cut = ({ chain }) => ({ chain: { ...chain, vaultTotalSupply: supply, vaultTotalBorrow: borrow } });
    return section(await copyOf("sample", cut, as), "Balances and vault").match(/\*\*Vault:\*\* .*/)[0];
  };
  const lead = "**Vault:** 1 position opened in it, open or closed; ";
  assert.equal(await vault("totals", 12.5, 0), `${lead}12.5 WBTC supplied and 0 USDC borrowed across them`);
  assert.equal(
    await vault("one-total", 12.5, null),
    `${lead}12.5 WBTC supplied across them; the USDC borrowed was not read`,
  );
  assert.equal(
    await vault("no-totals", null, null),
    `${lead}the WBTC supplied was not read; the USDC borrowed was not read`,
  );
});

test("a liquidation's row names both sides, under each token", opts, async () => {
  assert.match(await copyOf("reopened"), /\| −34\.268612 seized \| −82,306\.988589 cleared \|/);
});

test("a liquidation whose balance after was not read states no amount taken", opts, async () => {
  const cut = ({ events }) => ({
    events: events.map((e) => {
      const { liqSupplyAfter, ...data } = e.context.data;
      return liqSupplyAfter == null ? e : { ...e, context: { ...e.context, data } };
    }),
  });
  const md = await copyOf("reopened", cut, "half-read");
  assert.match(md, /\| not read \| −82,306\.988589 cleared \|/);
  assert.doesNotMatch(md, / seized \|/);
});

test("a position closed for good has no second peak, and a page with no More names none", opts, async () => {
  const md = await copyOf("shares");
  assert.doesNotMatch(md, /^## (Largest balances|Balances|More)|under More/m);
});

test("a live read that failed says where the balances come from", opts, async () => {
  const md = await copyOf("sample", () => ({ chain: null }), "no-read");
  assert.match(section(md, "Balances"), /The vault's live read didn't land\. The balances are /);
  assert.doesNotMatch(md, /Oracle price/);
});

test("an event whose token's decimals are out says the page's words for it, and no amount", opts, async () => {
  const md = await copyOf(
    "first-borrow",
    ({ events }) => ({
      events: events.map((e, i) =>
        i === events.length - 1 ? { ...e, decimalsUnread: [{ address: "USDT", label: "USDT" }] } : e,
      ),
    }),
    "decimals",
  );
  const last = told(md).at(-1);
  assert.match(last, /^- Not loaded: the chain didn’t answer for the decimals of USDT, /m);
  assert.doesNotMatch(last, /Borrowed \d/);
});

test("a page holding the newest part numbers its events in the whole history", opts, async () => {
  const md = await copyOf(
    "reopened",
    ({ events }) => ({
      events: events.slice(-30),
      cutoffBlock: events.at(-30).blockNumber,
      opening: {
        ...{ totalEvents: 900, firstTimestamp: events[0].timestamp, lastTimestamp: events.at(-31).timestamp },
        ...{
          firstBlock: 1,
          lastBlock: 2,
          byAction: [],
          byDay: [],
          byAsset: null,
          actors: null,
          flows: null,
          omitted: [],
        },
        cutoffBlock: events.at(-30).blockNumber,
      },
    }),
    "cut",
  );
  assert.match(
    md,
    /The newest 20 events carry their sentences from the page; the table lists \d+ of 9\d\d\. The rest /,
  );
  assert.match(md, /the CSV holds every event/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
