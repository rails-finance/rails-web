// The timeline's filters against the cases shared with rails-server
// (rails-ops reference/lifetime-flows-scrubber.md, "One classifier, two repos",
// has the pattern). scripts/verify/fixtures/timeline-filter-cases.json is
// byte-identical to rails-server api/src/services/fixtures/timeline-filter-cases.json:
// made-up Compound V2 rows, filters, and the events that pass each, written by
// hand. The page filters the rows it holds by symbol; the server filters the
// whole life by market key. Both must keep the same events. Each repo's test
// holds the file to one hash, so a change to one copy fails until the other has
// it too. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { buildCompoundV2Timeline } = await import("../../lib/sources/api/compound-v2-timeline.ts");
const { COMPOUND_V2_KEYS_BY_SYMBOL } = await import("../../lib/compound-v2/asset-catalog.ts");
const { getEventActionKey, getEventAssetKeys } = await import("../../lib/shared/event-filter-helpers.ts");
const { eventPassesAxes } = await import("../../hooks/useTimelineEvents.ts");

const SHA256 = "2a6c6e05deb3b44db053875cd5faa2a4f900ecc2516dcf0af52e811830a9f9e4";
const file = readFileSync(new URL("../verify/fixtures/timeline-filter-cases.json", import.meta.url));
const { wallet, marketsOf, events: rows, cases, counts } = JSON.parse(file.toString("utf8"));
const { events } = buildCompoundV2Timeline(rows, wallet);
const inSpan = (e, span) => !span || (e.timestamp >= span.from && e.timestamp <= span.to);

test("the cases are the ones rails-server holds", () => {
  assert.equal(
    createHash("sha256").update(file).digest("hex"),
    SHA256,
    "copy the changed file to rails-server and state its hash in both tests",
  );
});

test("each symbol names the markets the server is sent", () => {
  for (const [symbol, keys] of Object.entries(marketsOf)) {
    assert.deepEqual([...COMPOUND_V2_KEYS_BY_SYMBOL[symbol]].sort(), [...keys].sort(), symbol);
  }
  for (const { name, filter } of cases) {
    assert.deepEqual(
      filter.hideMarkets,
      filter.hideSymbols.flatMap((s) => marketsOf[s]),
      name,
    );
  }
});

test("the page keeps the events each filter should", () => {
  for (const { name, filter, ids } of cases) {
    const view = {
      hiddenActions: new Set(filter.hideActions),
      hiddenAssets: new Set(filter.hideSymbols),
      hiddenCounterparties: new Set(),
      hiddenVersions: new Set(),
    };
    const kept = events.filter((e) => eventPassesAxes(e, view) && inSpan(e, filter.span)).map((e) => e.id);
    assert.deepEqual(kept.sort(), ids, name);
  }
});

test("the page's events give each menu the counts the server sends", () => {
  for (const { span, byAction, bySymbol } of counts) {
    const within = events.filter((e) => inSpan(e, span));
    const tally = (keysOf) => {
      const n = {};
      for (const e of within) for (const k of keysOf(e)) n[k] = (n[k] ?? 0) + 1;
      return n;
    };
    assert.deepEqual(
      tally((e) => [getEventActionKey(e)]),
      byAction,
    );
    assert.deepEqual(tally(getEventAssetKeys), bySymbol);
  }
});
