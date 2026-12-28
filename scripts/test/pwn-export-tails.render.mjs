// The PWN fixtures as the page's loader shapes them, for the copy's tests. Run
// through tsx, with the condition the server modules it reads are built for.
import path from "node:path";
import { readFileSync } from "node:fs";

const { PWN_FIXTURE_NAMES, readPwnFixture } = await import("@/lib/pwn/position-page-fixture");

globalThis.fetch = () => Promise.reject(new Error("a fixture reads nothing"));
const out = {};
for (const name of PWN_FIXTURE_NAMES) {
  const file = path.join(process.cwd(), "scripts/fixtures/pwn-position-page", `${name}.json`);
  const wallet = JSON.parse(readFileSync(file, "utf8")).wallet.toLowerCase();
  const { tail, now } = await readPwnFixture(file, wallet);
  out[name] = { wallet, now, ...tail };
}
process.stdout.write(JSON.stringify(out));
