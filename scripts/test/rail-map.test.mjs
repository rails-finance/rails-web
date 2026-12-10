// The rail map's shared rules, for every family that draws one (ui-jobs 944,
// 875, 948): no route Rails can't see is ever said to be unused, in any view,
// the gathered stub included, and in the rendered page; every line colour,
// each group's shades, the loop and the flows' sage read on the canvases; a
// route has one colour in every view; a path's corners; and the overview's
// grammar: no label over a line, a station, another label or a zone's
// edge, no two bundles crossing, the stub there exactly when a group has no
// counted use, at one group, seven, and seven opened. Each test loops over
// FAMILIES, Polaris first (its cases as polaris-rail-map.test.mjs had them),
// then each family registered after it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
const W = await import("../../lib/shared/rail-map/route-filter-words.ts");
const { railOneMapEach } = await import("./rail-map-panel.mjs");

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
const aaveSsr = ssrOf("scripts/test/aave-v3-rail-map.render.mjs");
const morphoSsr = ssrOf("scripts/test/morpho-rail-map.render.mjs");
const sparkSsr = ssrOf("scripts/test/spark-rail-map.render.mjs");
const { railGroupRoutesOf } = await import("../../lib/shared/rail-map/family.ts");

// ── The families ─────────────────────────────────────────────────────────────

/**
 * Each family: its fill, the models of its one-rule cases (label, model,
 * the route kinds its table makes blind there or null for every route, and
 * the view facts the rule read), its rendered cases, and a group's routes
 * seen on the overview and on the group's map.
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
        ["?tx, a Swap router transaction: DEX swaps blind too", c513, ZAP_TX, [...ALWAYS, "dex-swaps"]],
        ["?tx, a direct transaction", c513, BOOT_TX, ALWAYS],
        ["?tx, a Swap router transaction without zap_splits", base513, ZAP_TX, [...ALWAYS, "splitter", "dex-swaps"]],
        ["?tx on a partial read", partial, BOOT_TX, ALWAYS],
      ].map(([label, answer, tx, kinds]) => {
        const m = R.buildRailModel(answer, CTX, { tx });
        if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
        if (label.includes("Swap router")) assert.equal(m.tx?.zap, true, label);
        if (label.includes("direct")) assert.equal(m.tx?.zap, false, label);
        const facts = {
          gap: m.gap != null,
          one: m.tx != null,
          splitsServed: answer.rows?.some((x) => x.zap_splits !== undefined) ?? false,
          zapTx: m.tx?.zap === true,
        };
        return { label, model: m, kinds, facts };
      }),
    ssr: () => railOneMapEach({ ...polarisSsr(), ...embedSsr().polaris }),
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
    sameColour: ["c513", "marketUsdp", ["peg-swap:usdp", "borrow:usdp", "save-earn:usdp"]],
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
        ["?tx, the route's answer with the summary", Q.liquityRailTxJson(json, earnTx), earnTx, ALWAYS],
        ["?tx, the route's answer without it", Q.liquityRailTxJson(json, earnTx, "none"), earnTx, ALWAYS],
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
    ssr: () => railOneMapEach({ ...liquitySsr(), ...embedSsr().liquity }),
    ssrCases: () => [
      ["embedBorrowBranchWeth", ALWAYS],
      ["embedEarnBranchWsteth", ALWAYS],
      ["embedEarnBranchWstethNoSummary", ALWAYS],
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
    sameColour: ["sample", "branchWeth", ["borrow:weth", "earn:weth", "surplus:weth"]],
  });
}

{
  const A = await import("../../lib/aave-v3/rail-map.ts");
  const AF = await import("../../lib/aave-v3/rail-map-family.ts");
  const fixture = (name) =>
    JSON.parse(readFileSync(new URL(`../fixtures/aave-v3-rail-map/${name}.json`, import.meta.url), "utf8"));
  const json = fixture("sample");
  // The page's reserves: the roster, each delegate on its debt.
  const reserves = AF.aaveRailReserves(json._markets, [], {
    [`core:${json.footpaths[0].reserve}`]: [json.footpaths[0].delegate.slice(0, 6)],
  });
  const ctx = {
    reserves,
    tokens: json._tokens,
    emodeLabels: json._markets.emode,
    positionHref: (m) => `/ethereum/aave-v3/${json.address}?market=${m}`,
  };
  const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;
  const ALWAYS = Object.entries(AF.AAVE_NOT_COUNTED)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  const partial = { ...json, total_rows: json.rows.length + 40 };
  FAMILIES.push({
    name: "Aave V3",
    family: AF.aaveRailFamily(reserves),
    minChecked: 40,
    cases: () =>
      [
        ["overview, the sample", json, null, ALWAYS],
        ["a partial read", partial, null, ALWAYS],
        ["too heavy: every route", fixture("too-heavy"), null, null],
        ["the route not served: every route", null, null, null],
        ["?tx, a liquidation", json, liquidation, ALWAYS],
        ["?tx on a partial read", partial, liquidation, ALWAYS],
      ].map(([label, raw, tx, kinds]) => {
        const answer = raw ? A.aaveRailAnswer(raw) : A.AAVE_RAIL_UNSERVED;
        const m = A.buildAaveRailModel(answer, ctx, { tx });
        if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
        return { label, model: m, kinds, facts: { gap: m.gap != null, one: m.tx != null } };
      }),
    ssr: () => railOneMapEach(aaveSsr()),
    ssrCases: () => [
      ["sample", ALWAYS],
      ["reserveCoreWeth", ALWAYS],
      ["unserved", "every"],
      ["tooHeavy", "every"],
      ["gapReserveCoreWeth", "every"],
      ["txLiquidation", ALWAYS],
      ["txReserveCoreWeth", ALWAYS],
      ["txTransfer", ALWAYS],
    ],
    groupCase: "reserveCoreWeth",
    groupView: "core-weth",
    tableAria: /^(rewards|as liquidator|flash loans)/,
    // A reserve's map draws none of the table's routes (every route on a gap).
    groupDrawnMin: 0,
    sameColour: ["sample", "reserveCoreWeth", ["supply:core-weth", "borrow:core-weth"]],
  });
}

{
  // SparkLend: Aave V3's family on SparkLend's deployment, one market.
  const A = await import("../../lib/aave-v3/rail-map.ts");
  const SP = await import("../../lib/spark/rail-map.ts");
  const SF = await import("../../lib/spark/rail-map-family.ts");
  const AF = await import("../../lib/aave-v3/rail-map-family.ts");
  const fixture = (name) =>
    JSON.parse(readFileSync(new URL(`../fixtures/spark-rail-map/${name}.json`, import.meta.url), "utf8"));
  const json = fixture("borrower");
  const delegate = fixture("delegate");
  // One family over the roster, with the delegate on USDT's debt.
  const reserves = SF.sparkRailReserves(json._markets, [], {
    [`spark:${delegate.footpaths[0].reserve}`]: [A.aaveShort(delegate.footpaths[0].delegate)],
  });
  const ctx = {
    reserves,
    tokens: { ...json._tokens, ...delegate._tokens },
    emodeLabels: json._markets.emode,
    positionHref: () => `/ethereum/spark/${json.address}`,
  };
  const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;
  const ALWAYS = Object.entries(AF.AAVE_NOT_COUNTED)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  const partial = { ...json, total_rows: json.rows.length + 40 };
  FAMILIES.push({
    name: "SparkLend",
    family: SF.sparkRailFamily(reserves),
    minChecked: 30,
    cases: () =>
      [
        ["overview, the borrower", json, null, ALWAYS],
        ["the delegate", delegate, null, ALWAYS],
        ["a partial read", partial, null, ALWAYS],
        ["too heavy: every route", fixture("too-heavy"), null, null],
        ["the route not served: every route", null, null, null],
        ["?tx, a liquidation", json, liquidation, ALWAYS],
        ["?tx on a partial read", partial, liquidation, ALWAYS],
      ].map(([label, raw, tx, kinds]) => {
        const answer = raw ? SP.sparkRailAnswer(raw) : A.AAVE_RAIL_UNSERVED;
        const m = SP.buildSparkRailModel(answer, ctx, { tx });
        if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
        return { label, model: m, kinds, facts: { gap: m.gap != null, one: m.tx != null } };
      }),
    ssr: () => railOneMapEach(sparkSsr()),
    ssrCases: () => [
      ["sample", ALWAYS],
      ["supplier", ALWAYS],
      ["delegate", ALWAYS],
      ["settings", ALWAYS],
      ["transfers", ALWAYS],
      ["reserveSparkWeth", ALWAYS],
      ["reserveSparkUsdt", ALWAYS],
      ["unserved", "every"],
      ["tooHeavy", "every"],
      ["gapReserveSparkWeth", "every"],
      ["txLiquidation", ALWAYS],
      ["txReserveSparkWeth", ALWAYS],
      ["txGateway", ALWAYS],
    ],
    groupCase: "reserveSparkWeth",
    groupView: "spark-weth",
    tableAria: /^(rewards|as liquidator|flash loans)/,
    groupDrawnMin: 0,
    sameColour: ["sample", "reserveSparkWeth", ["supply:spark-weth", "borrow:spark-weth"]],
  });
}

{
  const M = await import("../../lib/morpho/rail-map.ts");
  const MA = await import("../../lib/morpho/rail-map-answer.ts");
  const MF = await import("../../lib/morpho/rail-map-family.ts");
  const fixture = (name) =>
    JSON.parse(readFileSync(new URL(`../fixtures/morpho-rail-map/${name}.json`, import.meta.url), "utf8"));
  const json = fixture("borrower");
  const vault = fixture("vault");
  // One family over the borrower's markets and the holder's vault, so the
  // shared rules see both kinds of group.
  const groups = [...M.morphoRailGroups(MA.morphoRailAnswer(json)), ...M.morphoRailGroups(MA.morphoRailAnswer(vault))];
  const ctx = { groups, positionHref: (id) => `/ethereum/morpho/${id}-${json.address}`, vaultHref: (v) => `/v/${v}` };
  const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;
  const ALWAYS = Object.entries(MF.MORPHO_NOT_COUNTED)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  const partial = { ...json, total_rows: json.rows.length + 40 };
  const both = {
    ...json,
    rows: [...json.rows, ...vault.rows],
    vaults: vault.vaults,
    markets: [...json.markets, ...vault.markets],
    route_totals: { ...json.route_totals, ...vault.route_totals },
    total_rows: json.rows.length + vault.rows.length,
  };
  // A map with no vault draws no Other addresses.
  const MARKETS_ONLY = ALWAYS.filter((k) => k !== "transfers");
  const unservedVaults = { ...both, not_counted: [...both.not_counted, "vaults"] };
  FAMILIES.push({
    name: "Morpho",
    family: MF.morphoRailFamily(groups),
    minChecked: 40,
    cases: () =>
      [
        ["overview, the borrower and the vault", both, null, ALWAYS],
        ["vaults not counted", { ...unservedVaults, rows: json.rows }, null, [...ALWAYS, "deposit", "withdraw"]],
        ["a partial read", partial, null, ALWAYS],
        ["too heavy: every route", fixture("too-heavy"), null, null],
        ["the route not served: every route", null, null, null],
        ["?tx, a liquidation", both, liquidation, ALWAYS],
        ["?tx on a partial read", partial, liquidation, ALWAYS],
      ].map(([label, raw, tx, kinds]) => {
        const answer = raw ? MA.morphoRailAnswer(raw) : MA.MORPHO_RAIL_UNSERVED;
        const m = M.buildMorphoRailModel(answer, ctx, { tx });
        if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
        return {
          label,
          model: m,
          kinds,
          facts: { gap: m.gap != null, one: m.tx != null, vaultsServed: !answer.notCounted.includes("vaults") },
        };
      }),
    ssr: () => railOneMapEach(morphoSsr()),
    ssrCases: () => [
      ["sample", ALWAYS],
      ["borrower", MARKETS_ONLY],
      ["supplier", MARKETS_ONLY],
      ["marketWsteth", ALWAYS],
      ["vault", ALWAYS],
      // Its vaults' routes not counted: each vault's zone draws them.
      ["vaultUnserved", ALWAYS],
      ["groupVaultSteak", ALWAYS],
      // Too heavy and not served list no market or vault: the line alone,
      // no map (morpho-rail-map.test.mjs's gap rule).
      ["gapMarketWsteth", "every"],
      ["txLiquidation", MARKETS_ONLY],
      ["txMarketWsteth", ALWAYS],
      ["txVaultLiquidator", ALWAYS],
      ["txSampleVault", ALWAYS],
    ],
    groupCase: "marketWsteth",
    groupView: "usdc-wsteth-86",
    tableAria: /^(flash loans|other addresses)/,
    // A market's map draws none of the table's routes (every route on a gap).
    groupDrawnMin: 0,
    sameColour: [
      "borrower",
      "marketWsteth",
      ["supply:usdc-wsteth-86", "borrow:usdc-wsteth-86", "collateral:usdc-wsteth-86"],
    ],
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
      // Every view the model serves: the overview, its gathered groups
      // shut and opened, then each group's map.
      const views = [[null, false], [null, true], ...f.groups.map((x) => [x.key, false])];
      for (const [view, opened] of views) {
        const v = f.view(view, B.railViewStateOf(m, f.groups, f.groupRoutes, opened));
        // The stub's pop-up lists each of its groups' routes with its status.
        const drawn = new Set([
          ...v.tracks.map((t) => routeIdOf(t.route)),
          ...S.railStubsOf(v)
            .flatMap((st) => st.groups)
            .flatMap((g) => f.groupRoutes.map((k) => `${k}:${g}`)),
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
          // A not-counted route has no marker (ui-jobs 947, 960); a counted
          // one's markers are its count.
          if (r.state === "not-counted") assert.deepEqual(D.railMarksOf(r), [], `${where}: no marker`);
          else if (r.count) assert.doesNotMatch(r.count, UNUSED_WORDS, `${where}: count`);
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
      // Each table route the view draws: all of them on the overview, but
      // a group's where every group is gathered into the stub; on a group's
      // map, the family's minimum (every route on a gap).
      const isGroup = /market|branch|reserve|^group/i.test(name);
      // Every stub's groups: one stub, or one per zone (ui-jobs 963).
      const gathered = [...html.matchAll(/data-rail-gathered="([^"]*)"/g)].flatMap((m) =>
        m[1].split(" ").filter(Boolean),
      );
      const shut = gathered.length === f.groups.length;
      const need = kinds.filter((k) => !(shut && f.groupRoutes.includes(k))).length;
      assert.ok(drawn >= (isGroup ? F.groupDrawnMin : need), `${name}: ${drawn} drawn`);
      // The stub never says its groups went unused.
      for (const m of html.matchAll(/<g data-rail-stub=""[\s\S]*?data-rail-stub-expand/g))
        assert.doesNotMatch(m[0], /not used|unused|did not use|nothing counted/i, `${name}: the stub`);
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

const { railInks, railMarkFill, railColourCss } = await import("../../lib/shared/rail-map/family.ts");

for (const F of FAMILIES) {
  // Every colour it draws: the fixed lines and each group's shades.
  const LINES = railInks(F.family);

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
    // A used Outside line reads apart from the idle grey in both themes.
    const o = F.family.lines.outside;
    if (o) {
      assert.ok(contrast(o.light, S.RAIL_IDLE.light) >= 1.5, "Outside apart from idle, light");
      assert.ok(contrast(o.dark, S.RAIL_IDLE.dark) >= 1.5, "Outside apart from idle, dark");
    }
  });
}

/** An `oklch(L C h)` colour as sRGB hex. */
function oklchHex(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const g = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return `#${lin
    .map((x) =>
      Math.max(0, Math.min(255, Math.round(g(x) * 255)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

/** The least lightness step between the muted neutral and the flows' sage,
 *  in each theme, so a reader who cannot tell their hues tells them apart
 *  (Miles, 3 Dec 2026: light 1.84, dark 1.82 today). */
const NEUTRAL_FROM_SAGE = 1.8;

test("contrast: the unused neutral is muted decoration, apart from the sage by lightness, and under every used line", () => {
  // The map points --rail-idle at the constant's values (ui-jobs 961).
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.ok(
    src.includes(`[--rail-idle:${S.RAIL_IDLE.light.toLowerCase()}] dark:[--rail-idle:${S.RAIL_IDLE.dark}]`),
    "rail-map.tsx sets --rail-idle to RAIL_IDLE",
  );
  // Decoration (ui-jobs 961): the idle station's name carries the meaning
  // (--rail-idle-text, held to 4.5:1 below), so the line is held visible
  // and muted, under 3:1, on both canvases.
  for (const t of ["light", "dark"])
    for (const bg of S.RAIL_CANVAS[t]) {
      const r = contrast(S.RAIL_IDLE[t], bg);
      assert.ok(r >= 1.3 && r < 3, `idle ${t} on ${bg}: ${r.toFixed(2)}, visible and muted`);
    }
  // Apart from the sage by lightness, in each theme.
  for (const t of ["light", "dark"]) {
    const r = contrast(S.RAIL_IDLE[t], S.RAIL_LANE[t]);
    assert.ok(r >= NEUTRAL_FROM_SAGE, `neutral from sage, ${t}: ${r.toFixed(2)}`);
  }
  // Quieter than any used line: every used line's ink or line beats it on the
  // light canvas, and every used dark line beats it on the dark one.
  for (const F of FAMILIES) {
    const LINES = railInks(F.family);
    for (const [name, c] of LINES) {
      const bg = S.RAIL_CANVAS.light[0];
      const used = Math.max(contrast(c.light, bg), c.cased ? contrast(c.ink, bg) : 0);
      assert.ok(used > contrast(S.RAIL_IDLE.light, bg), `${F.name} ${name} louder than idle, light`);
      const dbg = S.RAIL_CANVAS.dark[0];
      assert.ok(contrast(c.dark, dbg) > contrast(S.RAIL_IDLE.dark, dbg), `${F.name} ${name} louder than idle, dark`);
    }
  }
});

// The idle text shade on the canvas and the zone band, light then dark
// (ui-jobs 957): an idle station's name, an untouched route's label and
// the parked Swap router's fill.
const IDLE_TEXT_RATIOS = { light: [4.71, 4.76], dark: [4.87, 4.7] };
test("contrast: an idle station's name and an untouched route's label read at 4.5:1 on the canvas and the zone band in both themes (ui-jobs 957)", () => {
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.ok(
    src.includes(`[--rail-idle-text:var(--color-rb-500)] dark:[--rail-idle-text:${S.RAIL_IDLE_TEXT.dark}]`),
    "rail-map.tsx sets --rail-idle-text to rb-500 light and RAIL_IDLE_TEXT.dark",
  );
  // Light is rb-500, its sRGB from app/globals.css with the paper knobs.
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  const knob = (k) => Number(css.match(new RegExp(`--paper-${k}: ([0-9.]+)`))[1]);
  const [, L, C] = css.match(/--rb-500: oklch\(\s*([0-9.]+) calc\(([0-9.]+) \* var\(--paper-chroma\)\)/);
  assert.equal(S.RAIL_IDLE_TEXT.light, oklchHex(Number(L), Number(C) * knob("chroma"), knob("hue")), "light: rb-500");
  for (const t of ["light", "dark"])
    for (const bg of S.RAIL_CANVAS[t]) {
      const r = contrast(S.RAIL_IDLE_TEXT[t], bg);
      assert.ok(r >= 4.5, `idle text ${S.RAIL_IDLE_TEXT[t]} on ${bg}: ${r.toFixed(2)}`);
    }
  for (const t of ["light", "dark"])
    S.RAIL_CANVAS[t].forEach((bg, i) =>
      assert.equal(Number(contrast(S.RAIL_IDLE_TEXT[t], bg).toFixed(2)), IDLE_TEXT_RATIOS[t][i], `${t} on ${bg}`),
    );
  // An untouched route's label takes the same shade as its idle station's name.
  assert.ok(
    src.includes(`d === "untouched" ? "var(--rail-idle-text)" : MUTED`),
    "untouched route labels in --rail-idle-text",
  );
});

test("contrast: the parked Swap router's words in the canvas's colour on its idle-text fill reach 4.5:1 (Miles, 3 Dec 2026)", () => {
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.ok(src.includes(`fill: "var(--rail-idle-text)", "data-rail-router-fill": ""`), "the parked capsule's fill");
  assert.ok(src.includes("const ink = parked ? SURFACE : FG;"), "its icon and words in the canvas's colour");
  // The page canvas (--background) is RAIL_CANVAS's first, light then dark.
  const ratios = { light: 4.71, dark: 4.87 };
  for (const t of ["light", "dark"]) {
    const r = contrast(S.RAIL_CANVAS[t][0], S.RAIL_IDLE_TEXT[t]);
    assert.ok(r >= 4.5, `${t}: ${r.toFixed(2)}`);
    assert.equal(Number(r.toFixed(2)), ratios[t], t);
  }
});

test("contrast: the parked Swap router's hover fill, a shade lighter, keeps its words at 4.5:1 (ui-jobs 958)", () => {
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.ok(
    src.includes(
      `[--rail-router-hover:${S.RAIL_ROUTER_HOVER.light}] dark:[--rail-router-hover:${S.RAIL_ROUTER_HOVER.dark}]`,
    ),
    "rail-map.tsx sets --rail-router-hover to RAIL_ROUTER_HOVER",
  );
  const ratios = { light: 4.51, dark: 6.13 };
  for (const t of ["light", "dark"]) {
    const r = contrast(S.RAIL_CANVAS[t][0], S.RAIL_ROUTER_HOVER[t]);
    assert.equal(Number(r.toFixed(2)), ratios[t], t);
    // Lighter than the resting fill.
    assert.ok(luminance(S.RAIL_ROUTER_HOVER[t]) > luminance(S.RAIL_IDLE_TEXT[t]), `${t}: lighter`);
  }
});

test("railStationLook: used if any route it serves was used, idle only where every route is untouched (ui-jobs 957)", () => {
  const rs = { a: ["x"], b: ["x", "y"], c: ["z"], d: ["w"] };
  const look = (states) => (id) => B.railStationLook(id, rs, (r) => states[r]);
  // A station shared by a used and an untouched line is used.
  assert.equal(look({ a: "used", b: "untouched" })("x"), "used");
  assert.equal(look({ a: "untouched", b: "untouched" })("x"), "idle");
  // Anything not counted keeps the plain look: a not-counted line, a faded
  // line on one transaction's map, a route with no record. Flows play no
  // part (Miles, 3 Dec 2026).
  assert.equal(look({ a: "untouched", b: "not-counted" })("x"), "plain");
  assert.equal(look({ c: "not-counted" })("z"), "plain");
  assert.equal(look({ c: "faded" })("z"), "plain");
  assert.equal(look({})("z"), "plain");
  // A station no route serves.
  assert.equal(look({ d: "untouched" })("v"), "plain");
});

test("Liquity V2 sample: a station on untouched routes goes idle though a touched flow reaches it (Miles, 3 Dec 2026)", () => {
  const h = liquitySsr().sample;
  const look = (id) => {
    const tag = h.match(new RegExp(`<g[^>]*data-rail-station="${id}"[^>]*>`))?.[0] ?? "";
    return /data-rail-used=""/.test(tag) ? "used" : /data-rail-idle=""/.test(tag) ? "idle" : "plain";
  };
  // Redemptions takes the touched "lowest rate first" flow; the wstETH
  // Troves send the touched interest to the pool.
  assert.equal(look("redemptions"), "idle");
  assert.equal(look("troves:wsteth"), "idle");
  assert.equal(look("troves:weth"), "used");
  // On a not-counted line a station stays plain.
  assert.equal(look("coll-surplus:wsteth"), "plain");
  assert.equal(look("staking"), "plain");
});

test("contrast: the loop's neutral ink, and the flows' sage, quieter than every route (ui-jobs 948)", () => {
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.ok(
    src.includes(`[--rail-loop:${S.RAIL_LOOP.light}] dark:[--rail-loop:${S.RAIL_LOOP.dark}]`),
    "sets RAIL_LOOP",
  );
  assert.ok(
    src.includes(`[--rail-lane:${S.RAIL_LANE.light}] dark:[--rail-lane:${S.RAIL_LANE.dark}]`),
    "sets RAIL_LANE",
  );
  assert.ok(
    src.includes(`[--rail-lane-text:${S.RAIL_LANE.textLight}] dark:[--rail-lane-text:${S.RAIL_LANE.textDark}]`),
    "sets the lane text",
  );
  for (const [theme, bgs] of [
    ["light", S.RAIL_CANVAS.light],
    ["dark", S.RAIL_CANVAS.dark],
  ])
    for (const bg of bgs) {
      const loop = contrast(S.RAIL_LOOP[theme], bg);
      assert.ok(loop >= 4.5, `loop ${theme} on ${bg}: ${loop.toFixed(2)}`);
      // A line at 3:1, its words at 4.5:1.
      const lane = contrast(S.RAIL_LANE[theme], bg);
      assert.ok(lane >= 3, `sage ${theme} on ${bg}: ${lane.toFixed(2)}`);
      const text = contrast(theme === "light" ? S.RAIL_LANE.textLight : S.RAIL_LANE.textDark, bg);
      assert.ok(text >= 4.5, `sage text ${theme} on ${bg}: ${text.toFixed(2)}`);
    }
  // The loop apart from the idle grey, a line not touched.
  assert.ok(contrast(S.RAIL_LOOP.light, S.RAIL_IDLE.light) >= 3, "loop apart from idle, light");
  assert.ok(contrast(S.RAIL_LOOP.dark, S.RAIL_IDLE.dark) >= 3, "loop apart from idle, dark");
  // Quieter than every route's colour on the light canvas (a pale one's
  // casing), and thinner everywhere.
  for (const F of FAMILIES)
    for (const [name, c] of [...Object.entries(F.family.lines), ...F.family.groups.map((g) => [g.key, g.colour])])
      for (const bg of S.RAIL_CANVAS.light) {
        const route = Math.max(contrast(c.light, bg), c.cased ? contrast(c.ink, bg) : 0);
        assert.ok(contrast(S.RAIL_LANE.light, bg) < route, `${F.name} ${name}: sage quieter on ${bg}`);
      }
});

const SHADE_APART = 1.2;
test("contrast: each group's tints run lighter than its colour, apart from one another", () => {
  for (const F of FAMILIES)
    for (const g of F.family.groups) {
      const sh = S.railShades(g.colour, railGroupRoutesOf(F.family, g.key).length);
      assert.equal(sh[0], g.colour, `${g.key}: the first route in the group's colour`);
      const dbg = S.RAIL_CANVAS.dark[0];
      for (let i = 1; i < sh.length; i++) {
        assert.ok(contrast(sh[i].dark, dbg) > contrast(sh[i - 1].dark, dbg), `${g.key} ${i}: lighter, dark`);
        // Adjacent shades stay told apart: at least 1.2:1 between them on
        // both canvases (the palette's least today is about 1.21).
        for (const t of ["light", "dark"])
          assert.ok(
            contrast(sh[i][t], sh[i - 1][t]) >= SHADE_APART,
            `${g.key} ${i}: apart, ${t} (${contrast(sh[i][t], sh[i - 1][t]).toFixed(2)})`,
          );
      }
    }
});

for (const F of FAMILIES)
  test(`${F.name} colour: a route has one colour, its group's shade, on the overview and on its group's map`, () => {
    const SSR = F.ssr();
    const f = F.family;
    // The model: each group route's colour is its shade for its place.
    for (const r of Object.values(F.cases()[0].model.routes)) {
      if (!r.market) continue;
      assert.equal(r.colour, S.railShadeColour(r.market, railGroupRoutesOf(f, r.market).indexOf(r.kind)), r.id);
    }
    // The drawing: the colour each view strokes the route's stretch in.
    const strokeOf = (html, id) => {
      const at = html.indexOf(`data-rail-route="${id}" data-rail-state=`);
      assert.ok(at >= 0, `${id} drawn`);
      const g = html.slice(at, html.indexOf("</g>", at));
      return [...new Set([...g.matchAll(/stroke="var\(--rail-([^)]+?)(?:-case|-ink)?\)"/g)].map((x) => x[1]))];
    };
    const [over, group, ids] = F.sameColour;
    for (const id of ids) {
      const a = strokeOf(SSR[over], id);
      const b = strokeOf(SSR[group], id);
      assert.deepEqual(a, b, `${id}: overview ${a}, group map ${b}`);
    }
  });

// ── The line grammar (Miles, 3 Dec 2026, ui-jobs 947) ───────────────────────

for (const F of FAMILIES) {
  test(`${F.name} line grammar: not touched is the solid neutral, not counted the neutral's dots`, () => {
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
          assert.match(m[2], /stroke="var\(--rail-idle\)"/, `${name}: in the neutral`);
          assert.doesNotMatch(m[2], /stroke-opacity/, `${name}: at full strength`);
          assert.match(m[2], /stroke-linecap="round"/, `${name}: round dots`);
          blind++;
        }
      }
      for (const m of SSR[name].matchAll(
        /data-rail-lane="[^"]+"(?: data-rail-touched="")?(?: data-rail-faded="")?><path ([^>]*)>/g,
      )) {
        // A dotted flow is not counted, in the neutral; a sage one is solid.
        if (/stroke-dasharray/.test(m[1])) {
          assert.match(m[1], /stroke-dasharray="0.1 5"/, `${name}: not-counted flow`);
          assert.match(m[1], /stroke="var\(--rail-idle\)"/, `${name}: not-counted flow in the neutral`);
        }
      }
    }
    assert.ok(untouched > 0 && blind > 0, `untouched ${untouched}, not counted ${blind}`);
  });
}

// ── Paths and the overview's grammar ────────────────────────────────────────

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

// The overview's grammar (ui-jobs 948), on every family's model cases and on
// Liquity forks at one branch and at seven, shut and opened.
const LQ = await import("../../lib/liquity-v2/rail-map-layout.ts");
const { LIQUITY_V2_RAIL_CONFIG } = await import("../../lib/liquity-v2/rail-map.ts");

/** A Liquity fork with these branches, in the V2 branches' colours. */
const forkOf = (syms) => ({
  ...LIQUITY_V2_RAIL_CONFIG,
  branches: syms.map((sym, i) => ({
    key: sym.toLowerCase(),
    symbol: sym,
    colour: LIQUITY_V2_RAIL_CONFIG.branches[i % 3].colour,
  })),
});
const SEVEN = ["scrvUSD", "sUSDS", "tBTC", "ysyBOLD", "sfrxUSD", "WBTC", "cbETH"];
/** Markers on every route of the open branches, Borrow's every kind. */
const marksOf = (cfg, used) =>
  Object.fromEntries(
    cfg.branches.flatMap((b) =>
      used.includes(b.key)
        ? [
            [
              `borrow:${b.key}`,
              [
                { kind: "from", n: 12 },
                { kind: "both", n: 3 },
                { kind: "to", n: 9 },
                { kind: "dot", n: 2 },
                { kind: "router", n: 3, via: "Multiply" },
              ],
            ],
            [
              `earn:${b.key}`,
              [
                { kind: "from", n: 2 },
                { kind: "to", n: 2 },
              ],
            ],
          ]
        : [],
    ),
  );
/** A fork's state: its branches with counted use carry markers. */
const forkState = (syms, gathered, open = false) => {
  const cfg = forkOf(syms);
  const used = cfg.branches.map((b) => b.key).filter((k) => !gathered.includes(k));
  return { gathered, open, marks: { ...marksOf(cfg, used), redeem: [{ kind: "both", n: 423 }] } };
};
const forkView = (syms, gathered, open = false) =>
  LQ.liquityRailView(forkOf(syms), null, forkState(syms, gathered, open));

/** A family whose groups sit in zones (ui-jobs 963), laid out by the
 *  shared grammar alone: two zones, A with three groups and B with two, each
 *  route a Supply and a Borrow. `used` are the groups with counted use. */
const ZONED = [
  { key: "a", name: "Alpha", groups: ["a-one", "a-two", "a-three"], titled: true },
  { key: "b", name: "Beta", groups: ["b-one", "b-two"] },
];
const zonedState = (used, open = false) => {
  const keys = ZONED.flatMap((z) => z.groups);
  return {
    gathered: keys.filter((k) => !used.includes(k)),
    ...(typeof open === "boolean" ? { open } : { open: false, openZones: open }),
    marks: Object.fromEntries(used.map((k) => [`supply:${k}`, [{ kind: "to", n: 3 }]])),
  };
};
function zonedView(used, open = false) {
  const state = zonedState(used, open);
  const base = S.railOverview({
    groups: ZONED.flatMap((z) => z.groups.map((k) => ({ key: k, short: k.toUpperCase() }))),
    routes: [
      { kind: "supply", name: "Supply" },
      { kind: "borrow", name: "Borrow" },
    ],
    station: (g, kind) => ({ id: `${kind}:${g}`, label: `${g.toUpperCase()} ${kind}` }),
    noun: { one: "reserve", many: "reserves" },
    state,
    loopX: 330,
    loopR: 110,
    top: 60,
    minStationX: 640,
    outside: [{ route: "transfers", name: "Other addresses", leaves: true }],
    zones: ZONED,
  });
  return {
    ...base,
    size: { w: base.stationEnd + 80, h: base.bottom + 40 },
    loop: { ...base.loop, label: { text: ["This address"], at: base.loop.c } },
    lanes: [],
    tags: [],
  };
}

/** Every overview a test lays out: each family's model cases, shut and
 *  opened, the forks, and the zoned family. */
function overviews() {
  const out = [];
  for (const F of FAMILIES)
    for (const { label, model } of F.cases())
      for (const open of [false, true]) {
        const state = B.railViewStateOf(model, F.family.groups, F.family.groupRoutes, open);
        out.push([`${F.name} ${label}${open ? ", opened" : ""}`, F.family.view(null, state), state]);
      }
  const seven = SEVEN.map((x) => x.toLowerCase());
  out.push(["7 branches, 4 gathered", forkView(SEVEN, seven.slice(3)), forkState(SEVEN, seven.slice(3))]);
  out.push([
    "7 branches, 4 gathered and opened",
    forkView(SEVEN, seven.slice(3), true),
    forkState(SEVEN, seven.slice(3), true),
  ]);
  out.push(["7 branches, every one used", forkView(SEVEN, []), forkState(SEVEN, [])]);
  out.push(["7 branches, every one gathered", forkView(SEVEN, seven), forkState(SEVEN, seven)]);
  out.push(["1 branch, used", forkView(["WETH"], []), forkState(["WETH"], [])]);
  out.push(["1 branch, gathered", forkView(["WETH"], ["weth"]), forkState(["WETH"], ["weth"])]);
  out.push(["1 branch, gathered and opened", forkView(["WETH"], ["weth"], true), forkState(["WETH"], ["weth"], true)]);
  for (const [label, used, open] of [
    ["zoned, one used in A", ["a-two"], false],
    ["zoned, one used in A, B opened", ["a-two"], ["b"]],
    ["zoned, one used in A, both opened", ["a-two"], true],
    ["zoned, none used", [], false],
    ["zoned, every one used", ZONED.flatMap((z) => z.groups), false],
  ])
    out.push([label, zonedView(used, open), zonedState(used, open)]);
  return out;
}

/** A run of text's box: `at` its anchor point on the baseline. */
const textBox = (what, text, at, size, anchor = "start") => {
  const w = S.railTextWidth(text, size);
  const x0 = anchor === "end" ? at[0] - w : anchor === "middle" ? at[0] - w / 2 : at[0];
  return { what, x0, x1: x0 + w, y0: at[1] - 0.75 * size, y1: at[1] + 0.25 * size };
};

/** The words and controls a view draws, as boxes. A marker is drawn on
 *  its route's line (`own`), its count above it. */
function wordsOf(v, marks) {
  const out = [];
  for (const t of v.tracks) {
    if (t.name)
      out.push(textBox(`name ${t.route}`, t.name.text, t.name.at, t.name.anchor === "end" ? 12 : 13, t.name.anchor));
    const ms = marks?.[t.route];
    if (t.pill && ms?.length)
      S.railMarkBoxes(ms, t.pill).forEach((b, i) =>
        out.push({ what: `marker ${t.route} ${ms[i].kind}`, own: t.route, ...b }),
      );
  }
  for (const l of v.lanes)
    if (l.label)
      (l.labelLines ?? [l.label]).forEach((line, i) =>
        out.push(textBox(`lane ${l.id}`, line, [l.labelAt[0], l.labelAt[1] + 14 * i], 12, l.anchor)),
      );
  for (const s of v.stations) {
    if (s.shape !== "pill" && s.labelAt)
      out.push(textBox(`station name ${s.id}`, s.label + (s.aside ? ` ${s.aside}` : ""), s.labelAt, 13, s.anchor));
    if (s.note && s.noteAt)
      s.note.forEach((line, i) =>
        out.push(textBox(`note ${s.id}`, line, [s.noteAt[0], s.noteAt[1] + i * 14], 11.5, s.noteAnchor ?? "middle")),
      );
  }
  // A zone's title (ui-jobs 963), in its capitals' width.
  for (const z of v.zones)
    if (z.title) {
      const w = S.railZoneTitleWidth(z.title.text);
      const [x, y] = z.title.at;
      const size = S.RAIL_ZONE_TITLE.size;
      out.push({ what: `zone title ${z.id}`, x0: x, x1: x + w, y0: y - 0.75 * size, y1: y + 0.25 * size });
    }
  // A zone's note under its title (ui-jobs 963, a vault's holding).
  for (const z of v.zones)
    for (const [i, line] of (z.note?.lines ?? []).entries())
      out.push(
        textBox(
          `zone note ${z.id} ${i}`,
          line,
          [z.note.at[0], z.note.at[1] + i * S.RAIL_ZONE_NOTE.room],
          S.RAIL_ZONE_NOTE.size,
          "start",
        ),
      );
  for (const st of S.railStubsOf(v)) {
    const [x, y] = st.at;
    const id = S.railStubPopupId(st);
    out.push({ what: id, x0: x, x1: x + st.w, y0: y - 15, y1: y + 15, station: true });
    if (st.count.text) out.push(textBox(`${id} count`, st.count.text, st.count.at, 12, "end"));
  }
  return out;
}

/** The stations, as boxes. */
const stationsOf = (v) =>
  v.stations.map((s) => {
    const hw = s.shape === "pill" ? (s.w ?? 100) / 2 : 10.5;
    const hh = s.shape === "pill" ? 14 : 10.5;
    return {
      what: `station ${s.id}`,
      shape: s.shape,
      x0: s.at[0] - hw,
      x1: s.at[0] + hw,
      y0: s.at[1] - hh,
      y1: s.at[1] + hh,
      station: true,
    };
  });

/** The lines a view draws: each stretch's segments and its half-width. */
function linesOf(v) {
  const out = [];
  const add = (id, pts, hw) => {
    for (let i = 1; i < pts.length; i++) out.push({ id, a: pts[i - 1], b: pts[i], hw });
  };
  for (const t of v.tracks) add(t.route, t.points, 3.5);
  for (const l of v.lanes) add(`lane ${l.id}`, l.points, 1.25);
  for (const st of S.railStubsOf(v)) if (st.points.length) add(S.railStubPopupId(st), st.points, 2);
  return out;
}

const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Whether a segment, `hw` either side, runs through a box shrunk by `inset`. */
function crosses(seg, box, inset = 0) {
  const len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]);
  const n = Math.max(1, Math.ceil(len / 1.5));
  for (let i = 0; i <= n; i++) {
    const x = seg.a[0] + ((seg.b[0] - seg.a[0]) * i) / n;
    const y = seg.a[1] + ((seg.b[1] - seg.a[1]) * i) / n;
    if (
      x > box.x0 + inset - seg.hw &&
      x < box.x1 - inset + seg.hw &&
      y > box.y0 + inset - seg.hw &&
      y < box.y1 - inset + seg.hw
    )
      return true;
  }
  return false;
}

test("layout: no name, pill, flow label, note or control sits over a line, a station, another or a zone's edge (ui-jobs 948)", () => {
  let checked = 0;
  for (const [name, v, state] of overviews()) {
    const words = wordsOf(v, state.marks);
    const stations = stationsOf(v);
    const lines = linesOf(v);
    for (const w of words) {
      checked++;
      for (const o of words)
        if (o !== w && w.what < o.what) assert.ok(!overlaps(w, o), `${name}: ${w.what} over ${o.what}`);
      if (!w.station) for (const s of stations) assert.ok(!overlaps(w, s), `${name}: ${w.what} over ${s.what}`);
      for (const seg of lines) {
        if (seg.id === w.own) continue;
        // A line ends at a station's or the stub's edge, never inside it.
        assert.ok(!crosses(seg, w, w.station ? 5 : 0), `${name}: ${seg.id} through ${w.what}`);
      }
      for (const z of v.zones) {
        const box = { x0: z.box.x, x1: z.box.x + z.box.w, y0: z.box.y, y1: z.box.y + z.box.h };
        const inside = w.x0 >= box.x0 && w.x1 <= box.x1 && w.y0 >= box.y0 && w.y1 <= box.y1;
        assert.ok(inside || !overlaps(w, box), `${name}: ${w.what} across zone ${z.id}'s edge`);
      }
    }
    // A pill station: no line through it. A route's line runs into its
    // arrow's tip (ui-jobs 967).
    for (const s of stations.filter(
      (x) => x.shape !== "arrow" && !/station (bootstrap|curve|floor-loan|splitter|svpeth|polar|vepolar)$/.test(x.what),
    ))
      for (const seg of lines) assert.ok(!crosses(seg, s, 5), `${name}: ${seg.id} through ${s.what}`);
  }
  assert.ok(checked > 500, `checked ${checked}`);
});

test("layout: a route whose far end is outside the protocol ends in an arrow at its line's end, its name over it (ui-jobs 967)", () => {
  let checked = 0;
  for (const [name, v] of overviews())
    for (const st of v.stations.filter((x) => x.shape === "arrow")) {
      checked++;
      const t = v.tracks.find((x) => x.route === st.id);
      assert.ok(t, `${name}: ${st.id} has a line`);
      assert.deepEqual(
        t.points.at(-1),
        [st.at[0] - S.RAIL_ARROW.tip, st.at[1]],
        `${name}: ${st.id}'s line ends at the tip`,
      );
      // The line comes in from the right: the arrow points away from the loop.
      assert.ok(t.points.at(-2)[0] > t.points.at(-1)[0], `${name}: ${st.id} points left`);
      assert.ok(st.labelAt[1] < st.at[1] - S.RAIL_ARROW.half, `${name}: ${st.id}'s name over its arrow`);
      assert.equal(S.railArrowD(st.at).split(" L ")[1], `${st.at[0] - S.RAIL_ARROW.tip} ${st.at[1]}`);
    }
  // Every family's overview draws them for the routes that leave the
  // protocol, and a station for each route out to the left that stays
  // inside it (Miles, 5 Dec 2026); a group's map draws none.
  const LEAVES = {
    Polaris: { arrow: ["other-addresses", "pools", "dex-swaps"], dot: [] },
    "Liquity V2": { arrow: ["other-addresses", "pools", "dex-swaps"], dot: [] },
    "Aave V3": { arrow: ["transfers"], dot: ["rewards", "as-liquidator", "flash-loans"] },
    SparkLend: { arrow: ["transfers"], dot: ["rewards", "as-liquidator", "flash-loans"] },
    Morpho: { arrow: ["transfers"], dot: ["as-liquidator", "flash-loans"] },
  };
  for (const F of FAMILIES) {
    const v = F.family.view(null);
    const ids = (shape) => v.stations.filter((x) => x.shape === shape).map((x) => x.id);
    assert.deepEqual(ids("arrow"), LEAVES[F.name].arrow, `${F.name}: its arrows`);
    for (const id of LEAVES[F.name].dot) {
      assert.ok(ids("dot").includes(id), `${F.name}: ${id} a station`);
      const st = v.stations.find((x) => x.id === id);
      assert.deepEqual(
        v.tracks.find((x) => x.route === id).points.at(-1),
        [st.at[0] + 9, st.at[1]],
        `${id} meets its ring`,
      );
    }
    for (const g of F.family.groups)
      assert.ok(!F.family.view(g.key).stations.some((x) => x.shape === "arrow"), `${F.name} ${g.key}: no arrow`);
  }
  assert.ok(checked > 20, `checked ${checked}`);
});

test("bands: a step's vertical holds two whole bends, so a diagonal draws no jog (ui-jobs 967)", () => {
  /** A path's pieces from its SVG: each straight run and each arc, with
   *  their ends. */
  const pieces = (d) => {
    const nums = d.match(/-?[\d.]+/g).map(Number);
    let at = [nums[0], nums[1]];
    const out = [];
    for (const seg of d.slice(d.indexOf("L")).split(/(?=[LQ])/)) {
      const v = seg.slice(1).trim().split(/\s+/).map(Number);
      if (seg[0] === "L") {
        out.push({ kind: "L", a: at, b: [v[0], v[1]] });
        at = [v[0], v[1]];
      } else {
        out.push({ kind: "Q", a: at, c: [v[0], v[1]], b: [v[2], v[3]] });
        at = [v[2], v[3]];
      }
    }
    return out;
  };
  /** The heading along an arc at t. */
  const arcHeading = (q, t) =>
    Math.atan2(
      2 * (1 - t) * (q.c[1] - q.a[1]) + 2 * t * (q.b[1] - q.c[1]),
      2 * (1 - t) * (q.c[0] - q.a[0]) + 2 * t * (q.b[0] - q.c[0]),
    );
  // Rises of 61 to 87 left a vertical under 28 (Polaris's 63, Liquity
  // V2's 72, Aave V3's 73); 40 and 60 have none; 120 a long one; each way
  // out, the junction 90 short of the vertical.
  for (const dir of [1, -1])
    for (const dy of [40, 60, 61, 63, 65, 68, 72, 73, 87, 120, -40, -72]) {
      const j = [200, 300];
      const band = S.bandPoints(j, j[1] + dy, 200 + dir * 90, dir);
      // The route runs on, level, past the band's last point.
      const pts = [...band, [band.at(-1)[0] + dir * 60, band.at(-1)[1]]];
      const what = `dy ${dy}, dir ${dir}`;
      // Every stretch is level, vertical or at 45°, and one between two
      // corners holds both corners' whole radius.
      for (let i = 1; i < pts.length - 2; i++) {
        const [dx, dv] = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
        assert.ok(dx === 0 || dv === 0 || Math.abs(Math.abs(dx) - Math.abs(dv)) < 0.01, `${what}: stretch ${i} at 45°`);
        assert.ok(
          Math.hypot(dx, dv) >= 28,
          `${what}: stretch ${i} of ${Math.hypot(dx, dv).toFixed(1)} holds two whole bends`,
        );
      }
      // A rise too short for a step, a vertical and a step takes one
      // diagonal, with no corner in its middle.
      if (Math.abs(dy) < 67) assert.equal(band.length, 3, `${what}: one diagonal`);
      const ps = pieces(S.railPathD(pts, 14));
      // The arcs do not overlap: every straight run between two arcs runs
      // forward, from where the last arc ends toward where the next starts.
      ps.forEach((p, k) => {
        if (p.kind !== "L" || k === 0) return;
        const prev = ps[k - 1];
        const way = [prev.b[0] - prev.c[0], prev.b[1] - prev.c[1]];
        assert.ok(
          (p.b[0] - p.a[0]) * way[0] + (p.b[1] - p.a[1]) * way[1] >= -1e-9,
          `${what}: run ${k} runs back over arc ${k - 1}`,
        );
      });
      // The direction does not reverse: the heading turns one way into the
      // step and back the other way out of it, and never points back
      // toward the junction (within 0.05 rad: the path's points are rounded
      // to tenths).
      const hs = ps.flatMap((p) =>
        p.kind === "L"
          ? Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) > 0.05
            ? [Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0])]
            : []
          : Array.from({ length: 9 }, (_, n) => arcHeading(p, n / 8)),
      );
      const rel = hs.map((h) => Math.atan2(Math.sin(h), dir * Math.cos(h)) * Math.sign(dy));
      const peak = rel.indexOf(Math.max(...rel));
      for (let k = 1; k < rel.length; k++) {
        assert.ok(Math.cos(hs[k]) * dir > -1e-9, `${what}: it never runs back`);
        const step = rel[k] - rel[k - 1];
        assert.ok(k <= peak ? step > -0.05 : step < 0.05, `${what}: one turn in, one turn out (${k}: ${step})`);
      }
    }
});

/** The least distance between two segments, by sampling the first. */
function gap(s, t) {
  const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const n = Math.max(1, Math.ceil(len / 1.5));
  let best = Infinity;
  const [dx, dy] = [t.b[0] - t.a[0], t.b[1] - t.a[1]];
  const l2 = dx * dx + dy * dy || 1;
  for (let i = 0; i <= n; i++) {
    const x = s.a[0] + ((s.b[0] - s.a[0]) * i) / n;
    const y = s.a[1] + ((s.b[1] - s.a[1]) * i) / n;
    const k = Math.max(0, Math.min(1, ((x - t.a[0]) * dx + (y - t.a[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(x - (t.a[0] + k * dx), y - (t.a[1] + k * dy)));
  }
  return best;
}

test("layout: bundles never cross one another or the stub, and a bundle's routes stay apart (ui-jobs 948)", () => {
  let pairs = 0;
  for (const [name, v] of overviews()) {
    const groupOf = (route) => v.bundles.find((b) => route.endsWith(`:${b.group}`))?.group ?? null;
    const segs = [];
    for (const t of v.tracks) {
      const g = groupOf(t.route);
      if (!g) continue;
      for (let i = 1; i < t.points.length; i++) segs.push({ g, route: t.route, a: t.points[i - 1], b: t.points[i] });
    }
    for (const st of S.railStubsOf(v)) {
      const id = S.railStubPopupId(st);
      for (let i = 1; i < st.points.length; i++) segs.push({ g: id, route: id, a: st.points[i - 1], b: st.points[i] });
    }
    for (const s of segs)
      for (const t of segs) {
        if (s === t || s.route === t.route) continue;
        // Within a bundle its lines run 8 apart; between bundles, clear.
        const least = s.g === t.g ? S.RAIL_BUNDLE_GAP - 1 : 14;
        const d = gap(s, t);
        assert.ok(d >= least, `${name}: ${s.route} and ${t.route} ${d.toFixed(1)} apart`);
        pairs++;
      }
    // Each bundle leaves the loop at one interchange, on the loop.
    for (const b of v.bundles) {
      const [x, y] = b.interchange.at;
      const r = Math.hypot(x - v.loop.c[0], y - v.loop.c[1]);
      assert.ok(Math.abs(r - v.loop.r) < 0.5, `${name}: ${b.group}'s interchange on the loop`);
    }
  }
  assert.ok(pairs > 1000, `pairs ${pairs}`);
});

test("layout: the stub is there exactly when a group has no counted use, and names every group it gathers (ui-jobs 948)", () => {
  for (const F of FAMILIES) {
    const f = F.family;
    for (const { label, model } of F.cases()) {
      const gathered = B.railGatheredGroups(model, f.groups, f.groupRoutes);
      // A group that keeps open (Morpho's vaults, ui-jobs 963) is never gathered.
      const none = f.groups.filter(
        (g) => !g.keepsOpen && !f.groupRoutes.some((k) => model.routes[`${k}:${g.key}`]?.state === "used"),
      );
      assert.deepEqual(
        gathered,
        none.map((g) => g.key),
        `${F.name} ${label}: gathered`,
      );
      const v = f.view(null, B.railViewStateOf(model, f.groups, f.groupRoutes, false));
      const stubs = S.railStubsOf(v);
      assert.equal(stubs.length > 0, gathered.length > 0, `${F.name} ${label}: the stub`);
      assert.deepEqual(
        v.bundles.map((b) => b.group),
        f.groups.filter((g) => !gathered.includes(g.key)).map((g) => g.key),
        `${F.name} ${label}: a bundle for each group with counted use`,
      );
      // Every gathered group in one stub, a zone's stub naming its own.
      assert.deepEqual(stubs.flatMap((st) => st.groups).sort(), [...gathered].sort(), `${F.name} ${label}: stubs`);
      for (const st of stubs) {
        const names = st.groups.map((k) => f.groups.find((g) => g.key === k).short);
        assert.equal(st.text, S.railStubText(names));
        assert.doesNotMatch(`${st.text} ${st.count.text}`, /not used|unused|did not use|nothing counted/i);
        // Where the family's table blinds a group route, each gathered group
        // keeps it, which the stub's pop-up lists with its status.
        if (f.groupRoutes.some((k) => f.notCounted[k]?.when === "always"))
          for (const g of st.groups)
            assert.ok(
              f.groupRoutes.some((k) => model.routes[`${k}:${g}`]?.state === "not-counted"),
              `${F.name} ${label}: ${g} has a not-counted route`,
            );
      }
      // Opened, every group is a bundle and each stub is only its control.
      const o = f.view(null, B.railViewStateOf(model, f.groups, f.groupRoutes, true));
      assert.equal(o.bundles.length, f.groups.length, `${F.name} ${label}: opened`);
      for (const st of S.railStubsOf(o)) assert.equal(st.open, true);
    }
  }
  const seven = SEVEN.map((x) => x.toLowerCase());
  const v = forkView(SEVEN, seven.slice(3));
  assert.equal(v.stub.text, "ysyBOLD, sfrxUSD and 2 others");
  assert.equal(v.stub.count.text, "4 branches");
  assert.equal(forkView(SEVEN, seven.slice(5)).stub.text, "WBTC and cbETH");
  assert.equal(forkView(SEVEN, seven.slice(6)).stub.text, "cbETH");
  assert.equal(forkView(SEVEN, seven.slice(4)).stub.text, "sfrxUSD, WBTC and 1 other");
  assert.equal(forkView(["WETH"], ["weth"]).stub.count.text, "1 branch");
  assert.equal(forkView(SEVEN, []).stub, null);
});

test("layout: with zones, one stub per zone gathers that zone's groups, and + opens its zone alone (ui-jobs 963)", async () => {
  const v = zonedView(["a-two"]);
  assert.equal(v.stub, null, "no one stub with zones");
  assert.deepEqual(
    v.stubs.map((st) => [st.zone, st.groups, st.text, st.count.text, st.open]),
    [
      ["a", ["a-one", "a-three"], "A-ONE and A-THREE", "2 reserves", false],
      ["b", ["b-one", "b-two"], "B-ONE and B-TWO", "2 reserves", false],
    ],
  );
  // Each family's zone first, then each drawn group's zone inside it: the
  // link to its map (ui-jobs 965).
  assert.deepEqual(
    v.zones.map((z) => z.id),
    ["zone:a", "zone:b", "group:a-two"],
    "a zone per family's zone, then the drawn groups'",
  );
  const [za, , ga] = v.zones.map((z) => z.box);
  assert.ok(
    ga.x > za.x && ga.y > za.y && ga.x + ga.w < za.x + za.w && ga.y + ga.h < za.y + za.h,
    "a group's zone inside its family's zone",
  );
  // Each zone's stub inside its zone, under its bundles.
  for (const st of v.stubs) {
    const z = v.zones.find((x) => x.id === `zone:${st.zone}`).box;
    assert.ok(st.at[1] - 15 >= z.y && st.at[1] + 15 <= z.y + z.h, `${st.zone}'s stub inside its zone`);
  }
  // Opening B's stub opens B alone.
  const b = zonedView(["a-two"], ["b"]);
  assert.deepEqual(
    b.bundles.map((x) => x.group),
    ["a-two", "b-one", "b-two"],
  );
  assert.deepEqual(
    b.stubs.map((st) => [st.zone, st.open, st.text]),
    [
      ["a", false, "A-ONE and A-THREE"],
      ["b", true, "Gather 2 reserves"],
    ],
  );
  // The state the map keeps: a list of opened stubs' keys.
  const st = B.railViewStateOf({ routes: {} }, [], [], ["b"]);
  assert.deepEqual([st.open, st.openZones], [false, ["b"]]);
  assert.deepEqual(B.railViewStateOf({ routes: {} }, [], [], [""]).open, true, "a view's one stub opened");
  // A zoneless family's stub opens from the map's state: its "+" keeps [""].
  const syms = ["WETH", "wstETH", "rETH"];
  const lq = forkState(syms, ["wsteth", "reth"]);
  const opened = LQ.liquityRailView(forkOf(syms), null, {
    ...B.railViewStateOf({ routes: {} }, [], [], [""]),
    gathered: lq.gathered,
    marks: lq.marks,
  });
  assert.deepEqual([opened.stub.open, opened.stub.text], [true, "Gather 2 branches"], "Liquity V2's stub opened");
  assert.equal(
    LQ.liquityRailView(forkOf(syms), null, { ...B.railViewStateOf({ routes: {} }, [], [], []), ...lq, open: false })
      .stub.open,
    false,
    "shut until its + is pressed",
  );
  // Polaris's stub too.
  const { POLARIS_RAIL } = await import("../../lib/polaris/rail-map-family.ts");
  const P = POLARIS_RAIL.view(null, {
    ...B.railViewStateOf({ routes: {} }, [], [], [""]),
    gathered: ["goldp"],
  });
  assert.deepEqual([P.stub.open, P.stub.groups], [true, ["goldp"]], "Polaris's stub opened");
  // A zone with every group used has no stub; one with none, only its stub.
  assert.deepEqual(
    zonedView(["b-one", "b-two"]).stubs.map((x) => x.zone),
    ["a"],
  );
  assert.equal(zonedView([]).bundles.length, 0);
  assert.equal(zonedView([]).stubs.length, 2);
  // Unzoned, the stub's key is "" and its pop-up id "stub", as before zones.
  const one = forkView(SEVEN, SEVEN.map((x) => x.toLowerCase()).slice(3));
  assert.deepEqual(S.railStubsOf(one), [one.stub]);
  assert.deepEqual([S.railStubKey(one.stub), S.railStubPopupId(one.stub)], ["", "stub"]);
  assert.equal("zone" in one.stub, false, "an unzoned stub carries no zone");
});

test("layout: a zone's title sits in its top-left, inside its zone, clear of every name and line, in the idle text shade (ui-jobs 963)", () => {
  for (const [label, used, open] of [
    ["one used", ["a-two"], false],
    ["none used", [], false],
    ["every one used", ZONED.flatMap((z) => z.groups), false],
    ["opened", ["a-two"], true],
  ]) {
    const v = zonedView(used, open);
    const a = v.zones.find((z) => z.id === "zone:a");
    const b = v.zones.find((z) => z.id === "zone:b");
    assert.deepEqual(
      a.title,
      { text: "ALPHA", at: [a.box.x + S.RAIL_ZONE_TITLE.x, a.box.y + S.RAIL_ZONE_TITLE.y] },
      label,
    );
    assert.equal(b.title, undefined, `${label}: an untitled zone`);
    // Clear of the zone's first row: its names and markers sit lower.
    const words = wordsOf(v, zonedState(used, open).marks);
    const t = words.find((w) => w.what === "zone title zone:a");
    for (const w of words) if (w !== t) assert.ok(!overlaps(w, t), `${label}: ${w.what} over the title`);
    // The anchor a zone-wide mark takes sits right of the title, inside the zone.
    const [mx, my] = S.railZoneTitleAnchor(a.title);
    assert.ok(mx - 9.5 > t.x1 && mx + 14 < a.box.x + a.box.w && my - 9.5 > a.box.y, `${label}: the mark's anchor`);
  }
  // Its text in --rail-idle-text, which the contrast test above holds at
  // 4.5:1 on the zone's band in both themes.
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.match(src, /fill="var\(--rail-idle-text\)"\s+data-rail-zone-title=/);
});

test("layout: a seven-branch fork, a one-branch fork and an opened stub lay out inside their frames (ui-jobs 948)", async () => {
  // Aave V3 with its roster unread (loadAaveRailRoster failed): the
  // answer's Core reserves alone, one zone, so the map leans on LOOP_TOP
  // to keep its routes out to the left inside the frame.
  const A = await import("../../lib/aave-v3/rail-map.ts");
  const AF = await import("../../lib/aave-v3/rail-map-family.ts");
  const aaveFx = (name) =>
    JSON.parse(readFileSync(new URL(`../fixtures/aave-v3-rail-map/${name}.json`, import.meta.url), "utf8"));
  const sample = aaveFx("sample");
  const coreOnly = AF.aaveRailReserves(
    null,
    A.aaveRailAnswerReserves(A.aaveRailAnswer(sample), (a) => sample._tokens[a]?.symbol ?? a.slice(0, 6)),
  );
  assert.deepEqual([...new Set(coreOnly.map((r) => r.market))], ["core"]);
  const coreFamily = AF.aaveRailFamily(coreOnly);
  const coreCases = [
    ["sample", A.aaveRailAnswer(sample)],
    ["too heavy", A.aaveRailAnswer(aaveFx("too-heavy"))],
    ["not served", A.AAVE_RAIL_UNSERVED],
  ].flatMap(([label, answer]) => {
    const m = A.buildAaveRailModel(answer, {
      reserves: coreOnly,
      tokens: sample._tokens,
      positionHref: () => "/",
    });
    return [false, true].map((open) => [
      `Aave V3 roster unread, Core only, ${label}${open ? ", opened" : ""}`,
      coreFamily.view(null, B.railViewStateOf(m, coreFamily.groups, coreFamily.groupRoutes, open)),
    ]);
  });
  for (const [name, v] of [...overviews(), ...coreCases]) {
    const { w, h } = v.size;
    const inside = (p, what) =>
      assert.ok(p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h, `${name}: ${what} ${p} inside ${w}×${h}`);
    for (const t of v.tracks) t.points.forEach((p) => inside(p, `track ${t.route}`));
    for (const l of v.lanes) l.points.forEach((p) => inside(p, `lane ${l.id}`));
    for (const s of v.stations) inside([s.at[0] + (s.w ?? 0) / 2, s.at[1]], `station ${s.id}`);
    for (const z of v.zones) inside([z.box.x + z.box.w, z.box.y + z.box.h], `zone ${z.id}`);
    for (const st of S.railStubsOf(v)) inside([st.at[0] + st.w, st.at[1]], S.railStubPopupId(st));
    // Every open group's three routes reach their stations.
    for (const b of v.bundles)
      assert.equal(
        v.tracks.filter((t) => t.route.endsWith(`:${b.group}`)).length,
        /^(zoned|Aave|SparkLend)/.test(name)
          ? 2
          : name.startsWith("Morpho ")
            ? railGroupRoutesOf(FAMILIES.find((F) => F.name === "Morpho").family, b.group).length
            : LQ.LIQUITY_BRANCH_ROUTES.length,
        `${name}: ${b.group}'s routes`,
      );
  }
  const seven = SEVEN.map((x) => x.toLowerCase());
  assert.equal(forkView(SEVEN, seven.slice(3)).bundles.length, 3);
  assert.equal(forkView(SEVEN, seven.slice(3), true).bundles.length, 7);
  assert.equal(forkView(["WETH"], []).bundles.length, 1);
  assert.equal(forkView(["WETH"], ["weth"]).bundles.length, 0);
  // Surplus claim stays on the overview in every open branch.
  for (const k of seven)
    assert.ok(
      forkView(SEVEN, [], false).tracks.some((t) => t.route === `surplus:${k}`),
      k,
    );
});

// ── The event page's map (ui-jobs 947) ──────────────────────────────────────

test("event map: its transaction's view, its route lit with its count, the rest faded, and a link to the map page", () => {
  const E = embedSsr();
  const cases = [
    [
      E.liquity.embedBorrowBranchWeth,
      "weth",
      "borrow:weth",
      "/ethereum/liquity-v2/map/0xaf87a69642e9c66cae994e2a85f26498a76aa30e?tx=",
    ],
    [
      E.liquity.embedEarnBranchWsteth,
      "wsteth",
      "earn:wsteth",
      "/ethereum/liquity-v2/map/0xaf87a69642e9c66cae994e2a85f26498a76aa30e?tx=",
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
    // Its count: above the sheet where one draws, else on the map.
    assert.match(html, new RegExp(`data-rail-(?:over-)?count="${route}"[^>]*>(?:<[^>]+>)*1<`), `${route}: 1`);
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
    [E.polaris.embedThrows, "unread", "The index did not answer for this map. Reload to try again."],
  ];
  for (const [html, kind, words] of lines) {
    assert.ok(html.includes(`data-rail-event-map-line="${kind}">${words.replace(/’/g, "’")}`), `${kind}: ${words}`);
    assert.doesNotMatch(html, /data-rail-svg/, `${kind}: no map`);
    assert.match(html, /data-rail-event-map-open/, `${kind}: the map page's link stays`);
  }
  // Liquity V2's link opens the one map on the transaction with the page's
  // branch its focus (ui-jobs 997), which the map keeps where it cannot
  // place the transaction.
  assert.match(
    E.liquity.embedUnknown,
    /map\/0xaf87a69642e9c66cae994e2a85f26498a76aa30e\?tx=0xabab[0-9a-f]*&amp;focus=weth"/,
  );
  assert.doesNotMatch(E.liquity.embedBorrowBranchWeth, /\?branch=/);
});

test("event map: the view is the one group its used routes sit in, else the overview", () => {
  const r = (state, market) => ({ state, market });
  assert.equal(T.railEmbedGroup({ a: r("used", "reth"), b: r("faded", "weth") }, null), "reth");
  assert.equal(T.railEmbedGroup({ a: r("used", "reth"), b: r("used", null) }, "reth"), null, "a route off every group");
  assert.equal(T.railEmbedGroup({ a: r("used", "reth"), b: r("used", "weth") }, "reth"), null, "two groups");
  assert.equal(T.railEmbedGroup({ a: r("faded", "reth") }, "weth"), "weth", "none used: the page's");
});

test("route filter: the notice counts the route's transactions as the map does, and says which are not loaded", () => {
  const w = (shown, total, route) => W.railRouteFilterWords(shown, total, route, "Liquity V2 map");
  assert.equal(w(5, 5, "Borrow"), "The timeline shows the 5 transactions on the Liquity V2 map’s Borrow route.");
  assert.equal(w(1, 1, "Earn"), "The timeline shows the 1 transaction on the Liquity V2 map’s Earn route.");
  assert.equal(
    w(2, 5, "Borrow"),
    "The timeline shows 2 of the 5 transactions on the Liquity V2 map’s Borrow route; the other 3 are not loaded yet.",
  );
  assert.equal(
    w(0, 5, "Borrow"),
    "The timeline shows none of the 5 transactions on the Liquity V2 map’s Borrow route; they are not loaded yet.",
  );
  assert.equal(
    w(4, 5, null),
    "The timeline shows 4 of the 5 transactions on the Liquity V2 map’s route; one more is not loaded yet.",
  );
  assert.equal(
    w(0, 1, "Earn"),
    "The timeline does not show the transaction on the Liquity V2 map’s Earn route; it is not loaded yet.",
  );
  assert.doesNotMatch(w(1, 2, "Earn"), /the other 1|none of the 1 /);
  // A link's "5 tx" never opens on "the 0 transactions".
  assert.doesNotMatch(w(0, 5, "Borrow"), /the 0 transactions/);
});

// ── One transaction's map: the sheet (ui-jobs 954) ───────────────────────────

/** The layer above the sheet, and what it draws. */
const overOf = (html) => {
  const at = html.indexOf('data-rail-over=""');
  if (at < 0) return null;
  const rest = html.slice(at);
  const ids = (k) => new Set([...rest.matchAll(new RegExp(`data-rail-over-${k}="([^"]+)"`, "g"))].map((m) => m[1]));
  // The transaction's counts draw above the sheet as its controls (ui-jobs 961).
  const counts = new Set([...rest.matchAll(/data-rail-count="([^"]+)"/g)].map((m) => m[1]));
  return { route: ids("route"), station: ids("station"), lane: ids("lane"), count: counts };
};
/** What the transaction's model says draws above it, from the hooks under it. */
const underOf = (html) => {
  const at = html.indexOf("data-rail-sheet");
  const below = html.slice(0, at);
  const all = (re) => new Set([...below.matchAll(re)].map((m) => m[1]));
  // A route the transaction reached through the router (ui-jobs 955) stays
  // under the sheet: the router's leg draws above it.
  const via = all(/data-rail-route="([^"]+)" data-rail-state="used"[^>]*data-rail-via-router=""/g);
  const but = (set) => new Set([...set].filter((id) => !via.has(id)));
  return {
    route: but(all(/data-rail-route="([^"]+)" data-rail-state="used"/g)),
    station: all(/data-rail-station="([^"]+)" data-rail-used=""/g),
    lane: all(/data-rail-lane="([^"]+)" data-rail-touched=""/g),
    count: all(/data-rail-count="([^"]+)"/g),
    via,
  };
};

for (const F of FAMILIES) {
  test(`${F.name} sheet: only one transaction's views draw it, and above it only the transaction's routes, stations and flows`, () => {
    const html = F.ssr();
    let one = 0;
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      const tx = /^(tx|embed)/.test(name);
      const sheets = h.split('data-rail-sheet=""').length - 1;
      // Without the address's summary, one transaction's map draws as it
      // did before the sheet.
      if (/NoSummary$/.test(name)) {
        assert.equal(sheets, 0, `${name}: no sheet without the summary`);
        assert.equal(overOf(h), null, name);
        continue;
      }
      if (!tx) {
        assert.equal(sheets, 0, `${name}: no sheet on the whole map`);
        assert.equal(overOf(h), null, `${name}: nothing above a sheet`);
        continue;
      }
      if (/data-rail-tx-notice/.test(h)) continue;
      one += 1;
      assert.equal(sheets, 1, `${name}: one sheet`);
      assert.match(h, /data-rail-sheet=""[^>]*fill-opacity="0.75"|fill-opacity="0.75"[^>]*data-rail-sheet=""/, name);
      const over = overOf(h);
      const under = underOf(h);
      assert.deepEqual([...over.route].sort(), [...under.route].sort(), `${name}: routes above the sheet`);
      // No marker draws under the sheet (ui-jobs 955, 960): the
      // transaction's draw above it, on each of its routes there.
      assert.deepEqual([...under.count], [], `${name}: no count under the sheet`);
      assert.doesNotMatch(
        h.slice(0, h.indexOf("data-rail-sheet")),
        /data-rail-mark=/,
        `${name}: no marker under the sheet`,
      );
      assert.deepEqual([...over.count].sort(), [...over.route].sort(), `${name}: counts on each route above the sheet`);
      // Each count above the sheet is its route's control (ui-jobs 961):
      // the opener takes the keyboard, and no count is in the drawn layer.
      for (const id of over.count) {
        assert.match(
          h,
          new RegExp(
            `role="button" tabindex="0"[^>]*data-rail-opener="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*data-rail-count=`,
          ),
          `${name}: ${id}'s count takes the keyboard`,
        );
      }
      assert.doesNotMatch(h, /data-rail-over-count=|data-rail-count-hit=/, `${name}: no drawn copy of a count`);
      // A flow rises only where this transaction moved value along it, so
      // the flows above are some of those it touched.
      for (const id of over.lane) assert.ok(under.lane.has(id), `${name}: flow ${id} above is touched`);
      // Every flow above ends at stations above; the stations above are the
      // transaction's and those ends.
      const ends = new Set(
        [...h.matchAll(/data-rail-over-lane-ends="([^"]*)"/g)].flatMap((m) => m[1].split(" ").filter(Boolean)),
      );
      for (const id of ends) assert.ok(over.station.has(id), `${name}: a raised flow ends at ${id}, under the sheet`);
      for (const id of under.station) assert.ok(over.station.has(id), `${name}: station ${id} above`);
      for (const id of over.station)
        assert.ok(under.station.has(id) || ends.has(id), `${name}: station ${id} above for no reason`);
      assert.ok(
        (over.route.size > 0 || under.via.size > 0) && over.station.size > 0,
        `${name}: the transaction's route or router, and station`,
      );
      // Each route reached through the router has its leg above the sheet.
      for (const id of under.via)
        assert.match(h, new RegExp(`data-rail-over-router-leg="${id}"`), `${name}: the router's leg to ${id}`);
      // The layer above is drawn only: no control, no name for a reader.
      // Its counts and its router legs' labels follow it, as controls.
      const from = h.indexOf('data-rail-over=""');
      const controls = ["data-rail-marks=", "data-rail-leg-label="]
        .map((k) => h.indexOf(k, from))
        .filter((i) => i > 0)
        .map((i) => h.lastIndexOf("<g", i));
      const layer = h.slice(from, controls.length ? Math.min(...controls) : undefined);
      assert.match(h, /aria-hidden="true" pointer-events="none" data-rail-over=""/, name);
      assert.doesNotMatch(layer.split("</svg>")[0], /aria-label=|tabindex=|role="button"/, `${name}: no control above`);
      // The dimmed routes keep their controls and their state words.
      assert.match(h, /data-rail-state="(faded|not-counted)"/, name);
    }
    assert.ok(one >= 3, `${F.name}: one-transaction views checked`);
  });
}

test("sheet: a route whose pop-up is open is raised above it with its stations", () => {
  const args = {
    tracks: [{ route: "a" }, { route: "b" }, { route: "b" }, { route: "market:x" }],
    lanes: [{ id: "f1" }, { id: "f2" }],
    stations: [{ id: "sa" }, { id: "sb" }, { id: "sc" }],
    routeStations: { a: ["sa"], b: ["sb"] },
    trackUsed: (t) => t === "a",
    laneMoved: (id) => id === "f1",
    laneEnds: (l) => (l.id === "f1" ? ["sc"] : ["sa"]),
    stationUsed: (id) => id === "sa",
    routeOf: (t) => (t.startsWith("market:") ? null : t),
  };
  const shut = B.railAboveSheet({ ...args, raised: null });
  assert.deepEqual([...shut.tracks], ["a"]);
  assert.deepEqual([...shut.stations], ["sa", "sc"], "a raised flow raises its end stations");
  assert.deepEqual([...shut.lanes], ["f1"]);
  const open = B.railAboveSheet({ ...args, raised: "b" });
  assert.deepEqual([...open.tracks], ["a", "b"]);
  assert.deepEqual([...open.stations], ["sa", "sb", "sc"]);
  assert.deepEqual([...open.lanes], ["f1"], "a raised route brings no flow");
});

// The event's marks above the sheet against what they sit on: the canvas,
// or a zone's band under the sheet. Labels sit clear of the lines; where a
// line crosses a dimmed one the crossing is a point, its length on these.
const SHEET_FG = { light: "#181818", dark: "#FFFFFF" };
test("sheet contrast: the loop, station names and the flows read on every backdrop above the sheet", () => {
  const W = S.railSheetBackdrops();
  for (const t of ["light", "dark"])
    for (const bg of W[t]) {
      assert.ok(contrast(SHEET_FG[t], bg) >= 4.5, `station name on ${bg}`);
      assert.ok(contrast(S.RAIL_LOOP[t], bg) >= 3, `loop on ${bg}`);
      assert.ok(
        contrast(S.RAIL_LANE[t], bg) >= 3,
        `flow ${S.RAIL_LANE[t]} on ${bg}: ${contrast(S.RAIL_LANE[t], bg).toFixed(2)}`,
      );
      const text = t === "light" ? S.RAIL_LANE.textLight : S.RAIL_LANE.textDark;
      assert.ok(contrast(text, bg) >= 4.5, `flow label ${text} on ${bg}`);
    }
});
for (const F of FAMILIES) {
  test(`${F.name} sheet contrast: every route's label and pill text reach 4.5:1 and its line 3:1 above the sheet`, () => {
    const W = S.railSheetBackdrops();
    for (const [name, c] of railInks(F.family)) {
      for (const bg of W.light) {
        const ink = c.ink ?? c.light;
        assert.ok(contrast(ink, bg) >= 4.5, `${name} label ${ink} on ${bg}: ${contrast(ink, bg).toFixed(2)}`);
        const line = Math.max(contrast(c.light, bg), c.cased ? contrast(c.ink ?? c.light, bg) : 0);
        assert.ok(line >= 3, `${name} line on ${bg}: ${line.toFixed(2)}`);
      }
      for (const bg of W.dark) {
        const r = contrast(c.dark, bg);
        assert.ok(r >= 4.5, `${name} label and line ${c.dark} on ${bg}: ${r.toFixed(2)}`);
      }
    }
  });
}

// ── The sheet keeps the one rule, and one holder (ui-jobs 954) ───────────────

for (const F of FAMILIES) {
  test(`${F.name} sheet: nothing this transaction's map cannot count reads as used under the sheet, routes or flows`, () => {
    const html = F.ssr();
    let routes = 0;
    let flows = 0;
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      if (!h.includes('data-rail-sheet=""')) continue;
      for (const m of h.matchAll(
        /data-rail-route="([^"]+)" data-rail-state="not-counted" data-rail-drawn="([^"]+)"/g,
      )) {
        assert.equal(m[2], "not-counted", `${name}: route ${m[1]} drawn ${m[2]}`);
        routes += 1;
      }
      const lanes = h.split(/(?=<g data-rail-lane=")/).slice(1);
      for (const g of lanes) {
        const id = g.match(/data-rail-lane="([^"]+)"/)[1];
        const words = g.match(/aria-label="open [^"]*"/)?.[0] ?? "";
        if (!/not counted/.test(words)) continue;
        flows += 1;
        assert.match(g, /data-rail-drawn="not-counted"/, `${name}: flow ${id} drawn not counted`);
        const path = g.match(/<path d="[^"]*"([^>]*)>/g).find((p) => !/data-rail-bridge/.test(p));
        assert.match(path, /stroke-dasharray="0.1 5"/, `${name}: flow ${id} dotted`);
        assert.doesNotMatch(path, /var\(--rail-lane\)/, `${name}: flow ${id} not sage`);
      }
    }
    // Where a flow's rule names a route Rails can't see.
    if (Object.keys(F.family.laneRules).some((l) => D.railLaneBlindBy(F.family, l)))
      assert.ok(flows > 0, `${F.name}: not-counted flows checked under a sheet`);
    assert.ok(routes >= 0);
  });

  test(`${F.name} sheet: the accessible tree holds one holder, its face and words once`, () => {
    const html = F.ssr();
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      if (!h.includes("data-rail-map")) continue;
      assert.equal(h.split('data-rail-holder=""').length - 1, 1, `${name}: one holder control`);
      assert.ok(h.split('data-rail-holder-face=""').length - 1 <= 1, `${name}: one face hook`);
      if (!h.includes('data-rail-sheet=""')) {
        assert.doesNotMatch(h, /data-rail-over-holder/, name);
        continue;
      }
      const over = h.indexOf('aria-hidden="true" pointer-events="none" data-rail-over=""');
      assert.ok(over > 0, `${name}: the layer above is hidden from readers`);
      // The copy above the sheet sits inside that hidden layer.
      const end = h.indexOf("</svg>", over);
      const copy = h.indexOf("data-rail-over-holder", over);
      if (h.includes("data-rail-holder-face"))
        assert.ok(copy > over && copy < end, `${name}: the face's copy is hidden`);
      assert.equal(h.split("data-rail-over-holder").length - 1, h.includes("data-rail-holder-face") ? 1 : 0, name);
    }
  });
}

// Where a mark above the sheet crosses a dimmed line it sits on its halo,
// the canvas's colour (ui-jobs 954): every route's label and line, the flows
// and the loop read there, and every mark above the sheet carries one.
for (const F of FAMILIES) {
  test(`${F.name} sheet contrast at a crossing: on the halo every label reaches 4.5:1 and every line 3:1`, () => {
    const X = S.railSheetCrossing();
    for (const [name, c] of railInks(F.family)) {
      const ink = c.ink ?? c.light;
      assert.ok(
        contrast(ink, X.light) >= 4.5,
        `${name} label ${ink} at a crossing: ${contrast(ink, X.light).toFixed(2)}`,
      );
      const line = Math.max(contrast(c.light, X.light), c.cased ? contrast(ink, X.light) : 0);
      assert.ok(line >= 3, `${name} line at a crossing: ${line.toFixed(2)}`);
      assert.ok(contrast(c.dark, X.dark) >= 4.5, `${name} ${c.dark} at a crossing, dark`);
    }
    for (const t of ["light", "dark"]) {
      assert.ok(contrast(S.RAIL_LANE[t], X[t]) >= 3, `flow at a crossing, ${t}`);
      assert.ok(contrast(S.RAIL_LOOP[t], X[t]) >= 3, `loop at a crossing, ${t}`);
    }
    const html = F.ssr();
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      if (!h.includes('data-rail-sheet=""')) continue;
      const layer = h.slice(h.indexOf('data-rail-over=""')).split("</svg>")[0];
      for (const g of layer.split(/(?=<g data-rail-over-route=)/).slice(1))
        assert.match(
          g,
          /^<g data-rail-over-route="[^"]+"><path[^>]*stroke="var\(--background\)"[^>]*data-rail-halo=""/,
          `${name}: a route's halo`,
        );
      for (const g of layer.split(/(?=<g data-rail-over-lane=)/).slice(1))
        assert.match(
          g,
          /^<g data-rail-over-lane="[^"]+"[^>]*>(?:<path[^>]*data-rail-bridge[^>]*>(?:<\/path>)?)*<path[^>]*stroke="var\(--background\)"/,
          `${name}: a flow's halo`,
        );
    }
  });
}

for (const F of FAMILIES) {
  test(`${F.name} sheet: an interchange rises only with a raised route of its group`, () => {
    const html = F.ssr();
    const prefix = F.family.groupTrackPrefix;
    let checked = 0;
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      if (!h.includes('data-rail-sheet=""')) continue;
      const layer = h.slice(h.indexOf('data-rail-over=""')).split("</svg>")[0];
      const routes = [...layer.matchAll(/data-rail-over-route="([^"]+)"/g)].map((m) => m[1]);
      const groupOf = (r) =>
        r.startsWith(prefix) ? r.slice(prefix.length) : r.includes(":") ? r.split(":").pop() : null;
      const raisedGroups = new Set(routes.map(groupOf).filter(Boolean));
      const interchanges = [...layer.matchAll(/data-rail-over-interchange="([^"]+)"/g)].map((m) => m[1]);
      for (const g of interchanges)
        assert.ok(raisedGroups.has(g), `${name}: interchange ${g} raised with no route of its group`);
      // Every bundle a raised route runs through has its interchange raised.
      const bundles = new Set([...h.matchAll(/data-rail-interchange="([^"]+)"/g)].map((m) => m[1]));
      for (const g of raisedGroups)
        if (bundles.has(g)) assert.ok(interchanges.includes(g), `${name}: interchange ${g}`);
      checked += 1;
    }
    assert.ok(checked > 0);
  });
}

/** Every opener the openers tests find, for the inventory. */
const OPENERS = [];

// ── Who opens a route (ui-jobs 957, 961) ─────────────────────────────────────
// A line's stretch takes no press. Each route the view draws has one opener
// in the keyboard's reach: its count, which opens its pop-up; on a
// transaction's map, its leg's label from the router; else its station,
// whose pop-up says its state in one line. A route's name is never one.
for (const F of FAMILIES) {
  test(`${F.name} openers: no stretch is a control, and every drawn route has exactly one opener`, () => {
    const html = F.ssr();
    const prefix = F.family.groupTrackPrefix;
    const idOf = (t) => F.family.trackRouteId?.(t) ?? t;
    let checked = 0;
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      if (!h.includes("data-rail-map")) continue;
      const at = h.indexOf("data-rail-sheet");
      const below = at < 0 ? h : h.slice(0, at);
      // Each stretch's group: its lines alone, no role, tab stop or cursor.
      for (const g of below.split(/(?=<g data-rail-route=")/).slice(1)) {
        const body = g.slice(0, g.indexOf("</g>"));
        assert.doesNotMatch(body, /role=|tabindex=|cursor|data-rail-track-control/, `${name}: a stretch is inert`);
      }
      const drawn = new Set(
        [...below.matchAll(/<g data-rail-route="([^"]+)"/g)]
          .map((m) => m[1])
          .filter((t) => !t.startsWith(prefix))
          .map(idOf),
      );
      const count = new Map();
      const svg = h;
      // Nothing in the drawn layer above the sheet is a control.
      if (at >= 0) {
        const from = svg.indexOf('data-rail-over=""');
        const ends = ["data-rail-marks=", "data-rail-leg-label="]
          .map((k) => svg.indexOf(k, from))
          .filter((i) => i > 0)
          .map((i) => svg.lastIndexOf("<g", i));
        const layer = svg.slice(from, ends.length ? Math.min(...ends) : undefined);
        assert.doesNotMatch(layer, /data-rail-opener=/, `${name}: no opener in the drawn layer`);
      }
      for (const m of svg.matchAll(/<(?:g|text)\b[^>]*>/g)) {
        const tag = m[0];
        const ids = tag.match(/data-rail-opener="([^"]+)"/)?.[1];
        if (!ids) continue;
        assert.match(tag, /tabindex="0"/, `${name}: the opener of ${ids} takes the keyboard`);
        assert.match(tag, /aria-label="[^"]+"/, `${name}: the opener of ${ids} has words`);
        assert.doesNotMatch(tag, /data-rail-route-name=/, `${name}: a name is no opener`);
        // A station's mark opens its setting or footpath, no route (ui-jobs 964).
        if (/data-rail-station-mark=/.test(tag)) continue;
        const kind = /data-rail-count=/.test(tag) ? "count" : /data-rail-leg-label=/.test(tag) ? "leg" : "station";
        if (kind === "station") assert.match(tag, /data-rail-station=/, `${name}: ${ids} opens from a station`);
        for (const id of ids.split(" ")) {
          count.set(id, (count.get(id) ?? 0) + 1);
          OPENERS.push({ family: F.name, view: name, route: id, kind });
        }
      }
      // On the overview a route whose opener would be a station inside its
      // group's zone opens from that zone, the link to its map (ui-jobs 965).
      const overview = h.includes('data-rail-view="overview"') && !h.includes("data-rail-panel");
      for (const id of drawn) {
        const group = id.split(":")[1];
        if (overview && !count.has(id) && group && h.includes(`data-rail-open-market="${group}"`)) {
          OPENERS.push({ family: F.name, view: name, route: id, kind: "zone" });
          checked += 1;
          continue;
        }
        assert.equal(count.get(id) ?? 0, 1, `${name}: ${id} has one opener`);
        checked += 1;
      }
      // A route this view counts opens from its count or its leg, never a
      // station, whose pop-up says only a state.
      const used = new Set(
        [...below.matchAll(/<g data-rail-route="([^"]+)" data-rail-state="used"/g)].map((m) => idOf(m[1])),
      );
      for (const o of OPENERS.filter((x) => x.family === F.name && x.view === name && x.kind === "station"))
        assert.ok(!used.has(o.route), `${name}: ${o.route} is used and opens from a station`);
    }
    assert.ok(checked > 40, `${F.name}: ${checked} routes checked`);
  });
}

test("railRouteOpener: the count, else the router leg's label, else the first station (ui-jobs 961)", () => {
  assert.deepEqual(B.railRouteOpener({ count: true, leg: true, stations: ["s"] }), { kind: "count" });
  assert.deepEqual(B.railRouteOpener({ count: false, leg: true, stations: ["s"] }), { kind: "leg" });
  assert.deepEqual(B.railRouteOpener({ count: false, leg: false, stations: ["a", "b"] }), {
    kind: "station",
    id: "a",
  });
  assert.equal(B.railRouteOpener({ count: false, leg: false, stations: [] }), null);
});

test("openers inventory: a used route opens from its count, or its router leg on a transaction's map; only a route with no count opens from a station (ui-jobs 961)", () => {
  assert.ok(OPENERS.length > 100, `${OPENERS.length} openers`);
  if (process.env.RAIL_OPENERS) {
    const by = new Map();
    for (const o of OPENERS) {
      const k = `${o.family} ${o.view}`;
      const v = by.get(k) ?? { count: 0, leg: 0, station: 0 };
      v[o.kind] += 1;
      by.set(k, v);
    }
    console.log(JSON.stringify(Object.fromEntries(by)));
  }
  for (const k of ["count", "station"])
    assert.ok(
      OPENERS.some((o) => o.kind === k),
      k,
    );
});

test("layout: a group's markers share one centre x, on the run its lines hold level, left of every name (ui-jobs 960)", () => {
  let checked = 0;
  for (const [name, v, state] of overviews()) {
    for (const b of v.bundles) {
      const own = v.tracks.filter((t) => t.name && t.route.endsWith(`:${b.group}`) && t.pill);
      assert.ok(own.length > 1, `${name}: ${b.group}'s routes`);
      const xs = new Set(own.map((t) => t.pill[0]));
      assert.equal(xs.size, 1, `${name}: ${b.group}'s markers at ${[...xs].join(", ")}`);
      const x = own[0].pill[0];
      for (const t of own) {
        const [ex, ey] = t.points[t.points.length - 1];
        const [sx, sy] = t.points[t.points.length - 2];
        assert.equal(sy, ey, `${name}: ${t.route} ends level`);
        assert.equal(t.pill[1], ey, `${name}: ${t.route}'s markers on its line`);
        const w = S.railMarksWidth(state.marks[t.route] ?? []);
        const nameX0 = t.name.at[0] - S.railTextWidth(t.name.text, S.RAIL_NAME_SIZE);
        assert.ok(x - w / 2 >= sx && x + w / 2 <= Math.min(ex, nameX0), `${name}: ${t.route}'s markers on its run`);
        checked++;
      }
    }
  }
  assert.ok(checked > 20, `${checked} routes checked`);
});

test("Polaris: the Swap router draws as the swap mark on the map, its words kept for a reader (ui-jobs 960, 961)", () => {
  const html = railOneMapEach(polarisSsr());
  const svg = (h) => h.slice(h.indexOf("<svg"), h.lastIndexOf("</svg>"));
  for (const name of ["c513", "txZap", "marketUsdp"]) {
    const map = svg(html[name]);
    assert.doesNotMatch(map, /lucide-arrow-right-left/, `${name}: no ⇄ icon`);
    assert.doesNotMatch(map, />[^<]*via Swap router[^<]*</, `${name}: no "via Swap router" drawn as words`);
    // The parked or diverted capsule carries the mark.
    const router = map.slice(map.indexOf("data-rail-router="));
    assert.match(router, /data-swap-mark="rail"/, `${name}: the router's mark`);
  }
  // A route's share through the router leaves its line (ui-jobs 961): no
  // route's marker holds the 45° mark, and its count's words name the share.
  assert.doesNotMatch(svg(html.c513), /data-rail-marks="[^"]*"><g [^>]*data-rail-mark="router"/);
  assert.doesNotMatch(svg(html.c513), /data-rail-count-kind="router"/);
  assert.match(
    svg(html.c513),
    /aria-label="open mint &amp; burn: 6 to the bonding curve, all via Swap router"[^>]*data-rail-opener=/,
  );
  // The router keeps its mark on a transaction's trunk.
  assert.match(svg(html.txZap), /data-rail-mark="router"[^>]*>(?:<[^>]+>)*<svg[^>]*data-swap-mark="rail"/);
});

for (const F of FAMILIES)
  test(`${F.name}: a group's zone is the link to its map, its border teal under the pointer and focus, its ring outside it (ui-jobs 965)`, () => {
    const html = F.ssr();
    let seen = 0;
    for (const [name] of F.ssrCases()) {
      for (const m of html[name].matchAll(/<a [^>]*data-rail-open-market="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
        seen++;
        // The zone's band and its focus ring, nothing else: the stations,
        // routes and marks over it are drawn after it.
        assert.match(m[2], new RegExp(`^<rect [^>]*data-rail-zone="group:${m[1]}"`), `${name}: the zone`);
        assert.match(
          m[2],
          /<rect [^>]*fill="none" stroke="transparent"[^>]*data-rail-zone-ring=""/,
          `${name}: the ring`,
        );
        assert.doesNotMatch(m[2], /data-rail-station=|data-rail-route=|data-rail-station-mark=/, name);
        assert.match(m[0], new RegExp(`aria-label="open the [^"]+ map"`), name);
      }
      assert.doesNotMatch(html[name], /data-rail-open-(hit|ring|icon)/, `${name}: no map button`);
    }
    assert.ok(seen > 0, "zones checked");
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    assert.match(
      css,
      /\[data-rail-open-market\]:focus-visible \[data-rail-zone-ring\] \{\s*stroke: var\(--focus-ring\)/,
    );
    assert.match(css, /\[data-rail-open-market\]:hover \[data-rail-zone\] \{\s*stroke: var\(--color-teal-700\)/);
    assert.match(
      css,
      /\.dark \[data-rail-svg\] \[data-rail-open-market\]:hover \[data-rail-zone\] \{\s*stroke: var\(--color-teal-400\)/,
    );
  });

// ── Nothing draws inside the loop (ui-jobs 960) ─────────────────────────────

const RT = await import("../../lib/shared/rail-map/router.ts");

/** Every view a family draws: the overviews the layout tests lay out, and
 *  each group's map. */
function allViews() {
  const out = overviews().map(([name, v]) => [name, v]);
  for (const F of FAMILIES) for (const g of F.family.groups) out.push([`${F.name} ${g.key} map`, F.family.view(g.key)]);
  return out;
}

// On the overview a group's zone is one control (ui-jobs 965): the routes'
// markers and names, which keep their own presses, sit outside every zone.
test("overview: no route's markers or name inside a group's zone", () => {
  let checked = 0;
  for (const [name, v, state] of overviews()) {
    const zones = v.zones.filter((z) => z.id.startsWith("group:")).map((z) => z.box);
    const inside = (b) => zones.some((z) => b.x0 < z.x + z.w && b.x1 > z.x && b.y0 < z.y + z.h && b.y1 > z.y);
    for (const t of v.tracks) {
      if (t.name) {
        checked++;
        assert.ok(!inside(textBox("n", t.name.text, t.name.at, 12, t.name.anchor)), `${name}: ${t.route}'s name`);
      }
      const ms = state.marks[t.route];
      if (t.pill && ms?.length)
        for (const m of S.railMarkBoxes(ms, t.pill)) assert.ok(!inside(m), `${name}: ${t.route}'s markers`);
    }
  }
  assert.ok(checked > 20, `${checked}`);
});

// A group's map's left side matches the overview's zone (ui-jobs 965): the
// zone's edge 10 left of the leftmost station or line it holds; each route's
// name right-aligned 4 short of that edge, 10 over its line, with no blurb
// under it; the markers left of the widest name, clear of it; and no word in
// the zone crosses its edge.
test("group maps: the zone's left edge, the route names and the markers as the overview draws them", () => {
  let checked = 0;
  for (const F of FAMILIES)
    for (const g of F.family.groups) {
      const v = F.family.view(g.key);
      const name = `${F.name} ${g.key} map`;
      const [z] = v.zones;
      const edge = z.box.x;
      const inZone = (x, y) => x >= edge && y >= z.box.y && y <= z.box.y + z.box.h;
      // The leftmost thing it holds: a capsule's or a dot's left, or a line
      // turning inside it (a track's own stretch starts at its first point).
      const lefts = [
        ...v.stations
          .filter((st) => inZone(st.at[0] + 20, st.at[1]))
          .map((st) => st.at[0] - (st.shape === "pill" ? st.w / 2 : 9)),
        ...v.tracks.filter((t) => !t.junction).flatMap((t) => t.points.map((p) => p[0])),
      ];
      assert.equal(Math.min(...lefts) - 10, edge, `${name}: the zone 10 left of what it holds`);
      const named = v.tracks.filter((t) => t.name);
      // Aave V3's reserve map has two routes, Supply and Borrow.
      assert.ok(named.length >= 2, name);
      for (const t of named) {
        checked++;
        const y = t.points.at(-1)[1];
        assert.deepEqual(t.name.at, [edge - 4, y - 10], `${name}: ${t.route}'s name`);
        assert.equal(t.name.anchor, "end", `${name}: ${t.route}'s name right-aligned`);
        assert.equal(t.caption, undefined, `${name}: ${t.route} has no blurb`);
        const nb = textBox("name", t.name.text, t.name.at, 12, "end");
        const ms = [{ kind: "both", n: 9999 }];
        for (const m of S.railMarkBoxes(ms, t.pill))
          assert.ok(m.x1 < nb.x0, `${name}: ${t.route}'s markers left of its name`);
      }
      for (const w of wordsOf(v, {}).filter((w) => w.y1 > z.box.y && w.y0 < z.box.y + z.box.h))
        assert.ok(w.x1 <= edge || w.x0 >= edge, `${name}: ${w.what} across the zone's edge`);
    }
  assert.ok(checked >= 12, `${checked}`);
});

test("geometry: no line, flow, stub or router leg draws inside the loop, in every view of both families (ui-jobs 960)", () => {
  let checked = 0;
  for (const [name, v] of allViews()) {
    const [cx, cy] = v.loop.c;
    const paths = [
      ...v.tracks.map((t) => [`track ${t.route}`, t.points]),
      ...v.lanes.map((l) => [`flow ${l.id}`, l.points]),
      ...S.railStubsOf(v).flatMap((st) => (st.points.length ? [[S.railStubPopupId(st), st.points]] : [])),
    ];
    // The router diverted to every route it can reach.
    if (v.router) {
      const legs = Object.keys(v.router.entries).map((route) => ({ route, words: "", label: route, place: "" }));
      const p = RT.railRouterPlace(v, legs, "Swap router");
      if (p) paths.push(["router trunk", p.trunk.points], ...p.legs.map((l) => [`router leg ${l.route}`, l.points]));
    }
    for (const [what, pts] of paths)
      for (let i = 0; i < pts.length; i++) {
        const [a, b] = [pts[Math.max(0, i - 1)], pts[i]];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
        for (let s = 0; s <= steps; s++) {
          const x = a[0] + ((b[0] - a[0]) * s) / steps;
          const y = a[1] + ((b[1] - a[1]) * s) / steps;
          const d = Math.hypot(x - cx, y - cy);
          // A line's centre stays on or outside the loop's: its own half
          // and its round cap then sit under the loop's stroke at most.
          assert.ok(d >= v.loop.r - 0.1, `${name}: ${what} at (${x.toFixed(1)}, ${y.toFixed(1)}) inside the loop`);
          checked++;
        }
      }
  }
  assert.ok(checked > 10000, `${checked} points`);
});

test("geometry: each bundle line leaves its interchange's outer edge and turns once each way to its row (ui-jobs 960)", () => {
  let checked = 0;
  for (const [name, v] of allViews())
    for (const b of v.bundles) {
      const own = v.tracks.filter((t) => t.route.endsWith(`:${b.group}`) && t.name);
      for (const t of own) {
        const [x0, y0] = t.points[0];
        // At the capsule's outer edge, or on the loop where it runs further out.
        const ring = v.loop.c[0] + Math.sqrt(v.loop.r ** 2 - (y0 - v.loop.c[1]) ** 2);
        assert.ok(
          x0 === b.interchange.at[0] + 9 || Math.abs(x0 - ring) < 0.1,
          `${name}: ${t.route} starts at the capsule's outer edge or the loop`,
        );
        assert.ok(Math.abs(y0 - b.interchange.at[1]) < b.interchange.h / 2, `${name}: ${t.route} inside its height`);
        // Its height moves one way only: no S-jog.
        const dys = t.points.slice(1).map((p, i) => Math.sign(Math.round(p[1] - t.points[i][1])));
        assert.ok(!(dys.includes(1) && dys.includes(-1)), `${name}: ${t.route} rises and falls`);
        // Its x never goes back.
        t.points.slice(1).forEach((p, i) => assert.ok(p[0] >= t.points[i][0], `${name}: ${t.route} turns back`));
        checked++;
      }
    }
  assert.ok(checked > 20, `${checked} lines`);
});

// ── Route markers (ui-jobs 960) ─────────────────────────────────────────────

for (const F of FAMILIES)
  test(`${F.name} markers: each arrow reaches 3:1 on its circle, and each count 4.5:1 on the canvas, in both themes (ui-jobs 960)`, () => {
    let checked = 0;
    for (const [name, c] of railInks(F.family))
      for (const dark of [false, true]) {
        const canvas = dark ? S.RAIL_CANVAS.dark : S.RAIL_CANVAS.light;
        const fill = railMarkFill(c, dark);
        const ink = dark ? c.dark : (c.ink ?? c.light);
        for (const bg of canvas) {
          const arrow = S.railContrast(bg, fill);
          assert.ok(arrow >= 3, `${name} ${dark ? "dark" : "light"}: the arrow on ${fill} at ${arrow.toFixed(2)}:1`);
          const count = S.railContrast(ink, bg);
          assert.ok(count >= 4.5, `${name} ${dark ? "dark" : "light"}: the count on ${bg} at ${count.toFixed(2)}:1`);
          checked++;
        }
      }
    // The fill reaches the drawing as `--rail-<line>-mark`.
    assert.match(railColourCss(F.family), /--rail-[a-z0-9-]+-mark:#/);
    assert.ok(checked > 20, `${checked} checked`);
  });

/** The pop-up and modal surfaces a count's pill sits on, light then dark:
 *  the tooltip's and the modal's (app/globals.css: --rb-tooltip-bg,
 *  --surface-overlay), white standing for both light ones. */
const POP_SURFACES = { light: ["#FFFFFF"], dark: ["#050507", "#151921"] };

for (const F of FAMILIES)
  test(`${F.name} pills: every count's figures reach 4.5:1 and its outline 3:1 on the canvas and the pop-up surfaces, at rest and hovered, in both themes (ui-jobs 961)`, () => {
    let checked = 0;
    for (const [name, c] of railInks(F.family))
      for (const dark of [false, true]) {
        const t = dark ? "dark" : "light";
        const ink = dark ? c.dark : (c.ink ?? c.light);
        for (const bg of [...S.RAIL_CANVAS[t], ...POP_SURFACES[t]]) {
          // At rest: figures and outline in the ink on the surface.
          const rest = S.railContrast(ink, bg);
          assert.ok(rest >= 4.5, `${name} ${t}: figures on ${bg} at ${rest.toFixed(2)}:1`);
          assert.ok(rest >= 3, `${name} ${t}: outline on ${bg}`);
          checked++;
        }
        // Hovered or focused: the pill fills in its ink, the figures in the
        // canvas's colour; its edge against the canvas is the ink's.
        for (const bg of S.RAIL_CANVAS[t]) {
          const hover = S.railContrast(bg, ink);
          assert.ok(hover >= 4.5, `${name} ${t}: hovered figures at ${hover.toFixed(2)}:1`);
          checked++;
        }
      }
    // The router's trunk pill on a transaction's map, in the loop's ink.
    for (const t of ["light", "dark"])
      for (const bg of S.RAIL_CANVAS[t]) assert.ok(S.railContrast(S.RAIL_LOOP[t], bg) >= 4.5, `trunk pill ${t}`);
    // Another address's act (ui-jobs 986): its count's figures and triangle
    // at rest and hovered, and its dashed flow, in both themes.
    for (const t of ["light", "dark"])
      for (const tone of ["caution", "critical"]) {
        const ink = S.RAIL_HIT_INK[tone][t];
        for (const bg of [...S.RAIL_CANVAS[t], ...POP_SURFACES[t]])
          assert.ok(S.railContrast(ink, bg) >= 4.5, `hit ${tone} ${t}: figures on ${bg}`);
        for (const bg of S.RAIL_CANVAS[t]) {
          assert.ok(S.railContrast(bg, ink) >= 4.5, `hit ${tone} ${t}: hovered figures`);
          assert.ok(S.railContrast(S.RAIL_HIT_LINE[tone][t], bg) >= 3, `hit ${tone} ${t}: dashed flow on ${bg}`);
        }
      }
    // The values the map sets: its count's inks, and the flow's tokens.
    const src =
      readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
      readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
    for (const tone of ["caution", "critical"])
      assert.ok(
        src.includes(
          `[--rail-hit-${tone}:${S.RAIL_HIT_INK[tone].light}] dark:[--rail-hit-${tone}:${S.RAIL_HIT_INK[tone].dark}]`,
        ),
        `--rail-hit-${tone} is RAIL_HIT_INK`,
      );
    assert.match(src, /caution: "var\(--tone-caution-text\)",\n  critical: "var\(--tone-critical\)",/);
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    assert.match(
      css,
      /--tone-caution-text: var\(--color-caution-600\);[\s\S]*--tone-caution-text: var\(--color-caution-400\);/,
    );
    assert.match(css, /--color-caution-600: #ea580c;/i);
    assert.match(css, /--color-caution-400: #fb923c;/i);
    assert.ok(checked > 40, `${checked} checked`);
  });

/** A heavy load on every route that draws a marker (one a route, ui-jobs
 *  961): five digits, the widest pill, and three. */
const HEAVY = [
  { kind: "both", n: 12345 },
  { kind: "to", n: 120 },
  { kind: "dot", n: 7 },
];
/** Each view with markers on its routes: the overviews' own states, and
 *  each group's map with each load on every route. */
function markedViews() {
  const out = overviews().map(([name, v, state]) => [name, v, state.marks]);
  for (const F of FAMILIES)
    for (const g of F.family.groups) {
      const bare = F.family.view(g.key);
      for (const m of HEAVY) {
        const marks = Object.fromEntries(bare.tracks.filter((t) => t.pill).map((t) => [t.route, [m]]));
        out.push([
          `${F.name} ${g.key} map, ${m.kind} ${m.n}`,
          F.family.view(g.key, { gathered: [], open: false, marks }),
          marks,
        ]);
      }
    }
  return out;
}

test("collision: no marker or its count's pill sits over another, a name, a station, a junction or another line (ui-jobs 960, 961)", () => {
  let checked = 0;
  for (const [name, v, marks] of markedViews()) {
    const idOf = (t) => (t === "svpeth:zap" ? "svpeth" : t);
    const boxes = v.tracks
      .filter((t) => t.pill && (marks[t.route] ?? marks[idOf(t.route)])?.length)
      .flatMap((t) =>
        S.railMarkBoxes(marks[t.route] ?? marks[idOf(t.route)], t.pill).map((b, k) => ({
          what: `${t.route} marker ${k}`,
          route: t.route,
          at: t.pill,
          ...b,
        })),
      );
    // svpETH carries its markers on one of its two stretches.
    const drawn = boxes.filter((b) => b.route !== "svpeth:zap" || !boxes.some((o) => o.route === "svpeth"));
    const others = wordsOf(v, {}).filter((w) => !w.what.startsWith("marker"));
    const stations = stationsOf(v);
    const lines = linesOf(v);
    for (const b of drawn) {
      checked++;
      // On its own line: level where it sits.
      const t = v.tracks.find((x) => x.route === b.route && x.pill === b.at);
      const on = t.points.some((p, i) => {
        const q = t.points[i + 1];
        return (
          q && p[1] === b.at[1] && q[1] === b.at[1] && Math.min(p[0], q[0]) <= b.x0 && Math.max(p[0], q[0]) >= b.x1
        );
      });
      assert.ok(on, `${name}: ${b.what} on a level run of its line`);
      for (const o of drawn) if (o !== b) assert.ok(!overlaps(b, o), `${name}: ${b.what} over ${o.what}`);
      for (const w of others) assert.ok(!overlaps(b, w), `${name}: ${b.what} over ${w.what}`);
      for (const s of stations) assert.ok(!overlaps(b, s), `${name}: ${b.what} over ${s.what}`);
      for (const j of v.tracks.filter((x) => x.junction))
        assert.ok(
          !overlaps(b, { x0: j.junction[0] - 8, x1: j.junction[0] + 8, y0: j.junction[1] - 8, y1: j.junction[1] + 8 }),
          `${name}: ${b.what} over ${j.route}'s junction`,
        );
      for (const seg of lines) {
        if (seg.id === b.route || idOf(seg.id) === idOf(b.route)) continue;
        assert.ok(!crosses(seg, b), `${name}: ${seg.id} through ${b.what}`);
      }
    }
  }
  assert.ok(checked > 200, `${checked} markers checked`);
});

test("press areas: each marker's takes in its circle and count's pill, at least 24 by 24, and none overlaps another or a name or station (ui-jobs 960, 961)", () => {
  let checked = 0;
  for (const [name, v, marks] of markedViews()) {
    const idOf = (t) => (t === "svpeth:zap" ? "svpeth" : t);
    const tracks = v.tracks.filter((t) => t.pill && (marks[t.route] ?? marks[idOf(t.route)])?.length);
    const drawnOn = tracks.filter((t) => t.route !== "svpeth:zap" || !tracks.some((o) => o.route === "svpeth"));
    const areas = drawnOn.flatMap((t) => {
      const ms = marks[t.route] ?? marks[idOf(t.route)];
      const shapes = S.railMarkBoxes(ms, t.pill);
      return S.railMarkHitBoxes(ms, t.pill).flatMap((b, k) =>
        b ? [{ what: `${t.route} press area ${k}`, shape: shapes[k], ...b }] : [],
      );
    });
    const others = wordsOf(v, {}).filter((w) => !w.what.startsWith("marker"));
    const stations = stationsOf(v);
    for (const a of areas) {
      checked++;
      assert.ok(a.x1 - a.x0 >= 24 && a.y1 - a.y0 >= 24, `${name}: ${a.what} ${a.x1 - a.x0} by ${a.y1 - a.y0}`);
      // It holds the circle and the count it answers for.
      assert.ok(
        a.x0 <= a.shape.x0 && a.x1 >= a.shape.x1 && a.y0 <= a.shape.y0 && a.y1 >= a.shape.y1,
        `${name}: ${a.what} holds its marker`,
      );
      // Neighbours may meet; none overlaps.
      for (const o of areas) if (o !== a) assert.ok(!overlaps(a, o), `${name}: ${a.what} over ${o.what}`);
      for (const w of others) assert.ok(!overlaps(a, w), `${name}: ${a.what} over ${w.what}`);
      for (const st of stations) assert.ok(!overlaps(a, st), `${name}: ${a.what} over ${st.what}`);
    }
  }
  assert.ok(checked > 200, `${checked} press areas checked`);
});

/** A stretch's two ends, the station's and the loop's: the station's is
 *  the end nearest one of its route's stations. */
function endsOf(v, t, id) {
  const sts = (v.routeStations[id] ?? []).map((s) => v.stations.find((x) => x.id === s)).filter(Boolean);
  const [a, b] = [t.points[0], t.points[t.points.length - 1]];
  const near = (p) => Math.min(...sts.map((s) => Math.hypot(s.at[0] - p[0], s.at[1] - p[1])));
  return near(b) <= near(a) ? { station: b, loop: a } : { station: a, loop: b };
}
/** The arrow's way on screen for a marker drawn rotated by `deg`. */
const arrowOf = (kind, deg) => {
  const r = (deg * Math.PI) / 180;
  const k = kind === "from" ? -1 : 1;
  return [k * Math.cos(r), k * Math.sin(r)];
};
const toward = (v, from, to) => v[0] * (to[0] - from[0]) + v[1] * (to[1] - from[1]) > 0;

test("arrows: each marker's arrow points along its line toward the station for to, toward the loop for from, in every view (ui-jobs 960)", () => {
  let checked = 0;
  for (const [name, v, marks] of markedViews()) {
    for (const t of v.tracks) {
      if (!t.pill) continue;
      const id = t.route === "svpeth:zap" ? "svpeth" : t.route;
      if (!(v.routeStations[id] ?? []).length) continue;
      const { station, loop } = endsOf(v, t, id);
      const dir = S.railMarkDir(t.points, t.pill, t.head === true);
      const deg = Math.round((Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
      for (const kind of ["to", "from"]) {
        const a = arrowOf(kind, deg);
        const end = kind === "to" ? station : loop;
        assert.ok(
          toward(a, t.pill, end),
          `${name}: ${t.route}'s ${kind} arrow points ${kind === "to" ? "to its station" : "to the loop"}`,
        );
        checked++;
      }
    }
  }
  assert.ok(checked > 300, `${checked} arrows checked`);
});

test("arrows, rendered: every drawn to and from marker points the way its value went (ui-jobs 960)", () => {
  let checked = 0;
  for (const F of FAMILIES) {
    const html = F.ssr();
    const model = F.cases()[0].model;
    const state = B.railViewStateOf(model, F.family.groups, F.family.groupRoutes, false);
    const name0 = F.name === "Polaris" ? "c513" : "sample";
    for (const [name, v] of [
      [name0, F.family.view(null, state)],
      [F.groupCase, F.family.view(F.groupView, state)],
    ]) {
      for (const part of html[name].split('data-rail-marks="').slice(1)) {
        const id = part.slice(0, part.indexOf('"'));
        const body = part.slice(0, part.indexOf("data-rail-count="));
        for (const m of body.matchAll(
          /<g transform="translate\(([-\d.]+) ([-\d.]+)\) rotate\((-?\d+)\)" aria-hidden="true" data-rail-mark="(to|from)"/g,
        )) {
          const at = [Number(m[1]), Number(m[2])];
          const t = v.tracks.find(
            (x) =>
              x.pill &&
              (x.route === id || x.route === `${id}:zap`) &&
              x.pill[1] === at[1] &&
              Math.abs(x.pill[0] - at[0]) < 120,
          );
          assert.ok(t, `${name}: ${id}'s stretch at ${at}`);
          const { station, loop } = endsOf(v, t, id);
          assert.ok(
            toward(arrowOf(m[4], Number(m[3])), at, m[4] === "to" ? station : loop),
            `${name}: ${id}'s ${m[4]} arrow at ${at}`,
          );
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 5, `${checked} drawn arrows checked`);
});

test("one marker per route: each drawn route carries one marker and one count, a both-ways marker's arrows turned along its line (ui-jobs 961)", () => {
  let routes = 0;
  let both = 0;
  for (const F of FAMILIES) {
    const html = F.ssr();
    for (const [name] of F.ssrCases()) {
      const h = html[name];
      if (!h?.includes("data-rail-map")) continue;
      for (const part of h.split('data-rail-marks="').slice(1)) {
        const id = part.slice(0, part.indexOf('"'));
        const body = part.slice(0, part.search(/<g [^>]*data-rail-marks="|<\/svg><\/div>/) >>> 0);
        const marks = [...body.matchAll(/data-rail-mark="([a-z]+)"/g)].map((m) => m[1]);
        assert.equal(marks.length, 1, `${F.name} ${name}: ${id} draws one marker (${marks})`);
        assert.notEqual(marks[0], "router", `${F.name} ${name}: ${id}'s marker is no router's`);
        assert.equal((body.match(/data-rail-count="/g) ?? []).length, 1, `${F.name} ${name}: ${id}'s one count`);
        if (marks[0] === "both") {
          assert.match(body, /data-swap-mark="both"><g transform="rotate\(90 12 12\)">/, `${id}: along the run`);
          both++;
        }
        routes++;
      }
    }
  }
  assert.ok(routes >= 20, `${routes} routes`);
  assert.ok(both > 3, `${both} both-ways markers`);
});

test("railRouteMark: one way keeps its arrow, to and from or both ways the two-arrow mark, a way not recorded leaves the arrow, none recorded the dot, and the router's share leaves the line (ui-jobs 961)", () => {
  const R = { kind: "router", n: 3, via: "Swap router" };
  assert.deepEqual(D.railRouteMark([{ kind: "to", n: 4 }, R]), { kind: "to", n: 4 });
  assert.deepEqual(D.railRouteMark([{ kind: "from", n: 2 }]), { kind: "from", n: 2 });
  assert.deepEqual(D.railRouteMark([{ kind: "from", n: 21 }, { kind: "to", n: 34 }, R]), { kind: "both", n: 55 });
  // A transaction with no way leaves the arrow as the others give it.
  assert.deepEqual(
    D.railRouteMark([
      { kind: "to", n: 5 },
      { kind: "dot", n: 2 },
    ]),
    { kind: "to", n: 7 },
  );
  assert.deepEqual(
    D.railRouteMark([
      { kind: "from", n: 1 },
      { kind: "dot", n: 1 },
    ]),
    { kind: "from", n: 2 },
  );
  assert.deepEqual(
    D.railRouteMark([
      { kind: "from", n: 1 },
      { kind: "to", n: 1 },
      { kind: "dot", n: 1 },
    ]),
    { kind: "both", n: 3 },
  );
  // Its accessible name says both counts.
  assert.deepEqual(
    D.railRouteMarkWords(
      [
        { kind: "to", n: 5 },
        { kind: "dot", n: 2 },
      ],
      "the pools",
    ),
    ["5 to the pools", "2 direction not recorded"],
  );
  assert.deepEqual(D.railRouteMarkWords([{ kind: "dot", n: 2 }], "the pools"), ["2 transactions"]);
  // A no-way action the family names counts by its words; an unknown one
  // keeps "direction not recorded" (ui-jobs 961).
  assert.deepEqual(
    D.railRouteMarkWords(
      [
        { kind: "to", n: 1 },
        { kind: "dot", n: 8, words: { one: "Trove adjustment", many: "Trove adjustments" } },
        { kind: "dot", n: 1 },
      ],
      "the WETH Troves",
    ),
    ["1 to the WETH Troves", "8 Trove adjustments", "1 direction not recorded"],
  );
  assert.deepEqual(
    D.railRouteMarkWords(
      [{ kind: "dot", n: 3, words: { one: "Trove adjustment", many: "Trove adjustments" } }],
      "the WETH Troves",
    ),
    ["3 Trove adjustments"],
  );
  assert.deepEqual(
    D.railRouteMarkWords(
      [{ kind: "dot", n: 1, words: { one: "Trove adjustment", many: "Trove adjustments" } }],
      "the WETH Troves",
    ),
    ["1 Trove adjustment"],
  );
  assert.deepEqual(
    D.railRouteMarkWords(
      [
        { kind: "from", n: 3 },
        { kind: "to", n: 2 },
      ],
      "the PSM",
    ),
    ["5 to and from the PSM"],
  );
  assert.deepEqual(D.railRouteMark([{ kind: "both", n: 5 }]), { kind: "both", n: 5 });
  assert.deepEqual(D.railRouteMark([{ kind: "dot", n: 7 }]), { kind: "dot", n: 7 });
  assert.equal(D.railRouteMark([R]), null);
  assert.equal(D.railRouteMark([]), null);
  assert.deepEqual(D.railMarksOf({ state: "not-counted", marks: [{ kind: "to", n: 1 }] }), []);
});

test("contrast: an idle flow's and an untouched route's arrowhead read at 3:1 on both canvases; the lines stay decoration (ui-jobs 961)", () => {
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../lib/shared/rail-map/vars.ts", import.meta.url), "utf8");
  assert.match(src, /fill=\{k === "idle" \? "var\(--rail-idle-text\)"/, "the idle flow head takes --rail-idle-text");
  assert.match(
    src,
    /: "var\(--rail-idle-text\)";\n  const opacity = state === "faded"/,
    "the untouched route head too",
  );
  for (const t of ["light", "dark"])
    for (const bg of S.RAIL_CANVAS[t]) {
      const r = contrast(S.RAIL_IDLE_TEXT[t], bg);
      assert.ok(r >= 3, `idle head ${S.RAIL_IDLE_TEXT[t]} on ${bg}: ${r.toFixed(2)}`);
    }
});

// ── Station marks (decision 0075, ui-jobs 964) ──────────────────────────────

/** Every Liquity layout with its Troves stations open, and each branch's
 *  map with and without the delegate's footpath. */
async function liquityMarkedViews() {
  const { LIQUITY_V2_RAIL } = await import("../../lib/liquity-v2/rail-map.ts");
  const out = markedViews().filter(([name]) => name.startsWith("Liquity V2") || /^\d branch/.test(name));
  for (const g of LIQUITY_V2_RAIL.groups)
    out.push([
      `Liquity V2 ${g.key} map, delegated`,
      LIQUITY_V2_RAIL.view(g.key, { gathered: [], open: false, marks: {}, footpaths: [g.key] }),
      {},
    ]);
  return out;
}

test("station marks: the rate mark inside the Troves at their right end, its widest count and the party badge, clear of the station's name and every other name, label, marker and station on the Liquity layouts", async () => {
  let checked = 0;
  for (const [name, v, marks] of await liquityMarkedViews()) {
    const words = wordsOf(v, marks);
    const stations = stationsOf(v);
    for (const st of v.stations.filter((s) => s.id === "troves" || s.id.startsWith("troves:"))) {
      const at = S.railStationMarkAt(st, "end");
      assert.equal(at[0], st.at[0] + st.w / 2 - 14, `${name}: ${st.id}'s mark inside its trailing end`);
      const rate = { what: `rate mark ${st.id}`, ...S.railStationMarkBox(at, "99+", true) };
      // The station's own name, inset where it would meet the mark.
      const nm = S.railCapsuleLabel(st, st.label, { end: true });
      const own = textBox(`name ${st.id}`, nm.text, [nm.x, st.at[1] + 4], 13.2, "middle");
      assert.equal(nm.text, st.label, `${name}: ${st.id}'s name whole`);
      checked++;
      assert.ok(!overlaps(rate, own), `${name}: ${rate.what} over its station's name`);
      for (const w of words) assert.ok(!overlaps(rate, w), `${name}: ${rate.what} over ${w.what}`);
      for (const s of stations)
        if (s.what !== `station ${st.id}`) assert.ok(!overlaps(rate, s), `${name}: ${rate.what} over ${s.what}`);
      // Its count's pill clear of every line; the badge and circle sit
      // inside the station, which the lines meeting it stop at.
      const pill = { ...rate, y1: at[1] - S.RAIL_STATION_MARK.r };
      for (const l of linesOf(v)) assert.ok(!crosses(l, pill), `${name}: ${rate.what}'s pill over ${l.id}`);
    }
    // The footpath and its station stay clear of the other words.
    for (const f of v.footpaths ?? []) {
      const d = v.stations.find((s) => s.id === "delegate");
      assert.ok(d, `${name}: the footpath's station`);
      const label = textBox("delegate", d.label, d.labelAt, 13, d.anchor);
      for (const w of words.filter((w) => w.what !== "station name delegate"))
        assert.ok(!overlaps(label, w), `${name}: the delegate's name over ${w.what}`);
      assert.equal(f.points[0][0], f.points.at(-1)[0], `${name}: the footpath runs straight`);
    }
  }
  assert.ok(checked > 40, `${checked} marks checked`);
});

test("station marks: Aave V3's tick, bolt and allowance mark with its badge, clear of every name, label, marker, line and station; each station's name inset clear of its marks; the delegate's footpath and name clear of the reserve map's words (ui-jobs 963)", async () => {
  const A = await import("../../lib/aave-v3/rail-map.ts");
  const AF = await import("../../lib/aave-v3/rail-map-family.ts");
  const json = JSON.parse(readFileSync(new URL("../fixtures/aave-v3-rail-map/sample.json", import.meta.url), "utf8"));
  // Every reserve delegated, its delegate's short address the widest.
  const keys = AF.aaveRailReserves(json._markets);
  const reserves = AF.aaveRailReserves(
    json._markets,
    [],
    Object.fromEntries(keys.map((r) => [`${r.market}:${r.address}`, ["0x51d6…b4c5"]])),
  );
  const f = AF.aaveRailFamily(reserves);
  const answer = A.aaveRailAnswer(json);
  const model = A.buildAaveRailModel(answer, { reserves, tokens: json._tokens, positionHref: () => "/" });
  const r = S.RAIL_STATION_MARK.r;
  const circle = (what, at) => ({ what, x0: at[0] - r, x1: at[0] + r, y0: at[1] - r, y1: at[1] + r });
  let checked = 0;
  const clear = (name, v, marks, boxes) => {
    const words = wordsOf(v, marks);
    const stations = stationsOf(v);
    const lines = linesOf(v);
    for (const b of boxes) {
      checked++;
      // Its station's own name, inset where it would meet the marks.
      const own = v.stations.find((st) => `station ${st.id}` === b.on);
      if (own?.shape === "pill") {
        const nm = S.railCapsuleLabel(own, own.label, { start: true, end: own.id.startsWith("debt") });
        const box = textBox(`name ${own.id}`, nm.text, [nm.x, own.at[1] + 4], 13.2, "middle");
        assert.ok(!overlaps(b, box), `${name}: ${b.what} over its station's name`);
      }
      assert.ok(b.y0 >= 0 && b.x0 >= 0 && b.x1 <= v.size.w, `${name}: ${b.what} inside the view`);
      for (const w of words) assert.ok(!overlaps(b, w), `${name}: ${b.what} over ${w.what}`);
      for (const st of stations)
        if (st.what !== b.on) assert.ok(!overlaps(b, st), `${name}: ${b.what} over ${st.what}`);
      // A line ending at the mark's station meets the mark there.
      const home = stations.find((st) => st.what === b.on);
      const ends = (p) =>
        home && p[0] >= home.x0 - 3 && p[0] <= home.x1 + 3 && p[1] >= home.y0 - 3 && p[1] <= home.y1 + 3;
      for (const seg of lines)
        if (!ends(seg.a) && !ends(seg.b)) assert.ok(!crosses(seg, b), `${name}: ${seg.id} through ${b.what}`);
    }
  };
  for (const open of [[], ["core", "prime", "etherfi"]]) {
    const state = B.railViewStateOf(model, f.groups, f.groupRoutes, open);
    const v = f.view(null, state);
    const boxes = [];
    for (const st of v.stations.filter((x) => x.id.startsWith("supply:")))
      boxes.push({ ...circle(`tick ${st.id}`, S.railStationMarkAt(st, "start")), on: `station ${st.id}` });
    for (const st of v.stations.filter((x) => x.id.startsWith("debt:")))
      boxes.push({
        what: `allowance ${st.id}`,
        // No pill on the overview: the circle and the badge at its top left.
        ...S.railStationMarkBox(S.railStationMarkAt(st, "end"), "", true),
        y0: st.at[1] + S.RAIL_PARTY_BADGE.at[1] - S.RAIL_PARTY_BADGE.r - S.RAIL_PARTY_BADGE.edge,
        on: `station ${st.id}`,
      });
    for (const [k, at] of Object.entries(v.markAnchors ?? {}))
      boxes.push({ what: `bolt ${k}`, ...S.railStationMarkBox(at, "99+") });
    clear(`Aave V3 overview${open.length ? ", opened" : ""}`, v, state.marks, boxes);
  }
  for (const g of reserves) {
    const v = f.view(g.key, { gathered: [], open: false, marks: {}, footpaths: [g.key] });
    const name = `Aave V3 ${g.key} map, delegated`;
    const supply = v.stations.find((x) => x.id === "supply");
    const debt = v.stations.find((x) => x.id === "debt");
    clear(name, v, {}, [
      {
        what: "tick supply",
        on: "station supply",
        ...S.railStationMarkBox(S.railStationMarkAt(supply, "start"), "99+"),
      },
      {
        what: "allowance debt",
        on: "station debt",
        ...S.railStationMarkBox(S.railStationMarkAt(debt, "end"), "99+", true),
      },
    ]);
    const d = v.stations.find((x) => x.id === "delegate");
    assert.ok(d, `${name}: the delegate's station`);
    const label = textBox("delegate", d.label, d.labelAt, 13, d.anchor);
    for (const w of wordsOf(v, {}).filter((w) => w.what !== "station name delegate"))
      assert.ok(!overlaps(label, w), `${name}: the delegate's name over ${w.what}`);
    const [fp] = v.footpaths;
    assert.equal(fp.points[0][0], fp.points.at(-1)[0], `${name}: the footpath runs straight`);
    const seg = { id: "footpath", a: fp.points[0], b: fp.points.at(-1), hw: 1 };
    for (const w of wordsOf(v, {})) assert.ok(!crosses(seg, w), `${name}: the footpath through ${w.what}`);
    // Each flow it crosses carries a bridge there.
    for (const l of v.lanes)
      for (let i = 1; i < l.points.length; i++) {
        const [a, b] = [l.points[i - 1], l.points[i]];
        if (a[1] !== b[1] || a[1] <= fp.points[0][1] || a[1] >= fp.points[1][1]) continue;
        if (Math.min(a[0], b[0]) < fp.points[0][0] && fp.points[0][0] < Math.max(a[0], b[0]))
          assert.ok(
            (l.bridges ?? []).some((p) => p[0] === fp.points[0][0] && p[1] === a[1]),
            `${name}: ${l.id} bridges the footpath`,
          );
      }
    assert.ok(v.size.h >= d.at[1] + 20, `${name}: the delegate inside the view`);
  }
  assert.ok(checked > 100, `${checked} marks checked`);
});

// In-capsule marks (ui-jobs 965; Aave 963 draws one at a capsule's start):
// a mark at either end or both sits 14 inside it, and the station's name,
// centred where it clears them, else between them, else cut short, keeps
// clear of each mark's circle and of the capsule's ends.
test("in-capsule marks: a start mark, an end mark or both sit 14 inside the capsule, the name inset to clear them", () => {
  const r = S.RAIL_STATION_MARK.r;
  const circle = (at) => ({ x0: at[0] - r, x1: at[0] + r, y0: at[1] - r, y1: at[1] + r });
  let checked = 0;
  for (const w of [120, 160, 200, 260])
    for (const label of ["Debt", "USDC variable debt", "Wrapped liquid staked Ether 2.0 collateral"])
      for (const ends of [{ start: true }, { end: true }, { start: true, end: true }]) {
        const st = { id: "debt", at: [300, 100], shape: "pill", w, label };
        const left = 300 - w / 2;
        const right = 300 + w / 2;
        if (ends.start) assert.deepEqual(S.railStationMarkAt(st, "start"), [left + 14, 100]);
        if (ends.end) assert.deepEqual(S.railStationMarkAt(st, "end"), [right - 14, 100]);
        const name = S.railCapsuleLabel(st, label, ends);
        const box = textBox("name", name.text, [name.x, 104], 13.2, "middle");
        const what = `${w} ${label} ${JSON.stringify(ends)}`;
        for (const end of ["start", "end"])
          if (ends[end])
            assert.ok(!overlaps(box, circle(S.railStationMarkAt(st, end))), `${what}: name over the ${end} mark`);
        assert.ok(box.x0 >= left + 14 && box.x1 <= right - 14, `${what}: name inside the capsule`);
        if (name.text !== label) assert.match(name.text, /…$/, `${what}: cut short`);
        checked++;
      }
  // A name that clears its marks stays centred on the station.
  const wide = { at: [300, 100], shape: "pill", w: 260 };
  assert.deepEqual(S.railCapsuleLabel(wide, "Debt", { start: true, end: true }), { x: 300, text: "Debt" });
  // One that does not moves off the mark: right of a start mark.
  const moved = S.railCapsuleLabel({ at: [300, 100], w: 160 }, "USDC debt line", { start: true });
  assert.ok(moved.x > 300 && moved.text === "USDC debt line", JSON.stringify(moved));
  // A dot station's start mark sits at its leading side, as `lead` does.
  assert.deepEqual(S.railStationMarkAt({ at: [50, 50], shape: "dot" }, "start"), [36, 50]);
  assert.equal(checked, 36);
});

// The loop's centre (ui-jobs 965): under the face, "This address", the
// protocol's icon and name, and the address short, each inside the loop and
// clear of its line on every overview; a group's map draws the protocol line
// nowhere, as it draws no address.
test("loop centre: the face, label, protocol line and short address sit inside the loop, clear of its line", () => {
  let checked = 0;
  for (const [name, v] of overviews()) {
    const { c, r, dot, label } = v.loop;
    assert.equal(label.anchor ?? "middle", "middle", `${name}: the overview's label is centred`);
    const [cx, y0] = label.at;
    const protocol = "Liquity V2"; // the longer of the two families' names
    const lines = [
      // [half width, top, bottom]
      [S.railTextWidth(label.text[0], 14) / 2, y0 - 11, y0 + 3],
      [(16 + S.railTextWidth(protocol, 11)) / 2, y0 + 16 - 10, y0 + 16 + 3],
      [S.railTextWidth("0x0000…0000", 11) / 2, y0 + 32 - 9, y0 + 32 + 3],
    ];
    if (dot) lines.unshift([dot.r, dot.at[1] - dot.r, dot.at[1] + dot.r]);
    for (const [hw, top, bottom] of lines) {
      for (const [x, y] of [
        [cx - hw, top],
        [cx + hw, top],
        [cx - hw, bottom],
        [cx + hw, bottom],
      ]) {
        // The loop's stroke is 7 wide: 3.5 inside its radius, and a step more.
        assert.ok(Math.hypot(x - c[0], y - c[1]) < r - 6, `${name}: (${x}, ${y}) inside the loop`);
      }
      checked++;
    }
  }
  assert.ok(checked > 20, `${checked} lines checked`);
});

test("loop centre: the protocol line draws on the overview, under the label, and on no group's map", () => {
  for (const F of FAMILIES) {
    const html = F.ssr();
    const name = F.family.protocol.name;
    const overview = html[F.name === "Polaris" ? "c513" : "sample"];
    assert.match(overview, /data-rail-holder-protocol=""/, F.name);
    assert.match(overview, new RegExp(`font-weight="600" fill="var\\(--rail-loop\\)">${name}</text>`), F.name);
    assert.ok(
      overview.indexOf("data-rail-holder-protocol") < overview.indexOf("data-rail-holder-address"),
      `${F.name}: the protocol line above the address`,
    );
    // ssr() reads the group's panel alone: its map has neither.
    assert.doesNotMatch(html[F.groupCase], /data-rail-holder-protocol|data-rail-holder-address/, F.name);
  }
});

test("arrows above the sheet: the raised copy of an outside route's arrow carries no hook, so each map has one hooked arrow per arrow station (ui-jobs 967)", () => {
  const H = aaveSsr();
  const hooks = (h) => [...h.matchAll(/data-rail-arrow=""/g)].length;
  // Other addresses is the transaction's route: its arrow rises above the
  // sheet, and the copy there is drawn only.
  const raised = H.txTransfer;
  assert.match(raised, /data-rail-over=""/);
  const over = raised.slice(raised.indexOf('data-rail-over=""'));
  assert.match(over, /data-rail-arrow-ring=""/, "the arrow drawn above the sheet");
  assert.doesNotMatch(over.split("</svg>")[0], /data-rail-arrow=""/, "no hook above the sheet");
  assert.equal(hooks(raised), hooks(H.sample), "one hooked arrow, as on the whole map");
  let checked = 0;
  for (const F of FAMILIES) {
    const html = F.ssr();
    const base = hooks(html[F.name === "Polaris" ? "c513" : "sample"]);
    for (const [name] of F.ssrCases())
      if (/^tx/.test(name) && !/Market|Branch|Reserve/.test(name)) {
        // Morpho's liquidation is the borrower's, whose map has no vault and
        // so no Other addresses.
        assert.equal(
          hooks(html[name]),
          F.name === "Morpho" && name === "txLiquidation" ? hooks(html.borrower) : base,
          `${F.name} ${name}`,
        );
        checked++;
      }
  }
  assert.ok(checked >= 4, `${checked} one-transaction overviews checked`);
});
