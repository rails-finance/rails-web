// A fixture page makes no live read (components/shared/page-fixture.tsx).
// The address-kind client is called here with a counting fetch; the hooks and
// the pages import through `@/`, so their gates are read as source. The pages
// themselves are opened by scripts/verify/verify-fixture-no-live-reads.ts.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const src = (p) => readFileSync(path.join(ROOT, p), "utf8");

test("address kind: a fixture page's ask makes no request; a page that reads the routes asks once", async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response("null", { status: 200 });
  };
  try {
    const { fetchAddressKind } = await import("../../lib/api/fetch-address-kind.ts");
    const a = "0x9630000000000000000000000000000000000001";
    assert.equal(await fetchAddressKind(a, 1, true), null);
    assert.deepEqual(calls, []);
    await fetchAddressKind("0x9630000000000000000000000000000000000002", 1);
    assert.deepEqual(calls, ["/api/chain/address-kind?address=0x9630000000000000000000000000000000000002&chain=1"]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("hooks: each read keyed on the page's address or chain asks the fixture context first", () => {
  const gated = [
    ["hooks/useChainHead.ts", /if \(fixture\) \{\s*setFailed\(true\);\s*return;/],
    ["lib/ens/use-ens-names.ts", /const valid = !fixture && !given && ADDR_RE\.test\(key\);/],
    ["lib/shared/use-holder-label.ts", /const valid = !fixture && /],
    [
      "components/shared/wallet-positions-menu.tsx",
      /if \(fixture\) \{\s*setFetched\(\{ address, counts: sampleCounts \}\);\s*return;/,
    ],
    ["components/shared/wallet-heading.tsx", /fetchAddressKind\(wallet, chainId, fixture\)/],
    ["components/shared/event-card.tsx", /fetchAddressKind\(owner, chainId, fixture\)/],
    ["components/shared/section-sidebar.tsx", /fetchAddressKind\(wallet, chainId, fixture\)/],
  ];
  for (const [p, re] of gated) {
    const s = src(p);
    assert.match(s, /const fixture = usePageFixture\(\) != null;/, p);
    assert.match(s, re, p);
  }
  // The asset panel: the Pendle line, the page link and the Prices list (which the BOLD price waits on).
  const panel = src("components/shared/asset-popover.tsx");
  assert.equal([...panel.matchAll(/const fixture = usePageFixture\(\) != null;/g)].length, 3);
  assert.equal([...panel.matchAll(/if \(fixture\) return;|if \(!contract \|\| fixture\) return;/g)].length, 3);
});

/** Every page.tsx under app/, and the Lido pages' components. */
function pageFiles() {
  const out = [];
  const walk = (dir) => {
    for (const f of readdirSync(path.join(ROOT, dir))) {
      const p = path.join(dir, f);
      if (statSync(path.join(ROOT, p)).isDirectory()) walk(p);
      else if (f === "page.tsx") out.push(p);
    }
  };
  walk("app");
  return [...out, "components/protocol/lido/lido-stake-page.tsx"];
}

test("pages: every page that draws a fixture's answer mounts the fixture context", () => {
  const reads = /\bfromFixture\b|FixturePath\(|readLidoHistoryFixture\(|loadLidoEvent\(/;
  const drawing = pageFiles().filter((p) => reads.test(src(p)));
  assert.ok(drawing.length >= 11, `found ${drawing.length}`);
  for (const p of drawing) {
    const s = src(p);
    // The Lido event route hands its fixture name to LidoStakePage, which mounts the context.
    if (/<LidoStakePage\b/.test(s)) continue;
    // Morpho's event route draws the position's page, which mounts the context.
    if (/return MorphoPositionPage\(/.test(s)) continue;
    // Maker's event route draws the vault's page, which mounts the context.
    if (/return MakerVaultPage\(/.test(s)) continue;
    // Aave V3's event page draws the position's page, which mounts the context.
    if (/import AaveV3PositionPage from "\.\.\/\.\.\/page"/.test(s)) {
      assert.match(src("app/(app)/ethereum/aave-v3/[wallet]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Compound V3's event route hands the account's page to compoundEventToPosition, which draws it.
    if (/return compoundEventToPosition\(CompoundPositionPage, props\)/.test(s)) {
      assert.match(
        src("app/(app)/ethereum/compound-v3/[market]/[wallet]/page.tsx"),
        /<PageFixtureProvider\s+value=\{/,
        p,
      );
      continue;
    }
    // Liquity V2's event route draws the Trove's page, which mounts the context.
    if (/return TrovePage\(/.test(s)) {
      assert.match(
        src("app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx"),
        /<PageFixtureProvider\s+value=\{/,
        p,
      );
      continue;
    }
    // Compound V2's event route draws the account's page, which mounts the context.
    if (/return CompoundV2PositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/compound-v2/[wallet]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Alchemix's event route draws the position's page, whose route module mounts the context.
    if (/return EthereumAlchemixPositionPage\(/.test(s)) {
      assert.match(src("lib/alchemix/position-route.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // PWN's event route draws the loan's page, which mounts the context.
    if (/return PwnLoanPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/pwn/[wallet]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Maple's event route draws the deposit's page, which mounts the context.
    if (/return MaplePositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/maple/[wallet]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Moonwell's event route draws the account's page, which mounts the context.
    if (/return MoonwellPositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/moonwell/[wallet]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Frankencoin's event route draws the position's page, which mounts the context.
    if (/return FrankencoinPositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/frankencoin/[position]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Dolomite's event route draws the account's page, which mounts the context.
    if (/return DolomitePositionPage\(/.test(s)) {
      assert.match(
        src("app/(app)/ethereum/dolomite/[owner]/[accountNumber]/page.tsx"),
        /<PageFixtureProvider\s+value=\{/,
        p,
      );
      continue;
    }
    // Aave V4's event route draws the position's page, which mounts the context.
    if (/return AaveV4SpokePage\(/.test(s)) {
      assert.match(
        src("app/(app)/ethereum/aave-v4/spoke/[spoke]/[wallet]/page.tsx"),
        /<PageFixtureProvider\s+value=\{/,
        p,
      );
      continue;
    }
    // Lido Lend's event route draws the position's page, which mounts the context.
    if (/return LidoLendPositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/lido-lend/[positionId]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // LlamaLend's event route draws the position's page, which mounts the context.
    if (/return LlamalendPositionPage\(/.test(s)) {
      assert.match(
        src("app/(app)/ethereum/llamalend/[controller]/[user]/page.tsx"),
        /<PageFixtureProvider\s+value=\{/,
        p,
      );
      continue;
    }
    // f(x)'s event route draws the position's page, which mounts the context.
    if (/return FxPositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/fx/[position]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // Fluid's event route draws the position's page, which mounts the context.
    if (/return FluidPositionPage\(/.test(s)) {
      assert.match(src("app/(app)/ethereum/fluid/[nft]/page.tsx"), /<PageFixtureProvider\s+value=\{/, p);
      continue;
    }
    // SparkLend's event route draws the account's page, which mounts the context.
    if (/return SparkPositionPage\(/.test(s)) continue;
    assert.match(s, /<PageFixtureProvider\s+value=\{/, p);
  }
  assert.match(src("app/(app)/ethereum/lido-lend/layout.tsx"), /<PageFixtureProvider\s+value=\{lidoLendFixtures\(\)/);
});

test("Morpho: the banner reads the context, set only once the file was read", () => {
  assert.match(
    src("lib/morpho/rail-map-load.ts"),
    /if \(read !== undefined\) return \{ answer: read, fromFixture: true \};/,
  );
  assert.match(
    src("app/(app)/ethereum/morpho/map/[address]/page.tsx"),
    /value=\{fromFixture \? \{ name: address \} : null\}/,
  );
  const view = src("app/(app)/ethereum/morpho/map/[address]/map-view.tsx");
  assert.match(view, /const fixture = usePageFixture\(\) != null;/);
  assert.doesNotMatch(view, /fixture\?: boolean/);
});

test("Alchemix: each page's route module mounts the context, and its event route draws that page", () => {
  const routes = [
    ["v2/[lineKey]/[account]", "V2Position", "v2-route"],
    ["transmuter/[lineKey]/[nftId]", "TransmuterPosition", "transmuter-route"],
  ];
  for (const [dir, page, module] of routes) {
    const at = `app/(app)/ethereum/alchemix/${dir}`;
    const drawn = new RegExp(`return Ethereum(Alchemix)?${page}Page\\(\\{ params, searchParams \\}\\)`);
    assert.match(src(`${at}/event/[eventId]/page.tsx`), drawn, at);
    assert.match(src(`${at}/page.tsx`), new RegExp(`from "@/lib/alchemix/${module}"`), at);
    assert.match(src(`lib/alchemix/${module}.tsx`), /<PageFixtureProvider\s+value=\{/, module);
  }
});
