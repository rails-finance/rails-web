// The Polaris map page (ui-jobs 931, /sepolia/polaris/map/<address>): the
// route-diagram model (lib/polaris/peth-hub.ts), its drawing
// (lib/shared/protocol-map/two-hub.ts, components/shared/protocol-map/
// two-hub-map.tsx), the page's head and links, and the pETH account's
// `?txs=` filter and protocol rows. Fixture: 0xc513…acc2's shape-2 answer with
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
const { txsFromParam, HUB } = await import("../../lib/polaris/peth-hub.ts");
const { pethListedRows, pethRowId } = await import("../../lib/polaris/peth-ledger.ts");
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
const { model, answer } = R;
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
  for (const n of model.nodes.filter((x) => x.id !== "holder")) assert.ok(n.tip.length > 10, `${n.id}: a tip`);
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
  assert.match(polar.note, /not in the stored rows/);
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
  assert.match(
    amt(leg(PM.zap).out, "WETH").receipt.summary,
    /pETH ledger zaps and on this address’s zaps into or out of USDp, GOLDp or POLAR/,
  );
  assert.match(amt(leg(PM.curve).in, "pETH").receipt.summary, /matched to its zap by log order/);
  assert.match(amt(leg(TRI).out, "fpETH").receipt.summary, /^Curve pool, from this address — /);
});

test("every leg's link resolves: its edges are the fill's, its hashes are rows the account timeline lists", () => {
  const listed = new Set(pethListedRows([answer.rows], answer.protocol_rows).map(pethRowId));
  assert.equal(listed.size, 11);
  for (const l of model.legs) {
    assert.ok(l.link, l.id);
    const url = new URL(l.link.href, "https://rails.test");
    assert.equal(url.pathname, `/sepolia/polaris/peth/${C513}`, l.id);
    assert.equal(url.hash, "#peth-timeline", l.id);
    assert.deepEqual((url.searchParams.get("map") ?? "").split(",").filter(Boolean), l.link.edges, l.id);
    assert.deepEqual(txsFromParam(url.searchParams.get("txs")), l.link.txs, l.id);
    for (const h of [...l.link.txs, ...l.txs]) assert.ok(listed.has(h), `${l.id}: ${h}`);
    assert.ok(l.link.edges.length + l.link.txs.length > 0, l.id);
    assert.doesNotMatch(l.link.text, /→/, "no arrow after a count");
    assert.ok(l.link.label.startsWith(l.link.text), l.link.label);
  }
  assert.deepEqual(
    leg(HUB.psmUsdp)
      .link.txs.map((h) => h.slice(0, 10))
      .sort(),
    ["0x17aebbe6", "0x27f53feb", "0x81b8a65f"],
  );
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

test("txs: a ?txs= value's hashes, lower-cased, once each, others dropped", () => {
  const a = "0x" + "a".repeat(64);
  assert.deepEqual(txsFromParam(`${a.toUpperCase().replace("0X", "0x")},${a},0x12,nope`), [a]);
  assert.deepEqual(txsFromParam(null), []);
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
  const src = readFileSync(path.join(REPO, "lib/wallet/wallet-sections.ts"), "utf8");
  assert.match(src, /mapLink: \{ href: polarisMapHref\(opts\.address\), label: "Polaris map" \}/);
  const strip = readFileSync(path.join(REPO, "components/shared/holder-strip.tsx"), "utf8");
  assert.match(strip, /data-holder-map-link/);
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.match(view, /href=\{polarisMapHref\(address\)\}[^>]*>\s*Map →/);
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

test("in a browser at 1100 and 1400px: no line crosses a box, before and after a box opens; a label opens its leg's card", async (t) => {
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
        return {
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
          labels: [...drawing.querySelectorAll("[data-hub-label]")].map((b) => [
            b.getAttribute("data-hub-label"),
            b.getAttribute("data-hub-dir"),
            b.textContent,
          ]),
        };
      });
    const noCross = (got, where) => {
      assert.equal(got.boxes.length, 11, `${where}: eleven boxes`);
      assert.equal(got.lines.length, model.legs.length, `${where}: a line per leg`);
      for (const ln of got.lines)
        for (const b of got.boxes) assert.ok(!mapLineCrosses(ln, b.r), `${where}: ${ln.id} crosses ${b.id}`);
    };
    for (const width of [1100, 1400]) {
      const { ctx, page } = await openPage(browser, { html: page0, js });
      await page.setViewportSize({ width: width + 40, height: 1600 });
      await page.evaluate((w) => window.probe.render(w), width);
      await page.waitForSelector("[data-hub-edge] polyline", { state: "attached" });
      await page.waitForTimeout(50);
      let got = await read(page);
      noCross(got, `${width}px`);
      const label = (id, dir) => got.labels.find((l) => l[0] === id && l[1] === dir)?.[2];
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
      // Opening a box redraws the lines.
      await page.click(`[data-hub-node="${PM.curve}"] [data-hub-toggle]`);
      await page.waitForSelector(`[data-hub-node="${PM.curve}"] [data-hub-more]`);
      await page.waitForTimeout(50);
      got = await read(page);
      noCross(got, `${width}px, the curve open`);
      assert.ok(
        await page.$(`[data-hub-node="${PM.curve}"] [data-hub-curve-sketch]`),
        "the sketch in the opened curve",
      );
      // A label opens its leg's card: every amount, each with a receipt, and the link.
      await page.click(`[data-hub-label="${HUB.psmUsdp}"][data-hub-dir="out"]`);
      const cardText = await page.$eval(`[data-hub-card="${HUB.psmUsdp}"]`, (el) => ({
        text: el.textContent,
        receipts: el.querySelectorAll(".prov-locate-box").length,
        link: el.querySelector("[data-hub-leg-link]")?.textContent,
      }));
      assert.match(cardText.text, /pETH in, USDp redeemed/);
      assert.match(cardText.text, /USDp minted, pETH out/);
      assert.equal(cardText.receipts, 4);
      assert.equal(cardText.link, "3 tx");
      // Hovering a label lights its line and those sharing a transaction.
      await page.hover(`[data-hub-label="${PM.fee}"]`);
      const lit = await page.$$eval("[data-hub-edge][data-hub-hot]", (gs) =>
        gs.map((g) => g.getAttribute("data-hub-edge")),
      );
      assert.ok(lit.includes(PM.fee) && lit.includes(PM.curve) && lit.includes(PM.zap), lit.join(","));
      assert.ok(!lit.includes(TRI));
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});
