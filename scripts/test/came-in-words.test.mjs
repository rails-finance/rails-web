/* The totals name what they hold, from the chart's own lines (ui-jobs 1352):
 * only the lines that hold something, a single one standing alone. */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { cameInOf, cameInWords } = await import("../../lib/shared/came-in-words.ts");

const line = (label, more) => ({ key: label, label, event: "", side: "collateral", dir: "in", ...more });
const debt = (label, more) => line(label, { side: "debt", ...more });
const said = (...lines) => cameInWords(lines, "deposited");

test("each act once, in the chart's order, and one alone stands alone", () => {
  const supplied = line("Supplied");
  const received = line("Received by transfer");
  const swapped = line("Swapped in");
  assert.deepEqual(said(supplied), { word: "Supplied" });
  assert.deepEqual(said(received), { word: "Received" });
  assert.deepEqual(said(supplied, received), { word: "Supplied and received" });
  assert.deepEqual(said(supplied, received, swapped), { word: "Supplied, received and swapped in" });
  assert.deepEqual(said(line("Collateral supplied"), line("Base supplied")), { word: "Supplied" });
  assert.deepEqual(said(), { word: "Deposited" });
});

test("a line's own word where its label gives none", () => {
  const put = line("Deposited", { totalWord: "put in" });
  const start = line("Held when this list starts", { totalWord: "held at the start" });
  assert.deepEqual(said(put, line("Received by transfer")), { word: "Put in and received" });
  assert.deepEqual(said(start, line("Staked"), line("Received")), {
    word: "Held at the start, staked and received",
  });
});

test("what builds on a deposit is earned; what builds on a debt comes with it", () => {
  assert.deepEqual(said(line("Deposited"), line("BOLD yield paid in", { flow: "interest" })), {
    word: "Deposited and earned",
  });
  const borrowed = debt("Borrowed");
  assert.deepEqual(said(borrowed, debt("Interest accrued", { flow: "interest" })), {
    word: "Borrowed",
    with: "interest",
  });
  assert.deepEqual(said(borrowed, debt("Interest", { builds: true }), debt("Fees")), {
    word: "Borrowed",
    with: "interest and fees",
  });
  assert.deepEqual(said(borrowed, debt("Borrowed in trades"), debt("Borrowed to liquidate")), { word: "Borrowed" });
  assert.deepEqual(said(debt("Minted")), { word: "Minted" });
  assert.deepEqual(said(debt("Interest accrued", { flow: "interest" })), { word: "Interest" });
  // A token's name keeps its case.
  assert.deepEqual(said(borrowed, debt("Net PSM shares added", { totalWith: "net PSM shares" })), {
    word: "Borrowed",
    with: "net PSM shares",
  });
});

test("a side's lines count where they hold something at the last stop, or since the last event", () => {
  const buckets = [line("Deposited"), line("Received by transfer"), debt("Borrowed")];
  const model = (cum, more) => ({ buckets, rows: [{ cum: {} }, { cum }], live: {}, ...more });
  assert.equal(cameInOf(model({ Deposited: 5, "Received by transfer": 0 }), "collateral").word, "Deposited");
  assert.equal(cameInOf(model({ "Received by transfer": 2 }), "collateral").word, "Received");
  assert.equal(cameInOf(model({}), "debt").word, "Borrowed");
  const pending = { live: { pending: [{ bucket: "Received by transfer", usd: 3 }] } };
  assert.equal(
    cameInOf(model({ Deposited: 5 }, { ...pending, secondHeld: true }), "collateral").word,
    "Deposited and received",
  );
  // Only where the total adds it.
  assert.equal(cameInOf(model({ Deposited: 5 }, pending), "collateral").word, "Deposited");
});

/** Every inflow line a family's chart declares, read from the source, so that
 *  a new one is here without being listed: file, label and what its word is
 *  read from. */
const { FLOWS } = await import("../../lib/lido/words.ts");
const { FX_BAD_DEBT_LABEL } = await import("../../lib/fx/flows.ts");
const NAMED = { FX_BAD_DEBT_LABEL, ...Object.fromEntries(Object.entries(FLOWS).map(([k, v]) => [`FLOWS.${k}`, v])) };

function texts(node) {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return texts(node.expression);
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...texts(node.whenTrue), ...texts(node.whenFalse)];
  if (ts.isTemplateExpression(node))
    return [node.head.text + node.templateSpans.map((s) => `TKN${s.literal.text}`).join("")];
  const name = node.getText();
  return name in NAMED ? [NAMED[name]] : [];
}

function inflows() {
  const lib = new URL("../../lib/", import.meta.url);
  const out = [];
  for (const file of readdirSync(lib, { recursive: true })
    .filter((f) => f.endsWith(".ts"))
    .sort()) {
    const text = readFileSync(new URL(file, lib), "utf8");
    if (!/\bdir: "in"/.test(text)) continue;
    const walk = (node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const p = Object.fromEntries(
          node.properties.filter(ts.isPropertyAssignment).map((x) => [x.name.getText(), x.initializer]),
        );
        if (p.dir && p.key && p.label && texts(p.dir)[0] === "in") {
          const labels = texts(p.label);
          assert.ok(labels.length > 0, `${file}: the label ${p.label.getText()} is read`);
          const [side] = p.side ? texts(p.side) : [];
          for (const label of labels)
            out.push({
              file,
              label,
              side: side ?? "collateral",
              ...(p.flow ? { flow: texts(p.flow)[0] } : {}),
              ...(p.builds ? { builds: true } : {}),
              ...(p.totalWord ? { totalWord: texts(p.totalWord)[0] } : {}),
              ...(p.totalWith ? { totalWith: texts(p.totalWith)[0] } : {}),
            });
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  }
  return out;
}

test("every family's lines read as a verb before the amount, or as a noun after it", () => {
  const lines = inflows();
  for (const l of lines) {
    // Beside an act of its side: what the line adds to it.
    const beside = cameInWords([{ ...l, label: "Held", totalWord: "held at first", totalWith: undefined }, l], "none");
    const act = beside.with == null;
    const word = beside.with ?? beside.word.replace(/^Held at first(,| and) /, "");
    assert.doesNotMatch(word, /,/, `${l.file}, ${l.label}`);
    if (act) assert.match(word, /^(\w+ed|bought|held|put in|paid in)\b/, `${l.file}, ${l.label}`);
    else if (!/^TKN|^\w+ received$/.test(word))
      assert.doesNotMatch(word, /(ed|out|up front)$/, `${l.file}, ${l.label}`);
  }
  assert.ok(new Set(lines.map((l) => l.file)).size >= 20, "every family's file is read");
});

test("a side of each family that read badly from its labels alone", () => {
  const of = (file, side) =>
    cameInWords(
      inflows().filter((l) => l.file === `${file}.ts` && l.side === side),
      "none",
    );
  assert.deepEqual(of("frankencoin/flows", "debt"), { word: "Minted" });
  assert.deepEqual(of("pwn/flows", "debt"), { word: "Borrowed", with: "interest" });
  assert.deepEqual(of("polaris/flows", "debt"), {
    word: "Borrowed",
    with: "interest, net PSM shares, stablecoin minted to the holder and redistributed debt",
  });
  assert.deepEqual(of("balancer/flow-timeline", "collateral"), { word: "Deposited and received" });
  assert.deepEqual(of("uniswap/flow-timeline", "collateral"), { word: "Deposited" });
  assert.deepEqual(of("llamalend/flows", "collateral"), {
    word: "Deposited, bought back and received in soft liquidation",
  });
});
