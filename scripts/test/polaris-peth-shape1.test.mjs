// An answer without `shape: 2` draws as before ui-jobs 881. The api ignores
// `?shape=2` until its 881 deploy and serves the older rows with no `shape`;
// the web then draws them as preview did before the change: every row of
// three such answers renders the markup and JSON captured from origin/preview
// 577e83d72 (fixtures/polaris-peth/shape1-before.json, sha256 per key) as a
// timeline row, on its event page, as the timeline's event and its bullets.
// The render runs in tsx (polaris-peth-shape1.render.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { withoutCopy } from "./copy-prose-out.mjs";
import { pethLineLabel, pethKindLabel } from "../../lib/polaris/peth-ledger.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const rendered = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-peth-shape1.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);
const { sha256: before } = JSON.parse(
  readFileSync(path.join(REPO, "scripts/fixtures/polaris-peth/shape1-before.json"), "utf8"),
);
const sha = (s) => createHash("sha256").update(s).digest("hex");
/** A head's amount and icon wrap under their label together (ui-jobs 1309): the span that holds them, taken out. */
const amountUnheld = (s) => {
  const row =
    /<span class="inline-flex flex-wrap (items-center [^"]*)">((?:<span class="[^"]*">[^<]*<\/span>)?)<span class="inline-flex items-center gap-[^"]*">/;
  for (let m = row.exec(s); m; m = row.exec(s)) {
    const from = m.index + m[0].length;
    const tag = /<(\/?)span\b[^>]*>/g;
    tag.lastIndex = from;
    let depth = 1;
    let t;
    while (depth > 0 && (t = tag.exec(s))) depth += t[1] ? -1 : 1;
    s = `${s.slice(0, m.index)}<span class="inline-flex ${m[1]}">${m[2]}${s.slice(from, t.index)}${s.slice(tag.lastIndex)}`;
  }
  return s;
};
// The captures predate ui-jobs 876 and 879, which renamed Polaris's pools and
// loans to the docs' "Earn Pool" and "Floor Loan". A row is compared with the
// old names put back, so the rename is the only difference allowed.
const beforeNames = (s) =>
  // A figure's word stays out of its receipt's head (ui-jobs 1242).
  amountUnheld(
    withoutCopy(s).replaceAll('<span class="text-rb-500" data-prov-hidden="">', '<span class="text-rb-500">'),
  )
    .replaceAll("Floor Loan collateral", "Reserve-loan collateral")
    .replaceAll("Earn Pool gain", "Stability Pool gain")
    // 941: the routers wear capitals; 955 renamed the zap router the Swap router
    // and a zap a Swap router trade.
    .replace(/\b(Bought|Sold) through the Swap router\b/g, "$1 through the zap")
    .replace(/\bThis Swap router trade (to|from|moved)\b/g, "This zap $1")
    .replace(/\b([Tt]he) (Swap|Fee) router/g, (_, t, r) => `${t} ${r === "Swap" ? "zap" : r.toLowerCase()} router`)
    .replaceAll("Swap router", "Zap router")
    .replaceAll('"label":"Floor Loan #', '"label":"Reserve loan #')
    .replaceAll("Floor Loan #", "reserve loan #")
    // A sheet's panels stand side by side by the sheet's width (event-sheet.tsx),
    // where they did by the screen's.
    .replaceAll('class="@container flex flex-col gap-2.5"', 'class="flex flex-col gap-2.5"')
    .replaceAll("gap-2.5 @md:grid-cols-2", "gap-2.5 sm:grid-cols-2")
    // A lone panel takes the sheet's width (ui-jobs 1322).
    .replaceAll('class="grid grid-cols-1 gap-2.5"', 'class="grid grid-cols-1 gap-2.5 sm:grid-cols-2"')
    // The one-column sheet's classes name the sheet as well as the screen
    // (`sheet-one`, app/globals.css); on an event's page they read as these did.
    .replaceAll("sheet-one:", "max-sm:")
    .replaceAll("sheet-two:", "sm:")
    // The text roles (ui-jobs 1193): the facts' labels in the body colour and
    // the sections' headings in the heading colour, where both were grey.
    .replaceAll("font-normal text-ink-body", "font-normal text-rb-500")
    .replaceAll("font-semibold text-ink-heading", "font-semibold text-rb-500")
    // The explanation's words in the body ink (ui-jobs 1193).
    .replaceAll('class="pb-3 text-sm text-ink-body ', 'class="pb-3 text-sm ')
    .replaceAll("mb-2 flex items-baseline gap-2 text-ink-body", "mb-2 flex items-baseline gap-2 text-rb-500")
    // The sheet's tokens/USD switch carries its anatomy code.
    .replaceAll(' data-anatomy="T2.4"', "")
    // A link that leaves Rails draws its arrow as an icon (out-arrow.tsx).
    .replace(/(?:<!-- -->)? <svg\b[^>]*data-out-arrow=""[^>]*>.*?<\/svg>/g, " ↗")
    // An amount named ETH draws ETH's mark, where it drew WETH's (28 Dec 2026).
    .replaceAll("/icons/tokens/eth.png", "/icons/tokens/weth.png")
    // A mark whose file fails keeps its square (ui-jobs 1306).
    .replaceAll("block aspect-square min-h-0 shrink sm:shrink-0 rounded-full", "block shrink sm:shrink-0 rounded-full")
    // An asset's popover button names what it opens (28 Dec 2026).
    .replaceAll(' aria-haspopup="dialog"', "")
    // A control's hover took the page buttons' fill (ui-jobs 1227).
    .replaceAll(
      "hover:bg-[var(--page-button)] hover:text-foreground",
      "hover:bg-[var(--surface-row-hover)] dark:hover:bg-rb-800 hover:text-foreground",
    )
    // A row's long word wraps before its date from 640px (ui-jobs 1115).
    .replace(
      '"flex min-h-6 min-w-0 items-center gap-1.5 pl-5 mt-4 max-sm:hidden lg:h-6 lg:shrink-0" data-t1-head',
      '"flex h-6 shrink-0 items-center gap-1.5 pl-5 mt-4 max-sm:hidden" data-t1-head',
    )
    // A cluster of icons names its assets for a position's copy (ui-jobs 1244).
    .replace(/ data-asset-cluster="[^"]*"/g, "")
    // The 30 Nov 2026 icon round: fpETH and vpETH from 20px wear a letter
    // stamp, and an LP share's placeholder draws "LP" where it drew "P".
    // No captured answer draws svpETH from 20px, whose disc the stamp also replaced.
    .replace(/<span class="absolute [^>]*data-kind-stamp="[fv]"[^>]*>[fv]<\/span>/g, "")
    .replace(
      /style="width:(\d+)px;height:\1px;font-size:[\d.]+px" role="img" aria-label="([^"]* LP)">LP</g,
      (_, w, label) =>
        `style="width:${w}px;height:${w}px;font-size:${Math.max(8, w * 0.55)}px" role="img" aria-label="${label}">P<`,
    );

test("the shape-less answers' rows are the ones captured before 881", () => {
  assert.deepEqual(Object.keys(rendered).sort(), Object.keys(before).sort());
  assert.equal(Object.keys(before).length, 684, "171 rows, four views each");
});

for (const view of ["row", "page", "event", "bullets"]) {
  test(`a shape-less answer draws each row as before 881: ${view}`, () => {
    const changed = Object.keys(before).filter(
      (k) => k.endsWith(`:${view}`) && sha(beforeNames(rendered[k])) !== before[k],
    );
    assert.deepEqual(changed, []);
  });
}

test('the spoken legs of a shape-less row keep "into the position"', () => {
  const k = Object.keys(rendered).find((x) => x.startsWith("map-c513.json:0x37b5fcbb") && x.endsWith(":row"));
  assert.match(rendered[k], /pETH to the wallet/);
  assert.doesNotMatch(rendered[k], /from the wallet/);
  const sale = Object.keys(rendered).find((x) => x.endsWith(":row") && /WETH into the position/.test(rendered[x]));
  assert.ok(sale, "a shape-less Swap router trade from WETH keeps its right flank's words");
});

// The T2 cells draw only on an opened card, so the markup above holds none:
// on every line of the shape-less answers, the label is the one the card
// built before 881.
test("a shape-less row's T2 line labels are as before 881", () => {
  for (const f of ["map-c513.json", "map-38d7.json", "light-b6a329ca.json"]) {
    const d = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/polaris-peth", f), "utf8"));
    for (const r of d.rows)
      for (const l of r.lines)
        assert.equal(
          pethLineLabel(l, "WETH"),
          `${pethKindLabel(l.rule)} (${l.direction === "in" ? "in" : "out"})`,
          `${f} ${r.tx_hash}`,
        );
  }
});
