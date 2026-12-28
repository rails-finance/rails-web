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
    // A sixth: the Polaris menu lists six (five rows and the pETH account)
    // and shows five, while every page counts the wallet's five mainnet
    // positions.
    { ...pos("polaris", "loan:31", "/sepolia/polaris/reserve-loans/31", undefined, "closed"), chain: "sepolia" },
  ],
};

/** A wallet whose summary read fails. */
export const FAILED_WALLET = `0xfa11${"0".repeat(32)}0002`;

/** A wallet whose summary holds one Aave V3 account and no Polaris row. */
export const BARE_WALLET = `0xbbbb${"0".repeat(32)}0001`;
export const BARE_SUMMARY = {
  ...TRAIL_SUMMARY,
  address: BARE_WALLET,
  positions: [pos("aave-v3", `${BARE_WALLET}:core`, `/ethereum/aave-v3/${BARE_WALLET}`, "Core")],
  total: 1,
  open: 1,
  closed: 0,
  uncounted: undefined,
};

/** A wallet whose summary holds nothing. */
export const EMPTY_WALLET = `0xe000${"0".repeat(32)}0003`;
export const EMPTY_SUMMARY = { ...BARE_SUMMARY, address: EMPTY_WALLET, positions: [], total: 0, open: 0 };

export const WALLET_TRAIL_CASES = {
  liquity: {
    session: "liquity-v2",
    pathname: `/ethereum/liquity-v2/trove/weth/${TROVE}`,
    owner: { wallet: TRAIL_WALLET, pending: false },
    card: { market: "WETH", noun: "Trove", id: TROVE },
  },
  aave: {
    session: "aave-v3",
    pathname: `/ethereum/aave-v3/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET },
    card: { market: "Core", noun: "Position", id: TRAIL_WALLET },
  },
  // A first view's words for the same positions: the row reads its name
  // into the same segments as a card's.
  "liquity-first": {
    session: "liquity-v2",
    pathname: `/ethereum/liquity-v2/trove/weth/${TROVE}`,
    owner: { wallet: TRAIL_WALLET, pending: false },
    firstView: {
      protocol: "Liquity V2",
      icon: "liquity",
      market: "WETH",
      noun: "Trove",
      id: TROVE,
      idText: `${TROVE.slice(0, 6)}…`,
    },
  },
  "aave-first": {
    session: "aave-v3",
    pathname: `/ethereum/aave-v3/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET },
    firstView: {
      protocol: "Aave V3",
      icon: "aave-v3",
      market: "Core",
      noun: "Position",
      id: TRAIL_WALLET,
    },
  },
  sky: {
    session: "sky-savings",
    pathname: `/ethereum/sky-savings/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET },
    card: {
      market: "sUSDS",
      noun: "Position",
      id: TRAIL_WALLET,
      chainName: "Ethereum",
    },
  },
  "sky-first": {
    session: "sky-savings",
    pathname: `/ethereum/sky-savings/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET },
    firstView: {
      protocol: "Sky",
      icon: "sky-savings",
      market: "sUSDS",
      noun: "Position",
      id: TRAIL_WALLET,
    },
  },
  "polaris-cdp": {
    session: "polaris",
    pathname: "/sepolia/polaris/goldp/93277",
    owner: { wallet: TRAIL_WALLET, pending: false },
    polaris: true,
    card: { market: "GOLDp", noun: "Position", id: "93277" },
  },
  "polaris-peth": {
    session: "polaris",
    pathname: `/sepolia/polaris/peth/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET, pending: false },
    polaris: true,
    card: { noun: "pETH account", id: TRAIL_WALLET },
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
  "polaris-empty": {
    session: "polaris",
    pathname: `/sepolia/polaris/map/${EMPTY_WALLET}`,
    owner: { wallet: EMPTY_WALLET, pending: false },
    polaris: true,
  },
  "polaris-bare": {
    session: "polaris",
    pathname: `/sepolia/polaris/map/${BARE_WALLET}`,
    owner: { wallet: BARE_WALLET, pending: false },
    polaris: true,
  },
  "aave-bare": {
    session: "aave-v3",
    pathname: `/ethereum/aave-v3/${BARE_WALLET}`,
    owner: { wallet: BARE_WALLET },
    card: { market: "Core", noun: "Position", id: BARE_WALLET },
  },
  // The address as a link to its listing: no menu.
  pill: {
    session: "liquity-v1",
    pathname: `/ethereum/liquity-v1/staking/${TRAIL_WALLET}`,
    owner: { wallet: TRAIL_WALLET, href: `/ethereum/liquity-v1/staking?q=${TRAIL_WALLET}` },
    card: { market: "Staking", noun: "LQTY stake", id: TRAIL_WALLET },
  },
  // Event pages: the heading names the position from what the page read.
  "event-trove": {
    session: "basedollar",
    pathname: `/base/basedollar/weth/${TROVE}/event/0xabc-1`,
    eventId: "0xabc-1",
    owner: { wallet: TRAIL_WALLET, position: { market: "WETH", id: TROVE } },
  },
  "event-aave": {
    session: "aave-v3",
    pathname: `/ethereum/aave-v3/${TRAIL_WALLET}/event/supply%3A0xabc%3A1`,
    search: "market=prime&order=asc",
    eventId: "supply:0xabc:1",
    owner: { wallet: TRAIL_WALLET, position: { market: "Prime" } },
  },
  "event-loan": {
    session: "pwn",
    pathname: `/ethereum/pwn/${TRAIL_WALLET}/event/a`,
    search: "loan=20&order=asc",
    eventId: "a",
    owner: { wallet: TRAIL_WALLET, position: { market: "Loan 20" } },
  },
  "event-market": {
    session: "seamless",
    pathname: `/base/seamless/${TRAIL_WALLET}/event/a`,
    search: "market=core&order=asc",
    eventId: "a",
    owner: { wallet: TRAIL_WALLET, chain: 8453, position: { market: "Core" } },
  },
  "event-one-market": {
    session: "seamless",
    pathname: `/base/seamless/${TRAIL_WALLET}/event/a`,
    eventId: "a",
    owner: { wallet: TRAIL_WALLET, chain: 8453, position: {} },
  },
  "event-vault": {
    session: "yearn",
    pathname: `/ethereum/yearn/vaults/0x1/${TRAIL_WALLET}/event/a`,
    eventId: "a",
    owner: { wallet: TRAIL_WALLET, position: { market: "yvUSDC", noun: "Holding" } },
  },
  "event-reading": {
    session: "yearn",
    pathname: `/ethereum/yearn/vaults/0x1/${TRAIL_WALLET}/event/a`,
    eventId: "a",
    owner: { wallet: TRAIL_WALLET, position: "reading" },
  },
  // A page that names no position: the wallet summary's name, once read.
  "event-summary": {
    session: "basedollar",
    pathname: `/base/basedollar/weth/${TROVE}/event/0xabc-1`,
    eventId: "0xabc-1",
    owner: { wallet: TRAIL_WALLET },
  },
  // A wallet's page in one protocol: its positions counted, the count not
  // known, and a page that hands none and keeps the wallet group.
  "wallet-held": {
    session: "pendle",
    pathname: `/ethereum/pendle/${TRAIL_WALLET}`,
    walletPage: true,
    held: {
      positions: [{ status: "open" }, { status: "closed" }, { status: "open" }],
      path: `/ethereum/pendle/${TRAIL_WALLET}`,
    },
    owner: { wallet: TRAIL_WALLET },
  },
  "wallet-unread": {
    session: "uniswap-v3",
    pathname: `/ethereum/uniswap-v3/${TRAIL_WALLET}`,
    walletPage: true,
    held: { positions: null, path: `/ethereum/uniswap-v3/${TRAIL_WALLET}` },
    owner: { wallet: TRAIL_WALLET, filterProtocol: null },
  },
  "wallet-group": {
    session: "uniswap-v3-base",
    pathname: `/base/uniswap-v3/${TRAIL_WALLET}`,
    walletPage: true,
    owner: { wallet: TRAIL_WALLET, filterProtocol: null, chain: 8453 },
  },
} as const;
