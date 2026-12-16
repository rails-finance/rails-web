// The explorer roster's scope note counts what each surface lists (ui-jobs 1040): the home
// directory and the chooser hide a testnet's explorers while "Include testnets" is off, so they
// count the shown chains (the default); /protocols and /start list every chain whatever the
// switch says (decision 0070), so they count every chain (`allChains`). A surface on the wrong
// side reads "Showing all N explorers" over a different number of tiles.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const call = (file) => {
  const m = readFileSync(path.join(REPO, file), "utf8").match(/useScopedRoster\(([^)]*)\)/);
  assert.ok(m, `${file} calls useScopedRoster`);
  return m[1].trim();
};

test("every chain is counted where every chain is listed: /protocols and /start", () => {
  assert.equal(call("components/protocols/protocol-index.tsx"), "{ allChains: true }");
  assert.equal(call("components/start/explorer-picker.tsx"), "{ allChains: true }");
});

test("the shown chains are counted where a testnet waits for the switch: home and the chooser", () => {
  assert.equal(call("components/home/protocol-row.tsx"), "");
  assert.equal(call("components/nav/explorer-chooser.tsx"), "");
});
