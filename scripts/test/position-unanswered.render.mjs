// The position pages of Uniswap V3 and V4 and Balancer V3 where the api refuses,
// for position-unanswered.test.mjs: what the reader sees while a slow read is
// out, what stands once it fails, and what a press of "Try again" asks for.
// Run through tsx.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const stub = (id, exports) => {
  const at = require.resolve(id);
  require.cache[at] = Object.assign(new Module(at), { filename: at, loaded: true, exports });
};
stub("server-only", {});
stub("next/cache", { unstable_cache: (read) => read, revalidateTag: () => {} });
// Work left for after the response, which a test has no request for.
stub("next/server", { after: () => {} });
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, file) => {
  m.exports = parseContent(readFileSync(file, "utf8"));
};
process.env.API_BEARER_TOKEN = "test";
process.env.RAILS_API_URL = "http://127.0.0.1:9";
console.error = () => {};
let asked = [];
let answer;
globalThis.fetch = (url, init) => {
  asked.push({ path: String(url).slice(process.env.RAILS_API_URL.length), init });
  return answer(init);
};
const refuse =
  (status, body, after = 0) =>
  async () => {
    await new Promise((r) => setTimeout(r, after));
    return new Response(JSON.stringify(body), { status });
  };

const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const { BalancerPositionPage } = await import("@/components/protocol/balancer/balancer-position-page");
const { UniswapPositionPage } = await import("@/components/protocol/uniswap/uniswap-position-page");
const h = React.createElement;
const PAGES = {
  v3: h(UniswapPositionPage, { version: "v3", id: "1083410" }),
  v4: h(UniswapPositionPage, { version: "v4", id: "50110" }),
  balancer: h(BalancerPositionPage, { chainId: 1, pool: `0x${"b1".repeat(20)}`, wallet: `0x${"a1".repeat(20)}` }),
};
const words = (html) =>
  html
    .replace(/<script[^>]*>.*?<\/script>/gs, " ")
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ")
    .trim();

/** A read slower than the page's first wait (`QUICK_MS`). */
const SLOW_MS = 1200;
const markup = (node) => renderToStaticMarkup(h(AppRouterContext.Provider, { value: {} }, node));

/** The server's components run in turn, as Next runs them. */
async function served(node) {
  while (node.type?.constructor?.name === "AsyncFunction") node = await node.type(node.props);
  return node;
}

/** The placeholder, where the page sends one, and the page that takes its place. */
async function draw(page) {
  const node = await served(page);
  const waits = node.type === React.Suspense;
  const html = markup(waits ? await served(node.props.children) : node);
  return {
    first: waits ? words(markup(node.props.fallback)) : null,
    loading: waits && markup(node.props.fallback).includes('aria-busy="true"'),
    all: words(html),
    again: /<button[^>]*>Try again</.test(html),
  };
}

const got = {};
for (const [name, page] of Object.entries(PAGES)) {
  const of = (list) => list.filter((a) => a.path.includes("/position?"));
  asked = [];
  answer = refuse(502, { error: "read_failed" });
  const quick = await draw(page);
  const first = of(asked);
  asked = [];
  answer = refuse(502, { error: "read_failed" }, SLOW_MS);
  const slow = await draw(page);
  answer = refuse(503, { error: "read_ceiling", until: "2026-12-29T00:00:00.000Z" });
  const ceiling = await draw(page);
  answer = refuse(503, { error: "burned_unread", message: "the burn index" });
  const burned = name === "balancer" ? null : await draw(page);
  got[name] = {
    burned,
    quick,
    slow,
    ceiling,
    asked: first.length > 0,
    kept: first.map((a) => a.init.headers["X-Rails-Kept"]),
    revalidate: first.map((a) => a.init.next?.revalidate),
    bounded: first.every((a) => a.init.signal instanceof AbortSignal),
  };
}
process.stdout.write(JSON.stringify(got));
process.exit(0);
