// What a list that holds part of a history says of itself (lib/shared/csv-cover.ts),
// and where a CSV with no builder of its own puts it (lib/shared/events-to-csv.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { heldSentence } = await import("../../lib/shared/csv-cover.ts");
const { eventsToCsv, timelineCsvHeader } = await import("../../lib/shared/events-to-csv.ts");

const DAY = 86_400;
const FIRST = Date.UTC(2025, 2, 4) / 1000;
const row = (i) => ({
  id: `0x${i}-1`,
  txHash: `0x${i}`,
  blockNumber: i,
  timestamp: FIRST + i * DAY,
  wallet: "0xw",
  etherscanUrl: "",
  actionType: "supply",
  actionLabel: "Supply",
  flows: [],
  context: { protocol: "other", data: {} },
});

test("the count, the total where it is known, and the first and last dates in any order", () => {
  const rows = [row(2), row(0), row(1)];
  assert.equal(heldSentence(rows, 3412), "The list holds 3 of 3,412 events, 4 Mar 2025 to 6 Mar 2025.");
  assert.equal(heldSentence(rows, 13, true), "The list holds 3 of at least 13 events, 4 Mar 2025 to 6 Mar 2025.");
  assert.equal(heldSentence(rows), "The list holds 3 events, 4 Mar 2025 to 6 Mar 2025.");
  assert.equal(heldSentence([row(0)]), "The list holds 1 event, 4 Mar 2025.");
  assert.equal(heldSentence([], 9), "The list holds 0 of 9 events.");
});

test("the note stands alone under the header, and a whole list has none", () => {
  const lines = eventsToCsv(
    [row(0)],
    undefined,
    "The list holds 1 of 2 events, 4 Mar 2025. Later events are left out.",
  ).split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[1], ',,"The list holds 1 of 2 events, 4 Mar 2025. Later events are left out.",,,,,,');
  assert.equal(eventsToCsv([row(0)]).split("\r\n").length, 2);
});

test("Token Flows names the side its signs are counted from, and stays plain where the protocol has none", () => {
  const head = (...protocols) =>
    eventsToCsv(protocols.map((protocol, i) => ({ ...row(i), context: { protocol, data: {} } })))
      .split("\r\n")[0]
      .split(",")[4];
  assert.equal(head("fluid"), "Token Flows (+ to the wallet)");
  assert.equal(head("morpho"), "Token Flows (+ into the position)");
  for (const family of ["compound", "liquity-v2-troves", "ebisu", "asymmetry", "basedollar"])
    assert.equal(head(family), "Token Flows (+ to the wallet)", family);
  assert.equal(head("other"), "Token Flows");
  assert.equal(head("fluid", "llamalend"), "Token Flows (+ to the wallet)");
  assert.equal(head("fluid", "compound"), "Token Flows (+ to the wallet)");
  assert.equal(head("fluid", "morpho"), "Token Flows");
  assert.equal(head("fluid", "other"), "Token Flows");
  assert.equal(head("other", "fluid"), "Token Flows");
  for (const family of ["aave-v3", "spark", "maple", "compound-v2", "compound-v3"])
    assert.ok(timelineCsvHeader(family).includes(",Token Flows (+ to the wallet),"), family);
});

test("a family's file carries the note too, in its Action column", () => {
  const lines = eventsToCsv([], "maple", "The list holds 0 of 9 events.").split("\r\n");
  assert.equal(lines.length, 2);
  assert.equal(lines[1].split(",")[2], "The list holds 0 of 9 events.");
});

test("a signed amount's heading says what its sign means, and the values keep theirs", () => {
  const read = (family, protocol, data) => {
    const [head, line] = eventsToCsv([{ ...row(0), context: { protocol, data } }], family).split("\r\n");
    const cells = (l) => [...l.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map((m) => m[1] ?? m[2]);
    const names = cells(head);
    const values = cells(line);
    assert.equal(values.length, names.length, family);
    return (name) => {
      assert.ok(names.includes(name), `${family}: ${name}`);
      return values[names.indexOf(name)];
    };
  };
  const v3 = read("compound-v3", "compound", { eventType: "withdraw", assetSymbol: "USDC", assetsDelta: "-5" });
  assert.equal(v3("Amount (change to the base or collateral balance)"), "-5");
  const v2 = read("compound-v2", "compound-v2", { eventType: "redeem", assetsDelta: "-5", cTokensDelta: "-9" });
  assert.equal(v2("Amount (change to the supply or the debt)"), "-5");
  assert.equal(v2("cTokens (change to the balance)"), "-9");
  const maple = read("maple", "maple", { eventType: "withdraw", assetsDelta: "-5", sharesDelta: "-4" });
  assert.equal(maple("Assets (+ deposited, - withdrawn)"), "-5");
  assert.equal(maple("Shares (change to the wallet's balance)"), "-4");
  for (const family of ["aave-v3", "spark"]) assert.ok(timelineCsvHeader(family).includes(",Amount,"), family);
});
