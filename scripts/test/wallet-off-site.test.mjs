// The eight explorers off the site (decision 0076): the wallet page hides their stored rows, and no
// link or search from their pages sends a reader to a wallet page that would show nothing.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = new URL(specifier + ext, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { WALLET_FAMILIES, explorerOf, rowOnWallet, hiddenModules } = await import("../../lib/wallet/read-wallet.ts");
const { PROTOCOLS, protocolForSession, listingHrefForWallet } = await import("../../lib/shared/protocols.ts");
const { isShownChain } = await import("../../lib/shared/chains.ts");

const W = "0x2291f52bddc937b5b840d15e551e1da8c80c2b3c";
const OFF = ["pwn", "frankencoin", "ebisu", "asymmetry", "moonwell", "basedollar", "alchemix-base", "seamless"];
const NO_EXPLORER = ["vaults", "vaults-base"];

test("every stored-row module resolves to a roster entry, the vault-share modules apart", () => {
  for (const f of WALLET_FAMILIES) {
    if (NO_EXPLORER.includes(f.id)) assert.equal(explorerOf(f), undefined, f.id);
    else assert.ok(explorerOf(f), `${f.id} names no roster entry, so its rows would never hide`);
  }
});

test("the eight explorers off the site hide their modules, and Moonwell on Base, Alchemix and Lido Lend do not (shown chains)", () => {
  const off = hiddenModules().map((f) => explorerOf(f)?.id);
  for (const id of OFF) assert.ok(off.includes(id), id);
  // An explorer on a chain outside SHOWN_CHAINS (chains.ts) is hidden as well.
  for (const id of ["moonwell-base", "alchemix", "lido-lend"]) {
    const shown = isShownChain(PROTOCOLS.find((p) => p.id === id).chainId);
    assert.equal(!off.includes(id), shown, id);
  }
});

test("a stored row of Euler V2 on Base, unlaunched already, is hidden", () => {
  const row = { chain: "base", family: "euler-v2", status: "open", positionId: "1" };
  assert.equal(rowOnWallet(row), false);
});

test("no link or search from an unlaunched fork lands on the wallet page", () => {
  for (const f of ["ebisu", "asymmetry", "basedollar"]) {
    assert.equal(protocolForSession(f).unlaunched, true);
    assert.ok(!listingHrefForWallet(f, W)?.startsWith("/wallet"), f);
  }
  // Launched, the fork links to the wallet page as before.
  delete protocolForSession("ebisu").unlaunched;
  try {
    assert.match(listingHrefForWallet("ebisu", W), /^\/wallet\//);
  } finally {
    protocolForSession("ebisu").unlaunched = true;
  }
});
