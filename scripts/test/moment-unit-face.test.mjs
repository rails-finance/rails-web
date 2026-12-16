// A quiet-day moment's $1-face side on a token-unit model (rails-ops ui-jobs 1055): PWN's accruing debt, Alchemix's
// debt and Maple's collateral, each built through its family's flows builder from the offline verifier fixtures
// (scripts/verify/fixtures/{pwn,alchemix,maple}-flows.json). The side has a unit, and the figure the card prints
// (lib/shared/flow-moment.ts momentFaceUnits, then wholeUsd) is the chart's held figure scaled once, under a receipt
// (momentHeldProv) that states the model's words for the figure and no oracle price. The Lifetime panel's held
// receipts open each sentence in a capital (ui-jobs 1056). The card's
// cells are asserted on a fixture in scripts/test/receipt-families.test.mjs. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The builders import .tsx modules node's type stripping cannot load, so esbuild bundles them first, as
// makerdao-vault-gaps.test.mjs does.
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/moment-unit-face-"));
let M;
try {
  const out = join(dir, "moment-unit-face.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { buildFlowModel, stateAt, unitOf } from "@/lib/shared/flows-timeline";',
        'export { flowMoment, momentFaceUnits, momentHeldProv } from "@/lib/shared/flow-moment";',
        'export { wholeUsd } from "@/lib/shared/flows-sum";',
        'export { flowSegmentProv } from "@/lib/shared/flows-timeline-provenance";',
        'export { pwnFlowEvents, pwnFlowReplay, pwnFlowTimeline, pwnFocusEvents } from "@/lib/pwn/flows";',
        'export { viewFromSummary } from "@/lib/pwn/economics";',
        'export { pwnFlowLoan } from "@/hooks/usePwnFlows";',
        'export { alchemixFlowEvents, alchemixFlowReplay, alchemixFlowTimeline, alchemixFocusEvents } from "@/lib/alchemix/flows";',
        'export { maplePoolReplays, mapleFlowTimeline, mapleFocusEvents } from "@/lib/maple/flows";',
        'export { buildMapleTimeline } from "@/lib/sources/api/maple-timeline";',
        'export { maplePoolOf } from "@/lib/maple/asset-catalog";',
      ].join("\n"),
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
  M = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true });
}
const { buildFlowModel, stateAt, unitOf, flowMoment, momentFaceUnits, momentHeldProv, wholeUsd } = M;

const fixtures = (name) =>
  JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}-flows.json`, import.meta.url), "utf8"));
const DAY_S = 86_400;

/** Each quiet day's moment on the model's face side: the printed face against the chart's held figure. */
function faceMoments(model, focus) {
  const side = model.words.moment?.face?.[0];
  if (!side) return { side: null, seen: [] };
  const unit = unitOf(model, side);
  const startDay = model.start / 86_400_000;
  const seen = [];
  for (let stop = 1; stop < model.liveStop; stop++) {
    if (model.eventDays.includes(stop)) continue;
    const mo = flowMoment(model, focus, (startDay + stop + 1) * DAY_S - 1);
    const assets = mo?.sides[side].assets ?? [];
    if (!mo?.sides[side].face || assets.length === 0) continue;
    const tokens = assets.reduce((t, a) => t + a.tokens, 0);
    seen.push({
      stop,
      prov: momentHeldProv(model, mo, side, "the close of the day"),
      printed: wholeUsd(
        assets.reduce((t, a) => t + momentFaceUnits(a, unit), 0),
        unit,
      ),
      chart: wholeUsd(stateAt(model, stop)[side].now, unit),
      twice: wholeUsd(tokens, unit),
    });
  }
  return { side, unit, seen };
}

/** Asserts each quiet day's printed face is the chart's figure, and counts the days and those a second scaling
 *  misprints. */
function assertScaledOnce(tally, label, model, focus, side) {
  const r = faceMoments(model, focus);
  assert.equal(r.side, side, `${label}: the $1-face side`);
  assert.ok(r.unit, `${label}: the face side has a unit`);
  // The face total's receipt states the model's words for the figure, and no oracle price.
  const words = model.words.heldBasis?.[side] ?? model.words.basis?.[side];
  assert.ok(words, `${label}: the model's words for the face side`);
  for (const s of r.seen) {
    assert.equal(s.printed, s.chart, `${label} stop ${s.stop}`);
    assert.ok(s.prov.summary.endsWith(words.slice(1)), `${label} stop ${s.stop}: ${s.prov.summary}`);
    assert.doesNotMatch(s.prov.summary, /\. [a-z]/, `${label} stop ${s.stop}: each sentence opens in a capital`);
    assert.doesNotMatch(
      `${s.prov.summary} ${s.prov.formula ?? ""}`,
      /price ×|× price|oracle/,
      `${label} stop ${s.stop}`,
    );
  }
  tally.days += r.seen.length;
  tally.misprinted += r.seen.filter((s) => s.twice !== s.chart).length;
}
/** The Lifetime panel's held receipts at every stop, each side, as lifetime-flows-tip.tsx and lifetime-flows-busy.tsx
 *  build them from the stop's held segment: every sentence opens in a capital (ui-jobs 1056). Counts the receipts that
 *  state the model's heldBasis. */
function assertPanelSentences(tally, label, model) {
  for (let stop = 0; stop <= model.liveStop; stop++) {
    const st = stateAt(model, stop);
    for (const side of ["collateral", "debt"]) {
      const seg = st[side].bar.find((x) => x.fill === "held");
      if (!seg) continue;
      const unit = unitOf(model, side);
      const prov = M.flowSegmentProv(seg, side, "the end of the day", stop === model.liveStop, model.daily, unit, (u) =>
        wholeUsd(u, unit),
      );
      assert.doesNotMatch(prov.summary, /\. [a-z]/, `${label} ${side} stop ${stop}: ${prov.summary}`);
      if (seg.basis) tally.panelBasis++;
    }
  }
}
function assertTally(family, tally) {
  assert.ok(tally.days > 0, `${family}: a quiet day on a $1-face side`);
  assert.ok(tally.misprinted > 0, `${family}: a day a second scaling misprints`);
  assert.ok(tally.panelBasis > 0, `${family}: a panel held receipt in the model's words`);
}

test("PWN's accruing debt: the moment's face prints the chart's held figure scaled once, under its words for the figure; the panel's held receipts read as sentences", () => {
  const { fixtures: all } = fixtures("pwn");
  const NOW = 1_790_920_800;
  const tally = { days: 0, misprinted: 0, panelBasis: 0 };
  for (const f of all) {
    // The page's loan view, as scripts/verify/verify-pwn-flows.ts builds it.
    const ctx = (e) => e.context.data;
    const v = M.viewFromSummary(f.summary);
    const ext = f.events.filter((e) => ctx(e).eventType === "extended");
    const last = ext.at(-1) ? ctx(ext.at(-1)).extendedDefaultTimestamp : undefined;
    const view = {
      ...v,
      extendedDueAt: last != null ? Number(last) : (v.extendedDueAt ?? null),
      repaidAt: f.events.find((e) => ctx(e).eventType === "paid_back")?.timestamp ?? null,
    };
    const rp = M.pwnFlowReplay(M.pwnFlowLoan(view), M.pwnFlowEvents(f.events, f.loanId), { now: NOW });
    const model = buildFlowModel(M.pwnFlowTimeline(rp, { now: NOW }));
    // A fixed-interest loan's debt is no $1-face side (lib/pwn/flows.ts, `accrues`).
    if (!model.words.moment?.face) continue;
    assertPanelSentences(tally, `pwn ${f.name}`, model);
    assertScaledOnce(tally, `pwn ${f.name}`, model, M.pwnFocusEvents(rp), "debt");
  }
  assertTally("PWN", tally);
});

test("Alchemix's debt: the moment's face prints the chart's held figure scaled once, under its words for the figure; the panel's held receipts read as sentences", () => {
  const { fixtures: all } = fixtures("alchemix");
  const WAD = 1e18;
  const tally = { days: 0, misprinted: 0, panelBasis: 0 };
  for (const f of all) {
    const rp = M.alchemixFlowReplay(M.alchemixFlowEvents(f.events, f.underlyingDecimals));
    const o = {
      underlyingSymbol: f.underlyingSymbol,
      mytSymbol: f.mytSymbol,
      syntheticSymbol: f.syntheticSymbol,
      chainId: f.chainId,
      lineKey: f.lineKey,
      now: Date.parse(f.readAt) / 1000,
      live:
        f.status === "open"
          ? {
              shares: Number(f.live.sharesRaw) / WAD,
              debt: Number(f.live.debtRaw ?? "0") / WAD,
              sharePrice: Number(f.live.sharePriceRaw) / 10 ** f.underlyingDecimals,
              block: f.live.block,
            }
          : null,
    };
    const model = buildFlowModel(M.alchemixFlowTimeline(rp, o));
    assertPanelSentences(tally, `alchemix ${f.name}`, model);
    assertScaledOnce(tally, `alchemix ${f.name}`, model, M.alchemixFocusEvents(rp, o), "debt");
  }
  assertTally("Alchemix", tally);
});

test("Maple's collateral: the moment's face prints the chart's held figure scaled once, under its words for the figure; the panel's held receipts read as sentences", () => {
  const { now: NOW, fixtures: all } = fixtures("maple");
  const tally = { days: 0, misprinted: 0, panelBasis: 0 };
  for (const f of all)
    for (const rp of M.maplePoolReplays(M.buildMapleTimeline(f.rows, f.wallet).events)) {
      const cat = M.maplePoolOf(rp.pool);
      const live = f.live[rp.pool];
      const t = M.mapleFlowTimeline(rp, {
        assetSymbol: cat.assetSymbol,
        poolSymbol: cat.symbol,
        now: NOW,
        live: live?.claim != null ? { claim: live.claim, rate: live.rate } : { claim: null, rate: live?.rate ?? null },
      });
      if (!t) continue;
      const model = buildFlowModel(t);
      assertPanelSentences(tally, `maple ${f.name}`, model);
      assertScaledOnce(tally, `maple ${f.name}`, model, M.mapleFocusEvents(rp, cat.assetSymbol), "collateral");
    }
  assertTally("Maple", tally);
});
