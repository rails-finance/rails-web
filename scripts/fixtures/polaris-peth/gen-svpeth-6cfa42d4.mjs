// Generator of svpeth-6cfa42d4.json (beside this file). Not run by npm test.
//
// Server: rails-server 6cfa42d4, where each eth_leg carries zap_token (the
// cases are wt/881-svpeth b1d37db3's). Extract its files into a
// directory, keeping their paths under api/src:
//
//   S=<scratch dir>; mkdir -p $S/services/fixtures
//   for f in services/polaris-peth-ledger.ts services/move-groups.ts \
//            services/fixtures/polaris-peth-ledger.json; do
//     git -C <rails-server> show 6cfa42d4:api/src/$f > $S/$f
//   done
//   node --experimental-strip-types --no-warnings \
//     scripts/fixtures/polaris-peth/gen-svpeth-6cfa42d4.mjs $S \
//     scripts/fixtures/polaris-peth/svpeth-6cfa42d4.json
//
// It calls the server's buildLedger (classifyTx within), placesOf,
// linePlaceIndexes, pethMoveRow and groupMoves. ledgerContext and rolesOf are
// copied from routes/polaris-peth.ts at 6cfa42d4, since that file imports
// express, pg and viem. The inputs are the server tests' synthetic svpETH
// transactions (polaris-peth-ledger.test.ts at 6cfa42d4, built on its
// fixtures file): stakes in vpETH and pETH with shares minted, shares burned,
// zaps from ETH into svpETH (shares sent on by the router, and minted), a zap
// from pETH into svpETH, a zap paying svpETH for ETH, and svpETH to and from
// Morpho Blue. Each case's rows are written as the route sends shape 2 (its
// place, places and each line's place_index; valuation, balances and to_date
// null) with their move groups.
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
if (!srcDir || !out) throw new Error("usage: gen-svpeth-6cfa42d4.mjs <dir of extracted api/src files> <out.json>");
const at = (p) => pathToFileURL(`${srcDir}/${p}`).href;
const L = await import(at("services/polaris-peth-ledger.ts"));
const { groupMoves } = await import(at("services/move-groups.ts"));
const F = JSON.parse(readFileSync(`${srcDir}/services/fixtures/polaris-peth-ledger.json`, "utf8"));
const ZERO = L.ZERO;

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
const svpStake = (peth) => {
  const x = fx("svpETH Deposit: holder stakes vpETH");
  const paid = x.tx.transfers.map((t) => (peth ? { ...t, token: "peth" } : t));
  const shares = svpShares(x.tx, paid[0].log_index + 1, ZERO, x.address, "10000000000000000000");
  return { x, tx: { ...x.tx, transfers: [...paid, shares] } };
};
const burn = () => {
  const x = fx("svpETH Deposit: holder stakes vpETH");
  return { x, tx: { ...x.tx, transfers: [svpShares(x.tx, 900, x.address, ZERO, "5000000000000000000")] } };
};
const svpZap = (tokenIn) => {
  const x = fx("zap ETH into vpETH");
  const zap = x.tx.zap.map((z) =>
    z.sender === x.address ? { ...z, token_in: tokenIn, token_out: F.deployment.svp_token } : z,
  );
  return { x, tx: { ...x.tx, transfers: [], zap } };
};
const svpZapStored = (minted) => {
  const { x, tx } = svpZap(F.deployment.reserve_token);
  const z = tx.zap.find((s) => s.sender === x.address);
  const from = minted ? ZERO : F.deployment.zap_router;
  return { x, z, tx: { ...tx, transfers: [svpShares(tx, z.log_index - 1, from, x.address, z.amount_out)] } };
};
const zapFromPeth = () => {
  const { x, z, tx } = svpZapStored(false);
  const paid = {
    ...tx.transfers[0],
    log_index: z.log_index - 2,
    token: "peth",
    from_addr: x.address,
    to_addr: F.deployment.zap_router,
    value: z.amount_in,
  };
  const zap = tx.zap.map((s) => (s === z ? { ...s, token_in: F.deployment.bonding_curve } : s));
  return { x, tx: { ...tx, psm: [], zap, transfers: [paid, tx.transfers[0]] } };
};
const zapPayingSvp = () => {
  const x = fx("zap pETH into ETH");
  const zap = x.tx.zap.map((z) => (z.sender === x.address ? { ...z, token_in: F.deployment.svp_token } : z));
  return { x, tx: { ...x.tx, transfers: [], zap } };
};
const morpho = (dir) => {
  const x = fx("Morpho Blue from holder, vpETH");
  const [from, to] = dir === "out" ? [x.address, F.deployment.morpho_blue] : [F.deployment.morpho_blue, x.address];
  return { x, tx: { ...x.tx, transfers: [svpShares(x.tx, 7, from, to, "123000000000000000000")] } };
};

const cases = [
  ["stake vpETH", svpStake(false)],
  ["stake pETH", svpStake(true)],
  ["shares burned", burn()],
  ["zap ETH into svpETH, router", svpZapStored(false)],
  ["zap ETH into svpETH, minted", svpZapStored(true)],
  ["zap pETH into svpETH", zapFromPeth()],
  ["zap svpETH into ETH", zapPayingSvp()],
  ["svpETH to Morpho Blue", morpho("out")],
  ["svpETH from Morpho Blue", morpho("in")],
];

const outCases = cases.map(([label, { x, tx }]) => {
  const ctx = ledgerContext(x.address, F.deployment, new Map(Object.entries(x.code_sizes)), 2);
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
    "Generated by gen-svpeth-6cfa42d4.mjs (beside this file) from rails-server 6cfa42d4: buildLedger, placesOf, linePlaceIndexes, pethMoveRow and groupMoves over the server tests' synthetic svpETH transactions. Rows are route-shaped (shape 2, place_index on each line); valuation, balances and to_date are null.",
  deployment: {
    svp_token: lc(F.deployment.svp_token),
    zap_router: lc(F.deployment.zap_router),
    morpho_blue: lc(F.deployment.morpho_blue),
    reserve_token: lc(F.deployment.reserve_token),
  },
  cases: outCases,
};
writeFileSync(out, JSON.stringify(doc, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
console.log(out, outCases.length, "cases");
