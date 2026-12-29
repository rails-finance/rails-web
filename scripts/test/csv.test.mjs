// The site's one CSV writer (lib/shared/csv.ts, ui-jobs 1312): text a
// spreadsheet could run is marked, a signed number stays a number, and the
// static check that keeps a page from writing its own.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { csvFaults } from "../check-csv.mjs";

registerAppResolver();
const { csvCell, csvFile, csvFileName } = await import("../../lib/shared/csv.ts");

test("text a spreadsheet could run is marked as text", () => {
  for (const s of [
    "=1+1",
    "@SUM(A1)",
    "+A1",
    "-A1",
    "-USD",
    "--1",
    "-1+2",
    "-12.5 USDC",
    "   =A1",
    "\u00a0=A1",
    "\u200b=A1",
    "\ufeff=A1",
    "\t5",
    "\tUSDC",
    "\uff1dA1",
    "\uff0bA1",
    "\uff0dA1",
    "\uff20A1",
  ])
    assert.equal(csvCell(s), `'${s}`, JSON.stringify(s));
  assert.equal(csvCell("\rUSDC"), '"\'\rUSDC"');
  assert.equal(csvCell("\n=A1"), "\"'\n'=A1\"");
});

test("a signed number stays a number, as text or as a number", () => {
  for (const s of ["-12.5", "-0.000001", "+3", "-3", "0", "-.5", "-5.", "-1e-8", "+2E+10", "-12.5%"])
    assert.equal(csvCell(s), s);
  assert.equal(csvCell("-1,234.5"), '"-1,234.5"');
  assert.equal(csvCell(-12.5), "-12.5");
  assert.equal(csvCell(-1e-7), "-0.0000001");
  assert.equal(csvCell(1.234567890123e-15), "0.000000000000001234567890123");
  assert.equal(csvCell(1e-21), "0.000000000000000000001");
  assert.equal(csvCell(-1.5e21), "-1500000000000000000000");
  assert.equal(csvCell(-Infinity), "'-Infinity");
});

test("the guard goes on before the quoting", () => {
  assert.equal(csvCell("=A1,B1"), '"\'=A1,B1"');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
});

test("each part of a joined cell is marked, whichever way the spreadsheet splits", () => {
  assert.equal(csvCell("USDC +5; =A1 -3"), "USDC +5; '=A1 -3");
  assert.equal(csvCell("USDC;=A1"), "USDC;'=A1");
  assert.equal(csvCell("=A1; @B1; WETH -2"), "'=A1; '@B1; WETH -2");
  assert.equal(csvCell("USDC;  \uff1dA1"), "USDC;  '\uff1dA1");
  assert.equal(csvCell("USDC\n=A1"), '"USDC\n\'=A1"');
  assert.equal(csvCell("USDC\t=A1"), "USDC\t'=A1");
  assert.equal(csvCell("USDC 5; =A1,B1"), '"USDC 5; \'=A1,B1"');
  for (const s of ["5; -12.5; +3", "USDC +5; WETH -2", "a;", "a; b"]) assert.equal(csvCell(s), s);
});

test("a timeline's movements cell marks a second symbol that opens like a formula", async () => {
  const { eventsToCsv } = await import("../../lib/shared/events-to-csv.ts");
  const flow = (symbol, direction) => ({
    token: "0xt",
    tokenSymbol: symbol,
    tokenDecimals: 0,
    amount: "5",
    amountFormatted: 5,
    direction,
  });
  const text = eventsToCsv([
    {
      id: "0x1-1",
      txHash: "0x1",
      blockNumber: 1,
      timestamp: 1741046400,
      wallet: "0xw",
      etherscanUrl: "",
      actionType: "supply",
      actionLabel: "Supply",
      flows: [flow("USDC", "in"), flow("=A1", "out")],
      context: { protocol: "other", data: {} },
    },
  ]);
  assert.match(text, /USDC [^;]*; '=A1 /);
});

test("other cells pass as they are", () => {
  for (const s of ["USDC", "USD\u20ae0", "a=b", "PT-sUSDe-27MAR2025", "0xabc", "'quoted", ""])
    assert.equal(csvCell(s), s);
  assert.deepEqual([null, undefined, true, false, 0].map(csvCell), ["", "", "true", "false", "0"]);
  assert.equal(csvCell("a\rb"), '"a\rb"');
});

test("a header that carries a symbol is guarded and quoted like any cell", () => {
  assert.equal(csvFile(["=A1", "amount_a,b"], [["-1", "=x"]]), "'=A1,\"amount_a,b\"\n-1,'=x");
  assert.equal(csvFile(["a"], [[1], [2]], "\r\n"), "a\r\n1\r\n2");
});

test("a file's name holds no path, no control and no formula sign", () => {
  assert.equal(csvFileName("aave-v3-core-USDC-history.csv"), "aave-v3-core-USDC-history.csv");
  assert.equal(csvFileName("USD\u20ae0-vault-1.csv"), "USD\u20ae0-vault-1.csv");
  assert.equal(csvFileName("=cmd|x-vault-1.csv"), "cmd-x-vault-1.csv");
  assert.equal(csvFileName("../../a/b.csv"), "a-b.csv");
  assert.equal(csvFileName("a\u202evsc.exe\r\n.csv"), "a-vsc.exe-.csv");
});

test("the check refuses a page's own serialiser", () => {
  const faults = (s, f) => csvFaults(s, f).map((x) => x.what);
  assert.deepEqual(faults('const csvCell = (t) => `"${t.replace(/"/g, \'""\')}"`;'), [
    "quotes doubled by hand",
    "a second CSV serialiser",
  ]);
  for (const s of ["const csvCell = 1", "function toCsv() {}", "function escapeCsv() {}", "const textCell = 1"])
    assert.deepEqual(faults(s), ["a second CSV serialiser"], s);
  assert.deepEqual(faults("return rows.join() as CsvFile;"), ["a cast to CsvFile"]);
  assert.deepEqual(faults("return rows as unknown as CsvFile;"), ["a cast to CsvFile"]);
  assert.deepEqual(faults('new Blob([x], { type: "text/csv" })'), ['a "text/csv" writer']);
  assert.deepEqual(faults('new Blob([x], { type: "text/csv" })', "components/shared/section-menu.tsx"), []);
  assert.deepEqual(faults("// const csvCell = 1\nfunction hubCsv(): CsvFile { return csvFile(head, rows); }"), []);
  assert.equal(csvFaults("\n/* a\n */\nconst csvCell = 1")[0].line, 4);
});
