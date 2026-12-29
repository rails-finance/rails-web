// The receipts of every other Stability Pool surface (ui-jobs 1319): Liquity V2
// and its forks, Polaris's deposits and Floor Loans, the sBOLD vault and the pool
// depth table. Read in scripts/test/pool-receipts.render.mjs, through tsx for the
// `@/` imports. Liquity V1's are in liquity-v1-pool-receipts.test.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PAGES = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "--no-warnings", "scripts/test/pool-receipts.render.mjs"], {
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }),
);

test("every operand a pool receipt's formula names is listed under it", () => {
  const short = PAGES.flatMap(({ page, receipts }) =>
    receipts.filter((r) => r.untraced.length).map((r) => `${page}: "${r.formula}" lacks ${r.untraced.join(", ")}`),
  );
  assert.deepEqual(short, []);
});

test("each surface was read, with formulas on it", () => {
  for (const kind of [
    / event /,
    / liquidations$/,
    / note$/,
    /^(asymmetry|ebisu|open) card$/,
    /^(asymmetry|ebisu|open) since the last event$/,
    /^polaris deposit event /,
    /^polaris deposit card$/,
    /^polaris deposit since /,
    /^polaris loan event /,
    /^polaris loan card$/,
    /^polaris loan since /,
    /^sbold /,
    /^pool depth$/,
  ]) {
    const read = PAGES.filter((p) => kind.test(p.page));
    assert.ok(
      read.some((p) => p.receipts.some((r) => r.formula)),
      String(kind),
    );
  }
});
