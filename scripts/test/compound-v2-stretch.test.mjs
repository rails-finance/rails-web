// A Compound V2 event's figures from a stretch of the life
// (lib/compound-v2/flow-stretch.ts) against the same figures from the whole of
// it: every event of rails-server's lives, in every stretch that holds it. The
// answer is made here from the whole replay, as the server's is. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const lives = JSON.parse(readFileSync(new URL("../verify/fixtures/compound-v2-values.json", import.meta.url)));
const { buildCompoundV2Timeline } = await import("../../lib/sources/api/compound-v2-timeline.ts");
const { compoundV2FlowRows } = await import("../../lib/compound-v2/flows.ts");
const { compoundV2UsdAtBlock, compoundV2EthFactor } = await import("../../lib/compound-v2/at-block-prices.ts");
const s = await import("../../lib/compound-v2/flow-stretch.ts");
const f = await import("../../lib/shared/ctoken-flows.ts");
const { addCents, buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
const { shownUsd } = await import("../../lib/shared/shown-usd.ts");
const { eventAssetSum, eventCum } = await import("../../lib/shared/flow-focus.ts");

const now = 1_790_000_000;
const vocab = { brand: "Compound", receipt: "cToken" };

/** The rows once the page has asked for each price and got none more. */
const unread = (rows) =>
  s.compoundV2PricedRows(rows, new Set(rows.map((r) => `${r.block}:${r.market}`)), {
    prices: new Map(),
    none: new Set(),
  });

function life({ rows: raw }) {
  const wallet = "0x00000000000000000000000000000000000000aa";
  const events = buildCompoundV2Timeline(raw, wallet, raw.length).events;
  const prices = new Map();
  for (const r of raw) {
    if (r.price_raw == null) continue;
    const block = Number(r.block_number);
    const read = new Map([[r.market, BigInt(r.price_raw)]]);
    if (r.usdc_price_raw != null) read.set("usdc", BigInt(r.usdc_price_raw));
    for (const [m, usd] of compoundV2UsdAtBlock(block, [r.market], read)) prices.set(`${block}:${m}`, usd);
  }
  // A quiet market's daily price, newer than its last event's.
  // Each day's closing block, which gives a price's block its day.
  const closes = {};
  for (const e of events) {
    const day = Math.floor(e.timestamp / 86_400);
    closes[day - 1] ??= e.blockNumber - 1;
    closes[day] = Math.max(closes[day] ?? 0, e.blockNumber);
  }
  const o = {
    vocab,
    now,
    live: null,
    dailyPrices: { eth: [[19109, 3100]], usdc: [[19109, 1.01]] },
    dailyBlocks: { days: closes },
  };
  // The page asked for each price; the server values an event with none at the
  // nearest one on its market.
  const plain = compoundV2FlowRows(events, prices);
  const rows = unread(plain);
  return { events, prices, o, rows, replay: f.ctokenFlowReplay(rows, o), served: f.ctokenFlowReplay(plain, o) };
}

const parts = (prices, block, market) => {
  const x = compoundV2EthFactor(prices, block, market);
  return x ? [x.eth, x.usdcEth] : null;
};

/** The account before the event numbered `from`, as `/timeline/state` puts it. */
function stateOf({ served, replay: read, prices }, from, to) {
  const replay = served ?? read;
  const markets = new Map();
  const lines = new Map();
  const at = (r) => (r.ownPrice ? r.ev.block : (r.priceBlock ?? 0));
  for (const r of replay.replayed.slice(0, from)) {
    const m = r.ev.market;
    const was = markets.get(m);
    markets.set(m, [
      m,
      r.supply,
      r.supplyIndex,
      r.debt,
      r.debtIndex,
      r.price,
      at(r),
      r.ev.supplyAfter != null ? r.ev.ts : (was?.[7] ?? null),
      r.ev.debtAfter != null ? r.ev.ts : (was?.[8] ?? null),
      parts(prices, at(r), m),
      r.ownPrice ? [r.price, r.ev.block, r.ev.ts, parts(prices, r.ev.block, m)] : (was?.[10] ?? null),
    ]);
    for (const l of r.legs) {
      const k = `${l.bucket}|${m}`;
      const c = lines.get(k) ?? [l.bucket.slice(3), m, 0, 0, 0, 0];
      lines.set(k, c);
      c[2] += l.amount;
      c[4] += 1;
      if (r.price > 0) c[3] = addCents(c[3], shownUsd(l.amount, r.price));
      else c[5] += 1;
    }
  }
  const next = {};
  for (const r of replay.replayed.slice(0, to + 1)) next[r.ev.market] ??= { supply: null, debt: null };
  for (const r of replay.replayed.slice(to + 1)) {
    const n = next[r.ev.market];
    if (n && r.ev.supplyAfter != null && r.supplyIndex != null) n.supply ??= [r.ev.ts, r.supplyIndex];
    if (n && r.ev.debtAfter != null) n.debt ??= [r.ev.ts, r.debtIndex];
  }
  return {
    before: from,
    markets: [...markets.values()],
    lines: [...lines.values()],
    next,
    prices: replay.replayed
      .slice(from, to + 1)
      .map((r) => [r.ev.id, r.price, at(r), parts(prices, at(r), r.ev.market)]),
  };
}

/** A figure to nine digits: a running total started part-way adds in another
 *  order. */
const near = (v) =>
  typeof v === "number"
    ? Number(v.toPrecision(9))
    : v instanceof Set
      ? [...v].sort()
      : Array.isArray(v)
        ? v.map(near)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, near(x)]))
          : v;

/** A state less the name an asset's one market has where there are several. */
const unnamed = ({ balances: { collateral, debt }, ...state }) => {
  const plain = ({ market: _, ...b }) => b;
  return { ...state, balances: { collateral: collateral.map(plain), debt: debt.map(plain) } };
};

/** What a card and its sheet state of an event. */
function figures(timeline, replay, o, id) {
  const model = buildFlowModel(timeline);
  const focus = f.ctokenFocusEvents(replay);
  const state = f.ctokenEventStates(replay).get(id);
  const cum = eventCum(model, focus, id);
  const sums = ["collateral", "debt"].map((side) => {
    const sum = eventAssetSum(model, focus, side, cum, id, state.balances[side]);
    if (!sum) return null;
    const { lines, interest, interestUsd, usd } = sum;
    return {
      lines,
      interest,
      interestUsd,
      usd: Object.fromEntries(Object.entries(usd).filter(([, by]) => Object.keys(by).length)),
    };
  });
  const keep = (by) => Object.fromEntries(Object.entries(by).filter(([, v]) => v !== 0));
  // The market's name is for the sums: a stretch before the second market has none.
  for (const b of [...state.balances.collateral, ...state.balances.debt]) assert.ok(!b.market || !b.markets);
  return near({ state: unnamed(state), after: keep(cum.after), before: keep(cum.before), sums });
}

/** Every event's figures from every stretch that holds it, against the whole
 *  life's; `seen` is given each one's sums and whether no event
 *  of the stretch had moved WBTC by then. */
function compareStretches(lives, seen = () => {}) {
  let compared = 0;
  let beyond = 0;
  for (const one of lives) {
    const all = life(one);
    const { replay, events, o } = all;
    const txs = replay.replayed.map((r) => r.ev.tx);
    const whole = f.ctokenFlowTimeline(all.rows, o);
    const want = replay.replayed.map((r) => figures(whole, replay, o, r.ev.id));
    const byId = new Map(events.map((e) => [e.id, e]));
    const inOrder = replay.replayed.map((r) => byId.get(r.ev.id));
    const rowOf = new Map(replay.replayed.map((r) => [r.ev.id, r.ev]));
    for (let from = 0; from < txs.length; from++)
      for (let to = from; to < txs.length; to++) {
        if ((from > 0 && txs[from] === txs[from - 1]) || txs[to] === txs[to + 1]) continue;
        const state = stateOf(all, from, to);
        const rows = unread(s.compoundV2StretchRows(inOrder.slice(from, to + 1), state));
        const opening = s.compoundV2Opening(state, replay.borrower);
        const so = { ...o, opening };
        const part = f.ctokenFlowReplay(rows, so);
        const timeline = f.ctokenStretchTimeline(part, so);
        const later = new Set(replay.replayed.slice(to + 1).map((r) => `${r.ev.symbol}|${r.ev.block}`));
        for (let i = from; i <= to; i++) {
          // A market the event left alone can be nearest a price read after the
          // stretch, which only the whole life holds.
          const { collateral, debt } = want[i].state.balances;
          const reads = [...collateral, ...debt].flatMap((b) =>
            (b.markets ?? [b]).map((m) => `${b.symbol}|${m.block}`),
          );
          if (reads.some((x) => later.has(x))) {
            beyond++;
            continue;
          }
          const got = figures(timeline, part, so, inOrder[i].id);
          assert.deepEqual(got, want[i], `${one.name}: ${i} of ${from}-${to}`);
          seen(got.sums, from > 0 && !inOrder.slice(from, i + 1).some((e) => rowOf.get(e.id).symbol === "WBTC"));
          compared++;
        }
        // The sheet reads the transaction before the stretch from the opening.
        if (from > 0) {
          const was = f.ctokenEventStates(part).get(f.CTOKEN_OPENING_ID);
          const then = f.ctokenEventStates(replay).get(inOrder[from - 1].id);
          assert.deepEqual(near(was.held), near(then.held), `${one.name}: before ${from}`);
        }
      }
  }
  return { compared, beyond };
}

test("an event's figures are the same from a stretch as from the whole life", () => {
  const { compared, beyond } = compareStretches(lives);
  assert.ok(compared > 400 && beyond < compared / 4, `${compared} compared, ${beyond} not`);
});

test("the days round a stretch price its events as the life's days do", () => {
  let compared = 0;
  for (const one of lives) {
    const all = life(one);
    const { replay, events } = all;
    const markets = [...new Set(replay.replayed.map((r) => r.ev.market))];
    const first = Math.floor(events[0].timestamp / 86_400);
    const last = Math.floor(events.at(-1).timestamp / 86_400) + 30;
    // A price each day, and one market whose prices stopped on the first.
    const daily = Object.fromEntries(
      markets.map((m, k) => {
        const days = k === 0 ? 1 : last - first;
        return [m, Array.from({ length: days }, (_, d) => [first + d, 100 * (k + 1) + d / 7])];
      }),
    );
    const cut = ({ from, to }) =>
      Object.fromEntries(markets.map((m) => [m, daily[m].filter(([d]) => d >= from && d <= to)]));
    const byId = new Map(events.map((e) => [e.id, e]));
    const inOrder = replay.replayed.map((r) => byId.get(r.ev.id));
    const txs = inOrder.map((e) => e.txHash);
    for (let from = 0; from < txs.length; from++)
      for (let to = from; to < txs.length; to++) {
        if ((from > 0 && txs[from] === txs[from - 1]) || txs[to] === txs[to + 1]) continue;
        const state = stateOf(all, from, to);
        const round = inOrder.slice(from, to + 1);
        const rows = unread(s.compoundV2StretchRows(round, state));
        const opening = s.compoundV2Opening(state, replay.borrower);
        const [whole, near] = [daily, cut(s.compoundV2PriceDays(round))].map((dailyPrices) => {
          const o = { ...all.o, dailyPrices, opening };
          const part = f.ctokenFlowReplay(rows, o);
          const timeline = f.ctokenStretchTimeline(part, o);
          return round.map((e) => figures(timeline, part, o, e.id));
        });
        assert.deepEqual(near, whole, `${one.name}: ${from}-${to}`);
        compared += round.length;
      }
  }
  assert.ok(compared > 500, `${compared} compared`);
});

test("two WBTC markets: a stretch divides each figure as the whole life does", () => {
  // Two of a life's markets made the two that hold WBTC, in its 8 decimals.
  const decimals = { usdc: 6, usdt: 6, wbtc: 8, eth: 18, dai: 18 };
  const scaled = (raw, places) =>
    raw == null ? raw : String(places < 0 ? BigInt(raw) / 10n ** BigInt(-places) : BigInt(raw) * 10n ** BigInt(places));
  const as = (one, was) => ({
    ...one,
    rows: one.rows.map((r) => {
      if (!was[r.market]) return r;
      const places = 8 - decimals[r.market];
      const amounts = ["amount", "supply_before", "supply_after", "debt_before", "debt_after", "exchange_rate"];
      return {
        ...r,
        market: was[r.market],
        ...Object.fromEntries(amounts.map((k) => [k, scaled(r[k], places)])),
        price_raw: scaled(r.price_raw, -places),
      };
    }),
  });
  const two = [
    as(lives[1], { usdc: "wbtc", usdt: "wbtc2" }),
    as(lives[1], { eth: "wbtc", usdc: "wbtc2" }),
    as(lives[3], { dai: "wbtc", usdc: "wbtc2" }),
    as(lives[3], { usdc: "wbtc", eth: "wbtc2" }),
    as(lives[0], { usdc: "wbtc", wbtc: "wbtc2" }),
  ];
  let divided = 0;
  let opened = 0;
  const { compared } = compareStretches(two, (sums, onlyOpening) => {
    for (const sum of sums)
      for (const p of sum?.interest ?? []) {
        assert.equal(p.none, undefined);
        if (p.symbol !== "WBTC" || !p.markets) continue;
        divided++;
        if (onlyOpening) opened++;
        const parts = p.markets.reduce((a, m) => a + m.amount, 0);
        assert.ok(Math.abs(parts - p.amount) <= 1e-6 * Math.max(1, Math.abs(p.amount)), `${parts} of ${p.amount}`);
      }
  });
  assert.ok(compared > 200 && divided > 0 && opened > 0, `${compared} compared, ${divided} divided, ${opened} opened`);
});

test("a stretch of other events than the page's is refused", () => {
  const all = life(lives[0]);
  const state = stateOf(all, 1, 3);
  const byId = new Map(all.events.map((e) => [e.id, e]));
  const list = all.replay.replayed.map((r) => byId.get(r.ev.id));
  assert.equal(s.compoundV2StretchRows(list.slice(1, 3), state), null);
  assert.equal(s.compoundV2StretchRows(list.slice(2, 5), state), null);
  assert.equal(s.compoundV2StretchRows(list.slice(1, 4), state).length, 3);
});

test("a read takes the events that follow on by number, and whole transactions", () => {
  const held = new Map(
    [1, 2, 3, 4, 5, 7, 8].map((n) => [n, { id: `e${n}`, txHash: n === 2 || n === 3 ? "a" : `t${n}` }]),
  );
  const ids = (n, round) =>
    s
      .eventsRound(held, n, round)
      .map((e) => e.id)
      .join(" ");
  assert.equal(ids(4), "e1 e2 e3 e4 e5");
  assert.equal(ids(4, 1), "e2 e3 e4 e5");
  assert.equal(ids(8), "e7 e8");
  assert.equal(ids(3, 0), "e2 e3");
});

test("a market the event left alone has no dollars from a price over 7 days old, whichever way it is read", async () => {
  const { amountsUsd } = await import("../../lib/shared/sheet-usd-rows.ts");
  // The last event, 60 days after the ones that priced the other markets.
  const raw = structuredClone(lives[0].rows);
  raw.at(-1).block_timestamp = String(Number(raw.at(-1).block_timestamp) + 60 * 86_400);
  const { events, replay, rows, prices, o } = life({ rows: raw });
  const { id } = replay.replayed.at(-1).ev;
  const day = Math.floor(Number(raw.at(-1).block_timestamp) / 86_400);
  const notes = (dailyPrices) => {
    const at = { ...o, dailyPrices };
    const state = stateOf({ replay, prices }, rows.length - 2, rows.length - 1);
    const so = { ...at, opening: s.compoundV2Opening(state, true) };
    const stretch = f.ctokenFlowReplay(s.compoundV2StretchRows(events.slice(-2), state), so);
    return [f.ctokenEventStates(f.ctokenFlowReplay(rows, at)).get(id), f.ctokenEventStates(stretch).get(id)].map(
      (got) =>
        ["collateral", "debt"].map((side) => {
          const { text, info } = amountsUsd("Total", got.balances[side], { amountNote: "as stated", via: "" });
          assert.equal(got.held[side] == null, text === "—");
          assert.ok(got.balances[side].every((b) => b.amount > 0));
          return text === "—" ? info.summary : null;
        }),
    );
  };
  // No daily price in hand, or one 8 days old: the nearest stands too far off.
  const far = (symbol, when) =>
    `Total. No dollar figure: the nearest ${symbol} price is from ${when}, more than 7 days from this event.`;
  const refused = [far("WBTC", "16 Nov 2023"), far("DAI", "23 Nov 2023")];
  assert.deepEqual(notes(undefined), [refused, refused]);
  const old = [far("WBTC", f.dayWords(day - 8)), far("DAI", f.dayWords(day - 8))];
  assert.deepEqual(notes({ wbtc: [[day - 8, 40_000]], dai: [[day - 8, 1]] }), [old, old]);
  // A close within 7 days of the event: every balance has its dollars.
  const read = { wbtc: [[day - 7, 40_000]], dai: [[day - 1, 1]] };
  assert.deepEqual(notes(read), [
    [null, null],
    [null, null],
  ]);
});

test("a balance the event left alone says its interest, on the page's live read or none", async () => {
  const { amountsUsd, grownNote } = await import("../../lib/shared/sheet-usd-rows.ts");
  const { events, replay, o } = life(lives[0]);
  // The first event after the DAI debt was opened that is not on DAI.
  const at = replay.replayed.findIndex((r, i) => i > 1 && r.ev.market !== "dai" && r.debt === 0);
  const { id, ts } = replay.replayed[at].ev;
  const cut = replay.replayed.slice(0, at + 1).map((r) => r.ev.id);
  const rows = life({ ...lives[0], rows: lives[0].rows.slice(0, cut.length) });
  const debtAt = (live) => {
    const opts = { ...o, now: ts + 86_400, live };
    const again = f.ctokenFlowReplay(rows.rows, opts);
    return f
      .ctokenEventStates(again)
      .get(id)
      .balances.debt.find((b) => b.symbol === "DAI");
  };
  const stated = rows.replay.replayed.findLast((r) => r.ev.market === "dai").debt;
  const none = debtAt(null);
  assert.equal(none.amount, stated);
  assert.equal(none.grown, undefined);
  const live = { supply: 0, debt: stated * 1.1, exchangeRate: null, price: 1, block: 1, supplyApr: 0, borrowApr: 0 };
  const grown = debtAt({ dai: live });
  assert.ok(grown.amount > stated && grown.amount < stated * 1.1);
  assert.equal(grown.grown, true);
  const note = (b) =>
    JSON.stringify(amountsUsd("Debt", [b], { amountNote: "as stated", grownNote: grownNote("debt"), via: "" }).info);
  assert.match(note(grown), /at its last event, with interest to this event's block/);
  assert.match(note(none), /as stated/);
  assert.ok(events.length > at);
});

test("an event with no price of its own says why, and names the price it takes and its day", () => {
  // The last event's price taken away, as the oracle's gap of 2022 did.
  const raw = structuredClone(lives[0].rows);
  const last = raw.at(-1);
  const symbolRow = life(lives[0]).rows.at(-1);
  last.price_raw = null;
  const one = life({ rows: raw });
  const { events, replay, rows, o, prices } = one;
  const { id, tx, market, symbol, block } = rows.at(-1);
  const nearest = replay.replayed.at(-1);
  assert.equal(nearest.ownPrice, false);
  const day = Math.floor(rows.find((r) => r.block === nearest.priceBlock).ts / 86_400);
  const state = stateOf({ replay, prices }, rows.length - 2, rows.length - 1);
  const pairs = s.compoundV2UnpricedPairs(s.compoundV2StretchRows(events.slice(-2), state), tx);
  assert.deepEqual(pairs, [`${block}:${market}`]);
  const stated = (got) => {
    const made = s.compoundV2PricedRows(s.compoundV2StretchRows(events.slice(-2), state), new Set(pairs), got);
    // The store's closing blocks name the nearest price's day.
    const at = {
      ...o,
      dailyPrices: undefined,
      dailyBlocks: { [market]: { [day - 1]: nearest.priceBlock - 1, [day]: nearest.priceBlock + 1 } },
      opening: s.compoundV2Opening(state, true),
    };
    const rp = f.ctokenFlowReplay(made, at);
    const balances = f.ctokenEventStates(rp).get(id).balances;
    const balance = [...balances.collateral, ...balances.debt].find((b) => b.symbol === symbol);
    const leg = f.ctokenFocusEvents(rp).at(-1).legs[0];
    return { row: made.at(-1), balance: balance?.priceNote, leg: leg.priceNote };
  };
  const none = stated({ prices: new Map(), none: new Set(pairs) });
  const named = new RegExp(
    `price at block ${nearest.priceBlock.toLocaleString("en-US")} on ${f.dayWords(day)}, the nearest`,
  );
  for (const note of [none.balance, none.leg].filter(Boolean)) {
    assert.ok(note.startsWith(`Compound's oracle gave no ${symbol} price at this block: `), note);
    assert.match(note, named);
  }
  assert.ok(none.leg);
  const unread = stated({ prices: new Map(), none: new Set() });
  assert.ok(unread.leg.startsWith(`The ${symbol} price at this block was not read: `), unread.leg);
  assert.match(unread.leg, named);
  // A price the read brought is the event's own.
  const read = stated({ prices: new Map([[pairs[0], symbolRow.price]]), none: new Set() });
  assert.equal(read.row.price, symbolRow.price);
  assert.equal(read.row.nearest, undefined);
  assert.match(read.leg, new RegExp(` at block ${block.toLocaleString("en-US")}$`));
});

test("a past event whose price was not read is never valued at today's", async () => {
  const { amountsUsd } = await import("../../lib/shared/sheet-usd-rows.ts");
  const { events, prices, rows } = life(lives[0]);
  const pairs = new Set(rows.map((r) => `${r.block}:${r.market}`));
  const today = Object.fromEntries(rows.map((r) => [r.market, 777]));
  // The prices in hand, and the account with every other one not read.
  const read = (held, daily) => {
    const got = { prices: new Map([...prices].filter(([k]) => held.has(k.split("#")[0]))), none: new Set() };
    const made = s.compoundV2PricedRows(compoundV2FlowRows(events, got.prices), pairs, got);
    const o = { vocab, now, live: null, todayPrices: today, ...(daily ? { dailyPrices: daily } : {}) };
    return { made, o, replay: f.ctokenFlowReplay(made, o) };
  };
  const { made, o, replay } = read(new Set());
  assert.ok(replay.replayed.every((r) => r.price === 0));
  for (const e of f.ctokenFocusEvents(replay))
    for (const l of e.legs) {
      assert.equal(l.price ?? null, null);
      assert.ok(l.amount !== 0, "its tokens stand");
      assert.match(l.priceNote, /was not read, nor one within 7 days of it$/);
    }
  assert.deepEqual(f.ctokenPricing(replay).nearest, 0);
  const states = f.ctokenEventStates(replay);
  let seen = 0;
  for (const e of events) {
    const { balances, held } = states.get(e.id);
    for (const side of ["collateral", "debt"]) {
      if (balances[side].length === 0) continue;
      seen++;
      assert.equal(held[side], null);
      assert.ok(balances[side].every((b) => b.price === null && b.noPrice === "unread"));
      const cell = amountsUsd("Total", balances[side], { amountNote: "as stated", via: "" });
      assert.equal(cell.text, "—");
      assert.match(cell.info.summary, /near this event w(as|ere) not read\.$/);
    }
  }
  assert.ok(seen > 0);
  const timeline = f.ctokenFlowTimeline(made, o);
  const nowDay = Math.floor(now / 86_400);
  for (const list of Object.values(timeline.dailyPrices))
    for (const [day, usd] of list) assert.ok(day >= nowDay || Number.isNaN(usd), `${day}: ${usd}`);
  const model = buildFlowModel(timeline);
  assert.ok(model.valued.length > 0);
  for (const v of model.valued) assert.deepEqual([v.collateral, v.debt], [0, 0]);

  // One price in hand stands for the events within 7 days of it alone.
  const one = rows.find((r) => r.price != null);
  const held = read(new Set([`${one.block}:${one.market}`])).replay.replayed;
  for (const r of held) {
    if (r.ownPrice) continue;
    const close =
      r.ev.market === one.market && Math.abs(Math.floor(r.ev.ts / 86_400) - Math.floor(one.ts / 86_400)) <= 7;
    assert.equal(r.price, close ? one.price : 0);
  }
  // The day's stored close still values the balances.
  const at = made.at(-1);
  const day = Math.floor(at.ts / 86_400);
  const stored = Object.fromEntries(rows.map((r) => [r.market, [[day, 5]]]));
  const closed = read(new Set(), stored);
  const all = Object.values(f.ctokenEventStates(closed.replay).get(at.id).balances).flat();
  assert.ok(all.length > 0 && all.every((b) => b.price === 5));
});

test("an event the oracle gave no price is left out of the totals, which say so", async () => {
  const { amountsUsd } = await import("../../lib/shared/sheet-usd-rows.ts");
  const { events, prices, rows } = life(lives[0]);
  const today = Object.fromEntries(rows.map((r) => [r.market, 777]));
  const o = { vocab, now, live: null, todayPrices: today };
  const pairs = new Set(rows.map((r) => `${r.block}:${r.market}`));
  // Every event's price is a year from the first one's, which has none.
  const seen = new Set();
  const flows = compoundV2FlowRows(events, prices);
  const first = flows.find((r) => r.price != null);
  const gone = flows.filter((r) => r.market === first.market && Math.abs(r.ts - first.ts) <= 8 * 86_400);
  const goneKeys = new Set(gone.map((r) => `${r.block}:${r.market}`));
  const got = {
    prices: new Map([...prices].filter(([k]) => !goneKeys.has(k.split("#")[0]))),
    none: goneKeys,
  };
  const made = s.compoundV2PricedRows(compoundV2FlowRows(events, got.prices), pairs, got);
  const replay = f.ctokenFlowReplay(made, o);
  const without = replay.replayed.filter((r) => goneKeys.has(`${r.ev.block}:${r.ev.market}`) && !(r.price > 0));
  assert.ok(without.length > 0);
  const id = replay.replayed.find((r) => r === without[0]).ev.id;
  const b = Object.values(f.ctokenEventStates(replay).get(id).balances)
    .flat()
    .find((x) => x.noPrice);
  assert.equal(b.noPrice, "none");
  const cell = amountsUsd("Total", [b], { amountNote: "as stated", via: "" });
  assert.equal(cell.text, "—");
  assert.match(cell.info.summary, /the oracle gave no .* near this event\.$/);

  // Each line sums the events with a price, and has a figure where one has.
  const model = buildFlowModel(f.ctokenFlowTimeline(made, o));
  const last = model.rows.at(-1);
  for (const { key } of model.buckets) {
    const legs = replay.replayed.flatMap((r) =>
      r.legs.filter((l) => l.bucket === key).map((l) => ({ priced: r.price > 0, usd: l.amount * r.price })),
    );
    if (legs.length === 0) continue;
    const priced = legs.filter((l) => l.priced);
    assert.equal(!!last.left?.includes(key), priced.length < legs.length, key);
    assert.equal(!!last.unpriced[key]?.length, priced.length === 0, key);
    const sum = priced.reduce((a, l) => a + l.usd, 0);
    assert.ok(
      Math.abs(last.cum[key] - sum) <= 0.011 * legs.length + Math.abs(sum) * 1e-4,
      `${key}: ${last.cum[key]} ${sum}`,
    );
    if (priced.length > 0) seen.add(priced.length < legs.length);
  }
  assert.ok(seen.has(true), "a line sums some of its events and leaves others out");
  // The life's figures do the same.
  const { lifeTotals } = await import("../../lib/shared/ctoken-life.ts");
  const legs = [{ bucket: "a", amount: 2 }];
  const keys = { paid: "a", earned: "b", seized: "c" };
  assert.deepEqual(
    lifeTotals(
      [
        { ts: 10, price: 3, legs },
        { ts: 20, price: 0, legs, leftOut: "WBTC" },
      ],
      keys,
    ),
    {
      paid: 6,
      earned: 0,
      seized: 0,
      spans: {
        paid: { events: 1, first: 10, last: 10 },
        earned: { events: 0, first: undefined, last: undefined },
        seized: { events: 0, first: undefined, last: undefined },
      },
      leftOut: { paid: [{ symbol: "WBTC", events: 1 }] },
    },
  );
  assert.equal(lifeTotals([{ price: 0, legs, leftOut: "WBTC" }], keys).paid, "unpriced");
  assert.equal(
    lifeTotals(
      [
        { price: 3, legs },
        { price: 0, legs },
      ],
      keys,
    ).paid,
    "unpriced",
  );
});

test("a row the page never asked for keeps to a price within 7 days, and none is today's", () => {
  const { events, prices, rows } = life(lives[0]);
  const today = Object.fromEntries(rows.map((r) => [r.market, 777]));
  const o = { vocab, now, live: null, todayPrices: today };
  // Past the 400 pairs, a row is handed on with no word on its price.
  const none = f.ctokenFlowReplay(compoundV2FlowRows(events, new Map()), o);
  assert.ok(none.replayed.every((r) => r.price === 0));
  const one = rows.find((r) => r.price != null);
  const held = new Map([...prices].filter(([k]) => k.split("#")[0] === `${one.block}:${one.market}`));
  const { replayed } = f.ctokenFlowReplay(compoundV2FlowRows(events, held), o);
  const days = (r) => Math.abs(Math.floor(r.ev.ts / 86_400) - Math.floor(one.ts / 86_400));
  const far = replayed.filter((r) => r.ev.market === one.market && days(r) > 7);
  for (const r of replayed)
    if (!r.ownPrice) assert.equal(r.price, r.ev.market === one.market && days(r) <= 7 ? one.price : 0);
  // The note names the day of the price that stands too far off.
  assert.ok(far.length > 0);
  const legs = f.ctokenFocusEvents({ ...none, replayed: far }).flatMap((e) => e.legs);
  for (const l of legs)
    assert.match(l.priceNote, /the nearest one read for the \w+ market is from \d+ \w+ \d{4}, more/);
});

test("the archive is asked only for the prices the server has not stored", async () => {
  const { fetchCompoundV2EventPrices } = await import("../../lib/api/fetch-compound-v2-event-prices.ts");
  const was = globalThis.fetch;
  const asked = [];
  let stored = {
    prices: { "15450323:eth": { raw: null, unit: "usd" }, "15450323:dai": { raw: "1000000000000000000", unit: "usd" } },
    usdc: {},
    missing: ["15450324:eth"],
  };
  globalThis.fetch = async (url, init) => {
    asked.push(String(url).split("?")[0]);
    if (!init?.method) return stored ? Response.json(stored) : new Response("", { status: 500 });
    const { pairs } = JSON.parse(init.body);
    asked.push(pairs.join());
    return Response.json({ prices: { [pairs[0]]: 1500 }, none: [] });
  };
  try {
    const got = await fetchCompoundV2EventPrices(["15450323:eth", "15450323:dai", "15450324:eth"], new Set());
    assert.deepEqual([...got.none], ["15450323:eth"]);
    assert.deepEqual(Object.fromEntries(got.prices), { "15450323:dai": 1, "15450324:eth": 1500 });
    assert.deepEqual(asked, ["/api/compound-v2/prices-at", "/api/chain/compound-v2/prices-at", "15450324:eth"]);
    asked.length = 0;
    stored = { prices: { "15450323:eth": { raw: null, unit: "usd" } }, usdc: {}, missing: [] };
    await fetchCompoundV2EventPrices(["15450323:eth"], new Set(["15450323:eth"]));
    assert.deepEqual(asked, ["/api/compound-v2/prices-at"], "a stored answer of none asks the archive nothing");
    // A stored read that failed twice: the archive is asked for the viewed event alone.
    const life = Array.from({ length: 400 }, (_, i) => `${15450000 + i}:eth`);
    stored = null;
    asked.length = 0;
    const one = await fetchCompoundV2EventPrices(life, new Set([life[7]]));
    const twice = ["/api/compound-v2/prices-at", "/api/compound-v2/prices-at"];
    assert.deepEqual(asked, [...twice, "/api/chain/compound-v2/prices-at", life[7]]);
    assert.deepEqual([...one.prices.keys()], [life[7]]);
    asked.length = 0;
    const none = await fetchCompoundV2EventPrices(life, new Set());
    assert.deepEqual(asked, twice, "a position page asks it nothing");
    assert.equal(none.prices.size + none.none.size, 0);
  } finally {
    globalThis.fetch = was;
  }
});
