// Run by scripts/test/morpho-holder-route.test.mjs through tsx: the Ethereum
// Morpho vault holder's route over reads that fail, an event's markets, and the
// vault page's fixture and health tile, printed as JSON.
// Nothing leaves this process. The vault's answer is a page fixture's where a
// case has one; every other read runs its loader and is refused.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
Module._extensions[".css"] = () => {};

const fixture = (at) => JSON.parse(readFileSync(new URL(`../fixtures/${at}.json`, import.meta.url)));
const vault = fixture("vault-page/morpho").data;
const { facts } = fixture("vault-holder/morpho-open");
const NAME = "made-up.base.eth";

/** What the case's vault read answers: null runs the loader. */
let answered = null;
const STAND_IN = {
  "server-only": {},
  "next/cache": { unstable_cache: (read) => read },
  "next/headers": { headers: async () => new Headers({ host: "localhost" }), cookies: async () => new Map() },
};
const over = (id, end, change, real) => (id.endsWith(end) ? { ...real, ...change(real) } : null);
const load = Module._load;
Module._load = (id, ...rest) => {
  if (STAND_IN[id]) return STAND_IN[id];
  const real = load(id, ...rest);
  return (
    over(id, "next/server", () => ({ after: () => {} }), real) ??
    over(id, "metamorpho/vault-roster", () => ({ metaMorphoRosterEntry: async () => ({}) }), real) ??
    over(
      id,
      "resolve-basename",
      () => ({ resolveBasenameAddress: async (n) => (n === NAME ? facts.holder : null) }),
      real,
    ) ??
    over(
      id,
      "chain/morpho-base-vault",
      (m) => ({
        loadMorphoBaseVault: (...a) =>
          answered
            ? Promise.resolve({ ...answered, holder: a[1] ? answered.holder : null })
            : m.loadMorphoBaseVault(...a),
      }),
      real,
    ) ??
    real
  );
};

for (const k of Object.keys(process.env)) if (/_URL$|RPC|_KEY$|_TOKEN$/.test(k)) delete process.env[k];
for (const k of ["RAILS_API_URL", "ALCHEMY_URL", "ENS_RPC_URL"]) process.env[k] = "http://127.0.0.1:1";
globalThis.fetch = async () => new Response("{}", { status: 503, headers: { "content-type": "application/json" } });
console.error = console.warn = () => {};
process.on("unhandledRejection", () => {});

const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
const { PathnameContext, PathParamsContext, SearchParamsContext } = await import(
  "next/dist/shared/lib/hooks-client-context.shared-runtime"
);
const { default: Page } = await import("@/app/(app)/ethereum/morpho/vaults/[vault]/[holder]/page");

const h = React.createElement;
const words = (node) =>
  renderToString(
    h(
      AppRouterContext.Provider,
      { value: {} },
      h(
        PathnameContext.Provider,
        { value: "/p" },
        h(
          PathParamsContext.Provider,
          { value: {} },
          h(SearchParamsContext.Provider, { value: new URLSearchParams() }, node),
        ),
      ),
    ),
  )
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** The page's async components run: what is left is the client's. */
async function settled(node) {
  if (Array.isArray(node)) return Promise.all(node.map(settled));
  if (!React.isValidElement(node)) return node;
  if (node.type?.constructor?.name === "AsyncFunction") return settled(await node.type(node.props));
  if (node.type?.name === "VaultHolderRoute") return settled(node.type(node.props));
  // A boundary's children, now they are read.
  if (node.type === React.Suspense) return settled(node.props.children);
  const { children } = node.props;
  return children === undefined ? node : React.cloneElement(node, {}, await settled(children));
}

async function drawn(typed, answer) {
  answered = answer;
  return words(
    await settled(
      await Page({
        params: Promise.resolve({ vault: vault.vault.address, holder: typed }),
        searchParams: Promise.resolve({}),
      }),
    ),
  );
}

const { morphoHolderTerms } = await import("@/components/vaults/morpho-holder-terms");
const { MetaMorphoVaultHealth } = await import("@/components/vaults/vault-health-by-family");
const { morphoVaultPageFixture } = await import("@/lib/vaults/page-fixture");
const { unpackEvents } = await import("@/lib/vaults/holder-data");

const event = unpackEvents(fixture("vault-holder/morpho-open").events)[0];
/** What stands under an event's sheet, as markup. */
const under = (e) =>
  renderToString(
    morphoHolderTerms(facts)
      .rowExtras({ event: e, earlier: null, first: true, coords: { chainId: 1 }, shareUnit: "mmMADE-UP" })
      .detailNotes({ chainId: 1, blockNumber: e.blockNumber }),
  ).replace(/<!-- -->/g, "");

const at = vault.vault.address;
process.env.NODE_ENV = "development";
const sample = await morphoVaultPageFixture("sample", at);
const health = async (change = {}) =>
  words(await settled(MetaMorphoVaultHealth({ data: { ...sample.data, ...change }, series: sample.series })));

const holder = { ...facts, address: facts.holder };
const held = { ...vault, chainStale: false, holder };
const out = {
  refused: await drawn(facts.holder, null),
  history: await drawn(facts.holder, held),
  figures: await drawn(facts.holder, {
    ...held,
    sharePrice: null,
    holder: { ...holder, claim: null, maxWithdraw: null },
  }),
  named: await drawn(NAME, held),
  marketsRead: under(event),
  marketsUnread: under({ ...event, extra: { ...event.extra, allocation: null } }),
  marketShort: under({
    ...event,
    extra: {
      ...event.extra,
      allocation: event.extra.allocation.map((l, i) => (i === 0 ? { ...l, attributed: null } : l)),
    },
  }),
  health: await health(),
  healthUnread: await health({ liquidity: null }),
  fixture: {
    name: sample.data.vault.name,
    days: [sample.series.price.length, sample.series.assets.length],
    config: sample.config != null,
    otherVault: await morphoVaultPageFixture("sample", facts.holder),
    otherName: await morphoVaultPageFixture("open", at),
  },
  unnamed: await drawn("nobody.base.eth", held),
};
process.stdout.write(JSON.stringify(out), () => process.exit(0));
