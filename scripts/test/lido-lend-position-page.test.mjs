/* The Lido Lend position page: what its strip marks under a filter, its
 * fixtures (lib/lido-lend/position-page-fixture.ts), a vault holder's transfer
 * to themselves (lib/lido-lend/self-transfer.ts), and what its notice and
 * overview say of each head read. */
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { LIDO_LEND_PAGE_FIXTURE_NAMES, lidoLendPageFixturePath, readLidoLendPageFixture } = await import(
  "../../lib/lido-lend/position-page-fixture.ts"
);
const { lidoLendPageParts } = await import("../../lib/lido-lend/rows.ts");
const { settleSelfTransfers } = await import("../../lib/lido-lend/self-transfer.ts");
const { lidoLendFlowEvents } = await import("../../lib/lido-lend/flows.ts");
const { morphoFlowMarks, morphoFlowReplay, morphoFlowTimeline, morphoUnpriced } = await import(
  "../../lib/morpho/flows.ts"
);
const { morphoMissedDays } = await import("../../lib/morpho/price-days.ts");
const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
const { WETH_WSTETH_MARKET: M } = await import("../../lib/lido-lend/deployment.ts");

const file = (name) => path.join(REPO, "scripts/fixtures/lido-lend-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const parts = (j) => lidoLendPageParts(j.positionId.split("-")[1], j.positions, j.timeline);
const flowRows = (timeline, owner) =>
  timeline.events.map((e) => ({
    id: e.id,
    ts: e.timestamp,
    block: e.blockNumber,
    tx: e.txHash,
    owner,
    row: e.context.data,
  }));

test("a fixture answers for its own position alone, off production", async () => {
  assert.equal(lidoLendPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(lidoLendPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of LIDO_LEND_PAGE_FIXTURE_NAMES) {
    assert.equal(lidoLendPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    const { positionId } = load(name);
    assert.ok(await readLidoLendPageFixture(file(name), positionId));
    assert.equal(await readLidoLendPageFixture(file(name), positionId.replace(/.$/, "9")), null);
  }
});

test("a fixture holds the oracle's price at every event's block and the one after", () => {
  for (const name of LIDO_LEND_PAGE_FIXTURE_NAMES) {
    if (name === "unpriced") continue;
    const { prices, timeline } = load(name);
    for (const r of timeline.rows)
      for (const b of [Number(r.block_number), Number(r.block_number) + 1]) assert.ok(prices[b], `${name} ${b}`);
  }
});

test("the timeline names the end the row cap left out, and an answer that names none holds the oldest", () => {
  const j = load("vault");
  const cutOf = (more) => parts({ ...j, timeline: { ...j.timeline, ...more } }).timeline.cut;
  assert.equal(cutOf({ truncated: false }), null);
  assert.equal(cutOf({ truncated: true, totalEvents: j.timeline.rows.length + 1 }), "newer");
  // A history of just the cap's length is whole.
  assert.equal(cutOf({ truncated: true }), null);
  assert.equal(cutOf({ truncated: true, cut: "older" }), "older");
  assert.equal(cutOf({ truncated: false, cut: null }), null);
});

test("both counts hold a transfer to oneself once, whether or not the api already does", () => {
  const j = load("vault");
  const owner = j.positionId.split("-")[1];
  const n = parts(j).timeline.events.length;
  // Two legs of one transfer, and no activation step rides an action here.
  const legs = j.timeline.rows.length;
  assert.equal(legs, n + 1);
  const read = (count, onTimeline, onPositions) => {
    const positions = j.positions.map((r) => ({ ...r, action_count: String(count) }));
    const raw = { ...j.timeline, totalActions: count, ...(onTimeline ? { selfTransfersOnce: true } : {}) };
    const { position, timeline } = lidoLendPageParts(owner, positions, raw, onPositions);
    return [position.eventCount, timeline.totalEvents];
  };
  assert.equal(j.positions.length, 1);
  assert.deepEqual(read(legs, false), [n, n]);
  assert.deepEqual(read(n, true, true), [n, n]);
  // Only a literal true says so.
  for (const odd of ["false", 1, {}]) {
    const positions = j.positions.map((r) => ({ ...r, action_count: String(legs) }));
    const got = lidoLendPageParts(owner, positions, { ...j.timeline, totalActions: legs, selfTransfersOnce: odd }, odd);
    assert.deepEqual([got.position.eventCount, got.timeline.totalEvents], [n, n]);
  }
  // The flag on the timeline alone stands for the positions answer too.
  assert.deepEqual(read(n, true), [n, n]);
  // A log count holds both legs whatever the flag says.
  const { totalActions: _none, ...byLog } = { ...j.timeline, totalEvents: legs, selfTransfersOnce: true };
  const old = lidoLendPageParts(
    owner,
    j.positions.map(({ action_count: _a, ...r }) => ({ ...r, event_count: String(legs) })),
    byLog,
  );
  assert.deepEqual([old.position.eventCount, old.timeline.totalEvents], [n, n]);
});

test("a transfer to oneself is one event with no move, in either order of its legs", () => {
  const j = load("vault");
  const isPair = (r) => Number(r.log_index) === 3 && /^0x(5e)+$/.test(r.tx);
  const at = j.timeline.rows.findIndex(isPair);
  assert.equal(j.timeline.rows.filter(isPair).length, 2);
  const turned = structuredClone(j);
  const [a, b] = turned.timeline.rows.slice(at, at + 2);
  turned.timeline.rows.splice(at, 2, b, a);
  const drawn = [j, turned].map((x) => {
    const { position, timeline } = parts(x);
    const rows = timeline.events.map((e) => e.context.data);
    const self = rows.filter((r) => r.src === "vault_transfer_self");
    assert.equal(self.length, 1);
    assert.equal(rows.length, j.timeline.rows.length - 1);
    // The count is the events drawn, so the history reads whole.
    assert.equal(timeline.totalEvents, rows.length);
    assert.equal(position.status, "open");
    const before = rows[rows.indexOf(self[0]) - 1];
    assert.equal(self[0].vsh_after, before.vsh_after);
    const flows = lidoLendFlowEvents(flowRows(timeline, x.positions[0].owner), M);
    assert.ok(flows.length > 0);
    assert.ok(!flows.some((e) => e.tx === self[0].tx || String(e.id).includes(self[0].tx)));
    return { ...self[0], log_index: 0 };
  });
  assert.deepEqual(
    drawn.map((r) => [r.vsh, r.vsh_after, r.detail]),
    [0, 1].map(() => ["0", "20000000000000000000", { value: "20000000000000000000" }]),
  );
});

test("a transfer to oneself that a part of a history begins with takes the next row's balance before its move", () => {
  const leg = (src, vsh, vsh_after, log_index = 1) => ({ side: "vault", src, vsh, vsh_after, tx: "0x1", log_index });
  const pair = [leg("vault_transfer_in", "5", "14"), leg("vault_transfer_out", "-5", "4")];
  const first = (rows, whole) => settleSelfTransfers(rows, whole).rows[0].vsh_after;
  assert.equal(first([...pair, leg("vault_deposit", "3", "12", 2)], false), "9");
  assert.equal(first(pair, false), "");
  assert.equal(first(pair, true), "0");
});

let said;
const SAID = () =>
  (said ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        path.join(REPO, "tsconfig.json"),
        path.join(REPO, "scripts/test/lido-lend-position-page.render.mjs"),
      ],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    ),
  ));
const text = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const ids = (html) => [...html.matchAll(/data-lido-lend-notice="([^"]+)"/g)].map((m) => m[1]);
/** The ids drawn in the caution box. */
const cautions = (html) => {
  const at = html.indexOf("data-lido-lend-caution");
  if (at < 0) return [];
  const end = html.indexOf("data-lido-lend-position-notice");
  return ids(html.slice(at, end < 0 ? undefined : end));
};

test("the notice states in the caution tone what another account can do now", () => {
  const n = SAID();
  assert.deepEqual(cautions(n.sample), ["next-to-settle"]);
  assert.match(
    text(n.sample),
    /a lender can cancel up to 4\.50 WETH of its debt now and take wstETH worth as much at the oracle price, unless the market is paused\./,
  );
  assert.deepEqual(cautions(n.past), ["past-lltv"]);
  assert.match(text(n.past), /so anyone can liquidate it now, unless the market is paused\./);
  assert.deepEqual(cautions(n.own), ["over-settlement-ltv"]);
  assert.match(
    text(n.own),
    /above the 70\.0% settlement LTV the borrower set: a lender can cancel up to 7\.00 WETH .*, unless the market is paused\./,
  );
  assert.deepEqual(cautions(n.banned), ["banned"]);
  // Next in the queue with nothing a settlement can reach, and an LTV under the line set.
  assert.equal(n.nextNothing, "");
  assert.equal(n.ownUnder, "");
});

test("the notice states plainly the collateral that backs no borrowing", () => {
  const n = SAID();
  const plain = (k) => ids(n[k]).filter((id) => !cautions(n[k]).includes(id));
  assert.deepEqual(plain("sample"), ["activating"]);
  assert.deepEqual(plain("dust"), ["dust"]);
  assert.deepEqual(plain("under"), ["under-threshold"]);
  assert.deepEqual(plain("strikes"), ["strikes"]);
  assert.deepEqual(plain("lenderVault"), ["lender-vault"]);
  assert.deepEqual(plain("matured").slice(0, 1), ["matured"]);
  assert.match(text(n.matured), /past its unlock time\. Rails counts it as active now/);
});

test("the notice says a failed read's risk is not stated, and nothing while the read is out", () => {
  const n = SAID();
  assert.deepEqual(ids(n.failed), ["unread", "activating"]);
  assert.deepEqual(cautions(n.failed), []);
  for (const k of ["reading", "closed", "vault", "quiet"]) assert.equal(n[k], "", k);
});

test("each figure the notice states carries its receipt", () => {
  const n = SAID();
  const receipts = (html) => (html.match(/data-prov-covered=/g) ?? []).length;
  assert.deepEqual([n.sample, n.own, n.dust, n.strikes, n.failed].map(receipts), [2, 2, 1, 1, 1]);
});

test("the heading names the market alone: the wallet above it names the position", () => {
  const market = M.label.replace("/", " / ").replace(/\s+/g, " ");
  for (const segments of SAID().heading) assert.deepEqual(segments, [market]);
});

test("the overview has the liquidation price, and the settlement LTV only where one is set", () => {
  const n = SAID();
  assert.match(text(n.overviewSet), /Liquidates at/);
  assert.match(text(n.overviewSet), /has set a settlement LTV of 80\.0%/);
  assert.doesNotMatch(text(n.overviewUnset), /settlement LTV/);
});

test("over some events the marks are those events' days, and over every event the whole history's", () => {
  const DAY = 86_400;
  const j = load("sample");
  const { timeline } = parts(j);
  const { oraclePrice } = j.head.market;
  const bare = lidoLendFlowEvents(flowRows(timeline, j.positions[0].owner), M);
  const rows = lidoLendFlowEvents(
    flowRows(timeline, j.positions[0].owner),
    M,
    new Map(bare.map((e) => [Math.floor(e.ts / DAY), oraclePrice])),
  );
  const opts = {
    loanSymbol: M.loan.symbol,
    collSymbol: M.collateral.symbol,
    loanAddress: M.loan.address,
    collAddress: M.collateral.address,
    lltv: M.lltv,
    now: timeline.events.at(-1).timestamp + 5 * DAY,
    live: null,
  };
  const replay = morphoFlowReplay(rows, opts);
  const ticks = (t) => {
    const m = buildFlowModel(t);
    return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
  };
  const whole = ticks(morphoFlowTimeline(rows, opts));
  // The strip asks by the timeline's event ids.
  const marks = (events) => morphoFlowMarks(replay, opts, new Set(events.map((e) => e.id)));
  assert.deepEqual(ticks(marks(timeline.events)), whole);
  const settled = timeline.events.filter((e) => e.context.data.src === "settle");
  assert.ok(settled.length > 0);
  const days = new Set(settled.map((e) => Math.floor(e.timestamp / DAY)));
  assert.deepEqual(
    ticks(marks(settled)).map((t) => t.day),
    [...days],
  );
  assert.equal(marks([]), null);
});

test("a flow with no price within 7 days has no figure, and one within them names the day", () => {
  const j = load("unpriced");
  const { oraclePrice } = j.head.market;
  const flows = flowRows(parts(j).timeline, j.positions[0].owner);
  const read = new Map(Object.values(j.prices).map((p) => [p.priceBlock, oraclePrice]));
  const unread = lidoLendFlowEvents(flows, M);
  const missedOf = (es) =>
    morphoMissedDays(
      es,
      es.map((e) => e.block),
      (b) => read.has(b),
    );
  const o = {
    loanSymbol: M.loan.symbol,
    collSymbol: M.collateral.symbol,
    lltv: M.lltv,
    now: j.head.market.timestamp,
    live: { price: oraclePrice },
    missed: missedOf(unread),
    nearOnly: true,
  };
  const events = lidoLendFlowEvents(flows, M, read);
  const rp = morphoFlowReplay(events, o);
  assert.deepEqual([rp.replayed[0].price, rp.replayed[0].ownPrice], [null, false]);
  assert.ok(rp.replayed.slice(2).every((r) => r.price > 0));
  const why = (es) =>
    morphoFlowTimeline(es, { ...o, missed: missedOf(es.map((e) => ({ ...e, price: null }))) }).days.flatMap((d) =>
      (d.unsure ?? []).map((u) => u.why),
    );
  assert.match(why(events)[0], /has no figure: the oracle was not read within 7 days of it/);
  const days = new Set(events.map((e) => Math.floor(e.ts / 86_400)));
  const cut = { ...o, missed: new Map([...days].map((d) => [d, "unasked"])) };
  const said = morphoFlowTimeline(events, cut).days.flatMap((d) => (d.unsure ?? []).map((u) => u.why));
  assert.match(said[0], /has no figure: the page did not ask for that day's price, and read none within 7 days of it/);
  assert.equal(morphoUnpriced(rp, cut.missed).notAsked, morphoUnpriced(rp).near + morphoUnpriced(rp).none);
  assert.equal(morphoUnpriced(rp, o.missed).notAsked, 0);
  // The first flow within reach of the next priced day.
  const DAY = 86_400;
  const near = events.map((e, i) => (i < 2 ? { ...e, ts: e.ts + 16 * DAY } : e));
  assert.ok(morphoFlowReplay(near, o).replayed[0].price > 0);
  assert.match(why(near)[0], /the nearest: the oracle was not read on that day/);
});

const { lidoLendHeld } = await import("../../lib/lido-lend/held.ts");
const eventsOf = (name) => parts(load(name)).timeline.events;

test("a market row states what the account held then, and none where it held nothing", () => {
  const at = (name, kind) => eventsOf(name).find((e) => e.context.data.src === kind).context.held;
  const frozen = at("sample", "frozen");
  assert.equal(frozen.borrow.coll_after, "95900000000000000000");
  assert.equal(frozen.borrow.coll, "0");
  assert.equal(frozen.borrow.debt_before, frozen.borrow.debt_after);
  assert.ok(at("closed", "frozen"), "held before the liquidation");
  assert.equal(at("closed", "paused"), undefined, "nothing after it");
  assert.equal(at("vault", "frozen").vault.vsh_after, "20000000000000000000");
});

test("a market row prices a lender's and a borrower's shares at the totals on its log", () => {
  const wei = (n) => `${n}000000000000000000`;
  const lent = { side: "lend", src: "supply", ssh_after: wei(10), supply_value_after: wei(10) };
  const owed = { side: "borrow", src: "borrow", coll_after: wei(5), bsh_after: wei(4), debt_after: wei(4) };
  const pause = { side: "market", src: "paused", tsa_after: wei(200), tss_after: wei(100) };
  const totals = { tba_after: wei(300), tbs_after: wei(100) };
  const near = (raw, n) => assert.ok(Math.abs(Number(raw) / 1e18 - n) < 1e-6, `${raw} is ${n}`);
  const both = { ...pause, ...totals };
  const held = lidoLendHeld([lent, owed, both]).get(both);
  near(held.lend.supply_value_after, 20);
  near(held.borrow.debt_after, 12);
  near(held.borrow.interest_prev, 8);
  // A row that carries no totals states no balance priced at them.
  const bare = { side: "market", src: "paused" };
  const unread = lidoLendHeld([lent, owed, bare]).get(bare);
  assert.deepEqual(
    [unread.lend.supply_value_after, unread.borrow.debt_after, unread.borrow.coll_after],
    [null, null, wei(5)],
  );
  // Nor does any state the vault's rate: its shares stand, their WETH does not.
  const vault = { side: "vault", src: "deposit", vsh_after: wei(7), tsa_tx_end: wei(9), vault_supply_tx_end: wei(8) };
  const stood = lidoLendHeld([vault, both]).get(both).vault;
  assert.deepEqual([stood.vsh_after, stood.tsa_tx_end, stood.vault_supply_tx_end], [wei(7), null, null]);
  // Rows cut short name the sides they hold nothing for.
  assert.deepEqual(lidoLendHeld([owed, both], false).get(both).unloaded, ["lend", "vault"]);
  assert.equal(lidoLendHeld([owed, both]).get(both).unloaded, undefined);
});

test("the sheet's sides add up, and only a row that held nothing draws none", () => {
  const n = (v) => Number((v ?? "0").replace("−", "-"));
  const { sheets } = SAID();
  const priced = sheets
    .filter((s) => s.sides && s.side !== "vault")
    .flatMap((s) => s.sides.map((x) => ({ ...s, ...x })));
  assert.ok(priced.filter((s) => s.rows.length).length > 5);
  for (const s of priced) {
    if (s.word.includes("vault")) continue;
    const after = n(s.before) + s.rows.reduce((a, r) => a + n(r), 0);
    assert.ok(Math.abs(after - n(s.after)) < 1e-6, `${s.name} ${s.src} ${s.word}: ${after} is ${s.after}`);
  }
  assert.deepEqual(
    [...new Set(sheets.filter((s) => !s.sides).map((s) => `${s.name} ${s.src}`))],
    ["closed paused", "closed resumed"],
  );
});

test("the last debt and the interest are the previous row's stored debt and what is left of the debt before", () => {
  const { carriedHeld, carriedNotHeld } = SAID();
  const values = (lines) => lines.map((l) => [l.key, Number(l.value)]);
  const last = (lines) => lines[1].inputs.find((i) => i.label === "after the last");
  assert.deepEqual(values(carriedHeld), [
    ["last", 109.9],
    ["interest", 0.3],
  ]);
  assert.match(last(carriedHeld).value, /^109\.90* WETH$/);
  assert.match(last(carriedHeld).note, /block 26548800/);
  assert.equal(last(carriedHeld).step, undefined);
  assert.deepEqual(values(carriedNotHeld), [
    ["last", 110],
    ["interest", 0.2],
  ]);
  assert.equal(last(carriedNotHeld).step, true);
});

test("a borrower's collateral says so where its price was not read", () => {
  const { noPrice } = SAID();
  assert.ok(noPrice.length > 0);
  for (const said of noPrice) assert.deepEqual(said, ["", "No price read at this block"]);
});
