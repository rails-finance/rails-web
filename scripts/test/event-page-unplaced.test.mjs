// The event page's side column with an event whose place is not read
// (components/shared/event-page-aside.tsx, `EventPageContract.unplaced`;
// ui-jobs 988, CoW's trade page): no "Event n of N" row and no previous and
// next arrows; a placed event keeps both. The component is bundled with
// esbuild (tsx's copy), as cow-trade-notes.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/event-aside-"));
const out = join(dir, "aside.mjs");
let React, renderToStaticMarkup, EventPageAside, EventPageSteps;
try {
  await esbuild.build({
    entryPoints: [join(ROOT, "components/shared/event-page-aside.tsx")],
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  React = await import("react");
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ EventPageAside, EventPageSteps } = await import(pathToFileURL(out).href));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const contract = {
  heading: "Sold 3 USDT Bought 0.0017 WETH",
  title: { kind: "", amounts: [] },
  facts: [],
  n: 0,
  total: 0,
  blockNumber: 26494623,
  txHash: "0x97e35fd313d4784b1c531c1f7d70226308cc8beedcc568718dde301371ed974c",
  eventId: "26494623-86-7",
  previousHref: null,
  nextHref: null,
  timelineHref: "/ethereum/cow/0xbcdd0f64a5901745f5bf28f11f6ac84e73469e44?at=26494623-86-7",
  description: "",
};
const page = (c) => ({ contract: c, title: React.createElement("h1", null, "Trade"), timestamp: 1795638947 });
const html = (el) => renderToStaticMarkup(el);

test("an unplaced event draws no Event row and no arrows", () => {
  const c = { ...contract, unplaced: true };
  const aside = html(React.createElement(EventPageAside, { page: page(c) }));
  assert.doesNotMatch(aside, /data-fact="event"/);
  assert.match(aside, /data-fact="block"/, "the shared rows stay");
  assert.equal(html(React.createElement(EventPageSteps, { page: page(c) })), "");
});

test("a placed event keeps the Event row and the arrows", () => {
  const c = { ...contract, n: 2, total: 5, previousHref: "/x/event/1" };
  const aside = html(React.createElement(EventPageAside, { page: page(c) }));
  assert.match(aside, /data-fact="event"/);
  assert.match(aside, /2 of 5/);
  assert.match(html(React.createElement(EventPageSteps, { page: page(c) })), /data-event-prev/);
});
