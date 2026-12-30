// Run by scripts/test/wallet-found.test.mjs through tsx: the wallet page's
// samples of a wallet with no protocol to draw, streamed whole. Prints the
// markup by sample.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToReadableStream } from "react-dom/server.edge";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { WalletView } = await import("@/components/wallet/wallet-view");
const h = React.createElement;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

/** `reads`: the liquidity and the trades, in place of the sample's. */
async function page(name, change = (s) => s, reads = {}, shell = false) {
  const file = new URL(`../fixtures/wallet-page/${name}.json`, import.meta.url);
  const sample = change(JSON.parse(readFileSync(file, "utf8")));
  const props = {
    ...sample,
    cow: Promise.resolve({ entry: sample.cow, failed: sample.cowFailed ?? false }),
    liquidity: sample.liquidity && Promise.resolve(sample.liquidity),
    pendle: Promise.resolve(sample.pendle ?? { open: 0, failed: false }),
    notRead: [],
    back: null,
    ...reads,
  };
  const stream = await renderToReadableStream(
    h(
      AppRouterContext.Provider,
      { value: router },
      h(
        PathnameContext.Provider,
        { value: `/wallet/${sample.address}` },
        h(SearchParamsContext.Provider, { value: new URLSearchParams() }, h(WalletView, props)),
      ),
    ),
  );
  if (!shell) {
    await stream.allReady;
    return new Response(stream).text();
  }
  // What the page draws before the reads land: every piece until none comes.
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let html = "";
  for (;;) {
    const piece = await Promise.race([reader.read(), new Promise((r) => setTimeout(r, 500, null))]);
    if (!piece || piece.done) break;
    html += decoder.decode(piece.value, { stream: true });
  }
  void reader.cancel().catch(() => {});
  return html;
}

/** Its one position on a testnet, which the page hides. */
const troves = JSON.parse(readFileSync(new URL("../fixtures/wallet-page/troves.json", import.meta.url), "utf8"));
const onSepolia = (s) => ({ ...s, read: { ...s.read, positions: [{ ...troves.read.positions[0], chain: 11155111 }] } });

/** A listing that did not answer. */
const listingFailed = (s) => ({ ...s, read: { ...s.read, trailPartial: ["Fluid on Ethereum"] } });

process.stdout.write(
  JSON.stringify({
    liquidity: await page("liquidity"),
    trades: await page("trades"),
    both: await page("liquidity-and-trades"),
    failed: await page("read-failed"),
    listingWaits: await page("trades", listingFailed, { liquidity: new Promise(() => {}) }, true),
    listingAlone: await page("trades", (s) => ({ ...listingFailed(s), liquidity: null })),
    tradesAlone: await page("trades", (s) => ({ ...s, cow: null, cowFailed: true, liquidity: null })),
    pendle: await page("pendle"),
    pendleOthersFailed: await page("read-failed", (s) => ({ ...s, pendle: { open: 1, failed: false } })),
    pendleAlone: await page("pendle", (s) => ({ ...s, liquidity: null })),
    pendleFailed: await page("pendle", (s) => ({ ...s, pendle: { open: 0, failed: true } })),
    pendleSlow: await page("liquidity-and-trades", undefined, { pendle: new Promise(() => {}) }, true),
    pendleHidden: await page("pendle", onSepolia),
    // Pendle not read by the page.
    unasked: await page("trades", undefined, { pendle: null }),
    unaskedAlone: await page("trades", (s) => ({ ...s, read: { ...s.read, error: "no answer" } }), { pendle: null }),
    unaskedHeld: await page("troves", (s) => ({ ...s, read: { ...s.read, protocol: "liquity-v2" } }), {
      cow: null,
      liquidity: null,
      pendle: null,
    }),
    nothing: await page("trades", (s) => ({ ...s, cow: null })),
  }),
);
