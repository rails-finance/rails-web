// A link drawn once a row, card or mark does not prefetch: each one that does
// is a request against the firewall's 300 a minute (components/shared/list-link.tsx).
// Read from the source: a next/link <Link> inside a `.map(…)`, or in a shared
// piece every row draws, sets prefetch={false} or is a ListLink.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(import.meta.dirname, "../..");

/** The shared pieces a list draws once a row, by the function that draws the link. */
const ROW_PIECES = {
  "components/shared/chain-truth-listing.tsx": ["ListingRowLink"],
  "components/shared/data-table/data-table.tsx": ["DataTableRowLink", "RowCover", "DataTableRowPicture"],
  "components/shared/event-number-pill.tsx": ["NumberPill"],
  "components/shared/positions-table.tsx": null,
  "components/protocol/morpho/morpho-wallet-page.tsx": null,
  "components/protocol/pendle/pendle-wallet-view.tsx": null,
  "components/protocol/cow/cow-aave-swap-card.tsx": null,
  "components/protocol/aave-v4/aave-v4-hubs-page.tsx": ["Matrix", "CreditLines"],
};

/** Files whose looped links are few by nature: a header's sections, a page's
 *  chains, one position's other pages; or a page outside the firewall's rule
 *  (/start). A list of positions, markets or assets never goes here. */
const SHORT = new Set([
  "app/(site)/about/page.tsx",
  "app/(app)/start/[[...path]]/page.tsx",
  "components/assets/asset-page-head.tsx",
  "components/coverage/coverage-page.tsx",
  "components/protocol/alchemix/alchemist-position-view.tsx",
  "components/protocol/alchemix/alchemix-type-tabs.tsx",
  "components/protocol/alchemix/v2-position-card.tsx",
  "components/protocol/liquity-fork/liquity-fork-branches-view.tsx",
  "components/protocol/liquity/liquity-trove-one-map.tsx",
  "components/protocol/uniswap/uniswap-pair-page.tsx",
  "components/shared/chain-toggle.tsx",
  "components/shared/holder-kinds.tsx",
  "components/shared/product/product-head.tsx",
  "components/shared/protocol-front-door.tsx",
  "components/shared/rail-header.tsx",
  "components/shared/rail-map/map-shapes-view.tsx",
  "components/shared/team-section.tsx",
  "components/start/explorer-picker.tsx",
  "components/status/status-board.tsx",
  "lib/aave-v4/product.tsx",
  "lib/aave-v4/reserve.tsx",
]);

/** The next/link tags in `src` that prefetch where a list draws them: line numbers.
 *  `pieces`: the functions a row draws, or null for the whole file. */
function prefetching(file, src, pieces = []) {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const imported = sf.statements.find((s) => ts.isImportDeclaration(s) && s.moduleSpecifier.text === "next/link");
  const name = imported?.importClause?.name?.text;
  if (!name) return [];
  const out = [];
  const walk = (n, listed) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression))
      listed ||= ["map", "flatMap"].includes(n.expression.name.text);
    if (ts.isFunctionDeclaration(n)) listed ||= pieces?.includes(n.name?.text) ?? false;
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText() === name && listed) {
      const set = n.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === "prefetch");
      if (set?.initializer?.getText() !== "{false}") out.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    }
    ts.forEachChild(n, (c) => walk(c, listed));
  };
  walk(sf, pieces === null);
  return out;
}

/** Whether the function `name` in `file` draws a ListLink. */
function drawsListLink(file, name) {
  const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = sf.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === name);
  return /<ListLink\b/.test(fn?.getText() ?? "");
}

const files = ["app", "components", "lib"].flatMap((d) =>
  readdirSync(path.join(ROOT, d), { recursive: true })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => `${d}/${f}`),
);
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");

test("the reader finds a looped link that prefetches, and passes one that does not", () => {
  const page = (attrs) =>
    `import Link from "next/link";\nexport const A = () => rows.map((r) => <Link href={r.href}${attrs}>x</Link>);`;
  assert.deepEqual(prefetching("a.tsx", page("")), [2]);
  assert.deepEqual(prefetching("a.tsx", page(" prefetch={null}")), [2]);
  assert.deepEqual(prefetching("a.tsx", page(" prefetch={false}")), []);
  const row = `import Link from "next/link";\nfunction Row() {\n  return <Link href="/a">x</Link>;\n}`;
  assert.deepEqual(prefetching("a.tsx", row), []);
  assert.deepEqual(prefetching("a.tsx", row, ["Row"]), [3]);
  assert.deepEqual(prefetching("a.tsx", row, null), [3]);
});

test("ListLink turns prefetch off after the caller's props", () => {
  assert.match(read("components/shared/list-link.tsx"), /<Link \{\.\.\.props\} prefetch=\{false\} \/>/);
});

test("no list's link prefetches", () => {
  const found = files
    .filter((f) => !SHORT.has(f))
    .flatMap((f) => prefetching(f, read(f), ROW_PIECES[f]).map((line) => `${f}:${line}`));
  assert.deepEqual(found, [], "use ListLink (components/shared/list-link.tsx)");
});

test("every shared row piece draws a ListLink where this test reads it, and each short list still prefetches", () => {
  for (const [f, names] of Object.entries(ROW_PIECES))
    for (const n of names ?? []) assert.ok(drawsListLink(f, n), `${f}: ${n} draws no ListLink`);
  for (const f of SHORT) assert.ok(prefetching(f, read(f)).length > 0, `${f} has no looped link that prefetches`);
});

/** What stands on every page, by the functions whose links may prefetch: the
 *  reader's own saved wallets, listings and positions, in a menu they open. */
const EVERY_PAGE = {
  "components/AppFooter.tsx": [],
  "components/site/SiteFooter.tsx": [],
  "components/nav/wallet-panel.tsx": [],
  "components/nav/explorer-chooser.tsx": [],
  "components/nav/profile-menu.tsx": ["WalletRow", "LinkRow"],
};

test("the footers' and the menus' links do not prefetch", () => {
  for (const [f, own] of Object.entries(EVERY_PAGE)) {
    const src = read(f);
    const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const ownLines = sf.statements
      .filter((s) => ts.isFunctionDeclaration(s) && own.includes(s.name?.text))
      .map((s) => [s.getStart(), s.end].map((at) => sf.getLineAndCharacterOfPosition(at).line + 1));
    assert.equal(ownLines.length, own.length, f);
    const found = prefetching(f, src, null).filter((l) => !ownLines.some(([a, b]) => l >= a && l <= b));
    assert.deepEqual(found, [], `${f}: use ListLink (components/shared/list-link.tsx)`);
    assert.match(src, /<ListLink\b/, f);
  }
});
