// lib/shared/dev-origins.ts: the hosts `next dev` serves its scripts to, from
// RAILS_DEV_ORIGINS, and next.config.ts passing them on. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { devOrigins } from "../../lib/shared/dev-origins.ts";

test("unset or empty, the config holds no host and Next allows localhost alone", () => {
  assert.equal(devOrigins({}), undefined);
  assert.equal(devOrigins({ RAILS_DEV_ORIGINS: "" }), undefined);
  assert.equal(devOrigins({ RAILS_DEV_ORIGINS: " , " }), undefined);
});

test("hostnames are split at commas and trimmed", () => {
  assert.deepEqual(devOrigins({ RAILS_DEV_ORIGINS: "mac.local, 192.0.2.7," }), ["mac.local", "192.0.2.7"]);
});

test("a pattern is refused", () => {
  assert.throws(() => devOrigins({ RAILS_DEV_ORIGINS: "mac.local,*.local" }), /"\*\.local" is a pattern/);
});

test("next.config.ts reads the hosts from the environment and names none", () => {
  const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /allowedDevOrigins: devOrigins\(process\.env\),/);
});
