// Which explorers a source file serves, for check:standard's reading of the
// `{ off, standard }` and `{ none, standard }` opt-outs (rails-ops ui-jobs
// 1006), read off the import graph. Kept free of the repo's modules so the
// unit tests can run it on fixtures.
//
// A roster entry's route directory (`app/(<group>)/<chain>/<slug>/`) is where
// its pages start; a file serves every explorer whose route files reach it
// through static imports, re-exports and dynamic `import()`. A file no route
// reaches serves no explorer, and an opt-out in it fails the check unless
// NO_EXPLORER names it: a page no explorer owns.

/** Files whose pages belong to no explorer: sBOLD's pages (ui-jobs 765),
 *  the home page's embed and the wallet page. */
export const NO_EXPLORER = [
  "components/vaults/sbold-",
  "app/(app)/ethereum/vaults/sbold",
  "components/home/",
  "components/wallet/",
];

const SPEC =
  /(?:^|[\s;])(?:import|export)\s([^;]*?)\sfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm;
const EXT = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

/** An import or re-export clause that brings in types alone (`import type`,
 *  `export type … from`, or braces whose every name is `type`): it draws
 *  nothing, so it is no edge of the render graph. */
export function typeOnly(clause) {
  const c = clause.trim();
  if (/^type\s/.test(c)) return true;
  const braces = c.match(/^\{([^}]*)\}$/);
  if (!braces) return false;
  const names = braces[1]
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
  return names.length > 0 && names.every((n) => /^type\s/.test(n));
}

/** The repo files `file` imports to draw them: type-only imports are left out.
 *  `has(path)` tells whether a file exists. */
export function importsOf(file, src, has) {
  const out = new Set();
  for (const m of src.matchAll(SPEC)) {
    if (m[1] != null && typeOnly(m[1])) continue;
    const spec = m[2] ?? m[3] ?? m[4];
    let base;
    if (spec.startsWith("@/")) base = spec.slice(2);
    else if (spec.startsWith(".")) base = normalize(`${file.slice(0, file.lastIndexOf("/") + 1)}${spec}`);
    else continue;
    const hit = EXT.map((e) => base + e).find(has);
    if (hit) out.add(hit);
  }
  return out;
}

function normalize(path) {
  const parts = [];
  for (const p of path.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  return parts.join("/");
}

/** The roster id whose route directory holds `file`, or null.
 *  `routes` maps an href (`/ethereum/liquity-v2`) to its id. */
export function routeIdOf(file, routes) {
  const m = file.match(/^app\/\([^)]+\)(\/.*)$/);
  if (!m) return null;
  let best = null;
  for (const [href, id] of Object.entries(routes))
    if (m[1].startsWith(`${href}/`) && (!best || href.length > best.href.length)) best = { href, id };
  return best?.id ?? null;
}

/**
 * Every file's explorers: `sources` maps each repo file to its text, `routes`
 * an href to its roster id. Returns a Map from file to a sorted id list.
 */
export function explorersByFile(sources, routes) {
  const has = (p) => sources.has(p);
  const graph = new Map();
  for (const [file, src] of sources) graph.set(file, importsOf(file, src, has));
  const reach = new Map();
  for (const file of sources.keys()) {
    const id = routeIdOf(file, routes);
    if (!id) continue;
    const stack = [file];
    const seen = new Set(stack);
    while (stack.length) {
      const f = stack.pop();
      (reach.get(f) ?? reach.set(f, new Set()).get(f)).add(id);
      for (const g of graph.get(f) ?? []) {
        if (seen.has(g)) continue;
        seen.add(g);
        stack.push(g);
      }
    }
  }
  return new Map([...reach].map(([f, ids]) => [f, [...ids].sort()]));
}

/** Shared cards an explorer imports and never draws: the render gate is a prop
 *  or a provider the import graph cannot see. Each entry names the gate, read
 *  in the explorer's code. */
export const NOT_DRAWN = [
  {
    file: "components/shared/timeline-run-card.tsx",
    ids: ["lido-lend", "sky-savings"],
    why: "ChainTruthTimeline draws a run card only for `runs` or a `folderRegister`, and neither page passes one. Re-read if the page changes.",
  },
  {
    file: "components/shared/flow-moment-card.tsx",
    ids: ["sky-savings", "yearn"],
    why: "ChainTruthTimeline draws the moment card only under a FlowFocusContext provider, and neither page mounts one. Re-read if the page changes.",
  },
  {
    file: "components/shared/timeline-boundary-card.tsx",
    ids: ["aave-v4", "aave-v4-base", "lido-lend", "sky-savings"],
    why: "ChainTruthTimeline draws the boundary card from a `boundary` prop or a history `window`, and neither is passed. Re-read if the page changes.",
  },
];

/** The explorers `file` serves: its importers' ids, [] for a file NO_EXPLORER
 *  names, or null where no route reaches it. */
export function idsForFile(file, byFile, noExplorer = NO_EXPLORER, notDrawn = NOT_DRAWN) {
  const ids = byFile.get(file);
  if (ids?.length) {
    const skip = new Set(notDrawn.filter((n) => n.file === file).flatMap((n) => n.ids));
    return ids.filter((id) => !skip.has(id));
  }
  return noExplorer.some((p) => file.startsWith(p)) ? [] : null;
}

/** A NOT_DRAWN entry with no reason, or naming an explorer the graph does not
 *  give its file, fails: it would hide nothing, or hide it without a cause. */
export function notDrawnErrors(byFile, notDrawn = NOT_DRAWN) {
  const errors = [];
  for (const { file, ids, why } of notDrawn) {
    if (typeof why !== "string" || !why.trim())
      errors.push(`NOT_DRAWN entry for ${file} has no reason: name the render gate the page does not open.`);
    const mapped = new Set(byFile.get(file) ?? []);
    for (const id of ids)
      if (!mapped.has(id))
        errors.push(
          `NOT_DRAWN lists ${id} for ${file}, and no route of ${id} imports it now: remove it from NOT_DRAWN in scripts/lib/standard-places.mjs.`,
        );
  }
  return errors;
}
