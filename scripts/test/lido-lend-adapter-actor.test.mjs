// Lido Lend's actor test for a borrow routed through Lido's Bundler3 adapter:
// the card (lidoLendActor), the Lifetime flows (byOther) and the "who acted"
// line (summariseExternalActors with LIDO_LEND_ADAPTER_RULE, as the position
// page calls it) read a call through one of Lido's bundler contracts as the
// owner's, and still name a caller that is no such contract. The shape is tx 0x50bcb960…614d on position
// 0xe4af…de29-0xa90f…d950. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { WETH_WSTETH_MARKET: M } = await import("../../lib/lido-lend/deployment.ts");
const { lidoLendActor, LIDO_LEND_ADAPTER_RULE } = await import("../../lib/lido-lend/view.ts");
const { lidoLendFlowEvents } = await import("../../lib/lido-lend/flows.ts");
const { summariseExternalActors } = await import("../../lib/shared/external-actor.ts");

const OWNER = "0xa90f96b5fcd5bdc0aae788c0485786b0e546d950";
const SIGNER = "0x06b07e51" + "00".repeat(14) + "ef21";
const ADAPTER = "0x0c6151f0205a6edf143b42c4f7b4e97a8f099260";
const OTHER = "0x" + "77".repeat(20);

// The owner's own supply (caller = owner, signed by SIGNER) and a borrow whose
// caller and receiver are Lido's EthereumGeneralAdapter1.
const supply = { src: "supply_collateral", side: "borrow", log_index: 1, tx_from: SIGNER, caller: OWNER, coll: "1" };
const borrow = {
  src: "borrow",
  side: "borrow",
  log_index: 2,
  tx_from: SIGNER,
  caller: ADAPTER,
  borr: "17000000000000000000",
  detail: { receiver: ADAPTER },
};
const control = { ...borrow, log_index: 3, caller: OTHER };
// A repay through the same adapter on behalf of this position, sent by another
// account: the adapter takes a free onBehalf on repay, so the two-fact test
// judges it.
const repay = {
  src: "repay",
  side: "borrow",
  log_index: 4,
  tx_from: OTHER,
  caller: ADAPTER,
  borr: "-1000000000000000000",
};

const flowsOf = (rows) =>
  lidoLendFlowEvents(
    rows.map((row, i) => ({
      id: `e${i}`,
      ts: 1_764_861_780 + i,
      block: 23_900_000 + i,
      tx: `0x${i}`,
      owner: OWNER,
      row,
    })),
    M,
  );

test("a borrow through Lido's bundler adapter, signed by the owner's signer, is the owner's", () => {
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: ADAPTER, eventType: "borrow" }, OWNER), null);
  assert.equal(
    lidoLendActor({ txFrom: SIGNER, caller: OWNER, eventType: "supply_collateral" }, OWNER),
    null,
    "the owner's own supply",
  );
  const [s, b] = flowsOf([supply, borrow]);
  assert.equal(s.byOther, undefined);
  assert.equal(b.byOther, undefined);
  const ext = summariseExternalActors(
    [supply, borrow].map((r) => ({
      txFrom: r.tx_from,
      poolCaller: r.caller,
      action: r.src,
      wallet: OWNER,
    })),
    LIDO_LEND_ADAPTER_RULE,
  );
  assert.deepEqual(ext, { total: 2, external: 0, actors: [] });
});

test("a borrow whose caller is no Lido bundler contract is still another account's", () => {
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: OTHER, eventType: "borrow" }, OWNER), SIGNER);
  const [, , c] = flowsOf([supply, borrow, control]);
  assert.equal(c.byOther, true);
  const ext = summariseExternalActors(
    [supply, borrow, control].map((r) => ({
      txFrom: r.tx_from,
      poolCaller: r.caller,
      action: r.src,
      wallet: OWNER,
    })),
    LIDO_LEND_ADAPTER_RULE,
  );
  assert.deepEqual(ext, { total: 3, external: 1, actors: [{ address: SIGNER, count: 1 }] });
});

test("a repay through Lido's bundler adapter, sent by another account, is that account's", () => {
  assert.equal(lidoLendActor({ txFrom: OTHER, caller: ADAPTER, eventType: "repay" }, OWNER), OTHER);
  const [, , r] = flowsOf([supply, borrow, repay]);
  assert.equal(r.byOther, true);
  const ext = summariseExternalActors(
    [supply, borrow, repay].map((row) => ({
      txFrom: row.tx_from,
      poolCaller: row.caller,
      action: row.src,
      wallet: OWNER,
    })),
    LIDO_LEND_ADAPTER_RULE,
  );
  assert.deepEqual(ext, { total: 3, external: 1, actors: [{ address: OTHER, count: 1 }] });
});

test("a fallback exit through Lido's vault adapter is the owner's; a vault deposit through it is judged as any", () => {
  const VAULT_ADAPTER = "0xb1a64663b5390ecf1a582df7e19d0a6753d1b84a";
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: VAULT_ADAPTER, eventType: "fallback_exit" }, OWNER), null);
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: VAULT_ADAPTER, eventType: "vault_withdraw" }, OWNER), null);
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: VAULT_ADAPTER, eventType: "vault_deposit" }, OWNER), SIGNER);
});

test("a repay through Lido's general adapter signed by the owner is the owner's", () => {
  assert.equal(lidoLendActor({ txFrom: OWNER, caller: ADAPTER, eventType: "repay" }, OWNER), null);
});

test("a vault withdraw through Lido's general adapter names its initiator; a vault deposit through it is judged as any", () => {
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: ADAPTER, eventType: "vault_withdraw" }, OWNER), null);
  assert.equal(lidoLendActor({ txFrom: SIGNER, caller: ADAPTER, eventType: "vault_deposit" }, OWNER), SIGNER);
});
