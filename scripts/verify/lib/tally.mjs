// A verifier's count of checks passed, failed and not checked, and the lines
// and exit code it ends with. run-all reads a run whose exit code is 2 as a
// SKIP only where a line starts "INCOMPLETE" (lib/run-outcome.mjs), so a run
// with a check it could not make closes on one that names what was left.
//
//   const { check, skip, end } = tally();
//   check("1. the bars are drawn", bars > 0, `${bars}`);
//   skip("2. the wallet", "answered 502");
//   end();

export function tally(log = console.log) {
  let passed = 0;
  let failed = 0;
  const left = [];
  const check = (label, ok, detail = "") => {
    if (ok) passed++;
    else failed++;
    log(`${ok ? "  ✓" : "  ✗ FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
    return ok;
  };
  const skip = (label, why) => {
    left.push(label);
    log(`  · NOT CHECKED ${label} — ${why}`);
  };
  /** Print the closing lines and return the exit code: 1 where a check failed,
   *  2 where one was not made or none was, else 0. */
  const close = () => {
    log(`\n${passed} passed, ${failed} failed${left.length ? `, ${left.length} not checked` : ""}`);
    if (left.length) log(`INCOMPLETE — not checked: ${left.join("; ")}`);
    return failed ? 1 : left.length || passed === 0 ? 2 : 0;
  };
  return { check, skip, close, end: () => process.exit(close()) };
}
