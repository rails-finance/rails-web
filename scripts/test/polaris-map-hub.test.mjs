// The Polaris map page (ui-jobs 931, /sepolia/polaris/map/<address>): the
// two-hub model (lib/polaris/peth-hub.ts), its drawing
// (lib/shared/protocol-map/two-hub.ts, components/shared/protocol-map/
// two-hub-map.tsx), the page's head and links, and the pETH account's
// `?txs=` filter and protocol rows. Fixture: 0xc513…acc2's shape-2 answer with
// the fields rails-server f7280c4e builds over its wallet fixture
// (polaris-map-hub.fixture.mjs). The geometry runs in a browser
// (dom-harness.mjs): skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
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

const { hubLines, hubJoin, hubPhoneOrder } = await import("../../lib/shared/protocol-map/two-hub.ts");
const { mapLineCrosses } = await import("../../lib/shared/protocol-map/star.ts");
const { txsFromParam, HUB } = await import("../../lib/polaris/peth-hub.ts");
const { pethListedRows, pethRowId } = await import("../../lib/polaris/peth-ledger.ts");
const { PM } = await import("../../lib/polaris/peth-map-layout.ts");

const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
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
const flow = (box, words) => box.flows.find((f) => f.words === words)?.amounts ?? [];
const fig = (box, words, asset) => flow(box, words).find((a) => a.asset === asset);
const near = (a, want, tol = 0.005) =>
  assert.ok(a && Math.abs(units(a) - want) < tol, `${a ? units(a) : "none"} ≈ ${want}`);

// ── The model ───────────────────────────────────────────────────────────────

test("c513's boxes: its places on the left, the zap router, the curve, and the routes under it", () => {
  assert.deepEqual(
    model.places.map((p) => p.id),
    [PM.outside, PM.pools, PM.svpeth],
  );
  assert.equal(model.zap.id, PM.zap);
  assert.equal(model.curve.id, PM.curve);
  assert.deepEqual(
    model.routes.map((r) => r.id),
    [HUB.psmUsdp, HUB.psmGoldp, HUB.polar, PM.fee],
  );
  assert.deepEqual(
    model.routes.map((r) => r.title),
    ["USDp PSM", "GOLDp PSM", "POLAR", "Fee router"],
  );
  // The address's box: 8 ledger rows and 3 protocol rows.
  assert.equal(model.holder.total, 11);
  assert.deepEqual(
    model.holder.tokens.map((a) => a.asset),
    ["USDp", "GOLDp", "POLAR"],
  );
});

test("the curve counts every zap of c513's: 87.21 WETH in, 52.30 pETH minted, 0.53 pETH in fees", () => {
  const c = model.curve;
  assert.equal(fig(c, "from the zap router, into its reserve", "WETH").raw, "87207412719725794199");
  assert.equal(fig(c, "to the zap router, minted", "pETH").raw, "52303920074646322998");
  assert.equal(fig(c, "fees to the fee router", "pETH").raw, "528322424996427500");
  assert.equal(flow(c, "from the zap router, sold back").length, 0, "no sale");
  assert.equal(c.tx.text, "6 tx →");
  near(c.spot, 3.2001);
  near(c.floor, 2.019);
});

test("the PSMs, POLAR and the zap router's added amounts", () => {
  const usdp = model.routes.find((r) => r.id === HUB.psmUsdp);
  near(fig(usdp, "pETH in", "pETH"), 3.2074);
  assert.equal(fig(usdp, "USDp minted", "USDp").raw, "9703000965400614949395");
  // The USDp redeems on 0x17aebbe6 (POLAR) and 0x27f53feb (vpETH).
  near(fig(usdp, "USDp redeemed", "USDp"), 10672.1963, 0.001);
  near(fig(usdp, "pETH out", "pETH"), 3.2848);
  assert.equal(usdp.tx.text, "3 tx →");
  const goldp = model.routes.find((r) => r.id === HUB.psmGoldp);
  near(fig(goldp, "pETH in", "pETH"), 4.5495);
  near(fig(goldp, "GOLDp minted", "GOLDp"), 3.0088);
  const polar = model.routes.find((r) => r.id === HUB.polar);
  near(fig(polar, "pETH converted", "pETH"), 3.3977);
  near(fig(polar, "to this address", "POLAR"), 7757.5326, 0.001);
  const zap = model.zap;
  assert.equal(
    fig(zap, "from this address", "WETH").raw,
    "100000000000000000000",
    "70 WETH on ledger zaps and 30 on the three left out",
  );
  near(fig(zap, "to this address", "USDp"), 18253.5561, 0.001);
  near(fig(zap, "to this address", "GOLDp"), 3.9463);
  assert.equal(zap.tx.text, "7 tx →");
});

test("every amount on the map carries a receipt", () => {
  const boxes = [...model.places, model.zap, model.curve, ...model.routes];
  for (const b of boxes)
    for (const f of b.flows) for (const a of f.amounts) assert.ok(a.receipt, `${b.id}: ${f.words} ${a.asset}`);
  for (const a of model.holder.tokens) assert.ok(a.receipt, `holder ${a.asset}`);
  for (const a of [model.curve.spot, model.curve.floor]) assert.ok(a.receipt);
  // The merged WETH names both kinds of rows.
  assert.match(
    fig(model.zap, "from this address", "WETH").receipt.summary,
    /pETH ledger zaps and on this address’s zaps into or out of USDp, GOLDp or POLAR/,
  );
  assert.equal(fig(model.zap, "from this address", "WETH").receipt.rows, 7);
  assert.match(
    fig(model.curve, "to the zap router, minted", "pETH").receipt.summary,
    /matched to its zap by log order/,
  );
});

test("every box's link resolves: its edges are the fill's, its hashes are rows the account timeline lists", () => {
  const listed = new Set(pethListedRows([answer.rows], answer.protocol_rows).map(pethRowId));
  assert.equal(listed.size, 11);
  for (const b of [...model.places, model.zap, model.curve, ...model.routes]) {
    assert.ok(b.tx, b.id);
    const url = new URL(b.tx.href, "https://rails.test");
    assert.equal(url.pathname, `/sepolia/polaris/peth/${C513}`, b.id);
    assert.equal(url.hash, "#peth-timeline", b.id);
    assert.deepEqual((url.searchParams.get("map") ?? "").split(",").filter(Boolean), b.tx.edges, b.id);
    assert.deepEqual(txsFromParam(url.searchParams.get("txs")), b.tx.txs, b.id);
    for (const h of b.tx.txs) assert.ok(listed.has(h), `${b.id}: ${h}`);
    assert.ok(b.tx.edges.length + b.tx.txs.length > 0, b.id);
    assert.ok(b.tx.label.startsWith(b.tx.text.replace(/ →$/, "")), b.tx.label);
  }
  // The PSM's: its three transactions by hash.
  const usdp = model.routes.find((r) => r.id === HUB.psmUsdp);
  assert.deepEqual(usdp.tx.txs.map((h) => h.slice(0, 10)).sort(), ["0x17aebbe6", "0x27f53feb", "0x81b8a65f"]);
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
  // No protocol rows: the reads deduplicated and reversed, as the page did.
  const plain = pethListedRows([answer.rows, [answer.rows[0]]], undefined);
  assert.deepEqual(plain.map(pethRowId), [...answer.rows].reverse().map(pethRowId));
});

// ── The rendered page ───────────────────────────────────────────────────────

test("rendered on the server: the head, its breadcrumb, heading, address and two links", () => {
  assert.match(html, /data-polaris-map-page=""/);
  const head = html.slice(html.indexOf("data-polaris-map-head"), html.indexOf('data-polaris-map=""'));
  const text = head.replace(/<[^>]+>/g, "");
  assert.match(text, /Sepolia · Polaris · Map/);
  assert.match(head, /<h1[^>]*>How this address used Polaris<\/h1>/);
  assert.match(head, new RegExp(`data-polaris-map-address="">${C513}<`));
  const a = (hook) => head.match(new RegExp(`<a[^>]*${hook}=""[^>]*>([^<]*)<`));
  assert.equal(a("data-polaris-map-wallet")[1], "All protocols for this wallet →");
  assert.match(a("data-polaris-map-wallet")[0], new RegExp(`href="/wallet/${C513}"`));
  assert.equal(a("data-polaris-map-peth")[1], "pETH account and timeline →");
  assert.match(a("data-polaris-map-peth")[0], new RegExp(`href="/sepolia/polaris/peth/${C513}"`));
  assert.match(head, /<svg/, "the facehash");
});

test("rendered: every box, each with its receipts and its link", () => {
  const nodes = [...html.matchAll(/data-hub-node="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nodes, [
    PM.outside,
    PM.pools,
    PM.svpeth,
    "holder",
    PM.zap,
    PM.curve,
    HUB.psmUsdp,
    HUB.psmGoldp,
    HUB.polar,
    PM.fee,
  ]);
  const box = (id) => {
    const at = html.indexOf(`data-hub-node="${id}"`);
    const next = html.indexOf("data-hub-node=", at + 10);
    return html.slice(at, next < 0 ? html.indexOf("data-hub-column", at + 10) : next);
  };
  for (const id of nodes.filter((x) => x !== "holder")) {
    assert.match(box(id), /class="prov-locate-box"/, `${id}: a receipt`);
    assert.match(box(id), new RegExp(`data-hub-box-link="${id}"`), `${id}: a link`);
  }
  assert.match(box(PM.curve), /data-hub-curve-sketch/);
  assert.match(box("holder"), /All 11 transactions →/);
  assert.doesNotMatch(box("holder").replace(/<[^>]+>/g, " "), /0xc513/, "the face names the address, no text");
});

test("rendered: the phone list holds now first, then the zap router, the curve with its routes nested, then the places", () => {
  const order = [...html.matchAll(/data-hub-phone-place="([^"]+)"( data-hub-phone-nested="")?/g)].map((m) => [
    m[1],
    m[2] != null,
  ]);
  assert.deepEqual(order, [
    ["holder", false],
    [PM.zap, false],
    [PM.curve, false],
    [HUB.psmUsdp, true],
    [HUB.psmGoldp, true],
    [HUB.polar, true],
    [PM.fee, true],
    [PM.outside, false],
    [PM.pools, false],
    [PM.svpeth, false],
  ]);
  const first = html.slice(html.indexOf('data-hub-phone-place="holder"'));
  assert.match(first.slice(0, first.indexOf("</li>")), /Holds now/);
  assert.deepEqual(
    hubPhoneOrder(model).map((x) => x.id),
    order.map((x) => x[0]),
  );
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

test("hubLines: a join across a shared height is straight; otherwise it turns in the gutter; the routes hang off a trunk", () => {
  const a = { x: 0, y: 0, w: 100, h: 80 };
  assert.deepEqual(hubJoin("j", "holder", a, { x: 150, y: 10, w: 100, h: 200 }).points, [
    [100, 45],
    [150, 45],
  ]);
  assert.deepEqual(hubJoin("j", "holder", a, { x: 150, y: 120, w: 100, h: 40 }).points, [
    [100, 40],
    [125, 40],
    [125, 140],
    [150, 140],
  ]);
  const hub = { x: 400, y: 0, w: 200, h: 120 };
  const routes = [
    { id: "r1", r: { x: 400, y: 140, w: 200, h: 60 } },
    { id: "r2", r: { x: 400, y: 216, w: 200, h: 60 } },
  ];
  const lines = hubLines({
    holder: { x: 150, y: 0, w: 100, h: 120 },
    places: [{ id: "p", r: { x: 0, y: 200, w: 100, h: 50 }, atHolder: true, atBox: false }],
    router: { id: "z", r: { x: 280, y: 0, w: 90, h: 100 } },
    hub: { id: "c", r: hub },
    routes,
  });
  const boxes = [
    hub,
    ...routes.map((r) => r.r),
    { x: 150, y: 0, w: 100, h: 120 },
    { x: 280, y: 0, w: 90, h: 100 },
    { x: 0, y: 200, w: 100, h: 50 },
  ];
  for (const l of lines)
    for (const b of boxes) assert.ok(!mapLineCrosses(l, b), `${l.id} crosses ${JSON.stringify(b)}`);
  assert.deepEqual(
    lines.map((l) => [l.id, l.tone, l.atStart, l.atEnd]),
    [
      ["p", "holder", false, true],
      ["z", "holder", true, true],
      ["z<->c", "hub", true, true],
      ["r1", "hub", false, true],
      ["r2", "hub", false, true],
    ],
  );
});

test("in a browser at 760 and 1100px: no line crosses a box, blue lines to the address, amber lines for the curve's routes", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("polaris-map-hub.dom.tsx");
    const page0 = `<!doctype html><html><head><style>body{margin:0;font:14px sans-serif}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    for (const width of [760, 1100]) {
      const { ctx, page } = await openPage(browser, { html: page0, js });
      await page.setViewportSize({ width: width + 40, height: 1400 });
      await page.evaluate((w) => window.probe.render(w), width);
      await page.waitForSelector("[data-hub-edge] polyline", { state: "attached" });
      await page.waitForTimeout(50);
      const got = await page.evaluate(() => {
        const frame = document.querySelector("[data-hub-scroller] > div").getBoundingClientRect();
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - frame.left, y: r.top - frame.top, w: r.width, h: r.height };
        };
        const drawing = document.querySelector("[data-hub-scroller]");
        return {
          boxes: [...drawing.querySelectorAll("[data-hub-node]")].map((el) => ({
            id: el.getAttribute("data-hub-node"),
            r: rect(el),
          })),
          lines: [...drawing.querySelectorAll("[data-hub-edge]")].map((g) => ({
            id: g.getAttribute("data-hub-edge"),
            tone: g.getAttribute("data-hub-tone"),
            heads: g.querySelectorAll("polygon").length,
            points: g
              .querySelector("polyline")
              .getAttribute("points")
              .split(" ")
              .map((p) => p.split(",").map(Number)),
          })),
          loose: [...drawing.querySelectorAll("[data-map-amount]")].filter((a) => !a.closest("[data-hub-node]")).length,
        };
      });
      assert.equal(got.boxes.length, 10, `${width}px: ten boxes`);
      for (const ln of got.lines)
        for (const b of got.boxes) assert.ok(!mapLineCrosses(ln, b.r), `${width}px: ${ln.id} crosses ${b.id}`);
      const tones = Object.fromEntries(got.lines.map((l) => [l.id, [l.tone, l.heads]]));
      assert.deepEqual(tones, {
        [PM.outside]: ["holder", 1],
        [PM.pools]: ["holder", 1],
        [PM.svpeth]: ["holder", 1],
        [PM.zap]: ["holder", 2],
        [`${PM.zap}<->${PM.curve}`]: ["hub", 2],
        [HUB.psmUsdp]: ["hub", 1],
        [HUB.psmGoldp]: ["hub", 1],
        [HUB.polar]: ["hub", 1],
        [PM.fee]: ["hub", 1],
      });
      // The curve stands level with the address, the routes under it.
      const at = (id) => got.boxes.find((b) => b.id === id).r;
      assert.equal(Math.round(at(PM.curve).y), Math.round(at("holder").y));
      for (const id of [HUB.psmUsdp, HUB.psmGoldp, HUB.polar, PM.fee])
        assert.ok(at(id).y > at(PM.curve).y + at(PM.curve).h - 1, id);
      assert.equal(got.loose, 0, "every amount sits in a box");
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});
