// The rules behind `check:standard` (rails-ops ui-jobs 1005 and 1006), kept
// free of the repo's modules so the unit tests can run them on fixtures.

/** The S rows of rails-ops `reference/liquity-v2-standard.md`: each is a
 *  `### S<n>. <title>  <anatomy codes>` heading with an "Applies to" line. */
export function parseReferenceRows(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const h = line.match(/^### (S\d+)\. (.*)$/);
    if (h) {
      rows.push({ id: h[1], title: h[2].split(/\s{2,}/)[0].trim(), applies: "" });
      continue;
    }
    const a = line.match(/^- Applies to: (.*)$/);
    if (a && rows.length && !rows[rows.length - 1].applies) rows[rows.length - 1].applies = a[1];
  }
  return rows;
}

/** The text of lib/shared/standard-rows.ts for the reference's rows. */
export function rowsModule(rows) {
  const lines = rows.map((r) => `  ${r.id}: ${JSON.stringify(r.title)},`);
  return `// Generated from rails-ops reference/liquity-v2-standard.md by
// \`npm run check:standard -- --write-rows\`. Do not edit by hand.

export const STANDARD_ROWS = {
${lines.join("\n")}
} as const;

export type StandardRow = keyof typeof STANDARD_ROWS;
`;
}

const isReason = (v) => typeof v === "string" && v.trim() !== "";

/**
 * Every failure of the manifest, as messages.
 *   docRows      S ids in the reference, in order
 *   rowIds       S ids in lib/shared/standard-rows.ts
 *   manifest     { [rosterId]: { [S]: true | { na } | { gap } } }
 *   rosterIds    every id in lib/shared/protocols.ts
 *   onSiteIds    the ids on the site (not `unlaunched`)
 *   optOuts      [{ where, ids, row, reason, kind }]: a `{ off, standard }`
 *                (the feature is not built yet) or `{ none, standard }` (the
 *                surface has none by design, row 3.80) found at `where`
 *                (file:line), in a file serving `ids`
 *   conflicts    [{ id, row, where, count }]: opt-outs of a row the manifest marks
 *                true, standing as findings until the feature is turned on or
 *                the entry ruled (`where` is the file, `count` the opt-outs
 *                in it citing the row); the count must hold exactly
 */
export function checkStandard({ docRows, rowIds, manifest, rosterIds, onSiteIds, optOuts = [], conflicts = [] }) {
  const errors = [];
  const doc = new Set(docRows);
  const known = new Set(rowIds);
  const roster = new Set(rosterIds);

  for (const s of docRows) {
    if (!known.has(s)) {
      errors.push(
        `${s} is in the reference and not in lib/shared/standard-rows.ts: run \`npm run check:standard -- --write-rows\`, then add a { gap: "<checklist row>" } entry for ${s} to every explorer in lib/shared/standard.ts.`,
      );
    }
  }
  for (const s of rowIds) {
    if (!doc.has(s)) {
      errors.push(
        `${s} is in lib/shared/standard-rows.ts and not in the reference: run \`npm run check:standard -- --write-rows\` and remove ${s} from lib/shared/standard.ts.`,
      );
    }
  }

  for (const id of onSiteIds) {
    if (!manifest[id])
      errors.push(
        `${id} is on the site and has no entries: add one per S row, { gap: "unchecked" } where no row has read it.`,
      );
  }

  for (const [id, entries] of Object.entries(manifest)) {
    if (!roster.has(id))
      errors.push(
        `${id} is in the manifest and not on the roster (lib/shared/protocols.ts): remove it from the manifest, or add it to the roster.`,
      );
    const missing = docRows.filter((s) => !(s in entries));
    if (missing.length) {
      const shown =
        missing.length > 8 ? `${missing.slice(0, 8).join(", ")} and ${missing.length - 8} more` : missing.join(", ");
      errors.push(
        `${id} has no entry for ${shown}: add { gap: "<checklist row>" } for each; a new S row starts as a gap on every explorer.`,
      );
    }
    for (const [s, v] of Object.entries(entries)) {
      if (!doc.has(s)) {
        errors.push(
          `${id} has an entry for ${s}, which the reference does not define: remove it from lib/shared/standard.ts.`,
        );
        continue;
      }
      if (v === true) continue;
      if (v && typeof v === "object" && Object.keys(v).length === 1 && ("na" in v || "gap" in v)) {
        if (!isReason("na" in v ? v.na : v.gap))
          errors.push(`${id} ${s}: ${"na" in v ? "na" : "gap"} has an empty reason: write one.`);
        continue;
      }
      errors.push(`${id} ${s}: the entry must be true, { na: "<reason>" } or { gap: "<row>" }.`);
    }
  }

  errors.push(...checkOptOuts({ optOuts, manifest, rowIds, conflicts }).errors);
  return errors;
}

/** CONFLICTS, one entry per file and row with a count per explorer, flattened
 *  to one entry per explorer. A file and row listed twice fails: the second
 *  entry would replace the first's counts without a word. */
export function conflictEntries(grouped) {
  const errors = [];
  const seen = new Set();
  const entries = [];
  for (const { where, row, ids } of grouped) {
    const key = `${where} ${row}`;
    if (seen.has(key)) {
      errors.push(`CONFLICTS lists ${row} at ${where} twice: merge the two entries' explorers into one.`);
      continue;
    }
    seen.add(key);
    for (const [id, count] of Object.entries(ids)) entries.push({ id, row, where, count });
  }
  return { entries, errors };
}

const kindOf = (o) => o.kind ?? "off";

/**
 * The opt-outs against the manifest: a row that does not exist, an empty
 * reason, and an `{ off }` of a row the manifest marks true for an explorer
 * the file serves. A `{ none }` (a surface exception, standard row 3.80)
 * stands against a true row. A listed conflict whose count holds is returned in `standing` instead of
 * failing; a file holding more opt-outs of the row than listed fails, and so
 * does an entry that no longer occurs, so the list stays current.
 */
export function checkOptOuts({ optOuts, manifest, rowIds, conflicts = [] }) {
  const errors = [];
  const standing = [];
  const known = new Set(rowIds);
  // The opt-outs of a true row, by explorer, row and file.
  const hits = new Map();
  const fileOf = (where) => where.replace(/:\d+$/, "");
  for (const o of optOuts) {
    if (!known.has(o.row)) {
      errors.push(
        `${o.where}: { ${kindOf(o)} } cites ${o.row}, which is not an S row of the reference: name the row the feature serves.`,
      );
      continue;
    }
    if (!isReason(o.reason))
      errors.push(
        `${o.where}: { ${kindOf(o)} } for ${o.row} has an empty reason: write why ${kindOf(o) === "none" ? "the surface has none" : "the feature is off"}.`,
      );
    // A `{ none }` is a surface exception (standard row 3.80): it stands
    // against a true row.
    if (kindOf(o) === "none") continue;
    for (const id of o.ids) {
      if (manifest[id]?.[o.row] !== true) continue;
      const key = `${id} ${o.row} ${fileOf(o.where)}`;
      (hits.get(key) ?? hits.set(key, []).get(key)).push(o.where);
    }
  }
  const listed = new Map(conflicts.map((c) => [`${c.id} ${c.row} ${c.where}`, c]));
  for (const [key, wheres] of hits) {
    const [id, row] = key.split(" ");
    const c = listed.get(key);
    if (c && c.count === wheres.length) {
      standing.push(...wheres.map((w) => `${id} ${row} at ${w}`));
      continue;
    }
    for (const w of wheres)
      errors.push(
        c
          ? `${id} ${row} is true in the manifest, and ${fileOf(w)} switches it off ${wheres.length} times where CONFLICTS lists ${c.count} (${w}). Turn the feature on, or rule the entry; update the count only for an opt-out already ruled.`
          : `${id} ${row} is true in the manifest, and ${w} switches it off. Turn the feature on, make the opt-out a { none } where the surface has none by design, or make the entry a { gap } or { na } with its reason.`,
      );
  }
  for (const [key, c] of listed)
    if (!hits.has(key))
      errors.push(
        `CONFLICTS lists ${c.id} ${c.row} at ${c.where}, and no opt-out there cites it now: remove it from CONFLICTS in scripts/check-standard.mjs.`,
      );
  return { errors, standing };
}

const OFF_LITERAL =
  /\{\s*(off|none):\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)\s*,\s*standard:\s*"(S\d+)"\s*,?\s*\}/g;
const STANDARD_KEY = /\bstandard:\s*"S\d+"/g;

/** The `{ off, standard }` and `{ none, standard }` literals in a source
 *  file: the line, the kind, the row and the reason (a template literal's text outside its `${}`). `unread` holds the
 *  lines of a `standard: "S<n>"` no literal accounts for, an opt-out written
 *  in a shape the check cannot read. */
export function readOptOuts(src) {
  const lineAt = (i) => src.slice(0, i).split("\n").length;
  const found = [];
  const covered = [];
  for (const m of src.matchAll(OFF_LITERAL)) {
    const quote = m[2][0];
    let reason = m[2].slice(1, -1);
    if (quote === "`") reason = reason.replace(/\$\{[^}]*\}/g, "");
    found.push({ line: lineAt(m.index), kind: m[1], row: m[3], reason });
    covered.push([m.index, m.index + m[0].length]);
  }
  const unread = [];
  for (const m of src.matchAll(STANDARD_KEY)) {
    if (!covered.some(([a, b]) => m.index >= a && m.index < b)) unread.push(lineAt(m.index));
  }
  return { found, unread };
}

/** Entries by kind. An entry of another shape is left out: `checkStandard`
 *  names it. */
export function countEntries(manifest) {
  const counts = { true: 0, na: 0, gap: 0, unchecked: 0 };
  for (const entries of Object.values(manifest)) {
    for (const v of Object.values(entries ?? {})) {
      if (v === true) counts.true++;
      else if (!v || typeof v !== "object") continue;
      else if ("na" in v) counts.na++;
      else if ("gap" in v) counts[v.gap === "unchecked" ? "unchecked" : "gap"]++;
    }
  }
  return counts;
}

const STANDARD_ON = /\bstandard:\s*"S\d+"/;

/** Line `i` of `lines` holds an opt-out's reason: an `off:` or `none:`
 *  string (or the string Prettier wrapped under a bare key) with `standard: "S<n>"` on
 *  that line or the next. check:prose skips it: the reason is never shown. */
export function isOptOutReasonLine(lines, i) {
  const here = lines[i] ?? "";
  const keyed =
    /\b(?:off|none):\s*["'`]/.test(here) || (/\b(?:off|none):\s*$/.test(lines[i - 1] ?? "") && /^\s*["'`]/.test(here));
  return keyed && (STANDARD_ON.test(here) || STANDARD_ON.test(lines[i + 1] ?? ""));
}
