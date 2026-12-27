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

async function page(name, change = (s) => s) {
  const file = new URL(`../fixtures/wallet-page/${name}.json`, import.meta.url);
  const sample = change(JSON.parse(readFileSync(file, "utf8")));
  const props = {
    ...sample,
    cow: Promise.resolve({ entry: sample.cow, failed: sample.cowFailed ?? false }),
    liquidity: Promise.resolve(sample.liquidity),
    notRead: [{ id: "pendle", name: "Pendle", href: `/ethereum/pendle/${sample.address}` }],
    back: null,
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
  await stream.allReady;
  return new Response(stream).text();
}

process.stdout.write(
  JSON.stringify({
    liquidity: await page("liquidity"),
    trades: await page("trades"),
    both: await page("liquidity-and-trades"),
    failed: await page("read-failed"),
    nothing: await page("trades", (s) => ({ ...s, cow: null })),
  }),
);
