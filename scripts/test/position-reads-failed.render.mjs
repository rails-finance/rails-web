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
// `after` needs a request too: what a page hands it runs once the page is drawn.
let afterwards = [];
Module._load = (id, ...rest) =>
  id === "next/server"
    ? { ...load(id, ...rest), after: (task) => void afterwards.push(task) }
    : (STAND_IN[id] ?? load(id, ...rest));

const status = Number(process.argv[2]);
// No read leaves this process, whatever the environment names.
for (const k of Object.keys(process.env)) if (/_URL$|RPC|_KEY$|_TOKEN$/.test(k)) delete process.env[k];
for (const k of ["RAILS_API_URL", "ALCHEMY_URL", "ENS_RPC_URL"]) process.env[k] = "http://127.0.0.1:1";
// At 200 the body is an empty list of the markets created since the census.
// API_BODY answers every read in its place.
const body = process.env.API_BODY ?? (status === 200 ? '{"markets":[],"indexedTo":null}' : "{}");
let asked = [];
let kind = null;
globalThis.fetch = async (url, init) => {
  const { method = "GET", body: sent } = url instanceof Request ? url : (init ?? {});
  // CHAIN_ANSWERS=1: a chain whose addresses hold no code, and which refuses every call.
  if (process.env.CHAIN_ANSWERS === "1" && typeof sent === "string" && sent.includes('"jsonrpc"')) {
    const one = ({ id, method: m }) => {
      asked.push(`rpc ${m}`);
      const result = { eth_chainId: "0x1", eth_blockNumber: "0x64", eth_getCode: "0x" }[m];
      return { jsonrpc: "2.0", id, ...(result ? { result } : { error: { code: -32603, message: "refused" } }) };
    };
    const calls = JSON.parse(sent);
    return Response.json(Array.isArray(calls) ? calls.map(one) : one(calls));
  }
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
  // The kind the page hands its heading (components/shared/holder-facts.tsx).
  if (node.type?.name === "HolderFactsProvider") kind = node.props.value?.kind?.kind ?? null;
  if (node.type?.constructor?.name === "AsyncFunction") return server(await node.type(node.props));
  await server(node.props.children);
}

const out = [];
// A route is under /ethereum, or whole where it starts with a slash.
for (const [route, params, query = {}] of JSON.parse(process.argv[3])) {
  asked = [];
  const requests = asked;
  afterwards = [];
  kind = null;
  const did = (what) => out.push([route, what, requests, kind]);
  try {
    const page = await import(path.join(REPO, "app/(app)", route.startsWith("/") ? "" : "ethereum", route, "page.tsx"));
    const drawn = await page.default({ params: Promise.resolve(params), searchParams: Promise.resolve(query) });
    await server(drawn);
    did("page");
  } catch (e) {
    const digest = String(e?.digest ?? "");
    did(digest.includes("404") ? "not found" : digest || `threw: ${e?.message}`);
  }
  await Promise.all(afterwards.map((task) => (typeof task === "function" ? task() : task)));
  // A read the page started and left running.
  await new Promise((r) => setTimeout(r, 20));
}
process.stdout.write(JSON.stringify(out), () => process.exit(0));
