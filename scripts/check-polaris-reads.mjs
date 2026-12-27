// Every Polaris read takes its address from lib/polaris/reads.ts, whose helpers
// require the deployment: rails-server answers a call that names none with the
// August testnet's data and a 200, so a page of another testnet would show it
// as its own. Fails on any other file that spells a Polaris api path in a
// string it could fetch, and on a deployment's api id outside its record. A
// receipt's "GET /api/polaris/…" and a comment name a route without reading it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const READS = "lib/polaris/reads.ts";
const RECORD = "lib/polaris/deployments.ts";
const PATH = /["'`](?:\$\{[^}]*\}|https?:\/\/[^"'`/]*)*\/?api\/(?:chain\/)?polaris\b/;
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
      if (f !== RECORD && ID.test(line))
        hits.push(`${f}:${i + 1}: a deployment's id. Read it from its record (${RECORD}).`);
    });
}
// The August contracts' own names. A page may take them from the catalog only
// while there is one testnet to be about; the record carries them for a second.
const OF_AUGUST =
  /\b(POLARIS_(MARKET_CONFIG|CORE|VENUES|WETH|SWAP_ROUTER|SURPLUS_POOL)|PETH|FPETH|VPETH|SVPETH|POLAR|isPolarisProtocolAddress)\b/;
if (!/POLARIS_TESTNET: PolarisDeployment \| null = null;/.test(readFileSync(RECORD, "utf8")))
  for (const f of files)
    if (
      f !== RECORD &&
      /polaris/i.test(f) &&
      !f.endsWith("asset-catalog.ts") &&
      OF_AUGUST.test(readFileSync(f, "utf8"))
    )
      hits.push(
        `${f}: an August contract from the catalog, on a page a second testnet draws. Read it from the record.`,
      );

if (hits.length) {
  console.error(hits.join("\n"));
  console.error(`check-polaris-reads: ${hits.length} to fix.`);
  process.exit(1);
}
console.log(`check-polaris-reads: ok (${files.length} files).`);
