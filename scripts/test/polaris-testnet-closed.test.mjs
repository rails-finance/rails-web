// The new Polaris testnet's pages (app/(app)/sepolia/polaris-testnet) stand
// ahead of its contracts: while its record is null each answers 404, and no
// page, list or address on the site leads to one. Each route file is its
// August twin with the other record.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(path.join(REPO, f), "utf8");
const AUGUST = "app/(app)/sepolia/polaris";
const TWIN = "app/(app)/sepolia/polaris-testnet";
const ROUTE_FILE = /(^|\/)(page|layout|loading|not-found|opengraph-image|twitter-image)\.tsx$/;
const files = (dir) =>
  readdirSync(path.join(REPO, dir), { recursive: true })
    .map(String)
    .filter((f) => /\.tsx?$/.test(f))
    .sort();
const NULL_RECORD = /export const POLARIS_TESTNET: PolarisDeployment \| null = null;/;
const unopened = NULL_RECORD.test(read("lib/polaris/deployments.ts"));

test("the new testnet has every page the August one has, and no logic of its own", () => {
  assert.deepEqual(
    files(TWIN),
    files(AUGUST).filter((f) => ROUTE_FILE.test(f)),
  );
  for (const f of files(TWIN)) {
    const twin = read(`${TWIN}/${f}`);
    const august = read(`${AUGUST}/${f}`);
    const alias = `export { default } from "@/${AUGUST}/${f.replace(/\.tsx$/, "")}";`;
    if (twin.replace(/^"use client";\s*/, "").trim() === alias) {
      assert.ok(!august.includes("POLARIS_"), `${f}: a shared file names no record`);
      continue;
    }
    assert.equal(twin.replaceAll("POLARIS_TESTNET", "POLARIS_2026_08"), august, `${f}: not its twin`);
    assert.ok(!twin.includes("POLARIS_2026_08"), `${f}: names the August record`);
  }
});

test("a page with no record answers 404 and is never built", async () => {
  // `openPage`'s own source, run with `notFound` as Next throws it.
  const ts = (await import("typescript")).default;
  const src = read("components/protocol/polaris/pages/open-page.ts")
    .replace(/^import type[^;]*;$/gm, "")
    .replace(/^import \{ notFound \}[^;]*;$/m, 'const notFound = () => { throw new Error("NEXT_NOT_FOUND"); };')
    .replace(
      /^import \{ protocolForHref \}[^;]*;$/m,
      'const protocolForHref = (h) => (h === "/on/the-roster" ? {} : undefined);',
    );
  const js = ts.transpileModule(src, { compilerOptions: { module: 99, target: 9 } }).outputText;
  const { openPage } = await import("data:text/javascript," + encodeURIComponent(js));
  const page = openPage(null, () => assert.fail("built a page with no record"));
  assert.throws(() => page.Page({}), /NEXT_NOT_FOUND/);
  assert.deepEqual(page.generateMetadata({}), { title: "Not found", robots: { index: false } });
  assert.equal(
    openPage({ apiId: "x", basePath: "/on/the-roster" }, (d) => d.apiId),
    "x",
  );
  // A record set before its roster entry is not open either.
  const early = openPage({ apiId: "x", basePath: "/not/on-it" }, () => assert.fail("built a page off the roster"));
  assert.throws(() => early.Page({}), /NEXT_NOT_FOUND/);
  // The layout answers above the listings' loading boundary, so the status is 404.
  assert.match(
    read("components/protocol/polaris/pages/layout.tsx"),
    /const d = opened\(record\);\s+if \(!d\) notFound\(\);/,
  );
  assert.match(read(`${TWIN}/layout.tsx`), /polarisLayout\(POLARIS_TESTNET\)/);
  assert.ok(!existsSync(path.join(REPO, TWIN, "loading.tsx")));
});

test("while its record is null, nothing on the site leads to the new testnet", { skip: !unopened }, async () => {
  // The two lists that classify route files by name; neither draws a link.
  const LISTS = ["lib/shared/prov-preference-routes.ts", "lib/shared/prov-preference-off.ts"];
  const named = ["app", "components", "hooks", "lib", "content"]
    .flatMap((root) =>
      readdirSync(path.join(REPO, root), { recursive: true })
        .map((f) => `${root}/${f}`)
        .filter((f) => /\.(tsx?|ya?ml|json|mdx?)$/.test(f)),
    )
    .concat("proxy.ts", "next.config.ts")
    .filter((f) => !f.startsWith(`${TWIN}/`) && !LISTS.includes(f))
    .filter((f) =>
      read(f)
        .split("\n")
        .some((l) => /polaris-testnet/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l)),
    );
  assert.deepEqual(named, [], "names the address");
  // The record reaches a page only through the twin's files.
  const holders = ["app", "components", "hooks", "lib"]
    .flatMap((root) =>
      readdirSync(path.join(REPO, root), { recursive: true })
        .map((f) => `${root}/${f}`)
        .filter((f) => /\.tsx?$/.test(f)),
    )
    .filter(
      (f) => !f.startsWith(`${TWIN}/`) && f !== "lib/polaris/deployments.ts" && /POLARIS_TESTNET\b/.test(read(f)),
    );
  assert.deepEqual(holders, [], "takes the unopened record");
});
