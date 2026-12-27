// A pETH account row draws every leg that crossed the wallet's line, and no
// leftovers (ui-jobs 881), on the server's shape 2 rows
// (scripts/fixtures/polaris-peth/legs-881.json): a Swap router trade's ETH leg draws on its
// flank and in T2 as "WETH paid" or "WETH received", with no place link, its change
// draws no spine node and no T2 line and is the Explanation's bullet, the
// place line's direction is unchanged, an svpETH line draws with its ring,
// and the balance sheet still adds up. The card is .tsx and imports through
// `@/`, so its builders run in tsx (polaris-peth-legs.render.mjs). Every read
// of the route sends the shape flag. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  pethIsPrimaryLine,
  pethLineLabel,
  pethPlaceDirection,
  pethPlaceWords,
  pethRowBullets,
  pethRowLines,
  pethTimelineEvent,
  pethWalletLines,
  PETH_DROPPED_ZAP_NOTE,
  PETH_ABOVE_WATERMARK_NOTE,
  pethRowShapes,
} from "../../lib/polaris/peth-ledger.ts";
import { PETH_SHAPE_FLAG, polarisPethQuery, readPolarisPeth } from "../../lib/sources/api/polaris-peth.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { rows } = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/polaris-peth/legs-881.json"), "utf8"));
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-peth-legs.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const WETH = "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89";
const NAMES = {
  peth: { symbol: "pETH", address: "0x07ea2ff889e6228cded329a09f66e370f12c705e" },
  fpeth: { symbol: "fpETH", address: "0x94220c1c340336527c719bcf06067ca7769ac185" },
  vpeth: { symbol: "vpETH", address: "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e" },
  svpeth: { symbol: "svpETH", address: "0x7b118bd63bbe9023a2a509cecd48bc283d150539" },
  weth: { symbol: "WETH", address: WETH },
};
const PLACE_NAMES = { stable: { usdp: "USDp", goldp: "GOLDp" }, venues: {} };
const flank = (r, side) => R[r].tokens.filter((t) => t.direction === side).map((t) => `${t.display} ${t.symbol}`);
const spoken = (html) => /<span id="row-legs" hidden="">(.*?)<\/span>/.exec(html)?.[1];

// ── A Swap router buy ──────────────────────────────────────────────────────

test("a Swap router buy draws the WETH paid on the right and the pETH received on the left", () => {
  assert.deepEqual(flank("zapBuy", "left"), ["30.023 pETH"]);
  assert.deepEqual(flank("zapBuy", "right"), ["50 WETH"]);
  assert.equal(R.zapBuy.tokens.find((t) => t.symbol === "WETH").address, WETH);
  assert.equal(spoken(R.zapBuy.spine), ": 30.02 pETH to the wallet, 50 WETH from the wallet");
  // The WETH Swap router trade into vpETH draws its WETH too, though no ETH figure counts it.
  assert.deepEqual(flank("zapVpeth", "right"), ["10 WETH"]);
});

test("the ETH leg's T2 line reads WETH paid; the pETH line keeps its rule's label", () => {
  assert.deepEqual(R.zapBuy.cells, [
    { label: "Bought through the Swap router (in)", text: "30.023 pETH", icon: "pETH" },
    { label: "WETH paid", text: "50 WETH", icon: "WETH" },
  ]);
  const leg = rows.zapBuy.lines.find((l) => l.effect === "eth_leg");
  assert.equal(pethLineLabel({ ...leg, direction: "in" }, "WETH"), "WETH received", "a Swap router sale's leg");
  assert.equal(pethLineLabel({ ...leg, token: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" }, "ETH"), "ETH paid");
});

test("the ETH leg files under WETH in the Asset filter", () => {
  const flows = pethTimelineEvent(rows.zapBuy, NAMES, {}).flows;
  assert.deepEqual(
    flows.map((f) => [f.tokenSymbol, f.direction]),
    [
      ["pETH", "in"],
      ["WETH", "out"],
    ],
  );
});

test("direction words are unchanged on a Swap router buy: the place line still reads Came from the Swap router", () => {
  assert.equal(pethPlaceDirection(rows.zapBuy), "from");
  assert.equal(pethPlaceWords(rows.zapBuy, rows.zapBuy.place, PLACE_NAMES), "Came from the Swap router");
  assert.equal(pethPlaceDirection(rows.change), "from", "the fpETH→pETH zap, its change left out");
});

test("the ETH leg is never a primary line and takes no place link", () => {
  for (const r of [rows.zapBuy, rows.zapVpeth]) {
    const leg = r.lines.find((l) => l.effect === "eth_leg");
    assert.equal(pethIsPrimaryLine(r, leg), false);
  }
  // With a place that has a Rails page, the pETH received opens it and the
  // WETH paid stays plain.
  const t = R.zapBuyRailsPlace.tokens;
  assert.ok(t.find((x) => x.symbol === "pETH").amountLink, "the pETH line links its place");
  assert.equal(t.find((x) => x.symbol === "WETH").amountLink, undefined);
  assert.equal((R.zapBuyRailsPlace.spine.match(/<a\b/g) ?? []).length, 1, "one link on the spine");
});

test("a Swap router buy row's balance sheet still adds up, the ETH leg out of it", () => {
  assert.deepEqual(pethWalletLines(rows.zapBuy, WETH), [], "the leg has no log, so no side draws it");
  for (const r of ["zapBuy", "zapVpeth", "change"]) {
    for (const s of R[r].sheet) {
      const sum = s.rows.reduce((a, x) => a + Number(x.value), Number(s.before));
      assert.ok(Math.abs(sum - Number(s.after)) < 1e-12, `${r} ${s.id}: before + rows = after`);
    }
  }
  assert.deepEqual(
    R.zapBuy.sheet.map((s) => s.id),
    ["peth"],
  );
});

test("the card speaks the flanks' words only on an answer with shape 2", () => {
  const legs = (html) => /-legs" hidden="">(.*?)<\/span>/.exec(html)?.[1];
  assert.equal(legs(R.cardShape2), ": 30.02 pETH to the wallet, 50 WETH from the wallet");
  assert.equal(legs(R.cardNoShape), ": 30.02 pETH to the wallet, 50 WETH into the position");
});

// ── The Swap router trade's change ─────────────────────────────────────────

test("change draws no spine node and no T2 line", () => {
  assert.deepEqual(flank("change", "left"), ["1.7637 pETH"]);
  assert.deepEqual(flank("change", "right"), ["2.1076 fpETH"], "the fpETH sold, gross");
  assert.ok(!R.change.tokens.some((t) => t.symbol === "vpETH"));
  assert.deepEqual(
    R.change.cells.map((c) => c.label),
    ["Sold through the Swap router (out)", "Bought through the Swap router (in)"],
  );
  assert.equal(
    pethRowLines(rows.change).some((l) => l.effect === "change"),
    false,
  );
  assert.ok(!pethTimelineEvent(rows.change, NAMES, {}).flows.some((f) => f.tokenSymbol === "vpETH"));
});

test("change stays in the balance sheet", () => {
  const fp = R.change.sheet.find((s) => s.id === "fpeth");
  assert.deepEqual(
    fp.rows.map((r) => r.value),
    ["-2.107623962359256268", "0.017815558569765583"],
  );
  assert.deepEqual(
    fp.rows.map((r) => r.label),
    ["Sold through the Swap router", "Returned by the Swap router"],
    "the change reads as the Explanation's bullet names it",
  );
  assert.deepEqual(
    R.change.sheet.find((s) => s.id === "vpeth").rows.map((r) => r.label),
    ["Returned by the Swap router"],
  );
  assert.equal(R.change.sheet.find((s) => s.id === "vpeth").after, "0.01782485165593358");
});

test("the Explanation names the change once, in one sentence", () => {
  const b = pethRowBullets(rows.change, NAMES);
  assert.ok(b.includes("The Swap router returned 0.01782 fpETH and 0.01782 vpETH."), b.join(" | "));
  assert.ok(!b.some((x) => /vpETH reached/.test(x)), "the vpETH only the change moved takes no second bullet");
  assert.deepEqual(b, [
    "1.7637 pETH reached this address.",
    "2.1076 fpETH left this address.",
    "The Swap router returned 0.01782 fpETH and 0.01782 vpETH.",
  ]);
});

test("a Swap router buy's bullets are unchanged by its ETH leg", () => {
  assert.deepEqual(pethRowBullets(rows.zapBuy, NAMES), [
    "30.023 pETH reached this address.",
    "This address paid 50 ETH, counted in ETH in.",
    "The curve took 0.3033 pETH as its fee.",
  ]);
});

// ── svpETH shares on a stake ───────────────────────────────────────────────

test("an svpETH line on a stake draws beside the vpETH out, with its ring", () => {
  assert.deepEqual(flank("stake", "left"), ["9 svpETH"]);
  assert.deepEqual(flank("stake", "right"), ["20 vpETH"]);
  assert.match(R.stake.spine, /data-kind-ring="svpeth"/);
  assert.equal(R.stake.tokens.find((t) => t.symbol === "svpETH").address, NAMES.svpeth.address);
});

// ── The shape flag ─────────────────────────────────────────────────────────

test("the shape flag is shape=2", () => {
  assert.deepEqual(PETH_SHAPE_FLAG, { name: "shape", value: "2" });
});

test("every read of the route carries the shape flag: the first page, the older pages and ?tx=", async () => {
  const urls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ shape: 2 }), { status: 200 });
  };
  try {
    const a = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
    await readPolarisPeth(a, { limit: "100" });
    await readPolarisPeth(a, { limit: "500", offset: "100" });
    await readPolarisPeth(a, { tx: "0x" + "ab".repeat(32) });
    await readPolarisPeth(a, { limit: "100" }, { baseUrl: "https://box.example" });
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(urls.length, 4);
  for (const u of urls) assert.equal(new URL(u, "http://x").searchParams.get("shape"), "2", u);
});

test("the proxy builds its query with polarisPethQuery, so it forwards the flag", () => {
  const src = readFileSync(path.join(REPO, "lib/api/polaris-peth-proxy.ts"), "utf8");
  assert.match(src, /const qs = polarisPethQuery\(request\.nextUrl\.searchParams\);/);
  assert.match(src, /\/api\/polaris\/peth\/\$\{address\.toLowerCase\(\)\}\$\{qs \? `\?\$\{qs\}` : ""\}/);
  // A browser read's own shape= is replaced, never forwarded as sent.
  assert.equal(
    new URLSearchParams(polarisPethQuery(new URLSearchParams("shape=7&limit=5"))).getAll("shape").join(),
    "2",
  );
});

// ── The fpETH sold, gross of its change ────────────────────────────────────

test("a token with change reads its sold amount gross, so the change is subtracted once", () => {
  const b = pethRowBullets(rows.change, NAMES);
  assert.ok(b.includes("2.1076 fpETH left this address."), "the 2.1076 the spine shows");
  assert.ok(!b.some((x) => x.startsWith("2.0898")), "never the amount net of the change");
  assert.equal(b.at(-1), "The Swap router returned 0.01782 fpETH and 0.01782 vpETH.");
  // A row without change keeps its delta.
  assert.equal(pethRowBullets(rows.zapBuy, NAMES)[0], "30.023 pETH reached this address.");
});

// ── A swap leg ─────────────────────────────────────────────────────────────

test("a swap leg draws on its flank with the catalog's symbol, and in T2 as USDp received", () => {
  assert.deepEqual(flank("swapLeg", "left"), ["25 USDp"]);
  assert.deepEqual(flank("swapLeg", "right"), ["10 vpETH"]);
  assert.deepEqual(R.swapLeg.cells, [
    { label: "Sold through the Swap router (out)", text: "10 vpETH", icon: "vpETH" },
    { label: "USDp received", text: "25 USDp", icon: "USDp" },
  ]);
  assert.deepEqual(flank("swapLegUnknown", "left"), ["25 0x1234…5678"], "a token the catalog lacks: a short address");
  assert.equal(R.swapLegUnknown.cells[1].label, "0x1234…5678 received");
});

test("an ETH→svpETH Swap router trade draws its svpETH swap leg with the catalog's symbol and its ring", () => {
  assert.deepEqual(flank("swapSvpeth", "left"), ["9 svpETH"]);
  assert.deepEqual(flank("swapSvpeth", "right"), ["10 WETH"]);
  assert.equal(R.swapSvpeth.cells[0].label, "svpETH received");
  assert.equal(R.swapSvpeth.tokens.find((t) => t.symbol === "svpETH").address, NAMES.svpeth.address);
  assert.match(R.swapSvpeth.spine, /data-kind-ring="svpeth"/);
});

test("a swap leg is never a primary line and takes no place link", () => {
  const leg = rows.swapLeg.lines.find((l) => l.effect === "swap_leg");
  assert.equal(pethIsPrimaryLine(rows.swapLeg, leg), false);
  assert.equal(pethPlaceDirection(rows.swapLeg), "to", "the vpETH sold sets the direction");
  const t = R.swapLegRailsPlace.tokens;
  assert.ok(t.find((x) => x.symbol === "vpETH").amountLink);
  assert.equal(t.find((x) => x.symbol === "USDp").amountLink, undefined);
  assert.equal(pethLineLabel(leg, "USDp"), "USDp received");
  assert.equal(pethLineLabel({ ...leg, direction: "out" }, "POLAR"), "POLAR paid");
});

test("a swap leg files under its token in the Asset filter and is on no side of the sheet", () => {
  assert.deepEqual(
    pethTimelineEvent(rows.swapLeg, NAMES, {}).flows.map((f) => f.direction),
    ["out", "in"],
  );
  assert.deepEqual(
    R.swapLeg.sheet.map((s) => s.id),
    ["vpeth"],
  );
});

// ── The receipts of a Swap router trade's legs ─────────────────────────────

test("a Swap router leg's receipt reads by direction", () => {
  assert.equal(R.receipts.ethPaid, "WETH paid — the WETH this address paid the Swap router.");
  assert.equal(R.receipts.ethReceived, "WETH received — the WETH the Swap router paid this address.");
  assert.equal(R.receipts.swapReceived, "USDp received — the USDp the Swap router paid this address.");
  assert.equal(R.receipts.stored, "Bought through the Swap router — pETH to this address from the Swap router.");
});

// ── Each row's shape, from its own answer ──────────────────────────────────

test("each row takes its own answer's shape, a mixed page included", () => {
  const row = (h) => ({ ...rows.zapBuy, tx_hash: "0x" + h.repeat(64) });
  const [a, b, c, d] = ["a", "b", "c", "d"].map(row);
  const shapes = pethRowShapes([{ rows: [a, b], shape: 2 }, { rows: [b, c] }, { rows: [d], shape: 2 }]);
  assert.equal(shapes.get(a.tx_hash), 2, "the first page in shape 2");
  assert.equal(shapes.get(b.tx_hash), 2, "a row two answers hold keeps the first, as the list keeps it");
  assert.equal(shapes.get(c.tx_hash), undefined, "an older page in the older shape");
  assert.equal(shapes.get(d.tx_hash), 2, "the ?tx= read in shape 2");
  assert.equal(pethRowShapes([{ rows: null, shape: 2 }]).size, 0);
});

test("the page gates each card on its row's shape and reads each older page's", () => {
  const src = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.match(src, /shape=\{shapeById\.get\(pethRowId\(r\)\)\}/);
  assert.match(src, /pages\.push\(\{ rows: page\.rows \?\? \[\], shape: page\.shape \}\);/);
  assert.match(src, /note: d\.tx_row_note \?\? null, shape: d\.shape/);
});

// ── A transaction newer than the lane has read, by ?tx= (ui-jobs 886) ──────

test("the event page words a transaction above the ledger's scan point", () => {
  assert.equal(PETH_ABOVE_WATERMARK_NOTE, "above_watermark");
  assert.equal(
    R.aboveWatermarkWords,
    "This transaction is newer than the history shown for this address. Reload the page later to see it here.",
  );
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.match(view, /pinnedNote === PETH_ABOVE_WATERMARK_NOTE\s*\?\s*PETH_ABOVE_WATERMARK_WORDS\s*:\s*undefined/);
});

// ── A Swap router trade the ledger does not list, read by ?tx= ─────────────

test("the event page words a Swap router trade the ledger does not list", () => {
  assert.equal(PETH_DROPPED_ZAP_NOTE, "dropped_non_peth_zap");
  assert.equal(
    R.droppedWords,
    "This Swap router trade moved no pETH-family token, so the pETH account doesn't list it.",
  );
  const view = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"), "utf8");
  assert.match(view, /pinnedNote === PETH_DROPPED_ZAP_NOTE\s*\?\s*PETH_DROPPED_ZAP_WORDS/);
  // The shared notice takes the words in place of its sentence, and keeps the
  // sentence where a family passes none.
  const tl = readFileSync(path.join(REPO, "components/shared/chain-truth-timeline.tsx"), "utf8");
  assert.equal(tl.split("words={pinnedNotFound ?? notFoundWords}").length, 3, "both pinned not-found notices");
  assert.match(tl, /\{words \?\? <>This event isn&rsquo;t among the events Rails has served for this position\.<\/>\}/);
});
