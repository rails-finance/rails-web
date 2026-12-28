// The page of a Balancer V3 pool share whose read failed, for
// balancer-first-view.test.mjs: rails-server answers 502, as it does where a
// balance, a supply or a gauge's balance did not answer. Run through tsx.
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
const asked = [];
globalThis.fetch = async (url) => {
  asked.push(String(url));
  return new Response(JSON.stringify({ error: "read_failed" }), { status: 502 });
};

const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const { BalancerPositionPage } = await import("@/components/protocol/balancer/balancer-position-page");
const page = await BalancerPositionPage({ chainId: 1, pool: `0x${"b1".repeat(20)}`, wallet: `0x${"a1".repeat(20)}` });
const html = renderToStaticMarkup(React.createElement(AppRouterContext.Provider, { value: {} }, page));
process.stdout.write(
  JSON.stringify({
    asked: asked.some((u) => u.includes("/api/at-block/balancer/position?")),
    text: html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  }),
);
