// The old site's /troves, which Liquity V2's app still links: next.config.ts's
// redirects, followed to where they end. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

// Next's own matching, put together as its router does (resolve-routes.js).
// next/experimental/testing/server drops what a `has` value captures.
const require = createRequire(import.meta.url);
const { getPathMatch } = require("next/dist/shared/lib/router/utils/path-match");
const { matchHas, prepareDestination } = require("next/dist/shared/lib/router/utils/prepare-destination");
const { getRedirectStatus } = require("next/dist/lib/redirect-status");
const { default: nextConfig } = await import("../../next.config.ts");
const { readListQuery } = await import("../../lib/shared/list-filter.ts");
const { parseTroveSearch } = await import("../../lib/liquity-v2/search.ts");

const SITE = "https://rails.test";
const OWNER = "0x1111111111111111111111111111111111111111";

const rules = (await nextConfig.redirects()).map((rule) => ({
  ...rule,
  match: getPathMatch(rule.source, { strict: true, removeUnnamedParams: true }),
}));

/** The first rule `url` meets: its status and where it sends the reader. */
function redirect(url) {
  const query = Object.fromEntries(url.searchParams);
  for (const rule of rules) {
    const params = rule.match(url.pathname);
    const held = params && matchHas({ headers: {} }, query, rule.has, rule.missing);
    if (!held) continue;
    const { newUrl, parsedDestination } = prepareDestination({
      appendParamsToQuery: false,
      destination: rule.destination,
      params: { ...params, ...held },
      query,
    });
    const to = new URL(newUrl, url);
    to.search = new URLSearchParams(parsedDestination.query).toString();
    return { status: getRedirectStatus(rule), to };
  }
  return null;
}

/** Where `path` ends, and the status of each hop on the way. */
function follow(path) {
  const hops = [];
  let url = new URL(path, SITE);
  for (let hop = redirect(url); hop; hop = redirect(url)) {
    hops.push(hop.status);
    assert.ok(hops.length < 5, `${path} keeps redirecting`);
    url = hop.to;
  }
  return { url, hops };
}

for (const [key, value] of [
  ["ownerAddress", OWNER],
  ["ownerEns", "someone.eth"],
]) {
  test(`/troves?${key}= ends on the Liquity V2 listing filtered to that owner`, () => {
    const { url, hops } = follow(`/troves?${key}=${value}`);
    assert.equal(url.pathname, "/ethereum/liquity-v2");
    assert.equal(url.searchParams.get("q"), value);
    assert.equal(parseTroveSearch(readListQuery(url.searchParams))[key], value);
    assert.deepEqual(hops, [308]);
  });
}

test("/troves with no query ends on the plain listing", () => {
  const { url, hops } = follow("/troves");
  assert.equal(url.pathname + url.search, "/ethereum/liquity-v2");
  assert.deepEqual(hops, [308]);
});

test("/api/troves is not redirected", () => {
  const { url, hops } = follow(`/api/troves?ownerAddress=${OWNER}`);
  assert.equal(url.pathname, "/api/troves");
  assert.deepEqual(hops, []);
});

test("the listing's two other old paths still carry the owner", () => {
  for (const path of ["/liquity-v2", "/ethereum/liquity-v2"]) {
    const { url } = follow(`${path}?ownerAddress=${OWNER}`);
    assert.equal(url.pathname, "/ethereum/liquity-v2");
    assert.equal(url.searchParams.get("q"), OWNER);
  }
});
