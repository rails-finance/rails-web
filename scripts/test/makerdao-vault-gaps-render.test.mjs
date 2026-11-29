// The Room to borrow row's ceiling line (lib/makerdao/usd-receipt.ts makerCeilingSub)
// and the wallet's live-status tip (components/shared/position-card.tsx `statusTip`):
// the tip rides on the dot's title and screen-reader text while `data-card-status`
// stays "live". rails-ops ui-jobs 894, 895. Run: npm test
//
// The card is bundled with esbuild (tsx's copy, as cow-trade-notes.test.mjs does)
// into node_modules/.cache, React and Next left to node_modules.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { makerCeilingSub } = await import("../../lib/makerdao/usd-receipt.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/maker-card-"));
let card;
try {
  const out = join(dir, "card.mjs");
  await esbuild.build({
    stdin: {
      contents:
        'export { PositionCard } from "@/components/shared/position-card"; export { PositionCardEdgeContext } from "@/components/shared/position-card-edge";',
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    loader: { ".yaml": "text" },
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  card = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

test("895: the ceiling line names a closed line, a full ceiling and a reached autoline maximum", () => {
  assert.equal(makerCeilingSub({ bound: "ratio", room: 10, autoline: false }, "ETH-A", 5), undefined);
  assert.equal(makerCeilingSub({ bound: "ilk", room: 0, autoline: false }, "ETH-A", 0), "the ETH-A ceiling is closed");
  assert.equal(
    makerCeilingSub({ bound: "ilk", room: 0, autoline: false }, "LSEV2-SKY-A", 158_900_000),
    "the LSEV2-SKY-A ceiling is full",
  );
  assert.equal(
    makerCeilingSub({ bound: "ilk", room: 0, autoline: true }, "WSTETH-B", 1e9),
    "the WSTETH-B autoline maximum is reached",
  );
  assert.equal(
    makerCeilingSub({ bound: "ilk", room: 5, autoline: true }, "WSTETH-B", 1e9),
    "up to the WSTETH-B autoline maximum",
  );
  assert.equal(
    makerCeilingSub({ bound: "system", room: 0, autoline: false }, "ETH-A", 1),
    "the global ceiling is full",
  );
});

test("894: a statusTip on the wallet leaves the status live and reaches the title and screen readers", () => {
  const slots = (statusTip) => ({ surface: "listing", status: null, statusTip, heads: [], counters: null, menu: null });
  const render = (edge, statusTip) =>
    renderToStaticMarkup(
      React.createElement(
        card.PositionCardEdgeContext.Provider,
        { value: edge },
        React.createElement(card.PositionCard, { slots: slots(statusTip) }),
      ),
    );
  const wallet = render({ surface: "wallet", atRisk: true }, "A sale needs a spell.");
  assert.match(wallet, /data-card-status="live"/);
  assert.match(wallet, /title="At risk\. A sale needs a spell\."/);
  assert.match(wallet, /class="sr-only">At risk\. A sale needs a spell\.</);
  // No tip, or off the wallet: the word alone.
  assert.match(render({ surface: "wallet", atRisk: true }), /title="At risk"/);
  const listing = render(null, "A sale needs a spell.");
  assert.match(listing, /title="Open"/);
  assert.match(listing, /data-card-status="live"/);
});
