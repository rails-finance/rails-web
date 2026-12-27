// Every Polaris read takes its address from lib/polaris/reads.ts, whose helpers
// require the deployment: rails-server answers a call that names none with the
// August testnet's data and a 200, so a page of another testnet would show it
// as its own. Fails on any other file that spells a Polaris api path in a
// string it could fetch, and on a deployment's api id outside its record. A
// receipt's "GET /api/polaris/…" and a comment name a route without reading it.
// The contracts' addresses follow the same rule, below.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const READS = "lib/polaris/reads.ts";
const RECORD = "lib/polaris/deployments.ts";
const PATH = /["'`](?:\$\{[^}]*\}|https?:\/\/[^"'`/]*)*\/?api\/(?:chain\/)?polaris\b/;
/** Where a testnet's id and addresses are written: its record, or the switch
 *  that opens the next one. */
const SWITCH = "lib/polaris/testnet.ts";
const ID = /["'`]sepolia-\d{4}-\d{2}["'`]/;

const files = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
  }
};
["app", "components", "hooks", "lib"].forEach(walk);

const hits = [];
for (const f of files) {
  readFileSync(f, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (f !== READS && PATH.test(line) && !/\bfrom ["']/.test(line))
        hits.push(`${f}:${i + 1}: a Polaris api path. Build it with polarisApiUrl or polarisChainUrl (${READS}).`);
      if (f !== RECORD && f !== SWITCH && ID.test(line))
        hits.push(`${f}:${i + 1}: a deployment's id. Read it from its record (${RECORD}).`);
    });
}
// A contract's address is its deployment's (lib/polaris/contracts.ts), taken
// through the record a page was given. The August record is named where a page
// or an entry is about the August testnet, and where its artwork is filed.
const CONTRACTS = "lib/polaris/contracts.ts";
const ABOUT_AUGUST = (f) =>
  [RECORD, "lib/shared/protocols.ts", "lib/polaris/token-rings.ts"].includes(f) ||
  f.startsWith("app/(app)/sepolia/polaris/");
// ETH has no contract: the zero address and 0xee…ee stand for it anywhere.
const WRITTEN_OUT = /["'`]0x(?!0{40}|e{40})[0-9a-f]{40}["'`]/i;
for (const f of files) {
  if (!/polaris|wallet/i.test(f) && f !== "lib/shared/protocols.ts") continue;
  const src = readFileSync(f, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
  if (/polaris/i.test(f) && f !== CONTRACTS && f !== SWITCH && WRITTEN_OUT.test(src))
    hits.push(`${f}: an address written out. It belongs in a deployment's contracts (${CONTRACTS}).`);
  if (f !== CONTRACTS && f !== RECORD && /\bAUGUST_CONTRACTS\b/.test(src))
    hits.push(`${f}: the August contracts by name. Read them from the record the page was given.`);
  if (/\bPOLARIS_2026_08\b/.test(src) && !ABOUT_AUGUST(f))
    hits.push(`${f}: the August record by name. Take the record the page or the request names.`);
}

if (hits.length) {
  console.error(hits.join("\n"));
  console.error(`check-polaris-reads: ${hits.length} to fix.`);
  process.exit(1);
}
console.log(`check-polaris-reads: ok (${files.length} files).`);
