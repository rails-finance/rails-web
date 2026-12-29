// Run by scripts/test/ticker-sentences.test.mjs through tsx (the pages import through `@/`): each page in argv, a
// route under /ethereum or a whole one with what its path and query name, drawn on the server from its fixture as the
// app draws it. Prints each page's summary, a drawn mark in it as "[icon]", then the shared amount and icon components
// in a sentence and out of one.
import { existsSync, readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import path from "node:path";
import { withoutCopy } from "./copy-prose-out.mjs";
import { fileURLToPath } from "node:url";
import * as React from "react";

globalThis.React = React;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
Module._extensions[".css"] = () => {};
// What a page asks of a request, outside one.
const STAND_IN = {
  "server-only": {},
  "next/cache": { unstable_cache: (read) => read },
  "next/headers": {
    headers: async () => new Headers({ host: "localhost", "x-forwarded-proto": "http" }),
    cookies: async () => new Map(),
  },
};
const load = Module._load;
Module._load = (id, ...rest) =>
  id === "next/server" ? { ...load(id, ...rest), after: () => {} } : (STAND_IN[id] ?? load(id, ...rest));

// No read leaves this process.
for (const k of Object.keys(process.env)) if (/_URL$|RPC|_KEY$|_TOKEN$/.test(k)) delete process.env[k];
for (const k of ["RAILS_API_URL", "ALCHEMY_URL", "ENS_RPC_URL"]) process.env[k] = "http://127.0.0.1:1";
globalThis.fetch = async () => new Response("{}", { status: 500 });
console.error = console.warn = () => {};
process.on("unhandledRejection", () => {});

const { prerenderToNodeStream } = require("react-dom/static");
const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const { PathnameContext, SearchParamsContext } = require("next/dist/shared/lib/hooks-client-context.shared-runtime");
const h = React.createElement;

const words = (html) =>
  withoutCopy(html)
    .replace(/<(img|svg)\b[^>]*>/g, "[icon]")
    // A token with no mark: its letter.
    .replace(/<span\b[^>]*role="img"[^>]*>/g, "[icon]")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
async function draw(el, pathname = "/", query = {}) {
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  const { prelude } = await prerenderToNodeStream(
    h(
      AppRouterContext.Provider,
      { value: router },
      h(
        PathnameContext.Provider,
        { value: pathname },
        h(SearchParamsContext.Provider, { value: new URLSearchParams(query) }, el),
      ),
    ),
    { onError() {} },
  );
  let html = "";
  for await (const chunk of prelude) html += chunk;
  return html;
}

const pages = [];
for (const [name, route, params, query] of JSON.parse(process.argv[2])) {
  const { default: page } = await import(path.join(REPO, "app/(app)", route, "page.tsx"));
  const at = `/${route.replace(/\[(\w+)\]/g, (_, k) => params[k])}`;
  let drawn = await page({ params: Promise.resolve(params), searchParams: Promise.resolve(query) });
  // The layouts over it, the site's apart: the chain and the deployment they provide.
  const dirs = route.split("/");
  for (let n = dirs.length; n > 0; n--) {
    const file = path.join(REPO, "app/(app)", ...dirs.slice(0, n), "layout.tsx");
    if (existsSync(file)) drawn = h((await import(file)).default, { params: Promise.resolve(params) }, drawn);
  }
  const html = await draw(h(React.Suspense, null, drawn), at, query);
  pages.push([name, [...html.matchAll(/data-first-view-summary=""[^>]*>(.*?)<\/p>/gs)].map((m) => words(m[1]))]);
}

const { InSentence } = await import("@/components/shared/in-sentence");
const { AssetAmount } = await import("@/components/shared/asset-amount");
const { TokenFigure } = await import("@/components/shared/token-figure");
const { AssetUnit } = await import("@/components/shared/asset-unit");
const { InlineAssetCluster } = await import("@/components/shared/inline-asset-cluster");
const { AssetPopover } = await import("@/components/shared/asset-popover");
const { TokenChipIcon } = await import("@/components/shared/token-chip-icon");
const { Prov } = await import("@/components/shared/provenance");
const { EventExplanation } = await import("@/components/shared/event-explanation");
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const parts = {
  amount: h(AssetAmount, { value: 2.46, symbol: "WETH" }),
  figure: h(TokenFigure, { symbol: "USDC" }, "1.9K"),
  unit: h("span", null, "1.9K", h(AssetUnit, { symbol: "USDC", address: USDC })),
  cluster: h(InlineAssetCluster, { assets: ["WETH", "USDC", "DAI", "WBTC"].map((symbol) => ({ symbol })) }),
  icon: h(TokenChipIcon, { symbol: "WETH" }),
  towed: h(Prov, { info: { kind: "chain" }, unscoped: true, icon: h(TokenChipIcon, { symbol: "WETH" }) }, "2.46"),
  // An icon after a figure, a flex gap between them.
  gap: h("span", { className: "inline-flex gap-1" }, h("span", null, "2.46"), h(TokenChipIcon, { symbol: "WETH" })),
  gapCluster: h(
    "span",
    { className: "inline-flex gap-1" },
    h("span", null, "$2.46"),
    h(InlineAssetCluster, { assets: [{ symbol: "WETH" }, { symbol: "", address: USDC }] }),
  ),
  popover: h("span", null, "2.46", h(AssetPopover, { symbol: "WETH" }, h(TokenChipIcon, { symbol: "WETH" }))),
};
// Each part for a token with no symbol, by its address and with neither.
const nameless = (address) => ({
  amount: h(AssetAmount, { value: 2.46, symbol: "", address }),
  figure: h(TokenFigure, { symbol: "", address }, "2.46"),
  icon: h("span", null, "2.46", h(TokenChipIcon, { symbol: "", address })),
  cluster: h("span", null, "2.46", h(InlineAssetCluster, { assets: [{ symbol: "", address: address ?? null }] })),
  towed: h(Prov, { info: { kind: "chain" }, unscoped: true, icon: h(TokenChipIcon, { symbol: "—", address }) }, "2.46"),
});
const drawEach = async (els) => {
  const out = {};
  for (const [k, el] of Object.entries(els)) out[k] = words(await draw(h(InSentence, null, el)));
  return out;
};
const byAddress = await drawEach({
  ...nameless(USDC),
  unit: h("span", null, "2.46", h(AssetUnit, { symbol: "", address: USDC })),
});
const unknown = await drawEach(nameless(undefined));
// The figure and ticker as drawn, the space between them kept.
const kept = {};
for (const k of ["amount", "figure", "unit", "towed"])
  kept[k] = (await draw(h(InSentence, null, parts[k]))).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, "\u00a0");
const { EventPageSentence } = await import("@/components/shared/event-page-aside");
const heading = words(
  await draw(h(EventPageSentence, { sentence: h("span", null, "Supplied ", parts.amount), beside: parts.icon })),
);
const { EventRowLines } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-detail");
const row = (symbol, address) => ({ label: "Sold", value: "2.46", symbol, address, prov: { kind: "chain" } });
const rows = words(await draw(h(EventRowLines, { rows: [row("WETH"), row("—", USDC)] })));
const { PositionCard } = await import("@/components/shared/position-card");
const cardNotice = {};
for (const surface of ["listing", "detail"])
  cardNotice[surface] = (
    await draw(
      h(PositionCard, {
        slots: { surface, heads: [], sidebar: false, explainer: {}, notice: h("p", null, parts.amount) },
      }),
    )
  ).replace(/&nbsp;/g, "\u00a0");
const shared = {};
for (const [k, el] of Object.entries(parts))
  shared[k] = {
    sentence: words(await draw(h(InSentence, null, el))),
    explanation: words(await draw(h(EventExplanation, null, el))),
    figure: words(await draw(el)),
  };
const { HealthFactorFigure } = await import("@/components/shared/health-factor-figure");
const health = {};
for (const [k, hf] of [
  ["capped", 316.44],
  ["plain", 1.62],
])
  health[k] = [
    words(await draw(h(InSentence, null, h(HealthFactorFigure, { hf })))),
    words(await draw(h(HealthFactorFigure, { hf }))).replace("&gt;", ">"),
  ];
process.stdout.write(
  JSON.stringify({ pages, shared, health, byAddress, unknown, kept, heading, rows, cardNotice }),
  () => process.exit(0),
);
