// The browser entry wallet-bare-panel.test.mjs bundles: the page of a wallet with no
// protocol to draw, from a saved sample. `probe.page(sample, change)` draws it, its
// answers changed: `late` holds the liquidity answer back until `probe.land()`.
// `probe.rows(digit, page, large)` draws the panel's rows for a wallet with trades and
// nothing else listed, on a page of that kind.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { keepElsewhere, keepPendle } from "@/components/shared/elsewhere-rows";
import { positionsRows } from "@/components/shared/position-heading";
import type { WalletTrail } from "@/components/shared/wallet-positions-menu";
import { WalletView } from "@/components/wallet/wallet-view";
import type { PendleHeld } from "@/lib/wallet/elsewhere";
import type { WalletLiquidity, WalletRead } from "@/lib/wallet/types";
import pendle from "../fixtures/wallet-page/pendle.json";
import trades from "../fixtures/wallet-page/trades.json";
import liquidity from "../fixtures/wallet-page/liquidity.json";
import troves from "../fixtures/wallet-page/troves.json";

const SAMPLES = { pendle, trades, liquidity };
const probe = { refreshed: 0, land: () => {}, page, rows };
const none = () => {};
const router = {
  back: none,
  forward: none,
  refresh: () => void probe.refreshed++,
  hmrRefresh: none,
  push: none,
  replace: none,
  prefetch: none,
};

interface Change {
  /** The digits the wallet's address repeats: each case asks for a wallet of its own. */
  wallet: string;
  pendle?: PendleHeld | null;
  source?: Record<string, unknown>;
  cowFailed?: boolean;
  late?: boolean;
  read?: Partial<WalletRead>;
  /** Its one position is on a testnet, which the page hides. */
  testnet?: boolean;
  /** A page of one protocol: its panel reads the wallet's other rows for itself. */
  asks?: boolean;
}

const root = createRoot(document.getElementById("root")!);
let drawn = 0;
function page(name: keyof typeof SAMPLES, change: Change) {
  const address = `0x${change.wallet.repeat(40).slice(0, 40)}`;
  const sample = JSON.parse(JSON.stringify(SAMPLES[name]).replaceAll(SAMPLES[name].address, address));
  const l = sample.liquidity as WalletLiquidity;
  if (change.source) l.sources = l.sources.map((s, i) => (i === l.sources.length - 1 ? { ...s, ...change.source } : s));
  const read = {
    ...sample.read,
    ...(change.testnet ? { positions: [{ ...troves.read.positions[0], chain: 11155111 }] } : {}),
    ...change.read,
  } as WalletRead;
  const held = change.pendle === undefined ? (sample.pendle ?? { open: 0, failed: false }) : change.pendle;
  flushSync(() =>
    root.render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h(
          PathnameContext.Provider,
          { value: `/wallet/${address}` },
          h(
            SearchParamsContext.Provider,
            { value: new URLSearchParams() as never },
            h(WalletView, {
              key: ++drawn,
              address,
              ensName: null,
              read,
              cow: change.asks
                ? null
                : Promise.resolve({ entry: change.cowFailed ? null : sample.cow, failed: change.cowFailed ?? false }),
              pendle: change.asks ? null : held && Promise.resolve(held),
              liquidity: change.asks
                ? null
                : change.late
                  ? new Promise<WalletLiquidity>((r) => (probe.land = () => r(l)))
                  : Promise.resolve(l),
              notRead: [],
              back: null,
              kinds: [],
            }),
          ),
        ),
      ),
    ),
  );
}
function rows(digit: string, kind: WalletTrail["page"], large: boolean) {
  const address = `0x${digit.repeat(40)}`;
  const cow = { id: "cow", name: "CoW", href: `/ethereum/cow/${address}`, words: "3 trades", open: false };
  keepElsewhere(address, Promise.resolve({ rows: [cow], unread: [], notRead: [] }));
  keepPendle(address, Promise.resolve({ open: 0, failed: false }));
  const t = { address, page: kind, settled: true, unread: false, partial: [], groups: [], menu: null, askAgain: none };
  flushSync(() =>
    root.render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h("div", { key: ++drawn }, positionsRows(t as unknown as WalletTrail)(none, large)),
      ),
    ),
  );
}
(window as unknown as { probe: unknown }).probe = probe;
