// Lido Lend on Ethereum: the contracts, the one market, the routes and the
// docs pages every surface names. Addresses and blocks are from Lido's
// deployed-contracts page and deploy records (rails-ops
// TO-DO-lido-lend-scoping.md §1). No imports, so the unit tests read it.

export const LIDO_LEND_BASE_PATH = "/ethereum/lido-lend";
export const LIDO_LEND_MARKETS_PATH = `${LIDO_LEND_BASE_PATH}/markets`;

/** The contracts every market shares. Lowercase. */
export const LIDO_LEND_CONTRACTS = {
  /** The core, a fork of Morpho Blue, behind an OssifiableProxy. */
  core: "0x026a770badc7126c7252ef8d407e5b9c56147491",
  /** LidoLendOwner, the core's owner: the only account that creates markets. */
  owner: "0x85378a1073e8f338e11a97e090e47e2f0fdd3d5a",
  irmRouter: "0x81b7cc9523b30429110282d90db2fa90ff443d91",
  adaptiveCurveIrm: "0xf6f1565f4fd3d29e6bdab86764a50bcde381422f",
  circuitBreaker: "0xd0a81a130a303237d338a0b5835edcb011ab3afd",
  riskStewardDashboard: "0xc3c241bc213ef3ba16234a7c689999209ce515d7",
} as const;

/** Lido's Bundler3 and its two adapters (docs.lido.fi/lend/deployed-contracts),
 *  lowercase. Each contract's scope, the actions it binds to the account that
 *  started the bundle, is in lib/lido-lend/view.ts (LIDO_LEND_ADAPTER_RULE);
 *  rails-server's rail map applies the same per-contract scopes
 *  (services/lido-lend-rail.ts LIDO_LEND_ADAPTERS). */
export const LIDO_LEND_ADAPTERS: Readonly<Record<string, string>> = {
  "0x0056b888e90a1b783311351b54b782de5de61e87": "Bundler3",
  "0x0c6151f0205a6edf143b42c4f7b4e97a8f099260": "EthereumGeneralAdapter1",
  "0xb1a64663b5390ecf1a582df7e19d0a6753d1b84a": "LidoLendVaultAdapter",
};

/** The three committee Safes (docs.lido.fi/lend/committees). */
export const LIDO_LEND_COMMITTEES = {
  operational: { name: "Lend Operational Committee", address: "0x4f29aa4c299e17176b48c41d67ee97ae673d29bc" },
  riskSteward: { name: "Lend Risk Steward Committee", address: "0x1011e8a0668da8bbed925cb5a6da5aa128c2bb5e" },
  emergencyBrakes: {
    name: "Lend Emergency Brakes Committee",
    address: "0x604b13ed638663aa0c1eef0c3482e51f228ba2e1",
  },
} as const;

export interface LidoLendToken {
  symbol: string;
  address: string;
  decimals: number;
}

/** One market: its MarketParams and the contracts Lido deployed around it. */
export interface LidoLendMarket {
  /** keccak256(abi.encode(MarketParams)), 0x-prefixed, lowercase. */
  id: string;
  /** "WETH / wstETH": the loan token, then the collateral. */
  label: string;
  loan: LidoLendToken;
  collateral: LidoLendToken;
  oracle: { name: string; address: string };
  irm: string;
  /** LLTV as a fraction, and as the core stores it (1e18 scale). */
  lltv: number;
  lltvRaw: string;
  /** The per-market policy layer the core calls before most actions. */
  controller: string;
  /** LidoLendERC4626: the lender vault, one supply position in this market. */
  vault: { name: string; address: string };
  guardianSignals: string;
  /** The block the market's contracts were deployed in. */
  deployBlock: number;
  /** The market's page in Lido's docs. */
  docs: string;
}

/** The lender vault's share decimals: 18. LidoLendERC4626 normalises its
 *  shares to SHARE_DECIMALS = 18 with a virtual-share offset of 18 minus the
 *  loan token's decimals (lidofinance/lend-markets, LidoLendERC4626.sol
 *  lines 47-49, 109-110 and 205-207), and decimals() on the WETH / wstETH
 *  vault proxy 0xd8765fa896be3d30a49b9a7d95453e34e2c7a056 returned 18 at
 *  Ethereum block 26,562,491. */
export const VAULT_SHARE_DECIMALS = 18;

export const WETH_WSTETH_MARKET: LidoLendMarket = {
  id: "0xe4af8961b4e5a779b85d8c461be1007e4b78a7933976e0a5f23121682020de29",
  label: "WETH / wstETH",
  loan: { symbol: "WETH", address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", decimals: 18 },
  collateral: { symbol: "wstETH", address: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0", decimals: 18 },
  oracle: { name: "WstEthRateOracle", address: "0x20a078f9940dc05c46de4153d1bcbd54d2b5b151" },
  irm: LIDO_LEND_CONTRACTS.irmRouter,
  lltv: 0.98,
  lltvRaw: "980000000000000000",
  controller: "0xcf1b266d320ca9c0d4e13ef2c46465962f040e88",
  vault: { name: "LidoLendERC4626", address: "0xd8765fa896be3d30a49b9a7d95453e34e2c7a056" },
  guardianSignals: "0xc8a8cbbf4c55980f85332fd8470df0fc52d690ac",
  deployBlock: 26_406_479,
  docs: "https://docs.lido.fi/lend/markets/weth-wsteth",
};

export const LIDO_LEND_MARKETS: readonly LidoLendMarket[] = [WETH_WSTETH_MARKET];

const bare = (id: string) => id.toLowerCase().replace(/^0x/, "");

/** The market a (bare or 0x-prefixed) id names, or undefined. */
export function lidoLendMarket(id: string | null | undefined): LidoLendMarket | undefined {
  if (!id) return undefined;
  const want = bare(id);
  return LIDO_LEND_MARKETS.find((m) => bare(m.id) === want);
}

/** The pages of Lido's docs that back the explorer's words. */
export const LIDO_LEND_DOCS = {
  home: { label: "Lido Lend docs", href: "https://docs.lido.fi/lend/" },
  glossary: { label: "Lido Lend docs: Glossary", href: "https://docs.lido.fi/lend/glossary" },
  architecture: { label: "Lido Lend docs: Architecture", href: "https://docs.lido.fi/lend/architecture" },
  market: { label: "Lido Lend docs: WETH / wstETH market", href: WETH_WSTETH_MARKET.docs },
  committees: { label: "Lido Lend docs: Committees", href: "https://docs.lido.fi/lend/committees" },
  governance: { label: "Lido Lend docs: Governance", href: "https://docs.lido.fi/lend/governance" },
  contracts: { label: "Lido Lend docs: Deployed contracts", href: "https://docs.lido.fi/lend/deployed-contracts" },
} as const;

// ── Routes ───────────────────────────────────────────────────────────────────

/** A position's URL segment: `<market id>-<account>`, both lowercase. */
export function lidoLendPositionId(marketId: string, account: string): string {
  return `${marketId.toLowerCase()}-${account.toLowerCase()}`;
}

/** The two halves of a position id. Split on the first hyphen: a market id is
 *  a hash and carries none. */
export function splitLidoLendPositionId(positionId: string): { market: string; account: string } {
  const i = positionId.indexOf("-");
  return i >= 0
    ? { market: positionId.slice(0, i).toLowerCase(), account: positionId.slice(i + 1).toLowerCase() }
    : { market: positionId.toLowerCase(), account: "" };
}

/** A position segment the routes accept: a 0x-prefixed market id, a hyphen,
 *  an account. */
export const LIDO_LEND_POSITION_ID = /^0x[a-fA-F0-9]{64}-0x[a-fA-F0-9]{40}$/;

export function lidoLendPositionHref(marketId: string, account: string): string {
  return `${LIDO_LEND_BASE_PATH}/${lidoLendPositionId(marketId, account)}`;
}

export function lidoLendMarketHref(marketId: string): string {
  return `${LIDO_LEND_MARKETS_PATH}/${marketId.toLowerCase()}`;
}

/** The map page of an address, lower-cased: how it used Lido Lend
 *  (`/ethereum/lido-lend/map/<address>`, beside the position page's
 *  `[positionId]`). */
export function lidoLendMapHref(address: string): string {
  const a = address.trim();
  return `${LIDO_LEND_BASE_PATH}/map/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
