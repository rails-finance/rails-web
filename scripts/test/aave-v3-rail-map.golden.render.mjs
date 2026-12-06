// Run by scripts/test/aave-v3-rail-map.golden.test.mjs through tsx: the Aave
// V3 map's models and views over its fixtures (scripts/fixtures/aave-v3-rail-map/),
// printed as each one's SHA-256 over its JSON (the models run to 25 MB). The models: the sample, a partial read, too heavy, not
// served and the route's own ?tx= answer, each on the whole map and on every
// row's transaction. The views: the overview, opened and shut, and three
// reserve maps, over four reserve lists (the roster with the answer's
// reserves, the roster alone, the answer's alone, none). `node … <root>`
// reads the code under <root> (the golden's base commit), so the same
// script records the golden and checks it.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(process.argv[2] ?? path.join(path.dirname(new URL(import.meta.url).pathname), "../.."));
const lib = (p) => import(pathToFileURL(path.join(ROOT, "lib", p)).href);
const A = await lib("aave-v3/rail-map.ts");
const F = await lib("aave-v3/rail-map-family.ts");
const B = await lib("shared/rail-map/build.ts");
const fx = (n) => JSON.parse(readFileSync(new URL(`../fixtures/aave-v3-rail-map/${n}.json`, import.meta.url), "utf8"));
const json = fx("sample");
const heavy = fx("too-heavy");
const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;
const delegates = { [`core:${json.footpaths[0].reserve}`]: [A.aaveShort(json.footpaths[0].delegate)] };
const answerReserves = A.aaveRailAnswerReserves(A.aaveRailAnswer(json), (a) => `T${a.slice(2, 6)}`);
const ctxOf = (reserves) => ({
  reserves,
  tokens: json._tokens,
  emodeLabels: json._markets.emode,
  positionHref: (m) => `/ethereum/aave-v3/${json.address}${m === "core" ? "" : `?market=${m}`}`,
});
const RAWS = {
  sample: json,
  partial: { ...json, total_rows: json.rows.length + 40 },
  tooHeavy: heavy,
  unserved: null,
  txAnswer: A.aaveRailTxJson(json, liquidation),
};
const answerOf = (raw) => (raw ? A.aaveRailAnswer(raw) : A.AAVE_RAIL_UNSERVED);

const models = {};
const full = ctxOf(F.aaveRailReserves(json._markets, answerReserves, delegates));
for (const [k, raw] of Object.entries(RAWS))
  for (const [i, tx] of [null, ...json.rows.map((r) => r.tx_hash)].entries())
    models[`${k}:${i === 0 ? "all" : `row${i - 1}`}`] = A.buildAaveRailModel(answerOf(raw), full, { tx });

const views = {};
const LISTS = {
  full: F.aaveRailReserves(json._markets, answerReserves, delegates),
  roster: F.aaveRailReserves(json._markets),
  answer: F.aaveRailReserves(null, answerReserves, delegates),
  none: F.aaveRailReserves(null),
};
for (const [l, reserves] of Object.entries(LISTS)) {
  const f = F.aaveRailFamily(reserves);
  for (const k of ["sample", "tooHeavy", "unserved"])
    for (const tx of [null, liquidation]) {
      const m = A.buildAaveRailModel(answerOf(RAWS[k]), ctxOf(reserves), { tx });
      for (const [o, open] of [
        ["shut", false],
        ["open", true],
        ["prime", ["prime"]],
      ]) {
        const state = B.railViewStateOf(m, f.groups, f.groupRoutes, open);
        const at = `${l}:${k}:${tx ? "tx" : "all"}:${o}`;
        views[`${at}:overview`] = f.view(null, state);
        for (const g of ["core-weth", "core-usdc", "core-wsteth"])
          if (f.groups.some((x) => x.key === g)) views[`${at}:${g}`] = f.view(g, state);
      }
    }
}
const sha = (o) =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, createHash("sha256").update(JSON.stringify(v)).digest("hex")]),
  );
process.stdout.write(JSON.stringify({ models: sha(models), views: sha(views) }));
