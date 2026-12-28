// lib/lido/history.ts against the fixture in the shape of rails-server's
// /api/lido/history (scripts/fixtures/lido-history/sample.json).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SHARES_FROM_BLOCK,
  ethIsLoggedAmount,
  eventRowId,
  parseEventRowId,
  hasRowsBeforeShares,
  historyAnswerOfError,
  historyEvent,
  transferKind,
  transferKinds,
  weiExact,
} from "../../lib/lido/history.ts";
import { register } from "node:module";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// lib/lido/provenance.ts imports its neighbours by extensionless specifier, so
// this file registers a resolver that adds the `.ts`, as lido.test.mjs does.
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
const { transferProv } = await import("../../lib/lido/provenance.ts");

const fixture = JSON.parse(readFileSync(new URL("../fixtures/lido-history/sample.json", import.meta.url), "utf8"));
const rows = fixture.history.rows;

test("each error key maps to what the page draws", () => {
  assert.deepEqual(historyAnswerOfError("off"), { kind: "hidden" });
  assert.deepEqual(historyAnswerOfError("not_configured"), { kind: "hidden" });
  assert.deepEqual(historyAnswerOfError("history_incomplete"), { kind: "incomplete" });
  assert.deepEqual(historyAnswerOfError("index_unavailable"), { kind: "unavailable" });
  assert.deepEqual(historyAnswerOfError("read_failed"), { kind: "unavailable" });
  assert.deepEqual(historyAnswerOfError(undefined), { kind: "unavailable" });
});

test("a row's kind: the zero address makes a stake, a wrap or an unwrap", () => {
  const zero = "0x0000000000000000000000000000000000000000";
  const other = "0x" + "ab".repeat(20);
  assert.equal(transferKind({ token: "steth", direction: "in", counterparty: zero }), "staked");
  assert.equal(transferKind({ token: "wsteth", direction: "in", counterparty: zero }), "wrapped");
  assert.equal(transferKind({ token: "wsteth", direction: "out", counterparty: zero }), "unwrapped");
  assert.equal(transferKind({ token: "steth", direction: "in", counterparty: other }), "received");
  assert.equal(transferKind({ token: "wsteth", direction: "out", counterparty: other }), "sent");
  assert.equal(transferKind({ token: "steth", direction: "self", counterparty: other }), "self");
});

test("the fixture covers what the list draws", () => {
  assert.equal(fixture.history.truncated, true);
  assert.deepEqual(new Set(rows.map((r) => r.token)), new Set(["steth", "wsteth"]));
  assert.deepEqual(new Set(rows.map((r) => r.direction)), new Set(["in", "out", "self"]));
  assert.ok(rows.some((r) => r.eth === null));
  assert.ok(rows.some((r) => r.block >= SHARES_FROM_BLOCK));
  assert.equal(hasRowsBeforeShares(rows), true);
  assert.equal(hasRowsBeforeShares(rows.filter((r) => r.block >= SHARES_FROM_BLOCK)), false);
});

test("wei to its exact figure", () => {
  assert.equal(weiExact("1500000000000000000"), "1.5");
  assert.equal(weiExact("1"), "0.000000000000000001");
  assert.equal(weiExact("0"), "0");
  assert.equal(weiExact("12000000000000000000"), "12");
});

test("a row as the timeline's event, ids apart within one transaction", () => {
  const [a, b] = [
    historyEvent(rows[0], 0, fixture.address, "wrapped", "Wrapped"),
    historyEvent(rows[1], 1, fixture.address, "wrapped", "Wrapped"),
  ];
  assert.equal(a.txHash, b.txHash);
  assert.notEqual(a.id, b.id);
  assert.equal(a.actionType, "wrapped");
  assert.equal(b.actionType, "wrapped");
  assert.equal(a.etherscanUrl, `https://etherscan.io/tx/${rows[0].txHash}`);
});

const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
const QUEUE = "0x889edc2edab5f40e902b864ad4d7ade8e412f9b1";

test("the wrapper and the queue name the stETH leg", () => {
  assert.equal(transferKind({ token: "steth", direction: "out", counterparty: WSTETH }), "wrapped");
  assert.equal(transferKind({ token: "steth", direction: "in", counterparty: WSTETH }), "unwrapped");
  assert.equal(transferKind({ token: "steth", direction: "out", counterparty: QUEUE }), "queued");
  assert.equal(transferKind({ token: "wsteth", direction: "out", counterparty: QUEUE }), "queued");
  // A wstETH mint with no stETH to the wrapper in its transaction was ether sent to wstETH.
  assert.deepEqual(transferKinds(rows), [
    "wrapped",
    "wrapped",
    "queued",
    "self",
    "sent",
    "staked-wrapped",
    "staked",
    "received",
    "received",
    "staked",
  ]);
});

test("a stETH row before the share logs takes its ETH figure as the logged amount", () => {
  const pre = rows.find((r) => r.token === "steth" && r.shares === null);
  assert.ok(ethIsLoggedAmount(pre));
  assert.equal(pre.eth, pre.amount);
  assert.equal(ethIsLoggedAmount(rows.find((r) => r.token === "steth" && r.shares !== null)), false);
  assert.equal(ethIsLoggedAmount({ token: "wsteth", shares: null }), false);
  const read = { owner: fixture.address, checkpoint: fixture.history.checkpoint };
  const logged = transferProv("eth", pre, read);
  assert.equal(logged.kind, "chain");
  assert.equal(logged.formula, undefined);
  assert.match(logged.summary, /valued one-for-one in ETH/);
  assert.deepEqual(
    logged.inputs.map((i) => i.value),
    [pre.amount],
  );
  const post = rows.find((r) => r.token === "steth" && r.shares !== null && r.eth !== null);
  const rated = transferProv("eth", post, read);
  assert.equal(rated.kind, "chain-derived");
  assert.match(rated.formula, /postTotalPooledEther/);
});

test("a transfer's receipts name the index's checkpoint block, from the object the api sends", () => {
  const { checkpoint } = fixture.history;
  assert.deepEqual(Object.keys(checkpoint), ["block", "updatedAt", "ageSeconds"]);
  for (const key of ["amount", "shares", "eth", "counterparty"])
    assert.match(
      transferProv(key, rows[0], { owner: fixture.address, checkpoint }).via,
      new RegExp(`through block ${checkpoint.block.toLocaleString("en-US")}$`),
    );
});

test("an event id parses strictly and round-trips", () => {
  assert.deepEqual(parseEventRowId("steth-14860300-12-187"), {
    token: "steth",
    block: 14860300,
    txIndex: 12,
    logIndex: 187,
  });
  assert.equal(eventRowId(parseEventRowId("wsteth-0-0-0")), "wsteth-0-0-0");
  for (const bad of [
    "steth-014860300-12-187",
    "steth-14860300-12",
    "STETH-1-2-3",
    "reth-1-2-3",
    "steth-1-2-3-4",
    "steth-1--2-3",
    " steth-1-2-3",
    "steth-1-2-3?x",
    "steth-1e3-2-3",
    "steth-9999999999999999-1-1",
    "steth-1000000000000-0-0",
    "steth-1-2147483648-0",
    "steth-1-0-2147483648",
    "steth-1-9999999999-0",
  ])
    assert.equal(parseEventRowId(bad), null, bad);
  for (const r of rows)
    assert.deepEqual(parseEventRowId(eventRowId(r)), {
      token: r.token,
      block: r.block,
      txIndex: r.txIndex,
      logIndex: r.logIndex,
    });
  assert.equal(new Set(rows.map(eventRowId)).size, rows.length);
});

test("an event id at the server's bounds parses: tx and log at 2^31 \u2212 1, a 12-digit block", () => {
  assert.deepEqual(parseEventRowId("steth-14860300-2147483647-2147483647"), {
    token: "steth",
    block: 14860300,
    txIndex: 2147483647,
    logIndex: 2147483647,
  });
  assert.deepEqual(parseEventRowId("wsteth-999999999999-2147483647-0"), {
    token: "wsteth",
    block: 999999999999,
    txIndex: 2147483647,
    logIndex: 0,
  });
  assert.equal(eventRowId(parseEventRowId("steth-1-0-2147483647")), "steth-1-0-2147483647");
});

// The history and its cards rendered from the fixture, through tsx (lido-history.render.mjs); the shared
// timeline reads content .yaml, so the render preloads the yaml hook as family-links.test.mjs does.
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const rendered = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/lido-history.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  ),
);

test("a transfer's worth in ETH draws native ETH's mark", () => {
  assert.ok(rendered.list.includes("/eth.png"));
  assert.ok(!rendered.list.includes("/weth.png"));
});

test("the rendered history: a U13.1 card per row, the cap notice and the line about rows before share logs", () => {
  const html = rendered.list;
  assert.equal([...html.matchAll(/data-anatomy="U13\.1" data-lido-transfer="([a-z-]+)"/g)].length, rows.length);
  assert.deepEqual(
    [...html.matchAll(/data-lido-transfer="([a-z-]+)"/g)].map((m) => m[1]),
    rendered.rows.map((r) => r.kind),
  );
  assert.match(
    html,
    /data-anatomy="U13\.3" data-lido-history-truncated="">This list holds this wallet&#x27;s newest 10 transfers\.</,
  );
  assert.match(
    html,
    /data-anatomy="U13\.2" data-lido-history-before-shares="">Before 28 May 2022, stETH logged each transfer&#x27;s amount without its shares, so those rows show the logged stETH amount, valued one-for-one in ETH, and no share figure\.</,
  );
  assert.match(html, /: 0\.25 wstETH sent</);
  assert.match(html, /: 0\.4 stETH sent to the withdrawal queue</);
});

test("out rows sign their head figures, their ETH figure with them; a transfer to self reads positive", () => {
  for (const r of rendered.rows) {
    const out = r.kind !== "self" && r.direction === "out";
    assert.equal(r.figures.amount.value < 0, out, r.first);
    if (r.figures.eth) assert.equal(r.figures.eth.value < 0, out, r.first);
  }
  assert.ok(rendered.rows.some((r) => r.direction === "out" && r.figures.eth));
});

test("the head's exact figures are bare, the string the card's cells register", () => {
  for (const r of rendered.rows) {
    assert.match(r.figures.amount.exact, /^[0-9]/, r.first);
    if (r.figures.eth) assert.match(r.figures.eth.exact, /^[0-9]/, r.first);
  }
});

test("each row's explanation, from explainer-clauses", () => {
  assert.deepEqual(
    rendered.rows.map((r) => r.first),
    [
      "This wallet wrapped stETH into 0.85 wstETH.",
      "This wallet sent 1.029 stETH to the wstETH contract to wrap it.",
      "This wallet sent 0.4 stETH to Lido's withdrawal queue in a withdrawal request.",
      "This wallet transferred 0.5 stETH to itself.",
      "This wallet sent 0.25 wstETH to the recipient 0xc0ff…ffee.",
      "This wallet sent ether to the wstETH contract, which staked it with Lido and minted 0.5 wstETH.",
      "This wallet staked ether with Lido and was minted 2 stETH.",
      "This wallet received 0.3 stETH from the sender 0xbe11…be11.",
      "This wallet received 0.7 stETH from the sender 0xa11c…11ce.",
      "This wallet staked ether with Lido and was minted 1 stETH.",
    ],
  );
  const pre = rendered.rows.at(-1).bullets;
  assert.deepEqual(pre, [
    "stETH logged no shares at this block, so there is no share figure.",
    "The ETH figure is the logged stETH amount, valued one-for-one in ETH.",
  ]);
  assert.ok(rendered.rows[4].bullets.includes("No oracle report rates this transfer, so no ETH figure is stated."));
  assert.ok(rendered.rows[0].bullets.includes("One wstETH is one stETH share."));
});

test("a lone wstETH mint, read without its transaction's rows, is a wrap", () => {
  const mint = { token: "wsteth", direction: "in", counterparty: "0x0000000000000000000000000000000000000000" };
  assert.equal(transferKind(mint), "wrapped");
  assert.equal(transferKind(mint, undefined), "wrapped");
  // Among the list's rows, a mint with no stETH to wstETH in its transaction reads as a stake and wrap.
  const lone = rows.find((r) => r.token === "wsteth" && r.block === 20_000_000);
  assert.equal(transferKind(lone), "wrapped");
  assert.equal(transferKinds(rows)[rows.indexOf(lone)], "staked-wrapped");
});

// In a browser (dom-harness.mjs, lido-history.dom.tsx): the sent row's card, opened on its Figures tab,
// registers its amount once. The head's −0.25 and the Amount cell's 0.25 share one receipt key (label, value,
// symbol). Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("a sent row's head amount and Amount cell register one receipt", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("lido-history.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    const card = page.locator('[data-lido-transfer="sent"]');
    await card.waitFor();
    await card.locator('div[role=button][aria-expanded="false"]').first().click();
    await card.getByRole("tab", { name: "Figures" }).click();
    await page.evaluate(() => window.probe.arm());
    await card.locator("[data-prov-pickable]", { hasText: "0.25" }).first().click();
    const entries = await page.evaluate(() => window.probe.receipts());
    assert.ok(entries, "the pick pinned no receipt");
    const amount = entries.filter((e) => e.label === "Amount");
    assert.equal(amount.length, 2, `the head and the cell both register: ${JSON.stringify(entries)}`);
    const keys = new Set(amount.map((e) => `${e.label}|${e.value}|${e.symbol ?? ""}`));
    assert.deepEqual([...keys], ["Amount|0.25|wstETH"]);
  } finally {
    await browser.close();
  }
});
