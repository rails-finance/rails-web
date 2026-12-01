// The Polaris pETH row's "Show on the map" lives in the row's ⋮ (ui-jobs
// 887): a switch row named with the row's kind, choosing it closes the menu
// and toggles the selection once, and only the pETH view provides it.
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
      "scripts/test/event-row-map-item.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

test("the row is a menuitemcheckbox named Show on the map: <kind>", () => {
  for (const [html, checked] of [
    [R.off, "false"],
    [R.on, "true"],
  ]) {
    assert.match(html, /^<button type="button" role="menuitemcheckbox"/);
    assert.match(html, new RegExp(`aria-checked="${checked}"`));
    assert.match(html, /data-menu-item="show-on-map"/);
    assert.match(html, /Show on the map<span class="sr-only">: Zap buy<\/span>/);
  }
  assert.equal(text(R.off), "Show on the map: Zap buyTrace this event's arrows on the map");
  assert.equal(text(R.on), "Show on the map: Zap buyShown on the map. Choose to clear it");
});

test("choosing the row closes the menu and toggles once", () => {
  assert.deepEqual(R.calls, { close: 1, toggle: 1 });
});

test("the ⋮'s rows draw it right after Open event page only under a provider", () => {
  const items = (html) => [...html.matchAll(/data-menu-item="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(!items(R.bare).includes("show-on-map"), "absent with no provider");
  const mapped = items(R.mapped);
  const at = mapped.indexOf("view-page");
  assert.ok(at >= 0, "Open event page drawn");
  assert.equal(mapped[at + 1], "show-on-map", "right after Open event page");
  // The provider's rows less its one show-on-map row (the checked row, as
  // rendered alone) are the bare rows' markup.
  assert.equal(R.mapped.split(R.on).length, 2, "the checked row drawn once");
  assert.equal(R.mapped.replace(R.on, ""), R.bare, "the other rows unchanged");
});

test("the ⋮ draws the row after Open event page, closing to its trigger", () => {
  const menu = readFileSync(path.join(REPO, "components/shared/event-card-menu.tsx"), "utf8");
  const page = menu.indexOf('item="view-page"');
  const row = menu.indexOf("<EventRowMapItem map={map}");
  const hash = menu.indexOf('item="copy-hash"');
  assert.ok(page > 0 && row > page && hash > row, "after Open event page, before Copy transaction hash");
  // Choosing it hands focus back to the ⋮ (the static render cannot press
  // it, so the wiring is read): the menu passes its close-to-trigger, which
  // focuses the trigger, and only this row takes it.
  assert.match(menu.slice(row, menu.indexOf("/>", row)), /close=\{closeToTrigger\}/);
  assert.equal(menu.split("close={closeToTrigger}").length, 2, "only this row closes to the trigger");
  assert.ok(!menu.includes("closeToTrigger()"), "no other row calls it");
  const tools = readFileSync(path.join(REPO, "components/shared/tools-menu.tsx"), "utf8");
  assert.match(tools, /children\?\.\(close, closeToTrigger\)/);
  const toTrigger = tools.slice(
    tools.indexOf("const closeToTrigger"),
    tools.indexOf("};", tools.indexOf("const closeToTrigger")),
  );
  assert.match(toTrigger, /triggerRef\.current\?\.focus\(\)/);
  // A closed group's row keeps its items.
  const group = menu.slice(menu.indexOf("groupShow ? ("), menu.indexOf(") : ("));
  assert.ok(!group.includes("EventRowMapItem"));
});

test("the pETH view provides it on map rows only, and the old button is gone", () => {
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  const start = view.indexOf("renderCard={(event, meta) => {");
  const slice = view.slice(start, view.indexOf("<ProvInspectorLayer", start));
  assert.ok(start > 0 && slice.length > 0, "renderCard found");
  const code = slice
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
  const bare = code.indexOf("return card;");
  const provider = code.indexOf("<EventRowMapContext.Provider");
  assert.ok(bare > 0 && provider > bare, "provided only past the bare-card return");
  assert.ok(!code.includes("Show on the map"), "no Show on the map text in the row");
  assert.ok(!code.includes("<button"), "no button under the card");
  assert.equal(view.split("<EventRowMapContext.Provider").length, 2, "one provider");
  for (const hook of ["data-map-row={event.id}", 'data-map-lit={lit ? "" : undefined}', 'data-anatomy="L12·polaris"'])
    assert.ok(code.includes(hook), hook);
});

test("the Polaris map row: a link after Show on the map to that transaction's map page (ui-jobs 940)", () => {
  const items = (html) => [...html.matchAll(/data-menu-item="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(!items(R.mapped).includes("show-on-polaris-map"), "absent with no provider");
  const linked = items(R.linked);
  assert.equal(linked[linked.indexOf("show-on-map") + 1], "show-on-polaris-map", "right after Show on the map");
  assert.match(
    R.linked,
    /href="\/sepolia\/polaris\/map\/0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2\?tx=0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060"/,
  );
  assert.match(text(R.linked), /Show on the Polaris mapOpen the Polaris map drawn for this transaction/);
});

test("the pETH view links each row the map page draws to its transaction's map", () => {
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.equal(view.split("<EventRowLinkContext.Provider").length, 2, "one provider");
  // Only on the timeline: the event page's row draws neither map row.
  assert.match(view, /const card =\s+!onEventPage && mapTxs\.has\(r\.tx_hash\.toLowerCase\(\)\) \?/);
  const at = view.indexOf("!onEventPage && mapTxs.has");
  assert.ok(at > 0 && at < view.indexOf("if (onEventPage || !fill || fill.edgesUnknown) return card;"));
  // The map page's transactions, none on a gap answer (railMapTxs, tested in
  // polaris-rail-map.test.mjs).
  assert.match(view, /const mapTxs = useMemo\(\(\) => railMapTxs\(data\), \[data\]\)/);
  assert.match(view, /polarisMapTxHref\(address, r\.tx_hash\)/);
});
