// The timeline ⋮ carries no map row (ui-jobs 954 removed ui-jobs 940's
// "Show on the Polaris map"). The map stays on the header menu, under the
// event's panel on the event page (ui-jobs 947), and behind that section's
// "full map →".
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(path.join(REPO, p), "utf8");

test("the event ⋮ has no link row to another page", () => {
  const menu = read("components/shared/event-card-menu.tsx");
  assert.doesNotMatch(menu, /EventRowLinkContext|MapIcon|show-on-polaris-map/);
});

test("the pETH view draws the event's map on the event page and links no row to the map page", () => {
  const view = read("app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx");
  assert.match(view, /\{onEventPage && eventMap\}/);
  assert.doesNotMatch(view, /RAIL_MAP_ROW_LINK|railMapTxs|polarisMapTxHref|EventRowLinkContext/);
});
