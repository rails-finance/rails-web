// A browser harness for the tests that need a DOM (no jsdom in the repo):
// a .tsx entry bundled with tsx's esbuild and served from memory to
// Playwright's Chromium at http://dom.test/, every other request refused.
// `launch()` (or `launch("webkit")`) answers null where the browser cannot start, and the test skips;
// with REQUIRE_BROWSER=1 in the environment it throws instead.
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** globals.css's rule that hides a collapsed section's body. */
export function collapseRule() {
  const css = readFileSync(path.join(REPO, "app/globals.css"), "utf8");
  const m = css.match(/\[data-flows-collapsed="1"\][^{]*\{[^}]*\}/);
  if (!m) throw new Error("globals.css has no rule for a collapsed section's body");
  return m[0];
}

/** globals.css's rail map hover rules (ui-jobs 958): from their
 *  comment to the next blank line before a comment, or the file's end. */
export function railHoverRules() {
  const css = readFileSync(path.join(REPO, "app/globals.css"), "utf8");
  const at = css.indexOf("/* The rail map's hover");
  if (at < 0) throw new Error("globals.css has no rail map hover rules");
  const end = css.indexOf("\n\n/*", at);
  return css.slice(at, end < 0 ? undefined : end);
}

/** app/globals.css built with the utilities the files under `sources` use,
 *  each a path from app/. */
export async function stylesheet(sources) {
  const require = createRequire(path.join(REPO, "package.json"));
  const tailwind = require("@tailwindcss/postcss");
  const postcss = createRequire(require.resolve("@tailwindcss/postcss"))("postcss");
  const from = path.join(REPO, "app/globals.css");
  const css = readFileSync(from, "utf8").replace(
    '@import "tailwindcss";',
    `@import "tailwindcss" source(none);\n${sources.map((s) => `@source "${s}";`).join("\n")}`,
  );
  return (await postcss([tailwind()]).process(css, { from })).css;
}

/** A content .yaml file (content/<protocol>/*.yaml) as the module the app's loader makes of it. */
export const yamlContent = {
  name: "yaml-content",
  setup(build) {
    const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
    build.onLoad({ filter: /\.yaml$/ }, (args) => ({
      contents: `export default ${JSON.stringify(parseContent(readFileSync(args.path, "utf8")))};`,
      loader: "js",
    }));
  },
};

/** The entry (a path under scripts/test) bundled for the browser. */
export async function bundle(entry) {
  // tsx's own esbuild, found from tsx's real path (pnpm links it).
  const esbuild = createRequire(realpathSync(path.join(REPO, "node_modules/tsx/package.json")))("esbuild");
  const out = await esbuild.build({
    entryPoints: [path.join(REPO, "scripts/test", entry)],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    jsx: "automatic",
    absWorkingDir: REPO,
    tsconfig: path.join(REPO, "tsconfig.json"),
    define: { "process.env.NODE_ENV": '"production"' },
    // Next's modules read process.env beyond NODE_ENV; a page has none.
    banner: { js: 'var process = { env: { NODE_ENV: "production" } };' },
    logLevel: "silent",
    plugins: [yamlContent],
  });
  return out.outputFiles[0].text;
}

export async function launch(engine = "chromium") {
  const { [engine]: type } = await import(pathToFileURL(path.join(REPO, "node_modules/playwright/index.mjs")).href);
  try {
    return await type.launch();
  } catch (e) {
    if (process.env.REQUIRE_BROWSER === "1") {
      throw new Error(`REQUIRE_BROWSER=1 and ${engine} did not start: ${e instanceof Error ? e.message : e}`);
    }
    return null;
  }
}

/** A page at http://dom.test/ serving `html`, and `js` at /bundle.js;
 *  `stored` is the flows collapse store's value before anything runs.
 *  `json` answers other paths on the page's origin: its value for a path,
 *  served as JSON; any path it does not name is refused. `viewport`: the
 *  page's size, where the default (1280×720) is not the one under test.
 *  `origin`: https where the page needs a secure one (the clipboard). */
export async function openPage(
  browser,
  { html, js = "", stored, local = {}, json = {}, viewport, hasTouch, origin = "http://dom.test", query = "" },
) {
  const ctx = await browser.newContext({ ...(viewport && { viewport }), ...(hasTouch && { hasTouch }) });
  await ctx.route("**/*", (r) => {
    const url = r.request().url();
    if (url === `${origin}/${query}`) return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (url === `${origin}/bundle.js`) return r.fulfill({ contentType: "text/javascript; charset=utf-8", body: js });
    const path = url.startsWith(`${origin}/`) ? url.slice(origin.length) : null;
    if (path != null && Object.hasOwn(json, path))
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(json[path]) });
    return r.abort();
  });
  if (stored) await ctx.addInitScript((v) => localStorage.setItem("rails-flows-collapsed-v1", v), stored);
  // `local`: other localStorage entries, set before anything runs.
  for (const [k, v] of Object.entries(local)) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [k, v]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/${query}`);
  if (errors.length) throw new Error(`the page threw: ${errors.join("; ")}`);
  return { ctx, page };
}

/** A page shell: globals.css's collapse rule, `#root`, the bundle. */
export const shell = (rule) =>
  `<!doctype html><html><head><style>${rule}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
