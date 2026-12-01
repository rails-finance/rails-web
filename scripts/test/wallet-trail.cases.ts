// The cases wallet-trail.dom.tsx draws, and the summary answer the test's
// route serves for their wallet: a Liquity V2 Trove page and an Aave V3
// account page, each with its probe card's name, on a wallet holding four
// Troves and one Aave V3 account (Miles's screenshot, 1 Dec 2026: "4 positions
// ⟩ ◆ ◑ ⟩ WETH · 224125…2759").

export const TRAIL_WALLET = `0x5ddf${"0".repeat(32)}a95d`;
export const TROVE = "22412500000000000000000000000000000000000000000000000000000000000002759";

const pos = (family: string, positionId: string, href: string, market?: string, status = "open") => ({
  chain: "ethereum",
  family,
  positionId,
  status,
  href,
  ...(market ? { market } : {}),
});

/** The summary route's answer for TRAIL_WALLET. */
export const TRAIL_SUMMARY = {
  address: TRAIL_WALLET,
  positions: [
    pos("liquity-v2", `weth:${TROVE}`, `/ethereum/liquity-v2/trove/weth/${TROVE}`, "WETH"),
    pos("liquity-v2", "wsteth:31245", "/ethereum/liquity-v2/trove/wsteth/31245", "wstETH"),
    pos("liquity-v2", "reth:5550", "/ethereum/liquity-v2/trove/reth/5550", "rETH", "closed"),
    pos("liquity-v2", "weth:812", "/ethereum/liquity-v2/trove/weth/812", "WETH", "liquidated"),
    pos("aave-v3", `${TRAIL_WALLET}:core`, `/ethereum/aave-v3/${TRAIL_WALLET}`, "Core"),
  ],
  families: [],
  total: 5,
  open: 3,
  closed: 2,
  moved: 0,
  chains: ["ethereum"],
  readAt: 1,
  ms: 1,
  uncounted: [
    { ...pos("polaris", "loan:28", "/sepolia/polaris/reserve-loans/28"), chain: "sepolia" },
    { ...pos("polaris", "goldp:93277", "/sepolia/polaris/goldp/93277", "goldp"), chain: "sepolia" },
    { ...pos("polaris", "usdp:7", "/sepolia/polaris/stability-pool/usdp/7", "usdp"), chain: "sepolia" },
    { ...pos("polaris", "usdp:12", "/sepolia/polaris/usdp/12", "usdp", "closed"), chain: "sepolia" },
    // A sixth: the Polaris pages count 6 (5 rows and the pETH account), the
    // mainnet pages 5, so the test shows which rule each draws.
    { ...pos("polaris", "loan:31", "/sepolia/polaris/reserve-loans/31", undefined, "closed"), chain: "sepolia" },
  ],
};

/** A wallet whose summary read fails. */
export const FAILED_WALLET = `0xfa11${"0".repeat(32)}0002`;

/** A wallet whose summary holds no Polaris row. */
export const BARE_WALLET = `0xbbbb${"0".repeat(32)}0001`;
export const BARE_SUMMARY = {
  ...TRAIL_SUMMARY,
  address: BARE_WALLET,
  positions: [],
  total: 0,
  open: 0,
  closed: 0,
  uncounted: undefined,
};

export const WALLET_TRAIL_CASES = {
  liquity: {
    session: "liquity-v2",
    pathname: `/ethereum/liquity-v2/trove/weth/${TROVE}`,
    owner: { wallet: TRAIL_WALLET, pending: false },
    card: { market: "WETH", noun: "Trove", id: TROVE, status: { word: "Open", tone: "open" } },
  },
  aave: {
    session: "aave-v3",
    pathname: `/ethereum/aave-v3/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET },
    card: { market: "Core", noun: "Position", id: TRAIL_WALLET, status: { word: "Open", tone: "open" } },
  },
  "polaris-cdp": {
    session: "polaris",
    pathname: "/sepolia/polaris/goldp/93277",
    owner: { wallet: TRAIL_WALLET, pending: false },
    polaris: true,
    card: { market: "GOLDp", noun: "Position", id: "93277", status: { word: "Open", tone: "open" } },
  },
  "polaris-peth": {
    session: "polaris",
    pathname: `/sepolia/polaris/peth/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET, pending: false },
    polaris: true,
    card: { noun: "pETH account", id: TRAIL_WALLET, status: null },
  },
  "polaris-map": {
    session: "polaris",
    pathname: `/sepolia/polaris/map/${TRAIL_WALLET}`,
    search: "market=usdp",
    owner: { wallet: TRAIL_WALLET, pending: false },
    polaris: true,
  },
  "polaris-failed": {
    session: "polaris",
    pathname: `/sepolia/polaris/map/${FAILED_WALLET}`,
    owner: { wallet: FAILED_WALLET, pending: false },
    polaris: true,
  },
  "polaris-bare": {
    session: "polaris",
    pathname: `/sepolia/polaris/map/${BARE_WALLET}`,
    owner: { wallet: BARE_WALLET, pending: false },
    polaris: true,
  },
} as const;
