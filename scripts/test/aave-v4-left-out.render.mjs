// The Aave V4 listing as the server draws it, with the note its answer carries.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { createElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { renderToStaticMarkup } from "react-dom/server";
import "../verify/lib/server-only-hook.mjs";
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const asked = [];
let missing = 3;
globalThis.fetch = async (url) => {
  asked.push(new URL(String(url), "http://x"));
  return Response.json({
    rows: [],
    total: 0,
    limit: 20,
    offset: 0,
    ...(missing != null ? { missingHealth: missing } : {}),
  });
};
const { AaveV4Listing } = await import("../../app/(app)/ethereum/aave-v4/(views)/aave-v4-listing.tsx");
const { aaveV4LeftOutNote, fetchAaveV4Page, countAaveV4 } = await import("../../lib/aave-v4/list-fetch.ts");
const { AAVE_V4_LIST_DEFAULTS } = await import("../../lib/aave-v4/list-filter-dimensions.tsx");

const router = { push() {}, replace() {}, prefetch() {}, refresh() {}, back() {}, forward() {} };
const row = {
  wallet: "0x0000000000000000000000000000000000000001",
  spoke: "0x0000000000000000000000000000000000000002",
  spokeName: "Main",
  healthFactor: 0.9,
  chainHfStale: false,
  lastActivityAt: 1_800_000_000,
  txCount: 3,
  liquidationCount: 0,
  status: "open",
  ensName: null,
  reserves: [],
};
const draw = (rows, total, note) =>
  renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(AaveV4Listing, {
        initialItems: rows,
        initialTotal: total,
        initialNote: note,
        initialKey: "k",
        initialSearch: "state=liquidatable",
      }),
    ),
  );
const line = (html, attr) =>
  (html.match(new RegExp(`${attr}[^>]*>(.*?)</(?:div|p)>`, "s"))?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
const filters = { ...AAVE_V4_LIST_DEFAULTS, health: "underwater" };
const page = await fetchAaveV4Page(filters, 1);
await countAaveV4(filters);
missing = 0;
const judged = await fetchAaveV4Page(filters, 1);
missing = null;
const old = await fetchAaveV4Page(filters, 1);
console.log(
  JSON.stringify({
    some: line(draw([row], 1, aaveV4LeftOutNote(3)), "data-result-line="),
    empty: line(draw([], 0, aaveV4LeftOutNote(1)), "data-empty-note="),
    none: line(draw([row], 1, aaveV4LeftOutNote(0)), "data-result-line="),
    notes: [page.note, judged.note, old.note].map((n) => n ?? null),
    asked: asked.map((u) => [u.searchParams.get("healthBelow"), u.searchParams.get("missingHealth")]),
  }),
);
