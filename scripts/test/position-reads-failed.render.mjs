// Run by scripts/test/position-reads-failed.test.mjs through tsx (the pages import through `@/`): the
// server half of each page in argv, with every read answering the status in argv, and what it did, printed as JSON.
// Also by scripts/test/fixture-pages.test.mjs: a page may carry its query, and what it asked for is printed with it.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as React from "react";

globalThis.React = React;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// The strings files, parsed as the app's loader parses them (scripts/yaml-loader.cjs).
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
Module._extensions[".css"] = () => {};
// Outside a request: `server-only` throws, and `next/headers` has no headers to read.
const headers = async () => new Headers({ host: "localhost", "x-forwarded-proto": "http" });
// Next's data cache needs a request as well: each read is made.
const STAND_IN = {
  "server-only": {},
  "next/cache": { unstable_cache: (read) => read },
  "next/headers": { headers, cookies: async () => new Map() },
};
const load = Module._load;
// `after` needs a request too: what a page leaves running is not waited for here.
Module._load = (id, ...rest) =>
  id === "next/server" ? { ...load(id, ...rest), after: () => {} } : (STAND_IN[id] ?? load(id, ...rest));

const status = Number(process.argv[2]);
// No read leaves this process, whatever the environment names.
for (const k of Object.keys(process.env)) if (/_URL$|RPC|_KEY$|_TOKEN$/.test(k)) delete process.env[k];
for (const k of ["RAILS_API_URL", "ALCHEMY_URL", "ENS_RPC_URL"]) process.env[k] = "http://127.0.0.1:1";
// At 200 the body is an empty list of the markets created since the census.
const body = status === 200 ? '{"markets":[],"indexedTo":null}' : "{}";
let asked = [];
globalThis.fetch = async (url, init) => {
  const { method = "GET", body: sent } = url instanceof Request ? url : (init ?? {});
  asked.push(`${method} ${url instanceof Request ? url.url : url}${typeof sent === "string" ? ` ${sent}` : ""}`);
  return new Response(body, { status, headers: { "content-type": "application/json" } });
};
console.error = console.warn = () => {};
// A read a page starts and does not wait for.
process.on("unhandledRejection", () => {});

/** Runs the async components of what a page drew, which are the server's: most routes are one. */
async function server(node) {
  if (Array.isArray(node)) return void (await Promise.all(node.map(server)));
  if (!node || typeof node !== "object" || !("props" in node)) return;
  if (node.type?.constructor?.name === "AsyncFunction") return server(await node.type(node.props));
  await server(node.props.children);
}

const out = [];
for (const [route, params, query = {}] of JSON.parse(process.argv[3])) {
  asked = [];
  const requests = asked;
  const did = (what) => out.push([route, what, requests]);
  try {
    const page = await import(path.join(REPO, "app/(app)/ethereum", route, "page.tsx"));
    const drawn = await page.default({ params: Promise.resolve(params), searchParams: Promise.resolve(query) });
    await server(drawn);
    did("page");
  } catch (e) {
    const digest = String(e?.digest ?? "");
    did(digest.includes("404") ? "not found" : digest || `threw: ${e?.message}`);
  }
  // A read the page started and left running.
  await new Promise((r) => setTimeout(r, 20));
}
process.stdout.write(JSON.stringify(out), () => process.exit(0));
