// The empty wallet page's list of launched explorers it does not read (rails-ops decision 0073
// point 4; walletUnreadExplorers in lib/wallet/read-wallet.ts): drawn from the roster, the family
// modules, the visit modules and the liquidity sources, so an explorer joins at its launch and
// leaves with the change that reads it. Fluid on Base's and Lido's modules are switched off in
// memory where a test needs an explorer no read takes. Lido is indexed from deployment and carries no
// `history`, so these tests mark it "none" in memory to keep it as the Ethereum stand-in for an explorer
// Rails does not index. The launch flags are flipped in memory on the roster's
// entries (protocolForSession), never in lib/shared/protocols.ts; the modules import through
// `@/`, resolved as wallet-visit-families.test.mjs does.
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

process.env.RAILS_API_URL = "http://box.test";

const { PROTOCOLS, protocolForSession } = await import("../../lib/shared/protocols.ts");
const { walletUnreadExplorers, WALLET_VISIT_FAMILIES } = await import("../../lib/wallet/read-wallet.ts");
const { LIQUIDITY_SOURCE_TABLE } = await import("../../lib/wallet/liquidity/sources.ts");
const { isShownChain } = await import("../../lib/shared/chains.ts");
const { VISIT_HELD_OFF } = await import("../../lib/wallet/families/visit.ts");
const HELD = [...VISIT_HELD_OFF];

const W = "0xC2aee730530AE26571d868743c4e1ad401F30f22";
const LIDO = protocolForSession("lido");
const LIDO_HISTORY = LIDO.history;
LIDO.history = "none";
const UNINDEXED = PROTOCOLS.filter((p) => p.history === "none").map((p) => p.id);
const FLAGS = Object.fromEntries(UNINDEXED.map((id) => [id, protocolForSession(id)?.unlaunched === true]));
/** Every unindexed entry launched and no module held off, or restore the roster's flags and
 *  visit.ts's held-off set. */
function launchAll(on) {
  for (const id of UNINDEXED) {
    const e = protocolForSession(id);
    // An entry on a chain in PAUSED_CHAINS (chains.ts) stays unlaunched.
    if ((on && isShownChain(e.chainId)) || !FLAGS[id]) delete e.unlaunched;
    else e.unlaunched = true;
  }
  VISIT_HELD_OFF.clear();
  if (!on) for (const id of HELD) VISIT_HELD_OFF.add(id);
}
test.after(() => {
  launchAll(false);
  if (LIDO_HISTORY === undefined) delete LIDO.history;
  else LIDO.history = LIDO_HISTORY;
});

/** Fluid on Base's and Lido's visit modules switched off in memory while `fn` runs, so their
 *  explorers stand for a launched explorer no read takes. */
function withoutModules(ids, fn) {
  const saved = ids.map((id) => {
    const m = WALLET_VISIT_FAMILIES.find((x) => x.id === id);
    const own = Object.getOwnPropertyDescriptor(m, "on");
    Object.defineProperty(m, "on", { get: () => false, configurable: true });
    return [m, own];
  });
  try {
    return fn();
  } finally {
    for (const [m, own] of saved) Object.defineProperty(m, "on", own);
  }
}
const UNREAD = ["fluid-base", "lido"];

test("the page names the explorers no read takes, linked at the wallet (shown chains)", () => {
  launchAll(true);
  const onChain = (e) => isShownChain(PROTOCOLS.find((p) => p.id === e.id).chainId);
  assert.deepEqual(
    withoutModules(UNREAD, () => walletUnreadExplorers(W)),
    [
      { id: "fluid-base", name: "Fluid on Base", href: `/base/fluid/${W.toLowerCase()}` },
      { id: "lido", name: "Lido", href: `/ethereum/lido/${W.toLowerCase()}` },
      // Indexed, and on its own wallet page alone.
      { id: "pendle", name: "Pendle", href: `/ethereum/pendle/${W.toLowerCase()}` },
    ].filter(onChain),
  );
});

test("Fluid on Base and Lido leave the list once their modules read them", () => {
  launchAll(true);
  const named = walletUnreadExplorers(W).map((e) => e.id);
  for (const id of UNREAD) assert.ok(!named.includes(id), id);
});

test("an unlaunched explorer is not named", () => {
  launchAll(false);
  const named = walletUnreadExplorers(W).map((e) => e.id);
  for (const id of named) assert.equal(protocolForSession(id)?.unlaunched, undefined, id);
  launchAll(true);
  delete protocolForSession("lido").unlaunched;
  protocolForSession("fluid-base").unlaunched = true;
  assert.deepEqual(
    withoutModules(UNREAD, () => walletUnreadExplorers(W)).map((e) => e.id),
    ["lido", "pendle"],
  );
});

test("a launched explorer whose visit module is switched off is named", () => {
  launchAll(true);
  const lido = WALLET_VISIT_FAMILIES.find((m) => m.id === "lido");
  assert.ok(lido.on);
  assert.ok(!walletUnreadExplorers(W).some((e) => e.id === "lido"));
  assert.deepEqual(
    withoutModules(["lido"], () => walletUnreadExplorers(W).find((e) => e.id === "lido")),
    { id: "lido", name: "Lido", href: `/ethereum/lido/${W.toLowerCase()}` },
  );
});

test("every liquidity source names roster entries on its chain", () => {
  for (const s of LIQUIDITY_SOURCE_TABLE) {
    assert.ok(s.explorers.length > 0, s.key);
    for (const id of s.explorers)
      assert.equal(PROTOCOLS.find((p) => p.id === id)?.chainId, s.chainId, `${s.key}: ${id}`);
  }
});
