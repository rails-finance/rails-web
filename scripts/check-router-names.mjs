// The two Polaris routers are named "Fee router" and "Swap router" (ui-jobs 941;
// the Swap router renamed from "Zap router" in ui-jobs 955). Fails on a
// lowercase "fee router" or "swap router", and on the old name "Zap router" in
// any case, in lib/polaris, components/protocol/polaris, the Polaris pages
// (app/(app)/sepolia/polaris), its api reader (lib/sources/api/polaris-peth.ts)
// and the shared rail map (lib/shared/rail-map, components/shared/rail-map).
// Identifiers (zap_router, POLARIS_SWAP_ROUTER) have no space and pass.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = [
  "lib/polaris",
  "components/protocol/polaris",
  "app/(app)/sepolia/polaris",
  "app/(app)/sepolia/polaris-testnet",
  "lib/sources/api/polaris-peth.ts",
  "lib/shared/rail-map",
  "components/shared/rail-map",
];
const BAD = /\b(swap|fee) router/g;
const OLD = /\bzap router/gi;

const files = [];
const walk = (dir) => {
  if (statSync(dir).isFile()) return void files.push(dir);
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx|mjs)$/.test(e.name)) files.push(p);
  }
};
ROOTS.forEach(walk);

const hits = [];
for (const f of files) {
  readFileSync(f, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const m of line.matchAll(BAD))
        hits.push(`${f}:${i + 1}: "${m[0]}" should read "${m[1][0].toUpperCase()}${m[1].slice(1)} router"`);
      for (const m of line.matchAll(OLD)) hits.push(`${f}:${i + 1}: "${m[0]}" should read "Swap router"`);
    });
}

if (hits.length) {
  console.error(hits.join("\n"));
  console.error(`check-router-names: ${hits.length} router name(s) to fix.`);
  process.exit(1);
}
console.log(`check-router-names: ok (${files.length} files).`);
