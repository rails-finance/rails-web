// The Polaris rail map's test answers and context (ui-jobs 938, 875), shared
// by polaris-rail-map.test.mjs and rail-map.test.mjs: 0xc513…acc2's shape-2
// answer (polaris-map-hub.fixture.mjs) with each row's `zap_splits` from
// rails-server c0e458ff (zap-splits-c0e458ff.json), the same answer without
// them, 0x38d7's (two CDPs and a Floor Loan), and the deployment's names.
import { readFileSync } from "node:fs";
import { composeHubAnswer } from "./polaris-map-hub.fixture.mjs";

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));

export const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const splits = fx("zap-splits-c0e458ff");
const splitOf = new Map([...splits.rows, ...(splits.protocol_rows ?? [])].map((r) => [r.tx_hash, r.zap_splits]));
export const base513 = composeHubAnswer(
  fx("map-c513.shape2-synthetic"),
  fx("moves-server-1ba3b480"),
  fx("hub-server-f7280c4e"),
  "map-c513",
);
const withSplits = (d) => ({
  ...d,
  rows: d.rows.map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
  protocol_rows: (d.protocol_rows ?? []).map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
});
export const c513 = withSplits(base513);
export const d38 = fx("map-38d7.shape2-synthetic");

// The deployment's names, as lib/polaris/peth-map-context.ts reads them from
// the asset catalog (which this test cannot import: it reads `@/`).
export const CTX = {
  tokens: {
    peth: { symbol: "pETH", address: "0x07ea2ff889e6228cded329a09f66e370f12c705e" },
    fpeth: { symbol: "fpETH", address: "0x94220c1c340336527c719bcf06067ca7769ac185" },
    vpeth: { symbol: "vpETH", address: "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e" },
    svpeth: { symbol: "svpETH", address: "0x7b118bd63bbe9023a2a509cecd48bc283d150539" },
    weth: { symbol: "WETH", address: "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89" },
    polar: { symbol: "POLAR", address: "0x5543ca71ed8c88daf217488b1808994e080d925b" },
    stables: {
      usdp: { symbol: "USDp", address: "0x899d225d779f41fa1ab422ab1b8a9408296dd5c6" },
      goldp: { symbol: "GOLDp", address: "0x1068ed496d21bf5357b2f1e9d25f46934f43ca99" },
    },
  },
  contracts: {
    bootstrap: "0x7565d3b95206b7c2c447b781530d49c954100ac6",
    curve: "0x07ea2ff889e6228cded329a09f66e370f12c705e",
    feeRouter: "0x133e695512bf7b11ad5f7c2739971e99ea5b0965",
    zap: "0xd09416d328dfaa07a422a1df233d1d968b80fbf8",
    svpeth: "0x7b118bd63bbe9023a2a509cecd48bc283d150539",
    polar: "0x5543ca71ed8c88daf217488b1808994e080d925b",
    psm: { usdp: "0xa03798ad2d5a51e23d3221e18ce89aacedd9fad1", goldp: "0x0" },
    vault: { usdp: "0x63d01003f67d8807799fdfbdeefb583d3c8f7f73", goldp: "0x0" },
    stabilityPool: {
      usdp: "0xb61eb4712b285d9621af4ccba74a93c8d88502e5",
      goldp: "0x6a506c0738e238784d171c2062ce7dde246e542f",
    },
    cdpManager: {
      usdp: "0xbdc1fe97e787ae7f653ffbccd74ec49814fe6aa1",
      goldp: "0x18f652c41a5d30b4b49a9962800b34a6f1abfe41",
    },
    venues: [
      {
        key: "venue_curve_tripool",
        label: "Curve pETH/fpETH/vpETH pool",
        address: "0x28b6f412904834dee78a4fa464f2089f5264770c",
      },
      {
        key: "venue_univ2_polar_peth",
        label: "Uniswap V2 pETH/POLAR pair",
        address: "0xdce2d72d07760cdb29604baee6271fcb1f3a7565",
      },
      {
        key: "venue_univ2_peth_weth",
        label: "Uniswap V2 pETH/WETH pair",
        address: "0xb3348b1c358aa118b6304a91c48f3ee5a13f06a8",
      },
    ],
  },
  timelineHref: (box) => `/sepolia/polaris/peth/${C513}?box=${encodeURIComponent(box)}#peth-timeline`,
  placeHref: (p) =>
    p.kind === "cdp"
      ? { href: `/cdp/${p.market}/${p.id}`, external: false }
      : p.address
        ? { href: `x/${p.address}`, external: true }
        : null,
  explorerHref: (a) => `https://sepolia.etherscan.io/address/${a}`,
  receipts: {
    held: (token, block) => ({ kind: "chain", summary: `${token} held`, source: { block } }),
    token: (symbol, address, block) => ({ kind: "chain", summary: `${symbol} held`, source: { block } }),
    spot: (block) => ({ kind: "chain", summary: "spot", source: { block } }),
    floor: (block) => ({ kind: "chain", summary: "floor", source: { block } }),
  },
};
