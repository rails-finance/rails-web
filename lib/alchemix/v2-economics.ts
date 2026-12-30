// Alchemix V2 position economics: the lifetime flows the tower draws.
// ----------------------------------------------------------------------------
// Pure, over ONE V2 account's own rows. Nothing here reads a V3 figure, and no
// V3 page calls it, so a V2 amount cannot reach a V3 total (rails-ops
// reference/alchemix-v2-frozen-record.md).
//
//   • The DEBT side, in the synthetic: minted over the account's life, and
//     against it what was burned, and the debt a Repay or a Liquidate
//     cancelled (the log's `credit`). Before block 14,755,727 those two logs
//     carried no credit, so a side with a pre-break row states neither total:
//     a sum over part of them would read as the whole. What is left owing at
//     close is the frozen read. The gap between the flows and it is the
//     harvested yield, which paid the debt down every block with no log.
//     V2's `Liquidate` is the account holder repaying their own debt by
//     selling their own collateral shares — nobody else is involved, so its
//     credit joins `exited` (voluntary) beside Repaid, never `liquidated`
//     (rails-ops reference/alchemix-v2-frozen-record.md). V2 has no event for
//     a third party acting on the account, so that bucket is always empty
//     here.
//   • The COLLATERAL side: what the account held at close, in the underlying,
//     one line per underlying token. Deposits are logged in yield tokens and
//     withdrawals in shares, two units that do not subtract, so no deposited or
//     withdrawn total is drawn.
//
// No USD anywhere: the collateral was swept on the day these figures stop, and
// a price at any other block would state a value no read supports.

import type { ChainTruthTowerData, TowerLine } from "@/lib/shared/chain-truth-economics";
import { isAlchemixV2Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import {
  v2FrozenDebtProv,
  v2HeldSumProv,
  v2SummedProv,
  v2UnderlyingProv,
  type AlchemixV2Coords,
} from "@/lib/alchemix/v2-provenance";
import type { AlchemixV2PositionSummary } from "@/types/api/alchemix";
import { V2_WORDS } from "@/lib/alchemix/transmuter-words";
import { decimalAdd, formatUnitsExact } from "@/lib/utils/format";

const SYNTHETIC_DECIMALS = 18;

function sumField(
  events: BaseActivityEvent[],
  type: string,
  field: string,
): { raw: bigint; count: number; complete: boolean } {
  let raw = BigInt(0);
  let count = 0;
  let complete = true;
  for (const e of events) {
    if (!isAlchemixV2Event(e) || e.context.data.eventType !== type) continue;
    const v = e.context.data.raw[field];
    count += 1;
    if (v == null) {
      complete = false;
      continue;
    }
    raw += BigInt(v.split(".")[0] || "0");
  }
  return { raw, count, complete };
}

/** An integer as a line states it: the number drawn, and every digit. */
const scaled = (raw: bigint, decimals: number) => ({
  amount: Number(raw) / 10 ** decimals,
  exact: formatUnitsExact(raw.toString(), decimals),
});

type V2Underlying = AlchemixV2PositionSummary["collateral"][number]["underlying"];

/** One yield token's worth in the snapshot, with the read of its rate. */
export function v2WorthLine(
  c: AlchemixV2PositionSummary["collateral"][number],
  u: NonNullable<V2Underlying>,
  p: AlchemixV2PositionSummary,
  coords: AlchemixV2Coords,
): TowerLine {
  return {
    key: `worth-${c.yieldToken.address}`,
    symbol: u.symbol,
    address: u.address,
    ...scaled(BigInt(u.raw), u.decimals),
    usd: null,
    prov: v2UnderlyingProv(
      u.symbol,
      u.raw,
      u.decimals,
      c.yieldToken.symbol,
      c.yieldToken.decimals,
      u.perShareRaw,
      p.frozenAtBlock,
      coords,
    ),
  };
}

/** The vaults whose shares' worth in the snapshot was not read, by name: the
 *  collateral stated leaves them out. */
export const v2VaultsUnread = (p: AlchemixV2PositionSummary): string[] =>
  p.collateral.filter((c) => c.shares.raw !== "0" && (c.readStale || !c.underlying)).map((c) => c.yieldToken.symbol);

/** The collateral in the snapshot, a line per underlying token. Two yield
 *  tokens over one underlying are the same token and sum. */
export function v2Held(p: AlchemixV2PositionSummary, coords: AlchemixV2Coords): TowerLine[] {
  const byUnderlying = new Map<string, { raw: bigint; decimals: number; parts: { of: string; line: TowerLine }[] }>();
  for (const c of p.collateral) {
    const u = c.underlying;
    if (!u || c.readStale || BigInt(u.raw) === BigInt(0)) continue;
    const sum = byUnderlying.get(u.address) ?? { raw: BigInt(0), decimals: u.decimals, parts: [] };
    sum.raw += BigInt(u.raw);
    sum.parts.push({ of: c.yieldToken.symbol, line: v2WorthLine(c, u, p, coords) });
    byUnderlying.set(u.address, sum);
  }
  return [...byUnderlying.entries()].map(([address, { raw, decimals, parts }]) => {
    const { symbol, prov } = parts[0].line;
    return {
      key: `held-${address}`,
      symbol,
      address,
      ...scaled(raw, decimals),
      usd: null,
      prov:
        parts.length === 1
          ? prov
          : v2HeldSumProv(
              symbol,
              raw.toString(),
              decimals,
              parts.map((x) => ({ of: x.of, exact: x.line.exact! })),
              p.frozenAtBlock,
              coords,
            ),
    };
  });
}

export function computeAlchemixV2Economics(
  p: AlchemixV2PositionSummary,
  events: BaseActivityEvent[],
  coords: AlchemixV2Coords,
): ChainTruthTowerData {
  const sym = p.syntheticSymbol;
  const minted = sumField(events, "mint", "amount");
  const burned = sumField(events, "burn", "amount");
  const repaid = sumField(events, "repay", "credit");
  const liquidated = sumField(events, "liquidate", "credit");

  const exited: TowerLine[] = [];
  if (burned.raw > BigInt(0)) {
    exited.push({
      key: "burned",
      symbol: sym,
      ...scaled(burned.raw, SYNTHETIC_DECIMALS),
      usd: null,
      prov: v2SummedProv("burn", "Burned", sym, burned.count, coords),
      flowLabel: "Burned",
    });
  }
  if (repaid.complete && repaid.raw > BigInt(0)) {
    exited.push({
      key: "repaid",
      symbol: sym,
      ...scaled(repaid.raw, SYNTHETIC_DECIMALS),
      usd: null,
      prov: v2SummedProv("repay", "Repaid", sym, repaid.count, coords),
      flowLabel: "Repaid",
    });
  }
  // A V2 Liquidate is the account holder repaying their own debt by selling
  // their own collateral shares, so its credit is a voluntary exit beside
  // Repaid — never the involuntary `liquidated` bucket, which V2 has no event
  // to fill (rails-ops reference/alchemix-v2-frozen-record.md).
  if (liquidated.complete && liquidated.raw > BigInt(0)) {
    exited.push({
      key: "liquidated",
      symbol: sym,
      ...scaled(liquidated.raw, SYNTHETIC_DECIMALS),
      usd: null,
      prov: v2SummedProv("liquidate", V2_WORDS.selfLiquidation, sym, liquidated.count, coords),
      flowLabel: V2_WORDS.selfLiquidation,
    });
  }

  const debt = p.frozenDebt;
  const owed =
    debt && debt.sign === "debt"
      ? [
          {
            key: "owed-at-close",
            symbol: sym,
            amount: debt.formatted,
            exact: formatUnitsExact(debt.raw.replace(/^-/, ""), SYNTHETIC_DECIMALS),
            usd: null,
            prov: v2FrozenDebtProv(sym, debt.raw, debt.asOfBlock, coords),
          },
        ]
      : [];

  const held = v2Held(p, coords);
  const oneUnit = new Set(held.map((l) => l.symbol)).size === 1;
  const heldExact = held.reduce((a, l) => decimalAdd(a, l.exact!)!, "0");

  return {
    valued: false,
    collateral: {
      current: held,
      exited: [],
      liquidated: [],
      lifetimeInflow: oneUnit ? held.reduce((a, l) => a + l.amount, 0) : 0,
      ...(oneUnit ? { lifetimeInflowExact: heldExact } : {}),
    },
    debt: {
      current: owed,
      exited,
      // V2 has no event for a third party acting on the account, so this
      // side never carries a line.
      liquidated: [],
      lifetimeInflow: scaled(minted.raw, SYNTHETIC_DECIMALS).amount,
      lifetimeInflowExact: scaled(minted.raw, SYNTHETIC_DECIMALS).exact,
    },
    collateralUnit: oneUnit ? held[0]?.symbol : undefined,
    debtUnit: sym,
    collateralTitle: V2_WORDS.heldSnapshot,
    debtTitle: V2_WORDS.owedSnapshot,
    debtInflowLabel: "Minted",
  };
}

/** Whether an event of this kind, from before the break, does not say what debt
 *  it cleared. */
export const v2CreditUnrecorded = (events: BaseActivityEvent[], type: "repay" | "liquidate"): boolean =>
  !sumField(events, type, "credit").complete;
