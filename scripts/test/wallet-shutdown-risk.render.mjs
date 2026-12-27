// Run by scripts/test/wallet-shutdown-risk.test.mjs through tsx: the wallet page
// (WalletView) over three made-up Troves, a Liquity V2 WETH Trove and an
// Asymmetry tBTC Trove on branches shut down with their pools still holding
// collateral, the second past its liquidation line, and a healthy Asymmetry one
// on a live branch. The rows are the Trove pages' saved samples'. Prints the
// page's markup, once with the two shut-down Troves and once with none.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { WalletView } = await import("@/components/wallet/wallet-view");
const { shutDownTrove } = await import("@/lib/wallet/trove-shutdown");
const { branchShutdownState } = await import("@/lib/liquity-fork/shutdown");
const { fmtLtv } = await import("@/lib/liquity/ltv");
const h = React.createElement;

const saved = (at) => JSON.parse(readFileSync(new URL(`../fixtures/${at}`, import.meta.url), "utf8"));
const v2Row = saved("liquity-v2-trove-page/shutdown.json").troves.data[0];
const asymRow = saved("liquity-fork-trove-page/asymmetry-sample.json").trove;

const WALLET = "0x5a7e00000000000000000000000000000000c0de";
const shut = branchShutdownState(null, {
  shutDown: true,
  at: 1_797_120_000,
  raw: "1797120000",
  source: { contract: "TroveManager", address: `0x${"0".repeat(40)}`, call: "shutdownTime()", block: 26_635_239 },
});

/** A Trove at a collateral ratio, with the buffer its family's head read works
 *  out from it (1 − minimum ÷ ratio). */
function trove({ family, familyName, card, id, ratio, minimum, debtUsd }) {
  const symbol = card.row.collateralType;
  return {
    chain: 1,
    family,
    familyName,
    market: `${symbol} Trove`,
    positionId: id,
    href: `/ethereum/${family}/${id}`,
    status: "open",
    card,
    headRead: "read",
    debtUsd,
    collateralUsd: debtUsd * ratio,
    usdOwnOracle: true,
    buffer: 1 - minimum / ratio,
    riskFigure: {
      value: fmtLtv(100 / ratio),
      label: "LTV",
      limit: `Can be liquidated above ${fmtLtv(100 / minimum, 2)}.`,
    },
    liquidatable: ratio < minimum,
  };
}

const v2 = trove({
  family: "liquity-v2",
  familyName: "Liquity V2",
  card: { kind: "liquity-v2", row: v2Row, prices: { weth: 3000 } },
  id: "v2-shut",
  // Past its line at the market's price: the page may not say so.
  ratio: 1.05,
  minimum: 1.1,
  debtUsd: v2Row.debt.current,
});
const asymmetry = (id, ratio) =>
  trove({
    family: "asymmetry",
    familyName: "Asymmetry",
    // Its card works the ratio out of the row's price.
    card: {
      kind: "asymmetry",
      row: {
        ...asymRow,
        id,
        priceUsd: (asymRow.debt * ratio) / asymRow.collateral,
        collateralUsd: asymRow.debt * ratio,
        collateralRatio: ratio,
      },
    },
    id,
    ratio,
    minimum: 1.2,
    debtUsd: asymRow.debt,
  });

const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

function page(positions) {
  const slugs = [...new Set(positions.map((p) => p.family))];
  const read = {
    address: WALLET,
    positions,
    families: slugs.map((id) => ({
      id,
      name: positions.find((p) => p.family === id).familyName,
      chain: 1,
      positions: positions.filter((p) => p.family === id).length,
      open: positions.filter((p) => p.family === id).length,
      headRead: "read",
      ms: 0,
      reads: 0,
    })),
    total: positions.length,
    readAt: 1_797_500_000,
    serverMs: 0,
    ms: 0,
    held: slugs.map((slug) => ({
      slug,
      name: positions.find((p) => p.family === slug).familyName,
      positions: positions.filter((p) => p.family === slug).length,
      testnet: false,
    })),
  };
  const view = h(WalletView, {
    address: WALLET,
    ensName: null,
    read,
    cow: null,
    liquidity: null,
    notRead: [],
    back: null,
  });
  return renderToStaticMarkup(
    h(
      AppRouterContext.Provider,
      { value: router },
      h(
        PathnameContext.Provider,
        { value: `/wallet/${WALLET}` },
        h(SearchParamsContext.Provider, { value: new URLSearchParams() }, view),
      ),
    ),
  );
}

const v2Trove = (id, ratio, more = {}, row = {}) => ({
  ...v2,
  positionId: id,
  buffer: 1 - 1.1 / ratio,
  riskFigure: { value: fmtLtv(100 / ratio), label: "LTV" },
  liquidatable: ratio < 1.1,
  shutdown: null,
  ...more,
  card: { ...v2.card, row: { ...v2Row, ...row } },
});
const ended = { status: "closed", riskFigure: undefined, buffer: undefined, liquidatable: undefined };
const redeemed = (n) => ({ activity: { ...v2Row.activity, transactionCount: String(n + 3), redemptionCount: n } });
const movedAt = Date.UTC(2026, 11, 11) / 1000;
const formerHold = { holder: WALLET, movedTo: `0x${"9".repeat(40)}`, movedAt, movedBlock: 1, movedTx: "0x1" };
const kinds = [
  v2Trove("safe", 3),
  v2Trove("ended", 3, { ...ended, history: { closedAt: movedAt - 86_400 } }, { ...redeemed(2), status: "closed" }),
  v2Trove("risky", 1.05),
  v2Trove(
    "passed",
    3,
    { ...ended, status: "moved", history: { closedAt: movedAt, movedTo: formerHold.movedTo } },
    { formerHold },
  ),
];
const deposit = saved("wallet-page/sample.json").read.positions.find((p) => p.card.kind === "liquity-v2-deposit");
const deposits = [
  { ...deposit, positionId: "deposit-read" },
  {
    ...deposit,
    positionId: "deposit-unread",
    headRead: "failed",
    collateralUsd: undefined,
    usdParts: undefined,
    card: { ...deposit.card, head: undefined },
  },
];

const healthy = shutDownTrove(asymmetry("asym-healthy", asymRow.collateralRatio), null);
process.stdout.write(
  JSON.stringify({
    shut: page([healthy, shutDownTrove(asymmetry("asym-shut", 1.15), shut), shutDownTrove(v2, shut)]),
    live: page([healthy, shutDownTrove(v2, null)]),
    kinds: page([...deposits, ...kinds]),
    unredeemed: page([v2Trove("safe", 3, {}, redeemed(0))]),
  }),
);
