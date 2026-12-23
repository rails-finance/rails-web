// /start's coin lists read the vault index, so `next build` does not render them
// (lib/start/tree.ts, builtPaths).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith("file:") && url.endsWith(".json"))
    return { format: "module", shortCircuit: true, source: "export default " + readFileSync(fileURLToPath(url), "utf8") };
  return next(url, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const T = await import("../../lib/start/tree.ts");

const built = T.builtPaths().map((p) => p.join("/"));

test("no path that reads the vault index is built ahead, and each still resolves", () => {
  for (const path of built) {
    const leaf = T.resolveStartPath(path === "" ? [] : path.split("/"))?.leaf;
    assert.ok(leaf?.kind !== "coins" && leaf?.kind !== "asset", `/start/${path} would read the index in the build`);
  }
  for (const door of ["asset", "browse/earning", "learn/earning"])
    for (const group of ["stablecoins", "eth", "btc"]) {
      const path = `${door}/${group}`;
      assert.ok(!built.includes(path), `${path} is built ahead`);
      assert.equal(T.resolveStartPath(path.split("/"))?.leaf?.kind, "coins", `${path} does not resolve`);
    }
});

test("every other path the tree holds is still built ahead", () => {
  for (const path of [
    "",
    "asset",
    "browse/earning",
    "learn/earning",
    "browse/borrowing/eth",
    "browse/risk/liquidations",
  ])
    assert.ok(built.includes(path), `/start/${path} is no longer built ahead`);
});
