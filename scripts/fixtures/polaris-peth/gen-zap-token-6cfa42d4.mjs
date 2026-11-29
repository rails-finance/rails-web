// Generator of zap-token-6cfa42d4.json (beside this file). Not run by npm test.
//
// Server: rails-server 6cfa42d4 (wt/889-zap-token). Extract its files into a
// directory, keeping their paths under api/src:
//
//   S=<scratch dir>; mkdir -p $S/services/fixtures
//   for f in services/polaris-peth-ledger.ts services/move-groups.ts \
//            services/fixtures/polaris-peth-ledger.json; do
//     git -C <rails-server> show 6cfa42d4:api/src/$f > $S/$f
//   done
//   node --experimental-strip-types --no-warnings \
//     scripts/fixtures/polaris-peth/gen-zap-token-6cfa42d4.mjs $S \
//     scripts/fixtures/polaris-peth/zap-token-6cfa42d4.json
//
// It calls the server's buildLedger (classifyTx within), placesOf,
// linePlaceIndexes, pethMoveRow and groupMoves. ledgerContext and rolesOf are
// copied from routes/polaris-peth.ts at 6cfa42d4, since that file imports
// express, pg and viem. The inputs are the server tests' synthetic zaps
// (polaris-peth-ledger.test.ts at 6cfa42d4, "an eth_leg's zap_token names the
// zap's other token"): ETH into pETH, pETH into ETH, ETH into vpETH, ETH into
// svpETH (shares sent on by the router, and minted), and a WETH → pETH zap
// beside a WETH → USDp, GOLDp or POLAR zap and one back. Built the same way,
// four more put a vpETH zap beside another zap in one transaction: (a) ETH
// into vpETH and ETH into USDp; (b) ETH into vpETH and USDp into pETH, the
// PSM rows dropped; (c) vpETH into ETH and ETH into USDp; (d) ETH into vpETH
// and ETH into USDp delivered to another address. Each case's rows are written as the route
// sends shape 2 (its place, places and each line's place_index; valuation,
// balances and to_date null) with their move groups.
import { readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

// The server's imports name no extension: resolve "./x" to "./x.ts".
register(
  `data:text/javascript,${encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`)}`,
);

const [, , srcDir, out] = process.argv;
if (!srcDir || !out) throw new Error("usage: gen-zap-token-6cfa42d4.mjs <dir of extracted api/src files> <out.json>");
const at = (p) => pathToFileURL(`${srcDir}/${p}`).href;
const L = await import(at("services/polaris-peth-ledger.ts"));
const { groupMoves } = await import(at("services/move-groups.ts"));
const F = JSON.parse(readFileSync(`${srcDir}/services/fixtures/polaris-peth-ledger.json`, "utf8"));
const ZERO = L.ZERO;
const D = F.deployment;

// routes/polaris-peth.ts at 6cfa42d4: rolesOf, ledgerContext.
const ADDRESS_RE = /^0x[0-9a-f]{40}$/;
const lc = (v) => String(v).toLowerCase();
function rolesOf(dep) {
  const roles = new Map();
  for (const [col, v] of Object.entries(dep))
    if (typeof v === "string" && ADDRESS_RE.test(v.toLowerCase())) roles.set(v.toLowerCase(), col);
  return roles;
}
const ledgerContext = (address, dep, codeSize, shape = 1) => ({
  address,
  ...(shape === 2 ? { shape } : {}),
  roles: rolesOf(dep),
  codeSize,
  pethToken: lc(dep.bonding_curve),
  fpethToken: lc(dep.fp_token_splitter),
  vpethToken: lc(dep.vp_token),
  reserveToken: lc(dep.reserve_token),
  usdpToken: lc(dep.usdp_stable_token),
  goldpToken: lc(dep.goldp_stable_token),
});

// The cases, as polaris-peth-ledger.test.ts builds them.
const fx = (label) => F.fixtures.find((f) => f.label === label);
const plain = (label) => ({ x: fx(label), tx: fx(label).tx });
const svpShares = (tx, logIndex, from, to, value) => ({
  tx_hash: tx.tx_hash,
  log_index: logIndex,
  block_number: tx.block_number,
  block_timestamp: tx.block_timestamp ?? "0",
  token: "svpeth",
  from_addr: from,
  to_addr: to,
  value,
});
const svpZapStored = (minted) => {
  const x = fx("zap ETH into vpETH");
  const zap = x.tx.zap.map((z) =>
    z.sender === x.address ? { ...z, token_in: D.reserve_token, token_out: D.svp_token } : z,
  );
  const z = zap.find((s) => s.sender === x.address);
  const from = minted ? ZERO : D.zap_router;
  return { x, tx: { ...x.tx, transfers: [svpShares(x.tx, z.log_index - 1, from, x.address, z.amount_out)], zap } };
};
// A WETH → pETH zap beside a zap into `other` (its address in upper case, as
// the server test writes it) and one from `other` back to WETH.
const upper = (t) => "0x" + t.slice(2).toUpperCase();
const besidePeth = (other) => {
  const x = fx("zap 100 WETH -> 67.3158 pETH");
  const zp = x.tx.zap.find((z) => z.sender === x.address);
  const into = { ...zp, log_index: zp.log_index + 50, token_out: upper(other), amount_in: "3000", amount_out: "2000" };
  const from = {
    ...zp,
    log_index: zp.log_index + 60,
    token_in: other,
    token_out: D.reserve_token,
    amount_in: "800",
    amount_out: "700",
  };
  return { x, tx: { ...x.tx, zap: [...x.tx.zap, into, from] } };
};
// A vpETH zap's transaction with a second zap of the address added, and the
// stored transfers that zap moved; `noPsm` drops the transaction's PSM rows,
// as the server test's zap from pETH into svpETH does.
const withZap = (label, more, transfers = [], noPsm = false) => {
  const x = fx(label);
  const z = x.tx.zap.find((s) => s.sender === x.address);
  return {
    x,
    tx: {
      ...x.tx,
      transfers: [
        ...x.tx.transfers,
        ...transfers.map((t) => ({
          tx_hash: x.tx.tx_hash,
          block_number: x.tx.block_number,
          block_timestamp: x.tx.block_timestamp,
          ...t,
        })),
      ],
      zap: [...x.tx.zap, { ...z, log_index: z.log_index + 40, ...more }],
      ...(noPsm ? { psm: [] } : {}),
    },
  };
};
const E = (n) => `${n}000000000000000000`;
const ethIntoUsdp = { token_in: D.reserve_token, token_out: D.usdp_stable_token, amount_in: E(3), amount_out: E(9000) };
const OTHER = "0x00000000000000000000000000000000000c0ffe";

const cases = [
  ["zap ETH into pETH", plain("zap 100 WETH -> 67.3158 pETH")],
  ["zap pETH into ETH", plain("zap pETH into ETH")],
  ["zap ETH into vpETH", plain("zap ETH into vpETH")],
  ["zap ETH into svpETH, router", svpZapStored(false)],
  ["zap ETH into svpETH, minted", svpZapStored(true)],
  ["pETH zap beside USDp zaps", besidePeth(D.usdp_stable_token)],
  ["pETH zap beside GOLDp zaps", besidePeth(D.goldp_stable_token)],
  ["pETH zap beside POLAR zaps", besidePeth(D.share_system)],
  ["(a) ETH into vpETH and ETH into USDp", withZap("zap ETH into vpETH", ethIntoUsdp)],
  [
    "(b) ETH into vpETH and USDp into pETH",
    withZap(
      "zap ETH into vpETH",
      { token_in: D.usdp_stable_token, token_out: D.bonding_curve, amount_in: E(9000), amount_out: E(2) },
      [
        {
          log_index: 95,
          token: "peth",
          from_addr: D.zap_router,
          to_addr: fx("zap ETH into vpETH").address,
          value: E(2),
        },
      ],
      true,
    ),
  ],
  ["(c) vpETH into ETH and ETH into USDp", withZap("zap vpETH into ETH", ethIntoUsdp)],
  [
    "(d) ETH into vpETH and ETH into USDp for another address",
    withZap("zap ETH into vpETH", { ...ethIntoUsdp, recipient: OTHER }),
  ],
];

const outCases = cases.map(([label, { x, tx }]) => {
  const ctx = ledgerContext(x.address, D, new Map(Object.entries(x.code_sizes)), 2);
  const held = new Set(x.held_cdps);
  const { rows } = L.buildLedger([tx], ctx, held);
  const routeRows = rows.map((r) => {
    const p = L.placesOf(r, tx, ctx, held);
    const idx = L.linePlaceIndexes(r.lines, p.places);
    const lines = r.lines.map((l, i) => ({ ...l, place_index: idx[i] }));
    return { ...r, valuation: null, balances: null, to_date: null, place: p.place, places: p.places, lines };
  });
  const groups = groupMoves(rows.map((r) => L.pethMoveRow(r, L.placesOf(r, tx, ctx, held).places, ctx)));
  return { label, address: x.address, rows: [...routeRows].reverse(), moves: { block: tx.block_number, groups } };
});

const doc = {
  _note:
    "Generated by gen-zap-token-6cfa42d4.mjs (beside this file) from rails-server 6cfa42d4: buildLedger, placesOf, linePlaceIndexes, pethMoveRow and groupMoves over the server tests' synthetic zaps, each eth_leg line with its zap_token. Rows are route-shaped (shape 2, place_index on each line); valuation, balances and to_date are null.",
  deployment: {
    reserve_token: lc(D.reserve_token),
    zap_router: lc(D.zap_router),
    vp_token: lc(D.vp_token),
    svp_token: lc(D.svp_token),
    usdp_stable_token: lc(D.usdp_stable_token),
    goldp_stable_token: lc(D.goldp_stable_token),
    share_system: lc(D.share_system),
  },
  cases: outCases,
};
writeFileSync(out, JSON.stringify(doc, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
console.log(out, outCases.length, "cases");
