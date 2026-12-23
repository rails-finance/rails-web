// The chains the site has paused, read from PAUSED_CHAINS in lib/shared/chains.ts, for the verifiers.
// A paused chain serves its routes as the paused page (proxy.ts), so a check on
// one of its pages, or a read of its api, is skipped. Taking the chain out of the list brings
// every check back with no edit here.
//
// Parsed from the source text so a plain `node` verifier can read it without a TS loader.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "lib", "shared", "chains.ts"),
  "utf8",
);

/** `export const BASE_CHAIN_ID = 8453 satisfies ChainId;` → { BASE_CHAIN_ID: 8453 }. */
const CONSTS = Object.fromEntries(
  [...SRC.matchAll(/export const ([A-Z_]+_CHAIN_ID) = (\d+) satisfies ChainId/g)].map((m) => [m[1], Number(m[2])]),
);

/** Each registered chain's id → slug, from the CHAINS entries. */
const SLUGS = Object.fromEntries(
  [...SRC.matchAll(/\bid: (\d+),\s*name: "[^"]+",\s*slug: "([a-z-]+)"/g)].map((m) => [Number(m[1]), m[2]]),
);

if (Object.keys(CONSTS).length === 0 || Object.keys(SLUGS).length === 0)
  throw new Error("shown-chains.mjs: no chain ids or slugs parsed from lib/shared/chains.ts");

const listed = /export const PAUSED_CHAINS: readonly ChainId\[\] = \[([^\]]*)\]/.exec(SRC);
if (!listed) throw new Error("shown-chains.mjs: PAUSED_CHAINS not found in lib/shared/chains.ts");

/** The paused chain ids. */
export const PAUSED_CHAIN_IDS = listed[1]
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((name) => {
    const id = CONSTS[name] ?? Number(name);
    if (!Number.isFinite(id)) throw new Error(`shown-chains.mjs: cannot read ${name} in PAUSED_CHAINS`);
    return id;
  });

for (const id of PAUSED_CHAIN_IDS)
  if (!(id in SLUGS)) throw new Error(`shown-chains.mjs: paused chain ${id} has no slug in CHAINS`);

/** Whether a chain id is shown: every chain not in PAUSED_CHAINS. */
export const shownChain = (id) => !PAUSED_CHAIN_IDS.includes(Number(id));

/** The paused chains' slugs (`base`, `arbitrum`). */
export const PAUSED_SLUGS = Object.entries(SLUGS)
  .filter(([id]) => !shownChain(id))
  .map(([, slug]) => slug);

/** Whether a site path is on a shown chain: false for `/base/…`, `/coverage/base` or
 *  `/status/base` while Base is paused. Takes a path or a full URL. */
export function shownRoute(pathOrUrl) {
  const path = String(pathOrUrl).replace(/^https?:\/\/[^/]+/, "");
  const [, first, second] = path.split(/[/?#]/);
  const slug = first === "coverage" || first === "status" ? second : first;
  return !PAUSED_SLUGS.includes(slug);
}

/** Names the parts a verifier leaves unread because it found no example of them: their chain is paused,
 *  or `why`. The run then ends through `passExit`, which run-all reads as SKIP (run-outcome.mjs) and
 *  never as a PASS. */
const unread = [];
export function notChecked(parts, why = "its chain is paused (PAUSED_CHAINS, lib/shared/chains.ts)") {
  unread.push(parts);
  console.log(`NOT CHECKED — no live example, ${why}: ${parts}`);
}
/** The exit code of a run with no failure: 2, with its INCOMPLETE line, where a part went unchecked. */
export function passExit(checked) {
  if (unread.length === 0) return 0;
  console.log(`INCOMPLETE — not checked, no live example: ${unread.join("; ")}. The other ${checked} checks pass`);
  return 2;
}

/** The reason a verifier prints when it skips a check on a paused chain. */
export const pausedReason = (what) => `${what}: chain paused (PAUSED_CHAINS, lib/shared/chains.ts)`;
