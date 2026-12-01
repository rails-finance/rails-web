// The Polaris map page (ui-jobs 931, /sepolia/polaris/map/<address>): the
// route-diagram model (lib/polaris/peth-hub.ts), its drawing
// (lib/shared/protocol-map/two-hub.ts, components/shared/protocol-map/
// two-hub-map.tsx), the page's head and links, and the pETH account's
// `?box=` filter, protocol rows and place counts. Fixture: 0xc513…acc2's shape-2 answer with
// the fields rails-server f7280c4e builds over its wallet fixture
// (polaris-map-hub.fixture.mjs). The drawing runs in a browser
// (dom-harness.mjs): skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1. The harness loads no stylesheet, so it reads the
// geometry, the hooks and the handlers, not the look.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { bundle, launch, openPage, REPO } from "./dom-harness.mjs";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { hubDraw, hubLegsSharing, hubLabelParts } = await import("../../lib/shared/protocol-map/two-hub.ts");
const { mapLineCrosses } = await import("../../lib/shared/protocol-map/star.ts");
const { boxFromParam, pethBoxTxs, HUB } = await import("../../lib/polaris/peth-hub.ts");
const { pethListedRows, pethRowId, pethPlaceKey, pethPlaceLoaded, pethPlaceView } = await import(
  "../../lib/polaris/peth-ledger.ts"
);
const { PM } = await import("../../lib/polaris/peth-map-layout.ts");

const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const TRI = "polaris:pool:venue_curve_tripool";
const PAIR = "polaris:pool:venue_univ2_polar_peth";
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-map-hub.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);
const { model, answer, partialModel, bareModel, placesModel } = R;
// renderToString's text markers between adjacent texts, dropped.
const html = R.html.replace(/<!-- -->/g, "");
const units = (a) => Number(BigInt(a.raw)) / 1e18;
const leg = (id) => model.legs.find((l) => l.id === id);
const nodeOf = (id) => model.nodes.find((n) => n.id === id);
const amt = (side, asset) => side.amounts.find((a) => a.asset === asset);
const near = (a, want, tol = 0.005) =>
  assert.ok(a && Math.abs(units(a) - want) < tol, `${a ? units(a) : "none"} ≈ ${want}`);

// ── The model ───────────────────────────────────────────────────────────────

test("c513's boxes by side: other addresses above, the two pools left, Polaris right, its vault at the bottom", () => {
  assert.deepEqual(
    model.nodes.map((n) => [n.id, n.slot, n.column ?? null]),
    [
      ["holder", "holder", null],
      [PM.outside, "top", null],
      [TRI, "left", 0],
      [PAIR, "left", 0],
      [PM.zap, "router", null],
      [PM.curve, "hub", null],
      [PM.fee, "beside", null],
      [HUB.psmUsdp, "route", null],
      [HUB.psmGoldp, "route", null],
      [HUB.polar, "route", null],
      [PM.svpeth, "direct", null],
    ],
  );
  // One figure each: a count, a holding, or the curve's price.
  const fig = (id) => {
    const f = nodeOf(id).figure;
    return f.text ?? `${units(f.amount).toFixed(2)} ${f.amount.asset}`;
  };
  assert.deepEqual(
    model.nodes.map((n) => fig(n.id)),
    ["11 tx", "1 tx", "4.74 pETH", "39.47 pETH", "7 tx", "3.20 ETH", "6 tx", "3 tx", "1 tx", "1 tx", "20.00 svpETH"],
  );
  assert.deepEqual([nodeOf(TRI).figure.words, nodeOf(PAIR).figure.words], ["share", "share"], "“4.74 pETH share”");
  for (const n of model.nodes.filter((x) => x.id !== "holder")) assert.ok(n.tip.length > 10, `${n.id}: a tip`);
  // The tips in the live map's words.
  assert.equal(nodeOf(PM.zap).tip, "One-click trades between ETH and Polaris tokens.");
  assert.equal(nodeOf(PM.curve).tip, "Mints and burns pETH against ETH.");
  assert.equal(
    nodeOf(PM.fee).tip,
    "Burns bonding-curve fees and rebuys reward pETH for CDP minters and svpETH holders.",
  );
  assert.equal(
    nodeOf(HUB.polar).tip,
    "Polaris’s share token. A conversion sends pETH to the fee router, which burns it; POLAR is minted to the caller.",
  );
  // An opened vault shows the svpETH rewards line with its receipt; an opened
  // fee router, that its rewards back to this address are not read.
  const rewards = nodeOf(PM.svpeth).detail.find((l) => l.sentence);
  assert.match(rewards.text, /pETH rewards not forwarded/);
  assert.ok(rewards.receipt ?? rewards.amounts[0].receipt, "the rewards figure's receipt");
  assert.ok(nodeOf(PM.fee).detail.some((l) => /Rewards back to this address: not read yet/.test(l.text ?? "")));
  assert.deepEqual(nodeOf("holder").all, {
    text: "All 11 transactions",
    href: `/sepolia/polaris/peth/${C513}#peth-timeline`,
  });
  assert.deepEqual(nodeOf(PM.curve).sketch, { axis: "pETH supply" });
});

test("the legs: the curve counts every zap of c513's, 87.21 WETH in, 52.30 pETH minted, 0.53 pETH in fees", () => {
  const c = leg(PM.curve);
  assert.deepEqual([c.kind, c.inner, c.outer], ["spoke", PM.zap, PM.curve]);
  assert.equal(amt(c.out, "WETH").raw, "87207412719725794199");
  assert.equal(amt(c.in, "pETH").raw, "52303920074646322998");
  assert.equal(c.link.text, "6 tx");
  const f = leg(PM.fee);
  assert.deepEqual([f.kind, f.inner, f.outer], ["side", PM.curve, PM.fee]);
  assert.equal(amt(f.out, "pETH").raw, "528322424996427500");
  assert.equal(f.in.amounts.length, 0);
});

test("the legs: the PSMs and POLAR hang off the zap router, where their events put them", () => {
  const usdp = leg(HUB.psmUsdp);
  assert.deepEqual([usdp.kind, usdp.inner], ["spoke", PM.zap]);
  assert.equal(usdp.out.words, "pETH in, USDp redeemed");
  near(amt(usdp.out, "pETH"), 3.2074);
  near(amt(usdp.out, "USDp"), 10672.1963, 0.001);
  assert.equal(usdp.in.words, "USDp minted, pETH out");
  assert.equal(amt(usdp.in, "USDp").raw, "9703000965400614949395");
  near(amt(usdp.in, "pETH"), 3.2848);
  const goldp = leg(HUB.psmGoldp);
  near(amt(goldp.out, "pETH"), 4.5495);
  near(amt(goldp.in, "GOLDp"), 3.0088);
  const polar = leg(HUB.polar);
  near(amt(polar.out, "pETH"), 3.3977);
  assert.equal(polar.in.amounts.length, 0, "the POLAR minted is not stored");
  assert.match(polar.note, /^The POLAR minted to the zap router is not shown: the ledger holds only /);
});

test("the legs: each pool apart, other addresses, the vault, the zap router's with the zaps the ledger leaves out", () => {
  const zap = leg(PM.zap);
  assert.deepEqual([zap.kind, zap.inner, zap.outer], ["mid", "holder", PM.zap]);
  assert.equal(
    amt(zap.out, "WETH").raw,
    "100000000000000000000",
    "70 WETH on ledger zaps and 30 on the three left out",
  );
  near(amt(zap.in, "USDp"), 18253.5561, 0.001);
  near(amt(zap.in, "POLAR"), 7757.5326, 0.001);
  near(amt(leg(TRI).out, "pETH"), 3.7926);
  near(amt(leg(TRI).out, "fpETH"), 4.6439);
  near(amt(leg(TRI).out, "vpETH"), 25.1523);
  near(amt(leg(PAIR).out, "pETH"), 5.7766);
  assert.match(leg(PAIR).note, /other token paid into the pair/);
  assert.equal(leg(TRI).note, undefined);
  near(amt(leg(PM.outside).in, "pETH"), 20.7536);
  assert.equal(leg(PM.outside).kind, "top");
  assert.deepEqual([leg(PM.svpeth).kind, units(amt(leg(PM.svpeth).out, "vpETH"))], ["under", 20]);
  assert.deepEqual(model.groups, [
    { title: "Other addresses", legs: [PM.outside] },
    { title: "Other protocols", legs: [TRI, PAIR] },
    { title: "Polaris", legs: [PM.zap, PM.curve, PM.fee, HUB.psmUsdp, HUB.psmGoldp, HUB.polar, PM.svpeth] },
  ]);
});

test("every amount on a leg and every figure carries a receipt", () => {
  for (const l of model.legs)
    for (const s of [l.in, l.out]) for (const a of s.amounts) assert.ok(a.receipt, `${l.id}: ${s.words} ${a.asset}`);
  for (const n of model.nodes) if (n.figure.amount) assert.ok(n.figure.amount.receipt, n.id);
  assert.equal(
    amt(leg(PM.zap).out, "WETH").receipt.rows,
    6,
    "the three ledger zaps paying WETH and the three left out",
  );
  assert.match(
    amt(leg(PM.zap).out, "WETH").receipt.summary,
    /pETH ledger zaps and on this address’s zaps into or out of USDp, GOLDp or POLAR/,
  );
  assert.match(amt(leg(PM.curve).in, "pETH").receipt.summary, /matched to its zap by log order/);
  assert.match(amt(leg(TRI).out, "fpETH").receipt.summary, /^Curve pool, from this address — /);
});

test("every leg's link resolves: its edges are the fill's, its box key names rows the account timeline lists", () => {
  const listed = new Set(pethListedRows([answer.rows], answer.protocol_rows).map(pethRowId));
  assert.equal(listed.size, 11);
  for (const l of model.legs) {
    assert.ok(l.link, l.id);
    const url = new URL(l.link.href, "https://rails.test");
    assert.equal(url.pathname, `/sepolia/polaris/peth/${C513}`, l.id);
    assert.equal(url.hash, "#peth-timeline", l.id);
    assert.deepEqual((url.searchParams.get("map") ?? "").split(",").filter(Boolean), l.link.edges, l.id);
    assert.equal(url.searchParams.get("txs"), null, "no hash in the URL");
    assert.equal(boxFromParam(url.searchParams.get("box")), l.link.box, l.id);
    const boxed = l.link.box ? pethBoxTxs(answer, l.link.box) : [];
    if (l.link.box) assert.ok(boxed.length > 0, `${l.id}: its box names rows`);
    for (const h of [...boxed, ...l.txs]) assert.ok(listed.has(h), `${l.id}: ${h}`);
    for (const h of boxed) assert.ok(l.txs.includes(h), `${l.id}: ${h} is the leg's`);
    assert.ok(l.link.edges.length > 0 || l.link.box, l.id);
    assert.ok(url.href.length < 400, `${l.id}: a short link`);
    assert.doesNotMatch(l.link.text, /→/, "no arrow after a count");
    assert.ok(l.link.label.startsWith(l.link.text), l.link.label);
  }
  assert.deepEqual(
    pethBoxTxs(answer, leg(HUB.psmUsdp).link.box)
      .map((h) => h.slice(0, 10))
      .sort(),
    ["0x17aebbe6", "0x27f53feb", "0x81b8a65f"],
  );
  assert.deepEqual(
    [PM.zap, PM.curve, HUB.psmUsdp, HUB.psmGoldp, HUB.polar, TRI, PAIR].map((id) => leg(id).link.box),
    ["zap", "curve", "psm-usdp", "psm-goldp", "polar", "pool:venue_curve_tripool", "pool:venue_univ2_polar_peth"],
  );
});

test("past the first read the PSM and POLAR links say newest; the others keep the whole ledger's count", () => {
  const p = (id) => partialModel.legs.find((l) => l.id === id).link.text;
  assert.deepEqual([p(HUB.psmUsdp), p(HUB.psmGoldp), p(HUB.polar)], ["3 newest tx", "1 newest tx", "1 newest tx"]);
  assert.equal(p(PM.zap), "7 tx", "the zap's count is the moves' (every ledger row) and the protocol rows'");
});

test("box: a ?box= value names a key, or nothing", () => {
  for (const k of ["zap", "curve", "psm-usdp", "psm-goldp", "polar", "pool:venue_curve_tripool"])
    assert.equal(boxFromParam(k), k);
  for (const k of [null, "", "psm-eurp", "pool:", "0x12", "zap,curve"]) assert.equal(boxFromParam(k), null, String(k));
  assert.deepEqual(pethBoxTxs(answer, "nope"), []);
});

test("the pETH page's place counts: ledger rows against the route's counts, protocol rows added to the stated count", () => {
  const listed = pethListedRows([answer.rows], answer.protocol_rows);
  const zap = answer.place_counts.find((c) => c.place.kind === "zap");
  const key = pethPlaceKey(zap.place);
  assert.equal(zap.rows, 4, "the route counts the ledger's zap rows");
  assert.deepEqual(pethPlaceLoaded(listed, key), { ledger: 4, protocol: 3 });
  const view = pethPlaceView(answer.place_counts, key, 4, 3);
  assert.deepEqual([view.rows, view.needsOlder], [7, false]);
  // With a ledger row not read yet, the older events are read, though the
  // listed rows at the place (3 + 3) pass the route's 4.
  const short = listed.filter((r) => r.tx_hash !== answer.rows.find((x) => x.kind === "zap_in").tx_hash);
  const at = pethPlaceLoaded(short, key);
  assert.deepEqual(at, { ledger: 3, protocol: 3 });
  assert.equal(pethPlaceView(answer.place_counts, key, at.ledger, at.protocol).needsOlder, true);
  // A place no protocol row reaches counts as before.
  const pool = answer.place_counts.find((c) => c.place.kind === "venue");
  assert.deepEqual(pethPlaceLoaded(listed, pethPlaceKey(pool.place)), { ledger: 1, protocol: 0 });
});

test("a label's leg lights every leg that shares a transaction with it", () => {
  const curve = hubLegsSharing(model, PM.curve);
  for (const id of [PM.zap, PM.fee, HUB.psmUsdp, HUB.psmGoldp, HUB.polar]) assert.ok(curve.has(id), id);
  for (const id of [PM.outside, TRI, PAIR, PM.svpeth]) assert.ok(!curve.has(id), id);
  assert.deepEqual([...hubLegsSharing(model, PM.outside)], [PM.outside]);
  assert.deepEqual(
    hubLabelParts(leg(PM.zap).in, (a) => a.asset),
    { main: "pETH", more: 5 },
  );
  assert.equal(
    hubLabelParts(leg(HUB.polar).in, (a) => a.asset),
    null,
  );
});

test("the account timeline lists the protocol rows in chain order, and without them lists as before", () => {
  const rows = pethListedRows([answer.rows], answer.protocol_rows);
  const blocks = rows.map((r) => Number(r.block_number));
  assert.deepEqual(
    blocks,
    [...blocks].sort((x, y) => x - y),
    "oldest first",
  );
  assert.deepEqual(
    rows.filter((r) => r.scope === "protocol").map((r) => r.tx_hash.slice(0, 10)),
    ["0x17aebbe6", "0x81b8a65f", "0x102d7d5f"],
  );
  const plain = pethListedRows([answer.rows, [answer.rows[0]]], undefined);
  assert.deepEqual(plain.map(pethRowId), [...answer.rows].reverse().map(pethRowId));
});

// ── The rendered page ───────────────────────────────────────────────────────

test("rendered on the server: the head, its breadcrumb, heading, address and two links", () => {
  assert.match(html, /data-polaris-map-page=""/);
  const head = html.slice(html.indexOf("data-polaris-map-head"), html.indexOf('data-polaris-map=""'));
  assert.match(head.replace(/<[^>]+>/g, ""), /Sepolia · Polaris · Map/);
  assert.match(head, /<h1[^>]*>How this address used Polaris<\/h1>/);
  assert.match(head, new RegExp(`data-polaris-map-address="">${C513}<`));
  const a = (hook) => head.match(new RegExp(`<a[^>]*${hook}=""[^>]*>([^<]*)<`));
  assert.equal(a("data-polaris-map-wallet")[1], "All protocols for this wallet →");
  assert.match(a("data-polaris-map-wallet")[0], new RegExp(`href="/wallet/${C513}"`));
  assert.equal(a("data-polaris-map-peth")[1], "pETH account and timeline →");
  assert.match(a("data-polaris-map-peth")[0], new RegExp(`href="/sepolia/polaris/peth/${C513}"`));
  assert.match(
    html,
    /This address sits between the protocols it used: Polaris to its right, other protocols to its left, other addresses above\./,
  );
});

test("rendered: every box closed, its name a button with its tip, one figure, receipts on the amounts", () => {
  const nodes = [...html.matchAll(/data-hub-node="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nodes, [
    TRI,
    PAIR,
    PM.outside,
    "holder",
    PM.zap,
    PM.curve,
    PM.fee,
    HUB.psmUsdp,
    HUB.psmGoldp,
    HUB.polar,
    PM.svpeth,
  ]);
  const box = (id) => {
    const at = html.indexOf(`data-hub-node="${id}"`);
    const next = html.indexOf("data-hub-node=", at + 10);
    return html.slice(at, next < 0 ? html.indexOf("data-hub-list", at) : next);
  };
  for (const id of nodes) {
    const b = box(id);
    assert.match(b, new RegExp(`<button[^>]*aria-expanded="false"[^>]*data-hub-toggle="${id}"`), `${id}: closed`);
    assert.doesNotMatch(b, /data-hub-more/, `${id}: nothing opened`);
    if (id !== "holder") assert.match(b, /role="tooltip"[^>]*data-hub-tip=""/, `${id}: a tip`);
  }
  for (const id of [TRI, PAIR, PM.curve, PM.svpeth])
    assert.match(box(id), /class="prov-locate-box"/, `${id}: its figure's receipt`);
  assert.match(box("holder"), /data-hub-face=""/);
  assert.doesNotMatch(box("holder").replace(/<[^>]+>/g, " "), /0xc513/, "the face names the address, no text");
});

test("rendered: the narrow list's groups and hops, each leg's amounts both ways with receipts and its link", () => {
  const list = html.slice(html.indexOf("data-hub-list"));
  assert.deepEqual(
    [...list.matchAll(/data-hub-group="([^"]+)"/g)].map((m) => m[1]),
    ["Other addresses", "Other protocols", "Polaris"],
  );
  assert.deepEqual(
    [...list.matchAll(/data-hub-hop="([^"]+)"/g)].map((m) => m[1]),
    model.groups.flatMap((g) => g.legs),
  );
  const hop = (id) => {
    const at = list.indexOf(`data-hub-hop="${id}"`);
    const next = list.indexOf("data-hub-hop=", at + 10);
    return list.slice(at, next < 0 ? undefined : next);
  };
  // From-box, the amounts, the link, to-box: other addresses into this address.
  const top = hop(PM.outside);
  assert.ok(top.indexOf(`data-hub-phone-node="${PM.outside}"`) < top.indexOf('data-hub-phone-node="holder"'));
  const z = hop(PM.zap);
  assert.ok(z.indexOf('data-hub-phone-node="holder"') < z.indexOf('data-hub-side="out"'));
  assert.ok(z.indexOf('data-hub-side="in"') < z.indexOf(`data-hub-phone-node="${PM.zap}"`));
  assert.match(z, /class="prov-locate-box"/);
  assert.match(z, new RegExp(`data-hub-phone-leg-link="${PM.zap}"[^>]*>7 tx<`));
});

test("the wallet page's Polaris band links the map beside the pETH account", () => {
  // walletSections on a Polaris position, its band rendered as HolderStrip.
  const strip = R.walletStrip;
  assert.ok(strip, "a Polaris band");
  const map = strip.match(/<a[^>]*data-holder-map-link=""[^>]*>([^<]*)</);
  assert.ok(map, "the map's link");
  assert.equal(map[1], "Polaris map");
  assert.match(map[0], new RegExp(`href="/sepolia/polaris/map/${C513}"`));
  assert.match(strip, new RegExp(`data-holder-account-link=""[^>]*href="/sepolia/polaris/peth/${C513}"`));
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.match(view, /aria-label="Polaris map: how this address used Polaris"\s*>\s*Polaris map →/);
});

test("the answer before rails-server f7280c4e: no PSM, POLAR or held-token figures, nothing added at the zap router, nothing thrown", () => {
  const ids = bareModel.nodes.map((n) => n.id);
  for (const id of [HUB.psmUsdp, HUB.psmGoldp, HUB.polar]) assert.ok(!ids.includes(id), id);
  assert.ok(!bareModel.legs.some((l) => [HUB.psmUsdp, HUB.psmGoldp, HUB.polar].includes(l.id)));
  const zap = bareModel.legs.find((l) => l.id === PM.zap);
  assert.deepEqual(
    zap.in.amounts.map((a) => a.asset).sort(),
    ["fpETH", "pETH", "vpETH"],
    "no USDp, GOLDp or POLAR to this address",
  );
  assert.equal(zap.link.text, "4 tx", "the ledger's zap rows alone");
  assert.equal(zap.link.box, null, "no box key without protocol rows");
  const holder = bareModel.nodes.find((n) => n.id === "holder");
  assert.equal(holder.figure.text, "8 tx");
  assert.ok(!holder.detail.flatMap((l) => l.amounts).some((a) => ["USDp", "GOLDp", "POLAR"].includes(a.asset)));
});

test("an opened CDP, Earn Pool deposit or Floor Loan box links each place's page", () => {
  // 0x38d7's answer with a synthetic deposit beside its two CDPs and its loan.
  const links = Object.fromEntries(placesModel.nodes.filter((n) => n.places).map((n) => [n.id, n.places]));
  assert.deepEqual(links, {
    [PM.cdp]: [
      { text: "GOLDp CDP #22", href: "/sepolia/polaris/goldp/22" },
      { text: "USDp CDP #36", href: "/sepolia/polaris/usdp/36" },
    ],
    [PM.sp]: [{ text: "USDp deposit #7", href: "/sepolia/polaris/stability-pool/usdp/7" }],
    [PM.loan]: [{ text: "Floor Loan #28", href: "/sepolia/polaris/reserve-loans/28" }],
  });
  for (const id of [PM.cdp, PM.sp, PM.loan]) {
    assert.equal(placesModel.nodes.find((n) => n.id === id).slot, "direct", id);
    assert.equal(placesModel.legs.find((l) => l.id === id).kind, "under", id);
  }
  // Closed on the server: the links render once a box opens (the browser test).
  assert.doesNotMatch(R.placesHtml, /data-hub-place-link/);
});

test("the receipts name their events; the link labels read mid-sentence", () => {
  const via = (a) => a.receipt.via.replace("GET /api/polaris/peth/<address> · ", "");
  assert.equal(via(amt(leg(PM.zap).in, "USDp")), "MultiSwap · amountOut");
  assert.equal(via(amt(leg(PM.zap).out, "WETH")), "Transfer · value or MultiSwap · amountIn");
  assert.doesNotMatch(amt(leg(PM.zap).in, "USDp").receipt.summary, /MultiSwap events/);
  const usdp = leg(HUB.psmUsdp);
  assert.deepEqual([...usdp.out.amounts, ...usdp.in.amounts].map(via), [
    "Minted · coll",
    "Redeemed · stables",
    "Minted · stables",
    "Redeemed · coll",
  ]);
  const polar = amt(leg(HUB.polar).out, "pETH");
  assert.equal(via(polar), "FeeBurnAndRebuy · burntBcTokenAmount");
  assert.match(polar.receipt.summary, /pETH burned on the zap router’s conversions/);
  assert.doesNotMatch(JSON.stringify(model), /\bburnt\b(?!_raw|BcTokenAmount)/, "burned in every word shown");
  assert.match(leg(PAIR).note, /^The other token paid into the pair is not shown: the ledger holds only /);
  assert.match(leg(PM.curve).link.label, /with the bonding curve in the timeline$/);
  assert.match(leg(PM.fee).link.label, /with the fee router in the timeline$/);
  assert.match(leg(PM.zap).link.label, /with the zap router in the timeline$/);
  assert.match(leg(HUB.psmUsdp).link.label, /with the USDp PSM in the timeline$/);
  assert.match(leg(HUB.polar).link.label, /with POLAR in the timeline$/);
});

// ── The geometry ────────────────────────────────────────────────────────────

const side = (n) => ({
  words: "w",
  amounts: Array.from({ length: n }, () => ({ asset: "pETH", raw: "1", decimals: 18 })),
});
const L = (id, kind, inner, outer, i = 1, o = 1) => ({
  id,
  kind,
  inner,
  outer,
  in: side(i),
  out: side(o),
  txs: [],
  link: null,
});
const N = (id, slot, column) => ({ id, title: id, tip: "", slot, column, figure: {}, detail: [], link: null });

test("hubDraw: no line crosses a box, a second protocol column runs by the lane, glyphs follow the line", () => {
  const boxes = {
    holder: { x: 400, y: 200, w: 100, h: 60 },
    top: { x: 400, y: 60, w: 118, h: 40 },
    p0: { x: 200, y: 150, w: 118, h: 40 },
    p1: { x: 200, y: 214, w: 118, h: 40 },
    q0: { x: 10, y: 150, w: 118, h: 40 },
    router: { x: 650, y: 210, w: 112, h: 40 },
    hub: { x: 950, y: 20, w: 118, h: 50 },
    fee: { x: 1160, y: 25, w: 118, h: 40 },
    r1: { x: 950, y: 100, w: 118, h: 40 },
    direct: { x: 950, y: 320, w: 118, h: 40 },
  };
  const m = {
    nodes: [
      N("holder", "holder"),
      N("top", "top"),
      N("p0", "left", 0),
      N("p1", "left", 0),
      N("q0", "left", 1),
      N("router", "router"),
      N("hub", "hub"),
      N("fee", "beside"),
      N("r1", "route"),
      N("direct", "direct"),
    ],
    legs: [
      L("top", "top", "holder", "top", 1, 0),
      L("p0", "left", "holder", "p0", 0, 1),
      L("p1", "left", "holder", "p1", 0, 1),
      L("q0", "left", "holder", "q0", 0, 1),
      L("router", "mid", "holder", "router"),
      L("hub", "spoke", "router", "hub"),
      L("fee", "side", "hub", "fee", 0, 1),
      L("r1", "spoke", "router", "r1"),
      L("direct", "under", "holder", "direct", 0, 1),
    ],
  };
  const { paths, labels } = hubDraw(m, boxes);
  assert.equal(paths.length, 9);
  for (const p of paths)
    for (const [id, r] of Object.entries(boxes)) assert.ok(!mapLineCrosses(p, r), `${p.id} crosses ${id}`);
  // The far column's line runs under every box.
  const q0 = paths.find((p) => p.id === "q0");
  assert.ok(Math.max(...q0.points.map((p) => p[1])) > 360, "by the lane");
  const glyph = (id, dir) => labels.find((l) => l.leg === id && l.dir === dir)?.glyph;
  assert.deepEqual(
    [
      glyph("top", "in"),
      glyph("p0", "out"),
      glyph("router", "out"),
      glyph("router", "in"),
      glyph("hub", "out"),
      glyph("hub", "in"),
      glyph("fee", "out"),
      glyph("direct", "out"),
    ],
    ["▾", "◂", "▸", "◂", "▸", "◂", "▸", "▸"],
  );
  // One label per direction that moved anything; heads where it moved.
  assert.equal(labels.filter((l) => l.leg === "fee").length, 1);
  const fee = paths.find((p) => p.id === "fee");
  assert.deepEqual([fee.atInner, fee.atOuter], [false, true]);
  // A place used directly that stands level with the router takes the lane.
  const high = { ...boxes, direct: { x: 950, y: 205, w: 118, h: 40 } };
  const direct = hubDraw(m, high).paths.find((p) => p.id === "direct");
  assert.ok(Math.max(...direct.points.map((p) => p[1])) > 260, "by the lane, under the address's box");
  for (const [id, r] of Object.entries(high)) assert.ok(!mapLineCrosses(direct, r), `direct crosses ${id}`);
});

test("hubDraw: a two-way leg that ends up or down splits its labels sideways, one that ends across above and below", () => {
  const boxes = {
    holder: { x: 400, y: 200, w: 100, h: 60 },
    top: { x: 400, y: 60, w: 118, h: 40 },
    r: { x: 650, y: 210, w: 112, h: 40 },
  };
  const m = {
    nodes: [N("holder", "holder"), N("top", "top"), N("r", "router")],
    legs: [L("top", "top", "holder", "top"), L("r", "mid", "holder", "r")],
  };
  const { labels } = hubDraw(m, boxes);
  const at = (leg, dir) => labels.find((l) => l.leg === leg && l.dir === dir);
  assert.equal(at("top", "in").y, at("top", "out").y);
  assert.equal(at("top", "in").x - at("top", "out").x, 112);
  assert.equal(at("r", "in").x, at("r", "out").x);
  assert.equal(at("r", "in").y - at("r", "out").y, 28);
});

/** The section's width inside the app's shell at a viewport: the rail
 *  (md:pl-14), the main column (max-w-7xl, md:px-6) and the section's px-5. */
const sectionAt = (vw) => Math.min(vw - 56, 1280) - 48 - 40;

test("in a browser inside the shell's widths at 1200 and 1400px: the grid fits its frame, no line crosses a box, layers and keys behave", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("polaris-map-hub.dom.tsx");
    const page0 = `<!doctype html><html><head><style>body{margin:0;font:14px sans-serif}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const read = (page) =>
      page.evaluate(() => {
        const drawing = document.querySelector("[data-hub-drawing] > div");
        const frame = drawing.getBoundingClientRect();
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - frame.left, y: r.top - frame.top, w: r.width, h: r.height };
        };
        const grid = drawing.querySelector("[data-hub-grid]");
        return {
          fit: {
            scroll: grid.scrollWidth,
            client: grid.clientWidth,
            frameRight: frame.right,
            gridRight: Math.max(
              ...[...grid.querySelectorAll("[data-hub-node]")].map((b) => b.getBoundingClientRect().right),
            ),
          },
          boxes: [...drawing.querySelectorAll("[data-hub-node]")].map((el) => ({
            id: el.getAttribute("data-hub-node"),
            r: rect(el),
          })),
          lines: [...drawing.querySelectorAll("[data-hub-edge]")].map((g) => ({
            id: g.getAttribute("data-hub-edge"),
            points: g
              .querySelector("polyline")
              .getAttribute("points")
              .split(" ")
              .map((p) => p.split(",").map(Number)),
          })),
          labels: [...drawing.querySelectorAll("[data-hub-label]")].map((b) => ({
            leg: b.getAttribute("data-hub-label"),
            dir: b.getAttribute("data-hub-dir"),
            text: b.textContent,
            r: rect(b),
          })),
        };
      });
    const check = (got, where) => {
      assert.equal(got.boxes.length, 11, `${where}: eleven boxes`);
      assert.equal(got.lines.length, model.legs.length, `${where}: a line per leg`);
      assert.ok(
        got.fit.scroll <= got.fit.client,
        `${where}: the grid's ${got.fit.scroll}px fit its ${got.fit.client}px`,
      );
      assert.ok(got.fit.gridRight <= got.fit.frameRight, `${where}: every box inside the frame`);
      for (const ln of got.lines)
        for (const b of got.boxes) assert.ok(!mapLineCrosses(ln, b.r), `${where}: ${ln.id} crosses ${b.id}`);
    };
    const open = async (page, id) => {
      // By keyboard: the harness has no stylesheet, so every tooltip stands
      // shown and may cover a box's name.
      await page.focus(`[data-hub-node="${id}"] [data-hub-toggle]`);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-hub-node="${id}"] [data-hub-more]`);
      await page.waitForTimeout(80);
    };
    for (const vw of [1200, 1400]) {
      const width = sectionAt(vw);
      const { ctx, page } = await openPage(browser, { html: page0, js });
      await page.setViewportSize({ width: vw, height: 1600 });
      await page.evaluate((w) => window.probe.render(w), width);
      await page.waitForSelector("[data-hub-edge] polyline", { state: "attached" });
      await page.waitForTimeout(80);
      let got = await read(page);
      check(got, `${vw}px`);
      const label = (leg, dir) => got.labels.find((l) => l.leg === leg && l.dir === dir)?.text;
      assert.deepEqual(
        [
          label(PM.curve, "out"),
          label(PM.curve, "in"),
          label(PM.outside, "in"),
          label(TRI, "out"),
          label(PM.zap, "in"),
        ],
        ["▸ 87.21 WETH", "◂ 52.30 pETH", "▾ 20.75 pETH", "◂ 3.79 pETH +2", "◂ 31.79 pETH +5"],
      );
      assert.equal(label(HUB.polar, "in"), undefined, "nothing stored that way");
      // One box open at a time, each inside the frame with no crossing: a
      // pool on the left, the curve, the address, then the router.
      for (const id of [TRI, PM.curve, "holder", PM.zap]) {
        await open(page, id);
        got = await read(page);
        check(got, `${vw}px, ${id} open`);
        assert.deepEqual(
          await page.$$eval("[data-hub-drawing] [data-hub-open]", (bs) =>
            bs.map((b) => b.getAttribute("data-hub-node")),
          ),
          [id],
          `${vw}px: only ${id} open`,
        );
        if (id === PM.curve) assert.ok(await page.$(`[data-hub-node="${PM.curve}"] [data-hub-curve-sketch]`));
      }
      // The router stays open: it sits above every label that reaches it.
      const ro = got.boxes.find((b) => b.id === PM.zap).r;
      for (const l of got.labels) {
        const x0 = Math.max(l.r.x, ro.x),
          x1 = Math.min(l.r.x + l.r.w, ro.x + ro.w);
        const y0 = Math.max(l.r.y, ro.y),
          y1 = Math.min(l.r.y + l.r.h, ro.y + ro.h);
        if (x1 <= x0 || y1 <= y0) continue;
        const inRouter = await page.evaluate(
          ([x, y, id]) => {
            const f = document.querySelector("[data-hub-drawing] > div").getBoundingClientRect();
            return document.elementFromPoint(f.left + x, f.top + y)?.closest(`[data-hub-node="${id}"]`) != null;
          },
          [(x0 + x1) / 2, (y0 + y1) / 2, PM.zap],
        );
        assert.ok(inRouter, `${vw}px: ${l.leg} ${l.dir} label paints over the opened router`);
      }
      // A spoke's card paints over the opened router, and over the opened curve.
      const cardOnTop = async (where) => {
        await page.focus(`[data-hub-label="${HUB.psmUsdp}"][data-hub-dir="out"]`);
        await page.keyboard.press("Enter");
        await page.waitForSelector(`[data-hub-card="${HUB.psmUsdp}"]`);
        const top = await page.evaluate((id) => {
          const card = document.querySelector(`[data-hub-card="${id}"]`);
          const at = (el) => {
            const r = el.getBoundingClientRect();
            return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          };
          const link = card.querySelector("[data-hub-leg-link]");
          return [card.contains(at(card)), at(link) === link || link.contains(at(link))];
        }, HUB.psmUsdp);
        assert.deepEqual(top, [true, true], `${vw}px: the card's centre and its link on top, ${where}`);
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.querySelector("[data-hub-card]"));
      };
      await cardOnTop("the router open");
      await open(page, PM.curve);
      await cardOnTop("the curve open");
      // A label opens its leg's card: focus moves in, every amount with a receipt, the link.
      const sel = `[data-hub-label="${HUB.psmUsdp}"][data-hub-dir="out"]`;
      await page.focus(sel);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-hub-card="${HUB.psmUsdp}"]`);
      const card = await page.$eval(`[data-hub-card="${HUB.psmUsdp}"]`, (el) => ({
        text: el.textContent,
        receipts: el.querySelectorAll(".prov-locate-box").length,
        link: el.querySelector("[data-hub-leg-link]")?.textContent,
        focused: el.contains(document.activeElement),
        id: el.id,
      }));
      assert.match(card.text, /pETH in, USDp redeemed/);
      assert.match(card.text, /USDp minted, pETH out/);
      assert.equal(card.receipts, 4);
      assert.equal(card.link, "3 tx");
      assert.ok(card.focused, "focus moves into the card");
      const expanded = await page.$$eval("[data-hub-label]", (bs) =>
        bs
          .filter((b) => b.getAttribute("aria-expanded") === "true")
          .map((b) => `${b.dataset.hubLabel}:${b.dataset.hubDir}`),
      );
      assert.deepEqual(expanded, [`${HUB.psmUsdp}:out`], "only the opened label is expanded");
      assert.equal(await page.$eval(sel, (b) => b.getAttribute("aria-controls")), card.id);
      // Escape closes it and hands focus back to its label.
      await page.keyboard.press("Escape");
      await page.waitForFunction(
        (s) => !document.querySelector("[data-hub-card]") && document.activeElement?.matches(s),
        sel,
      );
      // An Escape another control handled, or one with focus and the pointer
      // outside the drawing, leaves the card open.
      await page.focus(sel);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-hub-card="${HUB.psmUsdp}"]`);
      await page.evaluate(() => {
        window.__eat = (e) => e.key === "Escape" && e.preventDefault();
        window.addEventListener("keydown", window.__eat, true);
      });
      await page.keyboard.press("Escape");
      assert.ok(await page.$(`[data-hub-card="${HUB.psmUsdp}"]`), "a handled Escape leaves the card");
      await page.evaluate(() => window.removeEventListener("keydown", window.__eat, true));
      await page.mouse.move(2, 2);
      await page.evaluate(() => {
        const b = document.createElement("button");
        b.id = "outside";
        document.body.prepend(b);
        b.focus();
      });
      await page.keyboard.press("Escape");
      assert.ok(await page.$(`[data-hub-card="${HUB.psmUsdp}"]`), "an Escape outside the drawing leaves the card");
      await page.focus(`[data-hub-card="${HUB.psmUsdp}"]`);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[data-hub-card]"));
      // With the inspector armed, Escape closes the card and claims the key:
      // the inspector stays armed. With a receipt pinned, the first Escape is
      // the inspector's (it unpins) and the second closes the card.
      await page.evaluate(() => window.probe.inspector.setArmed(true));
      await page.focus(sel);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-hub-card="${HUB.psmUsdp}"]`);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[data-hub-card]"));
      assert.equal(await page.evaluate(() => window.probe.inspector.getArmed()), true, "the inspector stays armed");
      await page.focus(sel);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-hub-card="${HUB.psmUsdp}"]`);
      await page.click(`[data-hub-card="${HUB.psmUsdp}"] .prov-locate-box`);
      await page.waitForFunction(() => window.probe.inspector.getPin() != null);
      await page.focus(`[data-hub-card="${HUB.psmUsdp}"]`);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => window.probe.inspector.getPin() == null);
      assert.ok(await page.$(`[data-hub-card="${HUB.psmUsdp}"]`), "the first Escape unpins; the card stays");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[data-hub-card]"));
      assert.equal(await page.evaluate(() => window.probe.inspector.getArmed()), true, "still armed");
      await page.evaluate(() => window.probe.inspector.setArmed(false));
      // Hovering a label lights its line and those sharing a transaction.
      await page.hover(`[data-hub-label="${PM.fee}"]`);
      const lit = await page.$$eval("[data-hub-edge][data-hub-hot]", (gs) =>
        gs.map((g) => g.getAttribute("data-hub-edge")),
      );
      assert.ok(lit.includes(PM.fee) && lit.includes(PM.curve) && lit.includes(PM.zap), lit.join(","));
      assert.ok(!lit.includes(TRI));
      // Escape dismisses a hovered box's tooltip until the pointer leaves.
      const tip = `[data-hub-node="${PM.outside}"] [data-hub-tip]`;
      await page.hover(`[data-hub-node="${PM.outside}"] [data-hub-toggle]`);
      await page.keyboard.press("Escape");
      await page.waitForSelector(`${tip}[data-hub-tip-off]`, { state: "attached" });
      await page.mouse.move(2, 2);
      await page.waitForSelector(`${tip}:not([data-hub-tip-off])`, { state: "attached" });
      // In the narrow list too, by the pointer and by focus.
      const phoneTip = `[data-hub-phone-node="${PM.outside}"] [data-hub-tip]`;
      const phoneToggle = `[data-hub-phone-node="${PM.outside}"] [data-hub-toggle]`;
      await page.hover(phoneToggle);
      await page.keyboard.press("Escape");
      await page.waitForSelector(`${phoneTip}[data-hub-tip-off]`, { state: "attached" });
      await page.mouse.move(2, 2);
      await page.waitForSelector(`${phoneTip}:not([data-hub-tip-off])`, { state: "attached" });
      await page.focus(phoneToggle);
      await page.keyboard.press("Escape");
      await page.waitForSelector(`${phoneTip}[data-hub-tip-off]`, { state: "attached" });
      // The map claims Escape only when it changes something; every other
      // Escape reaches the page's controls (here the inspector, put down).
      const armed = () => page.evaluate(() => window.probe.inspector.getArmed());
      const arm = () => page.evaluate(() => window.probe.inspector.setArmed(true));
      const away = async () => {
        await page.mouse.move(2, 2);
        await page.evaluate(() => document.activeElement?.blur());
      };
      const toggle = `[data-hub-node="${PM.outside}"] [data-hub-toggle]`;
      // By focus: the first Escape dismisses the tooltip, the second is the inspector's.
      await away();
      await arm();
      await page.focus(toggle);
      await page.keyboard.press("Escape");
      await page.waitForSelector(`${tip}[data-hub-tip-off]`, { state: "attached" });
      assert.equal(await armed(), true, "focus: the first Escape is the map's");
      await page.keyboard.press("Escape");
      assert.equal(await armed(), false, "focus: the second Escape puts the inspector down");
      // By the pointer, the same.
      await away();
      await page.waitForSelector(`${tip}:not([data-hub-tip-off])`, { state: "attached" });
      await arm();
      await page.hover(toggle);
      await page.keyboard.press("Escape");
      await page.waitForSelector(`${tip}[data-hub-tip-off]`, { state: "attached" });
      assert.equal(await armed(), true, "pointer: the first Escape is the map's");
      await page.keyboard.press("Escape");
      assert.equal(await armed(), false, "pointer: the second Escape puts the inspector down");
      // A box with no tooltip: the first Escape is the inspector's.
      await away();
      await arm();
      await page.focus(`[data-hub-node="holder"] [data-hub-toggle]`);
      await page.keyboard.press("Escape");
      assert.equal(await armed(), false, "no tooltip: Escape passes on");
      // An open box: Escape passes on.
      await away();
      await open(page, TRI);
      await arm();
      await page.focus(`[data-hub-node="${TRI}"] [data-hub-toggle]`);
      await page.keyboard.press("Escape");
      assert.equal(await armed(), false, "an open box: Escape passes on");
      assert.ok(await page.$(`[data-hub-node="${TRI}"][data-hub-open]`), "and the box stays open");
      // The narrow list: a press opens that copy of a box alone, not the
      // address's other copies nor the drawing's box.
      await away();
      await page.focus(`[data-hub-copy="${PM.zap}-a"] [data-hub-toggle]`);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-hub-copy="${PM.zap}-a"][data-hub-open]`);
      const opened = await page.$$eval('[data-hub-phone-node="holder"]', (bs) =>
        bs.map((b) => [b.getAttribute("data-hub-copy"), b.hasAttribute("data-hub-open")]),
      );
      assert.ok(opened.length > 2, "the address stands on several legs");
      assert.deepEqual(
        opened.filter(([, o]) => o).map(([c]) => c),
        [`${PM.zap}-a`],
      );
      assert.equal(await page.$('[data-hub-node="holder"][data-hub-open]'), null, "the drawing's address stays closed");
      await ctx.close();
    }
    // The places' pages from an opened CDP, deposit and loan box (0x38d7, a
    // synthetic deposit added).
    {
      const { ctx, page } = await openPage(browser, { html: page0, js });
      await page.setViewportSize({ width: 1400, height: 1600 });
      await page.evaluate((w) => window.probe.render(w, "places"), sectionAt(1400));
      await page.waitForSelector("[data-hub-edge] polyline", { state: "attached" });
      for (const [id, hrefs] of [
        [PM.cdp, ["/sepolia/polaris/goldp/22", "/sepolia/polaris/usdp/36"]],
        [PM.sp, ["/sepolia/polaris/stability-pool/usdp/7"]],
        [PM.loan, ["/sepolia/polaris/reserve-loans/28"]],
      ]) {
        await page.focus(`[data-hub-node="${id}"] [data-hub-toggle]`);
        await page.keyboard.press("Enter");
        await page.waitForSelector(`[data-hub-node="${id}"] [data-hub-more]`);
        const got = await page.$$eval(`[data-hub-node="${id}"] [data-hub-place-link]`, (as) =>
          as.map((a) => a.getAttribute("href")),
        );
        assert.deepEqual(got, hrefs, id);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});
