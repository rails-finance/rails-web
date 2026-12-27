// The Polaris cards' ⋮ "Polaris map" row (ui-jobs 942): on the CDP, Earn
// Pool deposit, Floor Loan and pETH account pages, a link row to the rail
// map of the wallet in the page's header, right after the NFT row (after
// the address on the pETH account) and above the copy rows; left out with
// no wallet. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/polaris-map-menu-item.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const MAP = 'href="/sepolia/polaris/map/0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2"';
const items = (html) => [...html.matchAll(/data-menu-item="([^"]+)"|<(button|a)\b/g)].map((m) => m[1] ?? m[2]);
/** The rows' titles, in order. */
const order = (html) => [...html.matchAll(/font-semibold[^"]*">([^<]+)</g)].map((m) => m[1]);

test("each Polaris card's ⋮ links to the header wallet's Polaris map, lower-cased", () => {
  for (const k of ["cdp", "loan", "deposit", "peth"]) {
    const html = R[k];
    const tag = html.match(/<a [^>]*data-menu-item="polaris-map"[^>]*>/)?.[0] ?? "";
    assert.ok(tag.includes(MAP) && tag.includes('role="menuitem"'), `${k}: ${tag}`);
    assert.match(
      html,
      /Polaris map<\/span><span class="block text-xs text-rb-500">See how this wallet used Polaris/,
      k,
    );
    assert.match(html, /text-\[var\(--text-link\)\]/, `${k}: a link row in link blue`);
    assert.match(html, /lucide-map\b/, `${k}: Lucide's map icon`);
  }
});

test("the row sits after the NFT (the address on the pETH account) and above the copy rows", () => {
  assert.deepEqual(order(R.cdp).slice(1), ["Position NFT", "Polaris map", "Link to this position"]);
  assert.deepEqual(order(R.loan).slice(1), ["Loan NFT", "Polaris map", "Link to this loan"]);
  assert.deepEqual(order(R.deposit).slice(1), ["Deposit NFT", "Polaris map", "Link to this deposit"]);
  assert.deepEqual(order(R.peth), ["Address", "Polaris map", "Link to this page"]);
});

test("no wallet in the header: no Polaris map row", () => {
  for (const k of ["cdpNoOwner", "loanNoWallet"]) assert.ok(!items(R[k]).includes("polaris-map"), k);
});

test("the loan and deposit pages hand their cards the header's wallet", () => {
  for (const [file, card] of [
    ["app/(app)/sepolia/polaris/reserve-loans/[id]/loan-view.tsx", "<PolarisLoanCard"],
    ["app/(app)/sepolia/polaris/stability-pool/[market]/[id]/deposit-view.tsx", "<PolarisDepositCard"],
  ]) {
    const src = readFileSync(path.join(REPO, file), "utf8");
    assert.match(src, /wallet=\{holder\}/, file);
    assert.match(src.slice(src.indexOf(card), src.indexOf("/>", src.indexOf(card))), /wallet=\{holder\}/, file);
    assert.match(src, /<DetailTopRow[\s\S]*?wallet=\{holder\}/, `${file}: the header's wallet`);
  }
});

test("the address menu keeps the pETH account and the map reachable without a trail (ui-jobs 944)", () => {
  const w = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
  const account = ["peth-account", `/sepolia/polaris/peth/${w}`];
  const map = ["polaris-map", `/sepolia/polaris/map/${w}`];
  assert.deepEqual(R.ownerRows.position, [account, map]);
  assert.deepEqual(R.ownerRows.peth, [map], "the account page leaves its row out");
  assert.deepEqual(R.ownerRows.map, [account], "the map page leaves its row out");
  const src = (f) => readFileSync(path.join(REPO, f), "utf8");
  assert.match(
    src("app/(app)/sepolia/polaris/map/[address]/map-view.tsx"),
    /menuItems: polarisOwnerMenuItems\(deployment, address, undefined, true, false\)/,
  );
  assert.match(
    src("app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx"),
    /menuItems: polarisOwnerMenuItems\(deployment, address, undefined, false\)/,
  );
});
