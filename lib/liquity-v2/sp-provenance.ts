// Receipts for the Liquity V2 stability-pool deposit page and its forks'
// (lib/liquity-v2/sp-deployment.ts): the branch pool's getters at head (the
// chain lane), the index's sums over a deposit's rows (rails-server migs 490
// and 491, the forks' 504-507), and one operation's fields from its log. The
// field meanings are rails-ops reference/liquity-v2-stability-pool-deposits.md.
// Every helper takes the deployment last, Liquity V2's by default.

import type { Provenance, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import type { SpLiquidationsNote } from "@/lib/shared/market-note";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import type { LiquityV2DepositStretch } from "@/lib/sources/api/liquity-v2-sp";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { depositNotes, type DepositNoteKey } from "./receipt-notes";
import { LIQUITY_V2_SP, SP_DEPLOYMENTS, spPool, type SpDeployment } from "./sp-deployment";
import type { TxTrove } from "./tx-troves-words";
import { printCount } from "@/lib/shared/plural";

/** What a deposit's figures are, in the pool's tokens and its deployment's word for a branch. */
export const depositNotesOf = (dep: SpDeployment, coll: string) =>
  depositNotes(dep.stable.symbol, coll, liquityFamilyTerms(dep.id).branch);

const via = (dep: SpDeployment) => `GET ${dep.chainApi}`;

const pool = (b: string, dep: SpDeployment = LIQUITY_V2_SP) => ({
  name: `${dep.name} ${b} StabilityPool`,
  address: spPool(dep, b)?.pool ?? "",
});
const feed = (b: string, dep: SpDeployment) => ({
  name: `${dep.name} ${b} PriceFeed`,
  address: spPool(dep, b)?.priceFeed ?? "",
});

const ask = (method: string, dep: SpDeployment = LIQUITY_V2_SP): ProvVerify => ({
  kind: "recompute",
  text: `To check: ask any ${dep.chainId === BASE_CHAIN_ID ? "Base" : "Ethereum"} archive node for ${method} at the stamped block.`,
});

const GETTER: Record<
  "compounded" | "yieldGain" | "pendingColl" | "collGain" | "stash",
  { method: string; summary: (coll: string, S: string) => string }
> = {
  compounded: {
    method: "getCompoundedBoldDeposit(depositor)",
    summary: (_c, S) =>
      `Deposit now — the pool's getCompoundedBoldDeposit(depositor) at the latest block: the ${S} recorded at the last event, less what liquidations have burned since.`,
  },
  yieldGain: {
    method: "getDepositorYieldGainWithPending(depositor)",
    summary: (_c, S) =>
      `${S} yield pending — the pool's getDepositorYieldGainWithPending(depositor) at the latest block: the yield the branch's interest has paid the deposit since its last event, the interest not yet minted included. The next event pays it; what that event does not claim joins the deposit.`,
  },
  pendingColl: {
    method: "getDepositorCollGain(depositor) + stashedColl(depositor)",
    summary: (c) =>
      `${c} pending — the pool's getDepositorCollGain(depositor), the ${c} liquidations have paid the deposit since its last event, plus stashedColl(depositor), the ${c} earlier events left unclaimed, both at the latest block.`,
  },
  stash: {
    method: "stashedColl(depositor)",
    summary: (c) =>
      `${c} stashed — the pool's stashedColl(depositor) at the latest block: the ${c} earlier events left unclaimed.`,
  },
  collGain: {
    method: "getDepositorCollGain(depositor)",
    summary: (c) =>
      `${c} paid in since last event — the pool's getDepositorCollGain(depositor) at the latest block: the ${c} liquidations have paid the deposit since its last event, which the next event writes.`,
  },
};

const LIVE_NOTE = {
  compounded: "now",
  yieldGain: "yieldToClaim",
  pendingColl: "collToClaim",
  stash: "stash",
  collGain: "collSince",
} satisfies Record<keyof typeof GETTER, DepositNoteKey>;

/** A pool getter at head. `wallet`: read by the wallet page's route at
 *  that block. */
export function spLiveProv(
  what: keyof typeof GETTER,
  branch: string,
  wallet?: { block: number },
  dep: SpDeployment = LIQUITY_V2_SP,
): Provenance {
  const g = GETTER[what];
  return {
    kind: "chain",
    pclass: "state",
    words: depositNotesOf(dep, branch)[LIVE_NOTE[what]],
    verify: ask(g.method, dep),
    summary: g.summary(branch, dep.stable.symbol),
    contract: pool(branch, dep),
    via: wallet
      ? `GET /api/chain/wallet/<address> · ${g.method} @ block ${wallet.block.toLocaleString("en-US")}`
      : `${via(dep)} · ${g.method} @ head`,
  };
}

/** The pending loss: the recorded deposit less the deposit now. */
export function spPendingLossProv(
  branch: string,
  recorded: string,
  now: string,
  dep: SpDeployment = LIQUITY_V2_SP,
): Provenance {
  const S = dep.stable.symbol;
  return {
    kind: "chain-derived",
    pclass: "state",
    words: depositNotesOf(dep, branch).usedSince,
    verify: ask("deposits(depositor) and getCompoundedBoldDeposit(depositor)", dep),
    summary: `${dep.stable.symbol} burned since the last event — the pool's deposits(depositor), the deposit recorded at the last event, less its getCompoundedBoldDeposit(depositor), both at the latest block. The next event writes it as the operation's deposit loss.`,
    contract: pool(branch, dep),
    formula: "deposits(depositor) − getCompoundedBoldDeposit(depositor)",
    inputs: [
      { label: `deposits(depositor), ${S}`, value: recorded, kind: "chain", pclass: "state" },
      { label: `getCompoundedBoldDeposit(depositor), ${S}`, value: now, kind: "chain", pclass: "state" },
    ],
    via: `${via(dep)} @ head`,
  };
}

/** The deposit's share of its pool: the two getters and the division. */
export function spPoolShareProv(
  branch: string,
  deposit: string,
  total: string,
  block: number,
  dep: SpDeployment = LIQUITY_V2_SP,
): Provenance {
  const S = dep.stable.symbol;
  return {
    kind: "chain-derived",
    pclass: "state",
    words: depositNotesOf(dep, branch).share,
    verify: ask("getCompoundedBoldDeposit(depositor) and getTotalBoldDeposits()", dep),
    summary: `Share of the pool — the deposit now over all the ${S} in the ${branch} Stability Pool, both at the stamped block.`,
    contract: pool(branch, dep),
    source: { block },
    formula: "getCompoundedBoldDeposit(depositor) ÷ getTotalBoldDeposits()",
    inputs: [
      {
        label: `Deposit now, getCompoundedBoldDeposit(depositor), ${S}`,
        value: deposit,
        kind: "chain",
        pclass: "state",
      },
      { label: `All deposits, getTotalBoldDeposits(), ${S}`, value: total, kind: "chain", pclass: "state" },
    ],
    via: `${via(dep)} · getCompoundedBoldDeposit(depositor) ÷ getTotalBoldDeposits() @ head`,
  };
}

const SUM = {
  deposited: (_c: string, S: string) =>
    `${S} deposited — the sum of every DepositOperation's positive topUpOrWithdrawal on this deposit.`,
  withdrawn: (_c: string, S: string) =>
    `${S} withdrawn — the sum of every DepositOperation's negative topUpOrWithdrawal on this deposit.`,
  burned: (_c: string, S: string) =>
    `${S} burned at events — the sum of every DepositOperation's depositLossSinceLastOperation: the deposit liquidations used, written at the next event.`,
  kept: (_c: string, S: string) =>
    `Yield kept — the sum of every DepositOperation's yieldGainSinceLastOperation less its yieldGainClaimed: the ${S} yield the events added to the deposit.`,
  recorded: () =>
    "Deposit at the last event — the deposit before each operation, less its loss, plus its top-up or withdrawal and its yield kept, replayed from the first operation: the pool's deposits(depositor) after the last event.",
  yieldGain: (_c: string, S: string) =>
    `${S} yield paid at events — the sum of every DepositOperation's yieldGainSinceLastOperation.`,
  yieldClaimed: (_c: string, S: string) => `${S} yield claimed — the sum of every DepositOperation's yieldGainClaimed.`,
  collGain: (c: string) => `${c} paid in at events — the sum of every DepositOperation's ethGainSinceLastOperation.`,
  collClaimed: (c: string) =>
    `${c} claimed — the sum of every DepositOperation's ethGainClaimed, which includes the stash from earlier events.`,
  stash: (c: string) =>
    `${c} stashed — the ${c} paid in at events less what they sent, replayed from the first operation: the pool's stashedColl(depositor) after the last event.`,
} satisfies Record<string, (c: string, S: string) => string>;

const SUM_NOTE = {
  deposited: "deposited",
  withdrawn: "withdrawn",
  burned: "usedAtEvents",
  kept: "kept",
  recorded: "recorded",
  yieldGain: "yieldAtEvents",
  yieldClaimed: "yieldPaidOut",
  collGain: "collAtEvents",
  collClaimed: "collPaidOut",
  stash: "stashRecorded",
} satisfies Record<keyof typeof SUM, DepositNoteKey>;

/** An index sum: the deposit page reads it from the timeline route, a
 *  listing row from the listing route. */
export function spSumProv(
  what: keyof typeof SUM,
  branch: string,
  surface: "detail" | "listing" = "detail",
  dep: SpDeployment = LIQUITY_V2_SP,
): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    words: depositNotesOf(dep, branch)[SUM_NOTE[what]],
    summary: SUM[what](branch, dep.stable.symbol),
    contract: pool(branch, dep),
    via:
      surface === "detail"
        ? `GET ${dep.api}/stability-pool/timeline · position`
        : `GET ${dep.api}/stability-pool?wallet=… · row`,
  };
}

const SINCE = {
  burned: "deposits(depositor) − getCompoundedBoldDeposit(depositor)",
  yieldGain: "getDepositorYieldGainWithPending(depositor)",
  collGain: "getDepositorCollGain(depositor)",
} as const;

/** An open deposit's lifetime total: what its events recorded and what the pool
 *  has done since the last one, from its getters at the latest block. */
export function spLifetimeNowProv(
  what: keyof typeof SINCE,
  branch: string,
  recorded: string,
  since: string,
  dep: SpDeployment = LIQUITY_V2_SP,
): Provenance {
  const S = dep.stable.symbol;
  const name = {
    burned: `${S} used by liquidations`,
    yieldGain: `${S} yield earned`,
    collGain: `${branch} from liquidations`,
  }[what];
  return {
    kind: "chain-derived",
    pclass: "state",
    words: depositNotesOf(dep, branch)[
      ({ burned: "used", yieldGain: "yieldEarned", collGain: "collEarned" } as const)[what]
    ],
    verify: ask(SINCE[what], dep),
    summary: `${name} — the sum the deposit's events recorded, plus what the pool's getters give since the last event, at the latest block.`,
    contract: pool(branch, dep),
    formula: "recorded at events + since the last event",
    inputs: [
      { label: "recorded at events", value: recorded, kind: "derived", pclass: "indexed" },
      { label: `since the last event, ${SINCE[what]}`, value: since, kind: "chain", pclass: "state" },
    ],
    via: `GET ${dep.api}/stability-pool/timeline and ${via(dep)} @ head`,
  };
}

/** One operation's field, from its log. */
export function spTouchProv(
  summary: string,
  txHash: string,
  block: string,
  branch: string,
  dep: SpDeployment = LIQUITY_V2_SP,
  words?: ReceiptNote,
): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    words,
    summary,
    contract: pool(branch, dep),
    source: { block, txHash },
  };
}

/** What a compounding touch kept: the yield it added to the deposit, or the
 *  collateral it stashed, each its log's gain less its claim. */
export function spCompoundProv(
  what: "yield" | "stash",
  txHash: string,
  block: string,
  branch: string,
  inputs: { since: string; claimed: string },
  dep: SpDeployment = LIQUITY_V2_SP,
): Provenance {
  const y = what === "yield";
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: depositNotesOf(dep, branch)[y ? "yieldAdded" : "collStashed"],
    summary: y
      ? `${dep.stable.symbol} yield added — the DepositOperation's yieldGainSinceLastOperation less its yieldGainClaimed: the yield this event kept in the deposit.`
      : `${branch} stashed — the DepositOperation's ethGainSinceLastOperation less its ethGainClaimed: the ${branch} this event left in the pool for a later claim.`,
    formula: y ? "yieldGainSinceLastOperation − yieldGainClaimed" : "ethGainSinceLastOperation − ethGainClaimed",
    inputs: [
      {
        label: y ? "yieldGainSinceLastOperation" : "ethGainSinceLastOperation",
        value: inputs.since,
        kind: "chain",
        pclass: "emitted",
      },
      { label: y ? "yieldGainClaimed" : "ethGainClaimed", value: inputs.claimed, kind: "chain", pclass: "emitted" },
    ],
    contract: pool(branch, dep),
    source: { block, txHash },
  };
}

/** The branch's collateral in USD at its PriceFeed, read with the deposit. */
export function spFeedProv(branch: string, stale: boolean, dep: SpDeployment = LIQUITY_V2_SP): Provenance {
  return {
    kind: "chain",
    pclass: "oracle",
    words: depositNotesOf(dep, branch)[stale ? "priceStored" : "price"],
    verify: ask(stale ? "lastGoodPrice()" : "fetchPrice()", dep),
    summary: stale
      ? `${branch} in USD — the branch PriceFeed's lastGoodPrice() at the latest block: the price the branch's last operation fetched.`
      : `${branch} in USD — the branch PriceFeed's fetchPrice(), simulated at the latest block: the price the branch would liquidate and redeem at now.`,
    contract: feed(branch, dep),
    via: `${via(dep)} · ${stale ? "lastGoodPrice()" : "fetchPrice()"} @ head`,
  };
}

// ── What each liquidation did to the deposit (/stability-pool/liquidations):
//    the branch pool's P, S and scale replayed over its Liquidation logs with
//    StabilityPool.sol's integer arithmetic, from the deposit's last touch's
//    snapshot. The collateral is valued at the Liquidation log's _price. ─────

/** One liquidation: its block and transaction, for `source`. */
export interface SpLiqCoords {
  block: string;
  txHash: string;
}

/** The receipts for one deployment (Liquity V2 or a fork): its
 *  contracts, its stablecoin and its route. The amounts are read in 1e18
 *  (lib/liquity-v2/sp-decimals.ts). */
export function spLiqProvFor(dep: SpDeployment) {
  const LIQ_VIA = `GET ${dep.api}/stability-pool/liquidations`;
  const S = dep.stable.symbol;
  const replay = (branch: string, summary: string, at: SpLiqCoords | null, extra: Partial<Provenance> = {}) =>
    ({
      kind: "derived",
      pclass: "indexed",
      summary,
      contract: pool(branch, dep),
      via: LIQ_VIA,
      ...(at ? { source: { block: at.block, txHash: at.txHash } } : {}),
      ...extra,
    }) satisfies Provenance;

  return {
    boldLost: (b: string, at: SpLiqCoords, before: string, after: string) =>
      replay(
        b,
        `${S} burned — the deposit's compounded ${S} before this liquidation less after it, replayed from the pool's P and scale at this Liquidation log.`,
        at,
        {
          words: depositNotesOf(dep, b).liquidationUsed,
          formula: "compounded before − compounded after",
          inputs: [
            { label: `compounded before, ${S}`, value: before, kind: "derived", pclass: "indexed" },
            { label: `compounded after, ${S}`, value: after, kind: "derived", pclass: "indexed" },
          ],
        },
      ),
    collGained: (b: string, at: SpLiqCoords) =>
      replay(
        b,
        `${b} gained — the deposit's ${b} gain after this liquidation less before it, replayed from the pool's S at this Liquidation log. The page does not hold the two gains.`,
        at,
        { words: depositNotesOf(dep, b).liquidationPaid },
      ),
    price: (b: string, at: SpLiqCoords) => ({
      kind: "chain" as const,
      pclass: "emitted" as const,
      words: depositNotesOf(dep, b).liquidationPrice,
      summary: `${b} block price — the Liquidation log's _price: the ${S} per ${b} the branch liquidated at in this block.`,
      contract: { name: `${dep.name} ${b} TroveManager`, address: spPool(dep, b)?.troveManager ?? "" },
      source: { block: at.block, txHash: at.txHash },
      via: LIQ_VIA,
    }),
    value: (b: string, at: SpLiqCoords, coll: string, price: string) =>
      replay(
        b,
        `${b} gained, in ${S} — the ${b} this liquidation paid the deposit, valued at the liquidation's block price and rounded down to 18 decimals.`,
        at,
        {
          words: depositNotesOf(dep, b).liquidationValue,
          formula: `${b} gained × _price, rounded down`,
          inputs: [
            { label: `${b} gained`, value: coll, kind: "derived", pclass: "indexed" },
            { label: `_price, ${S} per ${b}`, value: price, kind: "chain", pclass: "emitted" },
          ],
        },
      ),
    net: (b: string, at: SpLiqCoords, value: string, lost: string) =>
      replay(b, `Net, in ${S} — the ${b} gained valued at the liquidation's block price, less the ${S} burned.`, at, {
        words: depositNotesOf(dep, b).liquidationNet,
        formula: `${b} gained in ${S} − ${S} burned`,
        inputs: [
          { label: `${b} gained, in ${S}`, value, kind: "derived", pclass: "indexed" },
          { label: `${S} burned`, value: lost, kind: "derived", pclass: "indexed" },
        ],
      }),
    /** A column's sum over the period: between the two touches, or since the
     *  last touch for the open period. `column` is plural, `one` singular;
     *  `wrote`, the closing touch's block where that touch wrote the same amount. */
    sum: (
      what: "spanPaid" | "spanValue" | "spanUsed" | "spanNet",
      b: string,
      head: string,
      column: string,
      one: string,
      times: number[],
      open = false,
      wrote?: string,
    ) => {
      const count = times.length;
      return replay(
        b,
        `${head} — ${count === 1 ? `the 1 liquidation's ${one}` : `the sum of the ${printCount(count)} liquidations' ${column}`} ${open ? "since the last event" : "between the two events"}.${wrote ? ` The event at block ${Number(wrote).toLocaleString("en-US")} wrote the same amount.` : ""}`,
        null,
        { words: depositNotesOf(dep, b)[what], formula: `Σ ${one}`, inputs: sumRowsOf(times, { of: "liquidations" }) },
      );
    },
    /** The closing touch's own figures, from its DepositOperation. */
    touchLoss: (b: string, txHash: string, block: string) =>
      spTouchProv(
        `${S} burned at the event — the closing DepositOperation's depositLossSinceLastOperation: the deposit liquidations used since the event before.`,
        txHash,
        block,
        b,
        dep,
        depositNotesOf(dep, b).usedBefore,
      ),
    touchGain: (b: string, txHash: string, block: string) =>
      spTouchProv(
        `${b} paid in at the event — the closing DepositOperation's ethGainSinceLastOperation: the ${b} liquidations paid the deposit since the event before.`,
        txHash,
        block,
        b,
        dep,
        depositNotesOf(dep, b).collIn,
      ),
    /** The open period's end: the newest block the index has read the pool to. */
    servedThru: (b: string, block: string) =>
      replay(
        b,
        "Latest block the index has read — the newest block the index has read the branch pool's events and liquidations to: the route's served_thru_block.",
        null,
        { source: { block } },
      ),
    /** A compounding touch's deposit change, where a loss landed with it. */
    depositChange: (b: string, txHash: string, block: string, before: string, after: string) => ({
      kind: "derived" as const,
      pclass: "indexed" as const,
      words: depositNotesOf(dep, b).depositMoved,
      summary:
        "Deposit change — the deposit after this event less the deposit before it: the yield the event kept less the loss since the last event.",
      formula: "deposit after − deposit before",
      inputs: [
        { label: "deposit before", value: before, kind: "derived" as const, pclass: "indexed" as const },
        { label: "deposit after", value: after, kind: "derived" as const, pclass: "indexed" as const },
      ],
      contract: pool(b, dep),
      source: { block, txHash },
      via: `GET ${dep.api}/stability-pool/timeline`,
    }),
  };
}

/** When each of a period's liquidations stood, for its sums. */
export const liquidationTimes = (s: Pick<LiquityV2DepositStretch, "liquidations">): number[] =>
  s.liquidations.map((l) => Number(l.block_timestamp));

/** A closed period's figure, for a line that lists the note: the net, or,
 *  where no liquidation falls between the touches, the BOLD the closing touch
 *  wrote as burned. */
export function spLiquidationsNoteProv(note: SpLiquidationsNote): Provenance {
  const dep = SP_DEPLOYMENTS[note.deployment ?? "liquity-v2"];
  const P = spLiqProvFor(dep);
  const S = dep.stable.symbol;
  const b = note.branch;
  const n = note.stretch.liquidations.length;
  const to = note.stretch.to;
  if (n === 0 && to) return P.touchLoss(b, to.tx_hash, to.block_number);
  return P.sum("spanNet", b, "Net between the events", `nets in ${S}`, `net in ${S}`, liquidationTimes(note.stretch));
}

/** A Trove the deposit's transaction acted on (ui-jobs 751): the branch
 *  TroveManager's TroveOperation logs for it in that transaction, each with
 *  its operation and its log index as stored. */
export function spTxTroveProv(t: TxTrove, idText: string, txHash: string): Provenance {
  const ops = t.ops.map((o) => `${o.operation} (${o.operation_enum}) at log index ${o.log_index}`).join(", ");
  return {
    kind: "chain",
    pclass: "emitted",
    summary: `Trove ${idText} (${t.collateralType}) — the ${t.collateralType} TroveManager's TroveOperation ${t.ops.length === 1 ? "log" : "logs"} for this Trove in this transaction, by _operation: ${ops}.`,
    inputs: t.ops.map((o) => ({
      label: `TroveOperation _operation, log index ${o.log_index}`,
      value: `${o.operation} (${o.operation_enum})`,
      kind: "chain" as const,
      pclass: "emitted" as const,
    })),
    contract: { name: `Liquity V2 ${t.collateralType} TroveManager`, address: t.ops[0].contract_address },
    source: { block: t.ops[0].block_number, txHash },
    via: "GET /api/liquity-v2/tx/:hash/troves",
  };
}
