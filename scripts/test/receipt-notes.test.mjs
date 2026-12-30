// The words a figure's receipt opens with (rails-ops ui-jobs 1242): those of
// lib/liquity/, lib/liquity-v1/ and lib/polaris/receipt-notes.ts, each used and holding no value; then, in a
// browser (dom-harness.mjs, receipt-notes.dom.tsx), the inspector off registers
// nothing and marks no heading while an export still reads every digit, and on
// opens the words with the figures under them. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { LIQUITY_FAMILY_TERMS } from "../../lib/liquity/ltv.ts";
import { TABLE_NOTES, TROVE_NOTES } from "../../lib/liquity/receipt-notes.ts";
import * as POLARIS from "../../lib/polaris/receipt-notes.ts";
import { EVENT_NOTES } from "../../lib/liquity/event-notes.ts";
import { V2_EVENT_NOTES } from "../../lib/liquity-v2/event-notes.ts";
import { EVENT_NOUNS, eventNotes, eventSentences } from "../../lib/shared/event-notes.ts";
import * as V2 from "../../lib/liquity-v2/receipt-notes.ts";
import { FAMILY_NOTES } from "../../lib/liquity/family-notes.ts";
import { liquityForkEventNotes, liquityForkNotes, liquityForkTableNotes } from "../../lib/shared/liquity-fork-notes.ts";
import * as V1 from "../../lib/liquity-v1/receipt-notes.ts";
import * as FRANKENCOIN from "../../lib/frankencoin/receipt-notes.ts";
import * as FX from "../../lib/fx/receipt-notes.ts";
import { SHELL_NOTES } from "../../lib/shared/shell-notes.ts";
import * as MAKER from "../../lib/makerdao/receipt-notes.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(path.join(REPO, f), "utf8");

const SP_LOAN_EVENTS = ["sheet.ts", "event-cards.tsx"].map((f) => `components/protocol/polaris/polaris-sp-loan-${f}`);
const SP_LOAN = ["lib/polaris/sp-loan-provenance.ts", "components/protocol/polaris/polaris-sp-loan-since-touch.tsx"];
const USERS = {
  TROVE_NOTES: [
    ...["economics", "trove-card", "trove", "trove-queue"].map((f) => `lib/liquity/${f}-provenance.ts`),
    "components/protocol/liquity-family/redistribution-waiting.tsx",
  ],
  TABLE_NOTES: ["components/protocol/liquity/positions-table.tsx", "components/wallet/tables/liquity-v2.ts"],
  V1_TROVE_NOTES: [
    ...["position", "event"].map((f) => `lib/liquity-v1/${f}-provenance.ts`),
    "lib/liquity/economics-provenance.ts",
  ],
  V1_TABLE_NOTES: ["components/protocol/liquity-v1/positions-table.tsx", "components/wallet/tables/liquity-v1.ts"],
  POLARIS_CDP_NOTES: [
    ...["live", "since-last-event", "book", "event"].map((f) => `lib/polaris/${f}-provenance.ts`),
    ...["usd-receipt.ts", "holder-strip.ts", "economics-explanation.tsx"].map((f) => `lib/polaris/${f}`),
    "components/protocol/polaris/polaris-markets-view.tsx",
  ],
  POLARIS_LIFE_NOTES: ["lib/polaris/event-provenance.ts"],
  POLARIS_DEPOSIT_NOTES: SP_LOAN,
  POLARIS_LOAN_NOTES: SP_LOAN,
  POLARIS_PETH_NOTES: [
    "lib/polaris/peth-provenance.ts",
    "components/protocol/polaris/polaris-peth-sheet.ts",
    "components/protocol/polaris/polaris-peth-event-card.tsx",
  ],
  POLARIS_EVENT_NOTES: ["lib/polaris/event-provenance.ts"],
  POLARIS_TOUCH_NOTES: [
    "lib/polaris/event-provenance.ts",
    "lib/polaris/surplus-claim.ts",
    "lib/polaris/sheet-usd.ts",
    "lib/polaris/touch-runs.tsx",
    "components/protocol/polaris/read-after.ts",
    "components/protocol/polaris/polaris-sheet.ts",
  ],
  POLARIS_STRETCH_NOTES: [
    "lib/polaris/market-note-provenance.ts",
    "lib/polaris/flows-changes.ts",
    "components/protocol/polaris/polaris-psm-gap-row.tsx",
    "components/protocol/polaris/polaris-sheet.ts",
  ],
  POLARIS_DEPOSIT_EVENT_NOTES: SP_LOAN_EVENTS,
  POLARIS_LOAN_EVENT_NOTES: [...SP_LOAN_EVENTS, "lib/polaris/sp-loan-provenance.ts"],
  POLARIS_TABLE_NOTES: ["components/protocol/polaris/positions-table.tsx"],
  EVENT_NOTES: ["lib/liquity-v1/event-provenance.ts"],
  V2_EVENT_NOTES: [
    "lib/liquity/event-provenance.ts",
    ...["liquity-cells.tsx", "read-after.ts"].map((f) => `components/protocol/liquity/${f}`),
  ],
  V1_EVENT_NOTES: ["event-provenance", "economics"].map((f) => `lib/liquity-v1/${f}.ts`),
  V1_SYSTEM_NOTES: [
    "lib/liquity-v1/position-provenance.ts",
    "components/protocol/liquity-v1/liquity-v1-system-view.tsx",
  ],
  V1_WALLET_NOTES: ["lib/liquity-v1/holder-strip.ts"],
  V1_DEPOSIT_NOTES: [
    "lib/liquity-v1/sp-provenance.ts",
    ...["sheet.ts", "event-card.tsx", "since-touch.tsx"].map((f) => `components/protocol/liquity/v1-sp-${f}`),
  ],
  FAMILY_NOTES: [
    ...["coll-surplus-provenance", "gas-escrow", "family-shutdown"].map((f) => `lib/shared/liquity-${f}.ts`),
    "lib/liquity/economics-explanation.tsx",
    ...["rate-cooldown-row.tsx", "liquity-family-first-view.tsx", "gas-escrow.ts"].map(
      (f) => `components/protocol/liquity-family/${f}`,
    ),
  ],
  SBOLD_NOTES: ["lib/liquity-v2/sbold-provenance.ts"],
  BRANCH_NOTES: [
    "lib/liquity-v2/branch-ccr-provenance.ts",
    "lib/liquity-v2/sp-depth.ts",
    "lib/liquity/branch-mcr-provenance.ts",
  ],
  BOLD_NOTES: ["lib/liquity-v2/bold-price.ts", "lib/liquity-v2/bold-event-price.ts"],
  REDEEMER_NOTES: ["lib/liquity-v2/redeemer-provenance.ts"],
  WALLET_NOTES: ["lib/liquity-v2/holder-strip.ts"],
  ACTIVITY_NOTES: [
    "lib/liquity-v2/redemption-pace.ts",
    ...[
      "redemption-reach-prov.ts",
      "redemption-reach-chart.tsx",
      "delegate-run-sheet.tsx",
      "delegate-adjust-run-card.tsx",
    ].map((f) => `components/protocol/liquity/${f}`),
  ],
  FRANKENCOIN_POSITION_NOTES: [
    ...["event", "live"].map((f) => `lib/frankencoin/${f}-provenance.ts`),
    ...["position-card", "sheet"].map((f) => `components/protocol/frankencoin/frankencoin-${f}.tsx`),
  ],
  FRANKENCOIN_EVENT_NOTES: ["lib/frankencoin/event-provenance.ts"],
  FRANKENCOIN_MINT_NOTES: ["lib/frankencoin/event-provenance.ts"],
  FRANKENCOIN_SALE_NOTES: ["lib/frankencoin/event-provenance.ts"],
  FRANKENCOIN_OPENING_NOTES: [
    "lib/frankencoin/event-provenance.ts",
    ...["cells", "sheet"].map((f) => `components/protocol/frankencoin/frankencoin-${f}.tsx`),
  ],
  FRANKENCOIN_SYSTEM_NOTES: [
    "lib/frankencoin/system-provenance.ts",
    "components/protocol/frankencoin/frankencoin-system-view.tsx",
  ],
  FRANKENCOIN_TABLE_NOTES: ["components/protocol/frankencoin/positions-table.tsx"],
  SHELL_NOTES: [
    "components/shared/event-price-row.tsx",
    "components/shared/first-view/card-extras.tsx",
    "components/shared/group-sheet.tsx",
    "components/shared/timeline-run-card.tsx",
    "lib/liquity-v2/event-notes.ts",
  ],
  FX_POSITION_NOTES: ["event-provenance", "life", "pool-moved", "usd-receipt"].map((f) => `lib/fx/${f}.ts`),
  FX_REBALANCE_NOTES: ["lib/fx/event-provenance.ts"],
  FX_EVENT_NOTES: [
    ...["event-provenance", "usd-receipt", "ratio-log"].map((f) => `lib/fx/${f}.ts`),
    "components/protocol/fx/fx-sheet.tsx",
  ],
  FX_POOL_NOTES: ["lib/fx/system-provenance.ts", "components/protocol/fx/fx-pool-stats-band.tsx"],
  FX_TABLE_NOTES: ["components/protocol/fx/positions-table.tsx"],
  MAKER_VAULT_NOTES: ["event-provenance", "life", "usd-receipt"].map((f) => `lib/makerdao/${f}.ts`),
  MAKER_EVENT_NOTES: [
    ...["event-provenance", "usd-receipt"].map((f) => `lib/makerdao/${f}.ts`),
    "components/protocol/makerdao/makerdao-cells.tsx",
    "components/protocol/makerdao/makerdao-sheet.tsx",
  ],
  MAKER_STRETCH_NOTES: ["market-note-provenance", "flows-changes", "feed-log"].map((f) => `lib/makerdao/${f}.ts`),
  MAKER_TYPE_NOTES: ["event", "ilk", "system"].map((f) => `lib/makerdao/${f}-provenance.ts`),
  MAKER_SYSTEM_NOTES: ["lib/makerdao/system-provenance.ts"],
  MAKER_STUSDS_NOTES: ["lib/makerdao/ilk-provenance.ts"],
  MAKER_TABLE_NOTES: ["components/protocol/makerdao/positions-table.tsx"],
  V1_STAKE_NOTES: ["lib/liquity-v1/staking-provenance.ts", "components/protocol/liquity/v1-staking-sheet.ts"],
};

/** The keys of the sentences every family shares (lib/shared/event-notes.ts). */
const SHARED = Object.keys(eventNotes("liquity"));

test("a note is plain sentences with no value in it, and some figure uses it", () => {
  const setsOf = (m) => Object.fromEntries(Object.entries(m).filter(([name]) => name.endsWith("_NOTES")));
  const [v1, v2, maker, fx, zchf] = [V1, V2, MAKER, FX, FRANKENCOIN].map(setsOf);
  const sets = {
    TROVE_NOTES,
    TABLE_NOTES,
    EVENT_NOTES,
    V2_EVENT_NOTES,
    FAMILY_NOTES,
    ...v1,
    ...v2,
    SHELL_NOTES,
    ...maker,
    ...fx,
    ...zchf,
    ...POLARIS,
  };
  assert.deepEqual(Object.keys(sets).sort(), Object.keys(USERS).sort());
  for (const [name, notes] of Object.entries(sets)) {
    const users = USERS[name]
      .map(read)
      .map((f) => f.replace(new RegExp(`\\b${name} as NOTES\\b`), "").replace(/\bNOTES\./g, `${name}.`))
      .join("\n");
    for (const [key, { says, working }] of Object.entries(notes)) {
      const at = `${name}.${key}`;
      assert.match(says, /^[A-Z].*\.$/, at);
      assert.doesNotMatch(`${says} ${working ?? ""}`, /[\d$Σ]|\w\(/, `${at} holds a value or a function's name`);
      if (working) assert.doesNotMatch(working, /\.$/, at);
      // A family need not use every shared sentence: some family does (the next test).
      if (name.endsWith("EVENT_NOTES") && SHARED.includes(key)) continue;
      // Liquity V2 has V1's sentences beside its own, and V1's figures answer for those.
      if (name === "V2_EVENT_NOTES" && EVENT_NOTES[key] === notes[key]) continue;
      assert.match(users, new RegExp(`\\b${at.replace(".", "\\.")}\\b`), `${at} is used by no figure`);
    }
  }
});

test("the reserve a Trove sets aside has its dollars' sentence at every event", async () => {
  registerAppResolver();
  const { gasEscrowNote } = await import("../../components/protocol/liquity-family/gas-escrow.ts");
  const { EBISU_GAS_ESCROW: escrow } = await import("../../lib/ebisu/event-provenance.ts");
  const info = { kind: "chain", summary: "The reserve." };
  for (const move of ["sent", "held", "returned", "paid"]) {
    const { usd } = gasEscrowNote({ escrow, move, tip: "", price: 2000, info, fmt: String });
    assert.match(usd.text, /^\$\d/, move);
    assert.equal(usd.info.words, FAMILY_NOTES.reserveUsd, move);
  }
});

test("the shared event words are full sentences in every family's nouns, and in no other's", () => {
  const provenances = ["lib/*/*.ts", "components/protocol/*/*.{ts,tsx}"]
    .flatMap((g) => globSync(g, { cwd: REPO }))
    .map(read)
    .join("\n");
  for (const key of SHARED) assert.match(provenances, new RegExp(`EVENT_NOTES\\.${key}\\b`), `${key} is on no figure`);
  // A made-up family beside the real ones: a noun left in a sentence shows in its words.
  const made = { position: "locker", held: "deposits", owed: "dues", pricedBy: "the keeper" };
  const families = Object.entries({ ...EVENT_NOUNS, made });
  // A family's price source by its name, or whole where it has none ("the protocol's oracle").
  const nounsOf = (n) => [n.position, n.held, n.owed, n.pricedBy.match(/\b[A-Z]\w+/)?.[0] ?? n.pricedBy];
  for (const [family, nouns] of families) {
    const own = nounsOf(nouns);
    // A word inside one of its own is its own: "vault" in "the vault's oracle".
    const others = families.flatMap(([, n]) => nounsOf(n)).filter((w) => !own.some((o) => o.includes(w)));
    for (const [key, { says }] of Object.entries(eventSentences(nouns))) {
      const at = `${family}.${key}: ${says}`;
      assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, at);
      assert.doesNotMatch(says, /undefined|\s\s|[\d$Σ]/, at);
      for (const w of others) assert.doesNotMatch(says, new RegExp(`\\b${w}\\b`), `${at} names ${w}`);
      // The made-up family has no name in capitals, so any is one a sentence brought: a token's, a protocol's.
      if (family === "made") assert.doesNotMatch(says.slice(1), /[A-Z]/, `${at} names a word no family gave it`);
    }
  }
});

test("a V2 or fork deposit's notes are full sentences in its pool's tokens, and some figure uses each", () => {
  const users = [
    "lib/liquity-v2/sp-provenance.ts",
    ...["sp-sheet.ts", "sp-event-card.tsx", "sp-liquidations.tsx", "sp-since-touch.tsx"].map(
      (f) => `components/protocol/liquity/${f}`,
    ),
  ]
    .map(read)
    .join("\n");
  const pools = [
    ["BOLD", "wstETH", "branch"],
    ["USDaf", "tBTC", LIQUITY_FAMILY_TERMS.asymmetry.branch],
    ["ebUSD", "weETH", LIQUITY_FAMILY_TERMS.ebisu.branch],
  ];
  for (const [S, c, branch] of pools)
    for (const [key, { says, working }] of Object.entries(V2.depositNotes(S, c, branch))) {
      const at = `${key}: ${says}`;
      assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, at);
      assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s\w|[\d$Σ]|\w\(/, at);
      for (const w of pools.flat()) if (![S, c, branch].includes(w)) assert.ok(!says.includes(w), `${at} names ${w}`);
      assert.match(users, new RegExp(`[."]${key}\\b`), `${key} is on no figure`);
    }
});

test("a fork's notes are full sentences in its terms, and some figure uses each", () => {
  const users = [
    ...["provenance", "live-provenance", "changes"].map((f) => `lib/shared/liquity-fork-${f}.ts`),
    ...["sheet.tsx", "state-stats.tsx", "forensics.ts", "risk-slot.tsx", "branches-view.tsx"].map(
      (f) => `components/protocol/liquity-fork/liquity-fork-${f}`,
    ),
    "components/protocol/liquity-family/liquity-position-card.tsx",
    "components/protocol/liquity-family/fork-positions-table.tsx",
    "components/wallet/tables/forks.ts",
  ]
    .map(read)
    .join("\n");
  const forks = [
    ["USDaf", LIQUITY_FAMILY_TERMS.asymmetry],
    ["ebUSD", LIQUITY_FAMILY_TERMS.ebisu],
  ];
  for (const [stable, terms] of forks) {
    const others = forks.filter(([s]) => s !== stable).flatMap(([s, t]) => [s, t.dormantNoun]);
    const sets = [liquityForkEventNotes(stable, terms), liquityForkNotes(terms), liquityForkTableNotes(stable, terms)];
    for (const [key, { says, working }] of sets.flatMap(Object.entries)) {
      const at = `${stable} ${key}: ${says}`;
      assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, at);
      assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(|\b(BOLD|LUSD|Liquity)\b/, at);
      for (const w of others) assert.ok(!says.includes(w), `${at} names ${w}`);
      if (!terms.ltv) assert.doesNotMatch(says, key.toLowerCase().includes("ltv") ? /^$/ : /\bLTV\b/, at);
      assert.match(users, new RegExp(`[."]${key}\\b`), `${key} is on no figure`);
    }
  }
});

test("a listing whose headings carry notes draws the inspector that turns them on", () => {
  const files = ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"].flatMap((g) => globSync(g, { cwd: REPO }));
  const source = new Map(files.map((f) => [f, read(f)]));
  const importers = (f) => files.filter((g) => source.get(g).includes(`from "@/${f.replace(/\.tsx?$/, "")}"`));
  // A table's screens: a module with no screen of its own (a wallet table, a fork's table) is followed to the page that draws it.
  const screensOf = (f, seen = new Set([f])) =>
    importers(f).flatMap((g) => {
      if (seen.has(g)) return [];
      seen.add(g);
      return g.endsWith(".ts") || g.endsWith("/positions-table.tsx") ? screensOf(g, seen) : [g];
    });
  // The layer is in the file that draws the table, or in every page that draws that file.
  const armed = (f) =>
    source.get(f).includes("<ProvInspectorLayer />") || (importers(f).length > 0 && importers(f).every(armed));
  const tables = files.filter((f) => /note: \w*TABLE_NOTES\./.test(source.get(f)));
  for (const f of USERS.TABLE_NOTES.concat(USERS.V1_TABLE_NOTES)) assert.ok(tables.includes(f), f);
  for (const table of tables) {
    const screens = new Set(screensOf(table));
    assert.ok(screens.size > 0, `${table} is on no page`);
    // Base and Arbitrum draw a shared table's notes only once their listings are taken up.
    for (const f of screens)
      if (!/^app\/\(app\)\/(base|arbitrum)\//.test(f)) assert.ok(armed(f), `${f} draws ${table} with no inspector`);
  }
});

test("a debt that cannot be added up opens on its reason", async () => {
  const source = read("lib/liquity/economics-provenance.ts");
  const unread = source.slice(
    source.indexOf("Debt redeemed — no figure") - 200,
    source.indexOf("Debt redeemed — no figure"),
  );
  assert.doesNotMatch(unread.slice(unread.lastIndexOf(": {")), /words:/);
});

const POP = "[data-prov-chrome]";

// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("in a browser, the switch decides whether a figure opens", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-notes.dom.tsx");
    const html = `<!doctype html><html><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    const count = (sel) => page.locator(sel).count();
    const probe = (f, ...a) => page.evaluate(([f, a]) => window.probe[f](...a), [f, a]);
    const exact = { exact: "1234.567890123456789", symbol: "BOLD" };

    // Off: nothing registered, nothing to press, and the exports' digits whole.
    assert.equal(await probe("registered"), 0);
    assert.equal(await count("[data-prov-pickable], [data-heading-tip], [data-heading-notes]"), 0);
    assert.deepEqual(await probe("exact"), exact);
    await page.click("#noted > span");
    assert.equal(await count(POP), 0);

    // On: what the page already draws registers, and the headings take notes.
    await probe("arm", true);
    assert.equal(await probe("registered"), 2);
    assert.deepEqual(await page.locator("th [data-heading-tip]").allTextContents(), [
      "Collateral",
      "Debt",
      "Interest rate",
    ]);
    assert.equal(await count("[data-heading-notes]"), 1);

    // The words, and the figures under them, at one press.
    await page.click("#noted > span");
    const receipt = await page.locator(POP).innerText();
    const says = receipt.indexOf(TROVE_NOTES.debtUsd.says);
    assert.ok(says > 0 && receipt.indexOf("debt × $1") > says, receipt);
    assert.match(receipt, /1234\.56789/);

    // A figure without words opens its receipt.
    await page.click("#plain > span");
    assert.equal(await count("[data-receipt-words]"), 0);
    assert.match(await page.locator(POP).innerText(), /debt × \$1/);

    // The heading's note.
    await page.click("th [data-heading-tip]");
    assert.ok((await page.locator('th [role="tooltip"]').innerText()).includes(TABLE_NOTES.collateral.says));

    // Off again: the registry empties.
    await probe("arm", false);
    assert.equal(await probe("registered"), 0);
    assert.equal(await count("[data-prov-pickable], [data-heading-tip], [data-heading-notes]"), 0);
  } finally {
    await browser.close();
  }
});
