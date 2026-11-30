// The Polaris map's fixed three-column drawing (ui-jobs 927,
// lib/shared/protocol-map/star.ts): a box for each place the address
// transacted with directly, its amounts in the box, one plain line per pair
// run in the gutters, the phone's list and the address's face. Fixture:
// 0xc513…acc2's saved answer (scripts/fixtures/polaris-peth/map-c513.json).
// The geometry runs in a browser (dom-harness.mjs): skipped without a
// launchable Chromium, a failure with REQUIRE_BROWSER=1.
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

const { buildPethMapFill } = await import("../../lib/polaris/peth-map-fill.ts");
const { POLARIS_MAP_LAYOUT, PM, pmEdge, pethMapHolderName } = await import("../../lib/polaris/peth-map-layout.ts");
const { MAP_HOLDER, mapExact } = await import("../../lib/shared/protocol-map/types.ts");
const { mapEdgeBox, mapLineCrosses, mapPhoneOrder, mapPlaces, mapStarLines, mapStarNothingUnused } = await import(
  "../../lib/shared/protocol-map/star.ts"
);

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));

const T = (symbol, address) => ({ symbol, address });
const R = (summary) => () => ({ kind: "chain-derived", summary });
const CTX = {
  chain: "sepolia",
  peth: T("pETH", "0x07ea2ff889e6228cded329a09f66e370f12c705e"),
  fpeth: T("fpETH", "0x94220c1c340336527c719bcf06067ca7769ac185"),
  vpeth: T("vpETH", "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e"),
  svpeth: T("svpETH", "0x7b118bd63bbe9023a2a509cecd48bc283d150539"),
  weth: T("WETH", "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89"),
  others: {},
  marketSymbol: { usdp: "USDp", goldp: "GOLDp" },
  venueLabel: {},
  timelineHref: (id) => `/sepolia/polaris/peth/x?map=${encodeURIComponent(id)}`,
  receipts: {
    held: R("held"),
    cdpTotal: R("cdpTotal"),
    cdp: R("cdp"),
    spTotal: R("spTotal"),
    sp: R("sp"),
    loanTotal: R("loanTotal"),
    loan: R("loan"),
    lpTotal: R("lpTotal"),
    lp: R("lp"),
  },
};

const fillOf = (name) => buildPethMapFill(fx(name), CTX);
const amounts = (xs) => Object.fromEntries(xs.map((a) => [a.asset, mapExact(a)]));

for (const name of ["map-c513", "map-c513.shape2-synthetic"])
  test(`c513's boxes (${name}): the places it dealt with directly, no ETH, curve or fee-router box`, () => {
    const places = mapPlaces(POLARIS_MAP_LAYOUT, fillOf(name), false);
    assert.deepEqual(
      places.map((p) => p.id),
      [PM.zap, PM.outside, PM.pools, PM.svpeth],
    );
    for (const id of [PM.eth, PM.curve, PM.fee]) assert.ok(!places.some((p) => p.id === id), id);
    const zap = places.find((p) => p.id === PM.zap);
    // The WETH paid into the zap is "from this address" in the zap's box.
    assert.equal(amounts(zap.fromHolder).WETH, "70");
    assert.equal(amounts(zap.toHolder).pETH, "31.786698396948795008");
    assert.equal(zap.rows, 4);
    // Every ETH and WETH edge counts at the zap.
    assert.deepEqual(mapEdgeBox(POLARIS_MAP_LAYOUT.edges.find((e) => e.id === pmEdge(PM.eth, PM.zap))), {
      node: PM.zap,
      toHolder: false,
    });
    // The zap's trade through the curve and the curve's fee count at no box.
    for (const id of [pmEdge(PM.zap, PM.curve), pmEdge(PM.curve, PM.fee)])
      assert.equal(mapEdgeBox(POLARIS_MAP_LAYOUT.edges.find((e) => e.id === id)), null, id);
  });

test("the zap's box carries the via line, with the curve's fee from the data", () => {
  const f = fillOf("map-c513");
  const via = f.nodes[PM.zap].lines.filter((l) => l.via);
  assert.equal(via.length, 1);
  assert.equal(via[0].text, "via the bonding curve, which mints and burns pETH;");
  assert.equal(via[0].after, "in fees went to the fee router");
  assert.deepEqual(amounts(via[0].amounts), { pETH: "0.363701755726164583" });
  // The fee is the curve's fee arrow's, all of it through the zap here.
  assert.deepEqual(amounts(via[0].amounts), amounts(f.edges[pmEdge(PM.curve, PM.fee)].amounts));
  assert.match(via[0].amounts[0].receipt.summary, /through|zaps/);
  // No curve box, so no fee line there.
  assert.equal(f.nodes[PM.curve]?.lines.some((l) => l.via) ?? false, false);
});

test("a two-way place sits on the side of its larger flow", () => {
  const [c513, d38] = ["map-c513", "map-38d7"].map((n) => mapPlaces(POLARIS_MAP_LAYOUT, fillOf(n), false));
  const side = (ps, id) => ps.find((p) => p.id === id).side;
  // c513 received about 83.7 tokens from the zap and sent it about 72.1: left.
  assert.equal(side(c513, PM.zap), "left");
  const zap = c513.find((p) => p.id === PM.zap);
  assert.ok(zap.inward && zap.outward, "both arrowheads");
  // 38d7 received about 20.2 and sent 30 WETH: right.
  assert.equal(side(d38, PM.zap), "right");
  // One-way places: received from on the left, sent to on the right.
  assert.equal(side(c513, PM.outside), "left");
  assert.equal(side(c513, PM.pools), "right");
  assert.equal(side(c513, PM.svpeth), "right");
});

test("the phone's list: the places sent to first, then those received from", () => {
  const places = mapPlaces(POLARIS_MAP_LAYOUT, fillOf("map-c513"), false);
  assert.deepEqual(
    mapPhoneOrder(places).map((p) => p.id),
    [PM.pools, PM.svpeth, PM.zap, PM.outside],
  );
});

test("show unused routes: every place an edge can count at, the unused ones marked", () => {
  const f = fillOf("map-c513");
  const all = mapPlaces(POLARIS_MAP_LAYOUT, f, true);
  assert.ok(!all.some((p) => [PM.eth, PM.fee, MAP_HOLDER].includes(p.id)));
  assert.ok(all.find((p) => p.id === PM.curve).used === false);
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, f), false);
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, { ...f, edgesUnknown: true }), true);
});

test("lines run in the gutters: none crosses a box, however the boxes stack", () => {
  const holder = { x: 340, y: 120, w: 240, h: 200 };
  // Tall and short boxes, above, beside and below the address.
  const col = (x, hs) => {
    let y = 0;
    return hs.map((h) => {
      const r = { x, y, w: 260, h };
      y += h + 16;
      return r;
    });
  };
  const L = col(16, [220, 80, 140]);
  const Rt = col(644, [60, 60, 60, 300, 40]);
  const boxes = [
    ...L.map((r, i) => ({ id: `l${i}`, side: "left", r, atHolder: true, atBox: i === 0 })),
    ...Rt.map((r, i) => ({ id: `r${i}`, side: "right", r, atHolder: false, atBox: true })),
  ];
  const lines = mapStarLines(holder, boxes);
  assert.equal(lines.length, boxes.length);
  const rects = [holder, ...L, ...Rt];
  for (const ln of lines) for (const r of rects) assert.ok(!mapLineCrosses(ln, r), `${ln.id} crosses a box`);
  // Every line meets its box and the address at their facing edges.
  for (const ln of lines) {
    const b = boxes.find((x) => x.id === ln.id);
    const [x0] = ln.points[0];
    const [x1] = ln.points[ln.points.length - 1];
    assert.equal(x0, b.side === "left" ? b.r.x + b.r.w : b.r.x);
    assert.equal(x1, b.side === "left" ? holder.x : holder.x + holder.w);
  }
  // A line through a box is caught.
  assert.ok(
    mapLineCrosses(
      {
        points: [
          [0, 50],
          [700, 50],
        ],
      },
      Rt[0],
    ),
  );
});

// ── The rendered map ────────────────────────────────────────────────────────

const ssr = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-peth-map.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
).html;

test("rendered: the phone list's rows, the address first, in the drawing's order", () => {
  const order = [...ssr.matchAll(/data-map-phone-place="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, [MAP_HOLDER, PM.pools, PM.svpeth, PM.zap, PM.outside]);
  assert.match(ssr, />Show map<\/button>/);
});

test("rendered: the address's box is its face, named for a screen reader, with no address text", () => {
  const name = pethMapHolderName("0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2");
  assert.equal(name, "This address, 0xc513…acc2");
  const box = ssr.slice(ssr.indexOf(`data-map-node="${MAP_HOLDER}"`));
  assert.match(
    box,
    new RegExp(`^[^>]*>\\s*<span role="img" aria-label="${name}"[^>]*data-map-face=""><svg width="44"`),
  );
  const holderBox = box.slice(0, box.indexOf("data-map-column"));
  assert.doesNotMatch(holderBox.replace(/<[^>]+>/g, " "), /0xc513/);
  assert.match(holderBox, /holds now/);
  assert.match(holderBox, /All 11 transactions →/);
});

test("rendered: the drawing's boxes, the via line in the zap's, and no amount on a line", () => {
  const nodes = [...ssr.matchAll(/data-map-node="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nodes, [PM.zap, PM.outside, MAP_HOLDER, PM.pools, PM.svpeth]);
  assert.doesNotMatch(ssr, /data-map-receipt/);
  const zap = ssr.slice(ssr.indexOf(`data-map-node="${PM.zap}"`), ssr.indexOf(`data-map-node="${PM.outside}"`));
  assert.match(
    zap.replace(/<[^>]+>/g, ""),
    /via the bonding curve, which mints and burns pETH; 0\.36pETH in fees went to the fee router/,
  );
  assert.match(zap, /data-map-box-link="polaris:zap"[^>]*>4 tx →/);
  assert.match(zap, /from this address/);
  assert.match(zap, /to this address/);
});

test("in a browser: no line crosses a box, amounts sit in boxes, the zap's line has a head at each end", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("polaris-peth-map.dom.tsx");
    const html = `<!doctype html><html><head><style>body{margin:0;font:14px sans-serif}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    for (const width of [760, 1100]) {
      const { ctx, page } = await openPage(browser, { html, js });
      await page.setViewportSize({ width: width + 40, height: 1200 });
      await page.evaluate((w) => window.probe.render(w), width);
      await page.waitForSelector("[data-map-edge] polyline", { state: "attached" });
      await page.waitForTimeout(50);
      const got = await page.evaluate(() => {
        const frame = document.querySelector("[data-map-scroller] > div").getBoundingClientRect();
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - frame.left, y: r.top - frame.top, w: r.width, h: r.height };
        };
        const drawing = document.querySelector("[data-map-scroller]");
        return {
          boxes: [...drawing.querySelectorAll("[data-map-node]")].map((el) => ({
            id: el.getAttribute("data-map-node"),
            r: rect(el),
          })),
          lines: [...document.querySelectorAll("[data-map-edge]")].map((g) => ({
            id: g.getAttribute("data-map-edge"),
            heads: g.querySelectorAll("polygon").length,
            points: g
              .querySelector("polyline")
              .getAttribute("points")
              .split(" ")
              .map((p) => p.split(",").map(Number)),
          })),
          loose: [...drawing.querySelectorAll("[data-map-amount]")].filter((a) => !a.closest("[data-map-node]")).length,
          svgText: drawing.querySelectorAll("svg text, svg foreignObject").length,
        };
      });
      assert.deepEqual(
        got.lines.map((l) => l.id).sort(),
        [PM.zap, PM.outside, PM.pools, PM.svpeth].sort(),
        "one line per place",
      );
      for (const ln of got.lines)
        for (const b of got.boxes) assert.ok(!mapLineCrosses(ln, b.r), `${width}px: ${ln.id} crosses ${b.id}`);
      assert.equal(got.loose, 0, "every amount sits in a box");
      assert.equal(got.svgText, 0, "no words on a line");
      assert.equal(got.lines.find((l) => l.id === PM.zap).heads, 2, "the zap's line: a head at each end");
      assert.equal(got.lines.find((l) => l.id === PM.pools).heads, 1);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});
