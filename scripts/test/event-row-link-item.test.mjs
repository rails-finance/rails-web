// A Polaris pETH row's ⋮ links to the Polaris map drawn for its transaction
// (ui-jobs 940): the "Show on the Polaris map" row after Open event page,
// only under the pETH view's provider, on the timeline and the event page
// (ui-jobs 947). The account page's own map, and its
// "Show on the map" row, went in ui-jobs 944.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/event-row-link-item.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
const items = (html) => [...html.matchAll(/data-menu-item="([^"]+)"/g)].map((m) => m[1]);

test("the Polaris map row: a link after Open event page to that transaction's map page", () => {
  assert.ok(!items(R.bare).includes("show-on-polaris-map"), "absent with no provider");
  assert.ok(!items(R.bare).includes("show-on-map"), "no account-page map row");
  const linked = items(R.linked);
  assert.ok(linked.includes("show-on-polaris-map"));
  assert.ok(!linked.includes("show-on-map"));
  assert.match(
    R.linked,
    /href="\/sepolia\/polaris\/map\/0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2\?tx=0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060"/,
  );
  assert.match(text(R.linked), /Show on the Polaris mapOpen the Polaris map drawn for this transaction/);
});

test("the pETH view links each row the map page draws to its transaction's map, and draws no map of its own", () => {
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.equal(view.split("<EventRowLinkContext.Provider").length, 2, "one provider");
  // On the timeline and on the event page (ui-jobs 947 reverses 940's
  // "not on the event page"): the event page draws the map under the event
  // too, and its row's ⋮ opens the map page.
  assert.match(view, /return mapTxs\.has\(r\.tx_hash\.toLowerCase\(\)\) \?/);
  assert.doesNotMatch(view, /!onEventPage && mapTxs/);
  assert.match(view, /\{onEventPage && eventMap\}/);
  // The map page's transactions, none on a gap answer (railMapTxs, tested in
  // polaris-rail-map.test.mjs).
  assert.match(view, /const mapTxs = useMemo\(\(\) => railMapTxs\(data\), \[data\]\)/);
  assert.match(view, /polarisMapTxHref\(address, r\.tx_hash\)/);
  assert.doesNotMatch(view, /PolarisPethMap|EventRowMapContext|MAP_EDGE_PARAM|data-peth-map-page-link/);
});
