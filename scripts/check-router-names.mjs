// The two Polaris routers are named "Fee router" and "Zap router" (ui-jobs 941).
// Fails on a lowercase "fee router" or "zap router" in lib/polaris,
// components/protocol/polaris and the shared rail map (lib/shared/rail-map,
// components/shared/rail-map). Identifiers (zap_router, POLARIS_ZAP_ROUTER) have no space and pass.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["lib/polaris", "components/protocol/polaris", "lib/shared/rail-map", "components/shared/rail-map"];
const BAD = /\b(zap|fee) router/g;

const files = [];
const walk = (dir) => {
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
    });
}

if (hits.length) {
  console.error(hits.join("\n"));
  console.error(`check-router-names: ${hits.length} lowercase router name(s).`);
  process.exit(1);
}
console.log(`check-router-names: ok (${files.length} files).`);
