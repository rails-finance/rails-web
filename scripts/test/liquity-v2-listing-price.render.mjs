// Run by scripts/test/liquity-v2-listing-price.test.mjs through tsx: a row of
// the Liquity V2 listing with a price, with none kept, and from a server that
// answers without the field; and the requests the listing makes for it.
import { h } from "./market-loaders.mjs";
import { renderToStaticMarkup } from "react-dom/server";

process.env.RAILS_API_URL = "https://box.example";
const { PositionsTable } = await import("@/components/shared/positions-table");
const { LIQUITY_V2_POSITIONS_TABLE: parts } = await import("@/components/protocol/liquity/positions-table");
const { countLiquityV2, fetchLiquityV2Page } = await import("@/lib/liquity-v2/list-fetch");
const { fetchTroves } = await import("@/lib/api/fetch-troves");
const { liquityV2ListDimensions, LIQUITY_V2_LIST_DEFAULTS } = await import("@/lib/liquity-v2/list-filter-dimensions");
const { decodeListFilters } = await import("@/lib/shared/list-filter");
const { readTrovesFromBackend } = await import("@/lib/sources/api/troves-backend");

const trove = (price, more = {}) => ({
  id: "0x1234",
  owner: "0x2291f52bddc937b5b840d15e551e1da8c80c2b3c",
  status: "open",
  collateralType: "wstETH",
  collateral: { symbol: "wstETH", amount: 10, peakAmount: 12, valueUsd: 99_999, ...price },
  debt: { current: 5_000, peak: 6_000 },
  metrics: { interestRate: 4.5 },
  activity: { lastActivityAt: 1_798_000_000, transactionCount: 3, redemptionCount: 0 },
  ...more,
});
/** The collateral's dollars as the row draws them, once per width, with their title. */
const drawn = (row) => {
  const html = renderToStaticMarkup(h(PositionsTable, { rows: [row], parts, hrefFor: () => "/x", keyFor: () => "k" }));
  const debtAt = html.indexOf('data-col="debt"');
  const side = html.slice(html.indexOf('data-col="supplied"'), debtAt < 0 ? undefined : debtAt);
  return [...side.matchAll(/<span title="([^"]*)" data-kept-price-usd="([^"]*)">([^<]*)</g)].map(
    ([, title, usd, text]) => ({
      title: title.replaceAll("&#x27;", "'"),
      usd,
      text: text.replaceAll("\u00a0", " "),
    }),
  );
};

const asked = [];
globalThis.fetch = async (url) => {
  asked.push(new URL(String(url), "http://x"));
  return new Response(JSON.stringify({ data: [], pagination: { total: 0 } }));
};
await fetchLiquityV2Page(LIQUITY_V2_LIST_DEFAULTS, 1);
await countLiquityV2(LIQUITY_V2_LIST_DEFAULTS);
await fetchTroves({ limit: 1 });
for (const q of ["livePrice=1", "livePrice=yes", ""]) await readTrovesFromBackend(new URLSearchParams(q));
const sorted = asked.length;
for (const link of ["sortBy=coll&sortOrder=asc", "sortBy=collUsd", "sortBy=debt&coll=100-"])
  await fetchLiquityV2Page(
    decodeListFilters(liquityV2ListDimensions(), new URLSearchParams(link), LIQUITY_V2_LIST_DEFAULTS),
    1,
  );
const sorts = asked.splice(sorted).map((u) => [u.searchParams.get("sortBy"), u.searchParams.get("sortOrder")]);

// The page reads a row whose price was read this many seconds before.
const read = async (age) => {
  const row = trove({ livePriceUsd: 4_000.5, livePriceAt: Math.floor(Date.now() / 1000) - age });
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [row], pagination: { total: 1 } }));
  const { data } = await fetchLiquityV2Page(LIQUITY_V2_LIST_DEFAULTS, 1);
  const html = renderToStaticMarkup(h(PositionsTable, { rows: data, parts, hrefFor: () => "/x", keyFor: () => "k" }));
  return {
    at: row.collateral.livePriceAt,
    marks: [...html.matchAll(/>(Old price: [^<]*)</g)].map((m) => m[1]),
  };
};
const recent = await read(590);
const old = await read(610);

process.stdout.write(
  `${JSON.stringify({
    priced: drawn(trove({ livePriceUsd: 4_000.5, livePriceAt: 1_798_431_480 })),
    none: drawn(trove({ livePriceUsd: null, livePriceAt: null })),
    without: drawn(trove({})),
    closed: drawn(trove({ livePriceUsd: 4_000.5, livePriceAt: 1_798_431_480 }, { status: "closed" })),
    recent,
    old,
    sorts,
    asked: asked.map((u) => u.searchParams.get("livePrice")),
  })}\n`,
  () => process.exit(0),
);
