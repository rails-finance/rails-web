// The states uniswap-not-found.test.mjs reads: a Uniswap position's 404 for an
// address, drawn to static markup. Run through tsx, because the components
// import through `@/`.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { PathParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";

globalThis.React = React;
const { UniswapNotFound } = await import("@/components/protocol/uniswap/uniswap-not-found");

const router = { push() {}, replace() {}, back() {}, forward() {}, refresh() {}, prefetch() {} };
const draw = (version, id) => {
  const html = renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: router },
      React.createElement(
        PathParamsContext.Provider,
        { value: { id } },
        React.createElement(UniswapNotFound, { version }),
      ),
    ),
  );
  return { heading: html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1], body: html.match(/<p(?: [^>]*)?>(.*?)<\/p>/)?.[1] };
};

process.stdout.write(JSON.stringify({ v4: draw("v4", "434213"), v3: draw("v3", "99"), word: draw("v4", "abc") }));
