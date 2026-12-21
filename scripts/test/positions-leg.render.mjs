// Run by scripts/test/positions-leg.test.mjs through tsx (the views are .tsx
// and import through `@/`): the Aave V3 and Compound V3 position pages seeded
// with a timeline beside a failed positions read, and the card slot's failed
// form, rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToString } from "react-dom/server";

// The views' strings files (content/<protocol>/*.yaml), parsed as the app's
// loader parses them (scripts/yaml-loader.cjs); tsx requires them.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { AaveV3Tree, CompoundV3Tree, FailedSlotTree, PwnTree } = await import("./positions-leg.tree.tsx");

const sample = JSON.parse(
  readFileSync(new URL("../fixtures/aave-v3-position-page/sample.json", import.meta.url), "utf8"),
);
const WALLET = "0x2222222222222222222222222222222222222222";
// Two Comet rows, synthetic, in the timeline's shape.
const comet = (n, eventType, assetsDelta, baseAfter) => ({
  id: `0x${String(n).repeat(64)}-${n}`,
  txHash: `0x${String(n).repeat(64)}`,
  blockNumber: 21000000 + n,
  timestamp: 1730000000 + n * 86400,
  wallet: WALLET,
  actionType: eventType,
  actionLabel: eventType === "supply" ? "Supply" : "Withdraw",
  flows: [],
  context: {
    protocol: "compound",
    data: {
      eventType,
      market: "usdc",
      marketLabel: "cUSDCv3",
      assetSymbol: "USDC",
      isBase: true,
      assetsDelta,
      baseAfter,
      ...(n === 1 ? { isOpen: true } : {}),
    },
  },
  etherscanUrl: `https://etherscan.io/tx/0x${String(n).repeat(64)}`,
});
const cometEvents = [comet(1, "supply", "1000", "1000"), comet(2, "withdraw", "-400", "600")];
// Two PWN loans' rows, synthetic: loan 7's two, loan 8's one.
const pwn = (n, loanId, eventType) => ({
  id: `0x${String(n).repeat(64)}-${n}`,
  txHash: `0x${String(n).repeat(64)}`,
  blockNumber: 21000000 + n,
  timestamp: 1730000000 + n * 86400,
  wallet: WALLET,
  actionType: eventType,
  actionLabel: eventType,
  flows: [],
  context: { protocol: "pwn", data: { eventType, loanId, version: "v13" } },
  etherscanUrl: `https://etherscan.io/tx/0x${String(n).repeat(64)}`,
});
const pwnEvents = [pwn(3, "7", "created"), pwn(4, "7", "paid_back"), pwn(5, "8", "created")];

process.stdout.write(
  JSON.stringify({
    aaveV3: renderToString(
      h(AaveV3Tree, { wallet: sample.wallet, market: sample.market, events: sample.timeline.events }),
    ),
    aaveV3Rows: sample.timeline.events.length,
    compoundV3: renderToString(h(CompoundV3Tree, { wallet: WALLET, market: "usdc", events: cometEvents })),
    compoundV3Rows: cometEvents.length,
    failedSlot: renderToString(h(FailedSlotTree)),
    // A positions read that answered with no row, beside rows.
    compoundV3Empty: renderToString(
      h(CompoundV3Tree, { wallet: WALLET, market: "usdc", events: cometEvents, positionsFailed: false }),
    ),
    pwnEmpty: renderToString(h(PwnTree, { wallet: WALLET, loanParam: null, summaries: [], events: pwnEvents })),
    // The roster pending beside `?loan=7`: loan 7's two rows.
    pwnPendingLoan: renderToString(h(PwnTree, { wallet: WALLET, loanParam: "7", summaries: null, events: pwnEvents })),
  }),
);
