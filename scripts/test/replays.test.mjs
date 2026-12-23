// The checks in scripts/verify that need no server, browser or network: the
// Lifetime flows replays against their recorded histories, the flow
// classifiers, the grouping, price-series, threshold and market-note rules.
// They stay beside their fixtures and run here, so run-all.mjs leaves them out
// (IN_NPM_TEST in scripts/verify/lib/in-npm-test.mjs). One process loads tsx
// once for all of them.
// One alone: npm run verify:ts scripts/verify/<file>.ts
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { IN_NPM_TEST } from "../verify/lib/in-npm-test.mjs";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

// The comparison with rails-server's fixtures is the suite's (SUITE_TOO there).
process.env.SERVER_REPO = "none";

const VERIFY = join(import.meta.dirname, "..", "verify");

for (const file of IN_NPM_TEST.filter((f) => f.endsWith(".ts"))) await import(join(VERIFY, file));

// The plain scripts end their process with the verdict, so each has its own.
test("the plain scripts pass", { concurrency: true }, async (t) => {
  await Promise.all(
    IN_NPM_TEST.filter((f) => f.endsWith(".mjs")).map((file) =>
      t.test(file, async () => {
        const { code, out } = await new Promise((done) =>
          execFile(process.execPath, [join(VERIFY, file)], { maxBuffer: 1 << 26 }, (err, stdout, stderr) =>
            done({ code: err ? (err.code ?? err.signal) : 0, out: stdout + stderr }),
          ),
        );
        assert.equal(
          code,
          0,
          out
            .split("\n")
            .filter((l) => /FAIL|Error/.test(l))
            .join("\n") || out.slice(-2000),
        );
      }),
    ),
  );
});
