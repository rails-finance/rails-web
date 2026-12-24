// What the market loader tests share, run through tsx: a client that answers
// every call from its ABI with integers no number holds, and the receipts and
// the text a page draws from the answer.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
export const h = React.createElement;
let made = [];
const runtime = require("react/jsx-runtime");
for (const k of ["jsx", "jsxs"]) {
  const make = runtime[k];
  runtime[k] = (...args) => {
    const el = make(...args);
    made.push(el);
    return el;
  };
}
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const nextCache = require.resolve("next/cache");
require.cache[nextCache] = Object.assign(new Module(nextCache), {
  filename: nextCache,
  loaded: true,
  exports: { unstable_cache: (read) => read, revalidateTag: () => {} },
});
process.env.RAILS_API_URL = "http://127.0.0.1:9";
process.env.ALCHEMY_URL = "http://127.0.0.1:9";
globalThis.fetch = () => Promise.reject(new Error("no network"));

const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const { Prov } = await import("@/components/shared/provenance");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { DIFFERENCE_NOTE } = await import("@/lib/utils/format");
const { overrideHeadReadsClient } = await import("@/lib/sources/api/head-reads-client");
const { chainClient } = await import("@/lib/sources/chain/rpc");

export const n = BigInt;
export const A = (d) => `0x${String(d).padStart(40, "a")}`;
const E18 = n("1234567890123456789");

/** A call's answer from its ABI: `named` first, then the output's type. */
const answers = (named) => {
  const of = (o, c) => {
    if (o.name && o.name in named) return typeof named[o.name] === "function" ? named[o.name](c) : named[o.name];
    if (o.type.endsWith("[]")) return [];
    if (o.type === "tuple") return Object.fromEntries(o.components.map((x) => [x.name, of(x, c)]));
    if (o.type === "address") return A(7);
    if (o.type === "bool") return false;
    if (o.type === "string") return "TKN";
    const bits = Number(o.type.match(/\d+$/)?.[0] ?? 256);
    return bits <= 48 ? 18 : E18;
  };
  return (c) => {
    if (c.functionName in named) {
      const v = named[c.functionName];
      return typeof v === "function" ? v(c) : v;
    }
    const f = c.abi.find((x) => x.name === c.functionName && (x.inputs?.length ?? 0) === (c.args?.length ?? 0));
    const got = f.outputs.map((o) => of(o, c));
    return got.length === 1 ? got[0] : got;
  };
};
/** Rates a block and a second, at which a year compounds to a finite figure. */
const RATES = Object.fromEntries(
  [
    "borrowRatePerBlock",
    "supplyRatePerBlock",
    "borrowRatePerTimestamp",
    "supplyRatePerTimestamp",
    "borrowRateView",
  ].map((f) => [f, n("1234567891")]),
);
export const stub = (named) => {
  const answer = answers({
    ...RATES,
    decimals: (c) => (c.address === A(12) ? 6 : 18),
    symbol: "TKN",
    name: "Token",
    ...named,
  });
  const client = {
    getBlockNumber: async () => n(26_000_000),
    getBlock: async () => ({ number: n(26_000_000), timestamp: n(1_798_000_000) }),
    call: async () => ({ data: "0x" }),
    readContract: async (c) => answer(c),
    multicall: async ({ contracts, allowFailure }) =>
      contracts.map((c) => {
        if (allowFailure === false) return answer(c);
        try {
          return { status: "success", result: answer(c) };
        } catch (error) {
          return { status: "failure", error };
        }
      }),
  };
  overrideHeadReadsClient(() => client);
  Object.assign(chainClient(1), client);
};

/** Every digit string of an answer beside its number. */
export const digits = (x, out = []) => {
  if (Array.isArray(x)) for (const y of x) digits(y, out);
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      if (k === "exact" && v) for (const [f, d] of Object.entries(v)) out.push([f, d ?? null, x[f] ?? null]);
      else if (k.endsWith("Exact") && typeof v === "string") out.push([k, v, x[k.slice(0, -5)] ?? null]);
      else digits(v, out);
    }
  }
  return out;
};
/** A page's markup. */
export const markup = (node) =>
  renderToStaticMarkup(
    h(AppRouterContext.Provider, { value: {} }, h(PageFixtureProvider, { value: { name: "market-loaders" } }, node)),
  );
/** Every receipt a page draws: what it states, and whether as approximate. */
export const receipts = (node) => {
  made = [];
  markup(node);
  return made
    .filter((el) => el.type === Prov && el.props.value != null)
    .map((el) => [el.props.value, el.props.info.summary.includes(DIFFERENCE_NOTE)]);
};
/** What each receipt a page draws says. */
export const summaries = (node) => {
  made = [];
  markup(node);
  return made.filter((el) => el.type === Prov).map((el) => el.props.info.summary);
};
/** An answer as one kept from before the digits were sent. */
export const bare = (x) => JSON.parse(JSON.stringify(x, (k, v) => (/^exact$|Exact$/.test(k) ? undefined : v)));
