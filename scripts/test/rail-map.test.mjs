// The rail map's shared rules, for every family that draws one (ui-jobs 944,
// 875): no route Rails can't see is ever said to be unused, in any view and
// in the rendered page; every line colour reads on the canvases; a path's
// corners; a group card's pills and chips fit. Each test loops over
// FAMILIES, Polaris first (its cases as polaris-rail-map.test.mjs had them),
// then each family registered after it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const S = await import("../../lib/shared/rail-map/layout.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");
const B = await import("../../lib/shared/rail-map/build.ts");
const T = await import("../../lib/shared/rail-map/tx.ts");

/** A family's render script's output, run once through tsx. */
const ssrOf = (script) => {
  let out = null;
  return () =>
    (out ??= JSON.parse(
      execFileSync(
        process.execPath,
        [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "--tsconfig", "tsconfig.json", script],
        { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
      ),
    ));
};

const polarisSsr = ssrOf("scripts/test/polaris-rail-map.render.mjs");
const liquitySsr = ssrOf("scripts/test/liquity-v2-rail-map.render.mjs");
/** The event pages' map (ui-jobs 947), both families in one run. */
const embedSsr = ssrOf("scripts/test/rail-event-map.render.mjs");

// ── The families ─────────────────────────────────────────────────────────────

/**
 * Each family: its fill, the models of its one-rule cases (label, model,
 * the route kinds its table makes blind there or null for every route, and
 * the view facts the rule read), its rendered cases, and the texts a group
 * card's pills and chips carry.
 */
const FAMILIES = [];

{
  const R = await import("../../lib/polaris/rail-map.ts");
  const { POLARIS_RAIL } = await import("../../lib/polaris/rail-map-family.ts");
  const { CTX, base513, c513 } = await import("./polaris-rail-map.ctx.mjs");
  const ZAP_TX = "0x27f53feba2d9e4a5f4e063e422f0e046f5c739d1d333937619adf0cf07652b99";
  const BOOT_TX = "0xc96f2196fd0c2d47a3eb94e9ed550ef81de8172639029bba75a06d738181c649";
  const ALWAYS = Object.entries(R.RAIL_NOT_COUNTED)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  const partial = { ...c513, total_rows: c513.rows.length + 40 };
  const gapAnswer = { ...c513, status: "incomplete", rows: null, protocol_rows: [] };
  FAMILIES.push({
    name: "Polaris",
    family: POLARIS_RAIL,
    minChecked: 80,
    cases: () =>
      [
        ["overview, zap_splits served", c513, null, ALWAYS],
        ["without zap_splits: the Splitter is blind", base513, null, [...ALWAYS, "splitter"]],
        ["a partial read", partial, null, ALWAYS],
        ["a gap answer: every route", gapAnswer, null, null],
        ["?tx, a Zap router transaction: DEX swaps blind too", c513, ZAP_TX, [...ALWAYS, "dex-swaps"]],
        ["?tx, a direct transaction", c513, BOOT_TX, ALWAYS],
        ["?tx, a Zap router transaction without zap_splits", base513, ZAP_TX, [...ALWAYS, "splitter", "dex-swaps"]],
        ["?tx on a partial read", partial, BOOT_TX, ALWAYS],
      ].map(([label, answer, tx, kinds]) => {
        const m = R.buildRailModel(answer, CTX, { tx });
        if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
        if (label.includes("Zap router")) assert.equal(m.tx?.zap, true, label);
        if (label.includes("direct")) assert.equal(m.tx?.zap, false, label);
        const facts = {
          gap: m.gap != null,
          one: m.tx != null,
          splitsServed: answer.rows?.some((x) => x.zap_splits !== undefined) ?? false,
          zapTx: m.tx?.zap === true,
        };
        return { label, model: m, kinds, facts };
      }),
    ssr: () => ({ ...polarisSsr(), ...embedSsr().polaris }),
    ssrCases: () => [
      // The event page's map (ui-jobs 947) beside the map page's views.
      ["embedBoot", ALWAYS],
      ["embedZap", [...ALWAYS, "dex-swaps"]],
      ["c513", ALWAYS],
      ["marketUsdp", ALWAYS],
      ["gap", "every"],
      ["gapMarketUsdp", "every"],
      ["txZap", [...ALWAYS, "dex-swaps"]],
      ["txBoot", ALWAYS],
    ],
    groupCase: "marketUsdp",
    groupView: "usdp",
    // The aria-labels of the table's routes on a counted map.
    tableAria: /^(save &amp; earn|lock into vepolar|borrow)/,
    // On a group's map, its Borrow and Save & earn (every route on a gap).
    groupDrawnMin: 2,
    cards: {
      one: ["Peg swap · 3 tx · via Zap router"],
      every: ["Peg swap · 12 tx · 3 via Zap router", "Borrow · 12 tx", "Save & earn · 12 tx"],
      names: ["Peg swap", "Borrow", "Save & earn"],
    },
  });
}

{
  const Q = await import("../../lib/liquity-v2/rail-map.ts");
  const { readFileSync } = await import("node:fs");
  const json = JSON.parse(
    readFileSync(new URL("../fixtures/liquity-v2-rail-map/sample.json", import.meta.url), "utf8"),
  );
  const ADDRESS = "0xaf87a69642e9c66cae994e2a85f26498a76aa30e";
  const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}/${ADDRESS}` };
  const borrowTx = json.rows.find((r) => r.routes.some((x) => x.route === "borrow:WETH")).tx_hash;
  const earnTx = json.rows.find((r) => r.routes.some((x) => x.route === "earn:wstETH")).tx_hash;
  const multiply = {
    ...json,
    not_counted: json.not_counted.filter((x) => x !== "via-multiply"),
    rows: json.rows.map((r, i) => ({ ...r, routes: r.routes.map((x) => ({ ...x, via_multiply: i % 3 === 0 })) })),
  };
  const ALWAYS = Object.entries(Q.LIQUITY_V2_RAIL.notCounted)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  FAMILIES.push({
    name: "Liquity V2",
    family: Q.LIQUITY_V2_RAIL,
    minChecked: 60,
    cases: () =>
      [
        ["overview, the sample", json, null, ALWAYS],
        ["a partial read", { ...json, total_rows: json.rows.length + 40 }, null, ALWAYS],
        ["Multiply served", multiply, null, ALWAYS],
        ["the route not served: every route", null, null, null],
        ["an ownership gap: every route", { ...json, status: "incomplete", flows: null, rows: null }, null, null],
        ["?tx, a Borrow transaction", json, borrowTx, ALWAYS],
        ["?tx, an Earn transaction", json, earnTx, ALWAYS],
        ["?tx on a partial read", { ...json, total_rows: json.rows.length + 40 }, borrowTx, ALWAYS],
      ].map(([label, raw, tx, kinds]) => {
        const answer = raw ? Q.liquityRailAnswer(raw) : Q.LIQUITY_RAIL_UNSERVED;
        const m = Q.buildLiquityRailModel(answer, CTX, { tx });
        if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
        const facts = {
          gap: m.gap != null,
          one: m.tx != null,
          multiplyServed: !answer.notCounted.includes("via-multiply") && m.gap == null,
        };
        return { label, model: m, kinds, facts };
      }),
    ssr: () => ({ ...liquitySsr(), ...embedSsr().liquity }),
    ssrCases: () => [
      ["embedBorrowBranchWeth", ALWAYS],
      ["embedEarnBranchWsteth", ALWAYS],
      ["sample", ALWAYS],
      ["branchWeth", ALWAYS],
      ["unserved", "every"],
      ["gapBranchWeth", "every"],
      ["txBorrow", ALWAYS],
      ["txBranchWeth", ALWAYS],
    ],
    groupCase: "branchWeth",
    groupView: "weth",
    tableAria: /^(surplus claim|stake &amp; vote|liquidity pools|DEX swaps)/,
    // On a branch's map, its Surplus claim (every route on a gap).
    groupDrawnMin: 1,
    cards: {
      one: ["Borrow · 3 tx"],
      every: ["Borrow · 12 tx · 3 via Multiply", "Earn · 12 tx", "Surplus claim · 12 tx"],
      names: ["Borrow", "Earn", "Surplus claim"],
    },
  });
}

// ── One route-state rule for every view (ui-jobs 944) ────────────────────────

/** The words that say a route was left unused: none of them may be said of a
 *  route Rails can't see. */
const UNUSED_WORDS = /did not use|not touched|not in this transaction|not in the newest/i;

for (const F of FAMILIES) {
  const f = F.family;
  const routeIdOf = (t) => f.trackRouteId?.(t) ?? t;

  test(`${F.name} one rule: no route on the not-counted table is ever said to be unused, in any view`, () => {
    let checked = 0;
    for (const { label, model: m, kinds, facts } of F.cases()) {
      const blind = (r) => kinds == null || kinds.includes(r.kind);
      // Every view the model serves: the overview, then each group's map.
      for (const view of [null, ...f.groups.map((x) => x.key)]) {
        const v = f.view(view);
        const drawn = new Set([
          ...v.tracks.map((t) => routeIdOf(t.route)),
          ...v.cards.flatMap((c) => f.groupRoutes.map((k) => `${k}:${c.market}`)),
          ...(view ? f.groupRoutes.map((k) => `${k}:${view}`) : []),
        ]);
        for (const id of drawn) {
          const r = m.routes[id];
          if (!r || !blind(r)) continue;
          const where = `${label}, ${view ?? "overview"}, ${id}`;
          assert.ok(r.state === "used" || r.state === "not-counted", `${where}: ${r.state}`);
          assert.equal(r.blind != null, r.state === "not-counted", `${where}: blind is the decision's`);
          assert.deepEqual(
            D.railDecide(f, r.kind, r.txs.length, facts),
            { state: r.state, blind: r.blind },
            `${where}: the model holds the one rule's answer`,
          );
          assert.doesNotMatch(r.status, UNUSED_WORDS, `${where}: status`);
          for (const n of r.notes) assert.doesNotMatch(n, UNUSED_WORDS, `${where}: pop-up line`);
          // A not-counted route has no pill (ui-jobs 947); a counted one's
          // pill is its count.
          if (r.state === "not-counted") assert.equal(D.railPillOrChip(r), null, `${where}: no pill`);
          else assert.doesNotMatch(D.railPillOrChip(r), UNUSED_WORDS, `${where}: pill`);
          checked++;
        }
        // Each drawn stretch of such a route.
        for (const t of v.tracks) {
          const r = m.routes[routeIdOf(t.route)];
          if (!r || !blind(r) || t.route.startsWith(f.groupTrackPrefix)) continue;
          const s = B.railTrackStateOf(m, t.route, f.groupTrackPrefix, f.groupRoutes, (idle) =>
            f.trackState?.(m, t.route, idle),
          );
          assert.ok(s === "used" || s === "not-counted", `${label}, ${view ?? "overview"}, stretch ${t.route}: ${s}`);
        }
      }
    }
    assert.ok(checked > F.minChecked, `checked ${checked}`);
  });

  test(`${F.name} one rule, rendered: the not-counted routes' stretches, pills and chips on the overview, a group, a gap and ?tx`, () => {
    const SSR = F.ssr();
    const EVERY = [...new Set(Object.keys(F.cases()[0].model.routes).map((id) => id.split(":")[0]))];
    assert.match(SSR[F.groupCase], new RegExp(`data-rail-view="${F.groupView}"`), "the group's map");
    for (const [name, k] of F.ssrCases()) {
      const kinds = k === "every" ? EVERY : k;
      const html = SSR[name];
      let drawn = 0;
      for (const m of html.matchAll(/data-rail-(?:route|chip)="([^"]+)" data-rail-state="([^"]+)"/g)) {
        const kind = m[1].split(":")[0];
        if (!kinds.includes(kind)) continue;
        assert.ok(m[2] === "used" || m[2] === "not-counted", `${name}: ${m[1]} drawn ${m[2]}`);
        drawn++;
      }
      // Each table route the view draws: all of them on the overview; on a
      // group's map, the family's minimum (every route on a gap).
      const isGroup = /market|branch/i.test(name);
      assert.ok(drawn >= (isGroup ? F.groupDrawnMin : kinds.length), `${name}: ${drawn} drawn`);
      for (const m of html.matchAll(/aria-label="open ([^"]+)"/g)) {
        if (!name.startsWith("gap") && !F.tableAria.test(m[1])) continue;
        assert.doesNotMatch(m[1], UNUSED_WORDS, `${name}: ${m[1]}`);
      }
    }
  });
}

// ── Contrast of the line colours (ui-jobs 944) ───────────────────────────────

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

for (const F of FAMILIES) {
  const LINES = [...Object.entries(F.family.lines), ...F.family.groups.map((m) => [`market:${m.key}`, m.colour])];

  test(`${F.name} contrast: every line's text shade reads at 4.5:1 on the light and dark canvases`, () => {
    for (const [name, c] of LINES) {
      for (const bg of S.RAIL_CANVAS.light) {
        const r = contrast(c.ink ?? c.light, bg);
        assert.ok(r >= 4.5, `${name} ink ${c.ink ?? c.light} on ${bg}: ${r.toFixed(2)}`);
      }
      for (const bg of S.RAIL_CANVAS.dark) {
        const r = contrast(c.dark, bg);
        assert.ok(r >= 4.5, `${name} ${c.dark} on ${bg}: ${r.toFixed(2)}`);
      }
    }
  });

  test(`${F.name} contrast: a used line reaches 3:1 in both themes, a pale one through its casing`, () => {
    for (const [name, c] of LINES) {
      for (const bg of S.RAIL_CANVAS.light) {
        const line = contrast(c.light, bg);
        const casing = c.cased ? contrast(c.ink ?? c.light, bg) : 0;
        assert.ok(
          Math.max(line, casing) >= 3,
          `${name} on ${bg}: line ${line.toFixed(2)}, casing ${casing.toFixed(2)}`,
        );
        if (line < 3) assert.ok(c.cased && c.ink, `${name}: a pale line carries a casing`);
      }
      for (const bg of S.RAIL_CANVAS.dark) assert.ok(contrast(c.dark, bg) >= 3, `${name} ${c.dark} on ${bg}`);
    }
    // A used Outside line reads apart from the idle grey on the light canvas.
    assert.ok(contrast(F.family.lines.outside.light, "#a3abb8") >= 1.5, "Outside apart from idle");
  });
}

// ── The line grammar (Miles, 3 Dec 2026, ui-jobs 947) ───────────────────────

for (const F of FAMILIES) {
  test(`${F.name} line grammar: not touched is solid idle grey, not counted dotted in its faded ink`, () => {
    const SSR = F.ssr();
    let untouched = 0;
    let blind = 0;
    for (const [name] of F.ssrCases()) {
      for (const m of SSR[name].matchAll(/data-rail-state="(untouched|not-counted)"><path ([^>]*)>/g)) {
        if (m[1] === "untouched") {
          assert.match(m[2], /stroke="var\(--rail-idle\)"/, `${name}: untouched stroke`);
          assert.doesNotMatch(m[2], /stroke-dasharray/, `${name}: untouched is solid`);
          untouched++;
        } else {
          assert.match(m[2], /stroke-dasharray="0.1 8"/, `${name}: not counted is dotted`);
          assert.match(m[2], /stroke-opacity="0.45"/, `${name}: in the faded ink`);
          assert.match(m[2], /stroke-linecap="round"/, `${name}: round dots`);
          blind++;
        }
      }
      for (const m of SSR[name].matchAll(
        /data-rail-lane="[^"]+"(?: data-rail-touched="")?(?: data-rail-faded="")?><path ([^>]*)>/g,
      )) {
        if (/var\(--rail-idle\)/.test(m[1])) assert.doesNotMatch(m[1], /stroke-dasharray/, `${name}: untouched flow`);
        if (/stroke-opacity="0.45"/.test(m[1]))
          assert.match(m[1], /stroke-dasharray="0.1 5"/, `${name}: not-counted flow`);
      }
    }
    assert.ok(untouched > 0 && blind > 0, `untouched ${untouched}, not counted ${blind}`);
  });
}

// ── Words clear of each other and of the lines (ui-jobs 947) ────────────────

/** About where a label's words sit: a box from its baseline up, its width
 *  from the characters at its size (a zone's name is capitals, spaced). */
const textBox = (id, text, [x, y], anchor, perChar, size) => {
  const w = text.length * perChar;
  const x0 = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
  return { id, x0, x1: x0 + w, y0: y - size, y1: y + 2 };
};
const boxesMeet = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

for (const F of FAMILIES) {
  test(`${F.name} layout: no label's words run into another's, and no line runs through a zone's name`, () => {
    for (const key of [null, ...F.family.groups.map((g) => g.key)]) {
      const v = F.family.view(key);
      const where = key ?? "overview";
      const zones = v.zones.map((z) => textBox(`zone ${z.id}`, z.label, z.labelAt, z.anchor, 8.2, 11));
      const words = [
        ...zones,
        ...v.lanes.filter((l) => l.label).map((l) => textBox(`lane ${l.id}`, l.label, l.labelAt, l.anchor, 6.4, 12)),
        ...v.tracks
          .filter((t) => t.name)
          .map((t) => textBox(`name ${t.route}`, t.name.text, t.name.at, "start", 7, 13)),
        ...v.stations
          .filter((s) => s.shape === "dot" && s.labelAt)
          .map((s) => textBox(`station ${s.id}`, s.label, s.labelAt, s.anchor, 7, 13)),
      ];
      for (let i = 0; i < words.length; i++)
        for (let j = i + 1; j < words.length; j++)
          assert.ok(!boxesMeet(words[i], words[j]), `${where}: ${words[i].id} and ${words[j].id}`);
      const lines = [
        ...v.lanes.map((l) => [`lane ${l.id}`, l.points]),
        ...v.tracks.map((t) => [`track ${t.route}`, t.points]),
      ];
      for (const [id, pts] of lines)
        for (let k = 1; k < pts.length; k++) {
          const [[ax, ay], [bx, by]] = [pts[k - 1], pts[k]];
          const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
          for (let s = 0; s <= n; s++) {
            const [x, y] = [ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n];
            for (const z of zones)
              assert.ok(
                !(x > z.x0 - 3 && x < z.x1 + 3 && y > z.y0 && y < z.y1),
                `${where}: ${id} runs through ${z.id}'s name at ${x},${y}`,
              );
          }
        }
    }
  });
}

// ── Paths and a group card's pills and chips ────────────────────────────────

test("railPathD rounds a corner and keeps straight runs straight", () => {
  assert.equal(
    S.railPathD([
      [0, 0],
      [10, 0],
    ]),
    "M 0 0 L 10 0",
  );
  const d = S.railPathD(
    [
      [0, 100],
      [0, 0],
      [100, 0],
    ],
    14,
  );
  assert.match(d, /^M 0 100 L 0 14 Q 0 0 14 0 L 100 0$/);
});

for (const F of FAMILIES)
  test(`${F.name} layout: a group card's used pills fit along its top border, its other chips on one row inside (ui-jobs 944)`, () => {
    for (const c of F.family.view(null).cards) {
      // One route used: its pill on the border.
      assert.deepEqual(S.railBorderPlaces(F.cards.one, c.w), [18]);
      // Every route used, at a two-digit count: those the border has room
      // for, in order; the rest inside, on the card's rows.
      const pills = F.cards.every;
      const at = S.railBorderPlaces(pills, c.w);
      assert.ok(at[0] != null, "the first rests on the border");
      pills.forEach((t, i) => {
        if (at[i] != null) assert.ok(at[i] + S.railPillWidth(t) <= c.w - 16, `${c.market}: ${t} before the corner`);
      });
      const rest = pills.filter((_, i) => at[i] == null);
      for (const p of S.railChipPlaces(rest, c.w - 34))
        assert.ok(S.RAIL_CHIP_TOP + p.row * S.RAIL_CHIP_STEP + 20 <= c.h - 6, `${c.market}: ${rest} inside the card`);
      // None used: the names inside, clear of the map button (34 wide).
      const places = S.railChipPlaces(F.cards.names, c.w - 34);
      for (const p of places) {
        assert.equal(p.row, 0, `${c.market}: one row`);
        assert.ok(p.x + p.w <= c.w - 34 - S.RAIL_CHIP_INSET);
      }
      assert.ok(S.RAIL_CHIP_TOP + 20 <= c.h - 6, "the row sits inside the card");
    }
  });

// ── The event page's map (ui-jobs 947) ──────────────────────────────────────

test("event map: its transaction's view, its route lit with its count, the rest faded, and a link to the map page", () => {
  const E = embedSsr();
  const cases = [
    [
      E.liquity.embedBorrowBranchWeth,
      "weth",
      "borrow:weth",
      "/ethereum/liquity-v2/map/0xaf87a69642e9c66cae994e2a85f26498a76aa30e?branch=weth&amp;tx=",
    ],
    [
      E.liquity.embedEarnBranchWsteth,
      "wsteth",
      "earn:wsteth",
      "/ethereum/liquity-v2/map/0xaf87a69642e9c66cae994e2a85f26498a76aa30e?branch=wsteth&amp;tx=",
    ],
    [
      E.polaris.embedBoot,
      "overview",
      "bootstrap",
      "/sepolia/polaris/map/0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2?tx=",
    ],
  ];
  for (const [html, view, route, href] of cases) {
    assert.match(html, /data-anatomy="O13\.6"/);
    assert.match(html, new RegExp(`data-rail-view="${view}"`), view);
    assert.match(html, new RegExp(`data-rail-pill="${route}"[^>]*>(?:<[^>]+>)*1 tx<`), `${route}: 1 tx`);
    assert.match(html, /data-rail-state="faded"/, "the rest faded");
    assert.doesNotMatch(html, /data-rail-state="untouched"/, "nothing drawn as not touched");
    assert.ok(html.includes(`href="${href}`), `the link opens the map page's ?tx view: ${href}`);
    assert.match(html, />full map →</);
    // The event page names the transaction: no strip, no back link.
    assert.doesNotMatch(html, /data-rail-tx=|data-rail-back|data-rail-tx-notice/);
  }
});

test("event map: a failed read, a gap answer and a hash the answer does not hold say so in a line, with no map", () => {
  const E = embedSsr();
  const lines = [
    [E.liquity.embedUnserved, "unserved", D.railGapLine("unserved")],
    [E.liquity.embedUnread, "unread", "The index did not answer for this map. Reload to try again."],
    [E.liquity.embedUnknown, "not-read", "This transaction is not in what Rails read for this address."],
    [E.polaris.embedGap, "reading", D.railGapLine("reading")],
    [E.polaris.embedUnread, "unread", "The index did not answer for this map. Reload to try again."],
  ];
  for (const [html, kind, words] of lines) {
    assert.ok(html.includes(`data-rail-event-map-line="${kind}">${words.replace(/’/g, "’")}`), `${kind}: ${words}`);
    assert.doesNotMatch(html, /data-rail-svg/, `${kind}: no map`);
    assert.match(html, /data-rail-event-map-open/, `${kind}: the map page's link stays`);
  }
  // A hash the answer does not hold keeps the page's branch on its link.
  assert.match(E.liquity.embedUnknown, /map\/0xaf87a69642e9c66cae994e2a85f26498a76aa30e\?branch=weth&amp;tx=0xabab/);
});

test("event map: the view is the one group its used routes sit in, else the overview", () => {
  const r = (state, market) => ({ state, market });
  assert.equal(T.railEmbedGroup({ a: r("used", "reth"), b: r("faded", "weth") }, null), "reth");
  assert.equal(T.railEmbedGroup({ a: r("used", "reth"), b: r("used", null) }, "reth"), null, "a route off every group");
  assert.equal(T.railEmbedGroup({ a: r("used", "reth"), b: r("used", "weth") }, "reth"), null, "two groups");
  assert.equal(T.railEmbedGroup({ a: r("faded", "reth") }, "weth"), "weth", "none used: the page's");
});
