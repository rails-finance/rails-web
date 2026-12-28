// One vault holding as its page draws it, on every family (Yearn, Aave,
// MetaMorpho on Ethereum): what the family's readers answered, at one block,
// and what the replay of the holder's own transfers adds up to. The family's
// route reads and hands its facts to `vaultHolderData`; the client half
// (components/vaults/vault-holder-position-page.tsx) draws the answer.
//
// The rows go to the browser packed (`packEvents`): a holding of 1,500 events
// repeats every field's name and both decimals on each one, and its running
// balance is the sum of its own moves.

import { computeVaultPositionEconomics, type VaultPositionEconomics } from "@/lib/aave-vaults/position-economics";
import type { ServerRead } from "@/lib/shared/server-head-read";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { withChanges, type FlowChange } from "@/lib/shared/flows-changes";
import { vaultDrawWindow, type VaultHolderEvent, type VaultHolderTimeline } from "@/lib/shared/vault-holder-timeline";
import type { AaveVaultRef } from "@/lib/sources/chain/aave-ethereum-vault";
import type { RawAmount } from "@/lib/sources/chain/morpho-base-vault";
import { vaultHoldingHistory, type VaultHoldingHistory } from "@/lib/vaults/earned";
import { type NearSharePrice, nearSharePrices, vaultFlowTimeline } from "@/lib/vaults/vault-flows";
import type { VaultYieldRead } from "@/lib/vaults/yield";

/** The holders' families that have this page. */
export type VaultHolderFamily = "yearn" | "sgho" | "stata" | "umbrella-stake" | "morpho";

/** What the family's readers answered about the vault and this address in it,
 *  every figure at `block`. */
export interface VaultHolderFacts {
  family: VaultHolderFamily;
  holder: string;
  block: number;
  readBy?: ServerRead | null;
  vault: {
    address: string;
    name: string;
    symbol: string;
    /** The release its factory made it at, where the family has them. */
    release: string | null;
    /** Yearn's Registry endorses it; null where the family has no such list. */
    endorsed: boolean | null;
  };
  asset: { address: string; symbol: string; decimals: number };
  shareDecimals: number;
  shares: RawAmount;
  /** The vault's own conversion of `shares`; null where it did not answer, or
   *  where the reader does not ask it of 0 shares. */
  claim: RawAmount | null;
  /** `maxWithdraw` of this holder; null where it did not answer. */
  maxWithdraw: RawAmount | null;
  totalSupply: RawAmount | null;
  totalAssets: RawAmount | null;
  /** One whole share in the asset. */
  sharePrice: RawAmount | null;
  /** Why no amount in the asset is printed: its decimals disagree. */
  withheld?: string;
  /** What the share price's receipt adds where the decimals disagree. */
  scaleNote?: string;
  /** Umbrella: this address's cooldown, its state and the words for it. */
  cooldown?: { state: string; text: string };
  /** Umbrella: the reserve its stake backs. */
  reserveSymbol?: string;
  /** The holder is itself one of Aave's vaults. */
  catalogued?: AaveVaultRef;
  /** MetaMorpho's `DECIMALS_OFFSET()`; null where it did not answer. */
  decimalsOffset?: number | null;
}

/** The rows as they travel: `[kind, transaction, log index, block, time,
 *  shares moved, assets, share price, other party, reverted, extra]`. */
type PackedEvent = [
  kind: number,
  tx: string,
  log: number,
  block: number,
  at: number,
  delta: string,
  assets: string | 0,
  price: string | 0,
  party: string | 0,
  reverted?: 0 | 1,
  extra?: VaultHolderEvent["extra"],
];

export interface PackedEvents {
  shareDecimals: number;
  assetDecimals: number;
  /** The balance before the oldest row held. */
  from: string;
  /** Newest first. */
  rows: PackedEvent[];
}

const KINDS: VaultHolderEvent["kind"][] = [
  "deposit",
  "withdrawal",
  "transfer-in",
  "transfer-out",
  "transfer-self",
  "cooldown",
];

export function packEvents(events: readonly VaultHolderEvent[]): PackedEvents {
  const oldest = events[events.length - 1];
  return {
    shareDecimals: events[0]?.shareDecimals ?? 18,
    assetDecimals: events[0]?.assetDecimals ?? 18,
    from: oldest ? (BigInt(oldest.balanceAfter) - BigInt(oldest.sharesDelta)).toString() : "0",
    rows: events.map((e) => {
      const row: PackedEvent = [
        KINDS.indexOf(e.kind),
        e.txHash,
        e.logIndex,
        e.blockNumber,
        e.timestamp,
        e.sharesDelta,
        e.assets ?? 0,
        e.sharePriceAtBlock ?? 0,
        e.counterparty ?? 0,
      ];
      if (e.sharePriceReverted || e.extra) row.push(e.sharePriceReverted ? 1 : 0);
      if (e.extra) row.push(e.extra);
      return row;
    }),
  };
}

export function unpackEvents(p: PackedEvents): VaultHolderEvent[] {
  const events: VaultHolderEvent[] = new Array(p.rows.length);
  let held = BigInt(p.from);
  for (let i = p.rows.length - 1; i >= 0; i--) {
    const [kind, tx, log, block, at, delta, assets, price, party, reverted, extra] = p.rows[i];
    held += BigInt(delta);
    events[i] = {
      id: `${tx}:${log}`,
      txHash: tx,
      blockNumber: block,
      timestamp: at,
      logIndex: log,
      kind: KINDS[kind],
      counterparty: party || null,
      sharesDelta: delta,
      balanceAfter: held.toString(),
      assets: assets || null,
      sharePriceAtBlock: price || null,
      ...(reverted ? { sharePriceReverted: true as const } : {}),
      shareDecimals: p.shareDecimals,
      assetDecimals: p.assetDecimals,
      ...(extra ? { extra } : {}),
    };
  }
  return events;
}

export interface VaultHolderData extends VaultHolderFacts {
  /** The block's time, seconds; null where it was not read. */
  at: number | null;
  /** The reader's timeline, its rows apart. */
  timeline: Omit<VaultHolderTimeline, "events">;
  events: PackedEvents;
  /** The newest event's time, seconds; null with none. */
  lastAt: number | null;
  /** Profit or loss with its legs, and the first event. */
  history: VaultHoldingHistory;
  /** Null where the replay did not give the balance, or was not read. */
  economics: VaultPositionEconomics | null;
  flows: FlowTimeline | null;
  /** The share price the flows value an event at where its block's was not
   *  read, by event; null where they leave it out (`nearSharePrices`). */
  near: Record<string, NearSharePrice | null>;
  /** The most the shares held were worth after an event, or now, raw. */
  peakRaw: string;
}

/** The most the shares were worth, at each event's share price and at the page's
 *  block. An event whose price was not read takes the one before it. */
function peakWorth(all: readonly VaultHolderEvent[], shareDecimals: number, claimRaw: string | null): string {
  const one = BigInt(10) ** BigInt(shareDecimals);
  let peak = BigInt(claimRaw ?? 0);
  let price = BigInt(0);
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].sharePriceAtBlock) price = BigInt(all[i].sharePriceAtBlock!);
    const worth = (BigInt(all[i].balanceAfter) * price) / one;
    if (worth > peak) peak = worth;
  }
  return peak.toString();
}

/** The shares held: the vault read's balance, or where that call did not answer
 *  the one the history's check read at the same block. Null where neither did. */
export function sharesHeld(
  read: RawAmount | null,
  timeline: Pick<VaultHolderTimeline, "reconcile"> | null,
  shareDecimals: number,
): RawAmount | null {
  const raw = timeline?.reconcile?.onChain;
  return read ?? (raw != null ? { raw, value: Number(raw) / 10 ** shareDecimals } : null);
}

/** The page's data from the family's facts and the reader's answer. `all` is
 *  the whole history: every sum is over it, and the page draws its newest
 *  `VAULT_TIMELINE_DRAW_ROWS` rows. `daily` is the store's share price a day,
 *  `changes` the vault's own changes inside the life. */
export function vaultHolderData(
  facts: VaultHolderFacts,
  timeline: VaultHolderTimeline,
  all: VaultHolderEvent[],
  daily: readonly VaultYieldRead[],
  changes: FlowChange[] = [],
): VaultHolderData {
  const { vault, asset, shareDecimals, claim, shares, holder, block } = facts;
  // No shares are worth 0 with no read: Aave's reader does not ask the vault for it.
  const claimRaw = claim?.raw ?? (BigInt(shares.raw) === BigInt(0) ? "0" : null);
  const economics = computeVaultPositionEconomics({
    timeline: { ...timeline, events: all },
    coords: {
      chainId: 1,
      blockNumber: block,
      vault: vault.address,
      vaultName: vault.name,
      assetSymbol: asset.symbol,
      shareSymbol: vault.symbol,
      holder,
    },
    sharesRaw: shares.raw,
    claimRaw,
    shareSymbol: vault.symbol,
    shareDecimals,
    assetSymbol: asset.symbol,
    assetDecimals: asset.decimals,
    vaultAddress: vault.address,
    assetAddress: asset.address,
  });
  const sharePriceNow = facts.sharePrice && facts.sharePrice.value > 0 ? facts.sharePrice.value : null;
  const flows = economics
    ? vaultFlowTimeline(all, {
        assetSymbol: asset.symbol,
        shareSymbol: vault.symbol,
        shareDecimals,
        assetDecimals: asset.decimals,
        blockNumber: timeline.blockNumber,
        blockTimestamp: timeline.blockTimestamp,
        sharesRaw: shares.raw,
        claimRaw,
        vaultAddress: vault.address,
        assetAddress: asset.address,
        chainId: 1,
        sharePriceNow,
        daily,
      })
    : null;
  const near = flows
    ? nearSharePrices(all, {
        sharesRaw: shares.raw,
        claimRaw,
        shareDecimals,
        assetDecimals: asset.decimals,
        blockNumber: timeline.blockNumber,
        blockTimestamp: timeline.blockTimestamp,
        sharePriceNow,
        daily,
      })
    : {};
  const { events: _, ...rest } = timeline;
  const { events, drawn } = vaultDrawWindow(all);
  return {
    ...facts,
    at: timeline.blockTimestamp > 0 ? timeline.blockTimestamp : null,
    timeline: { ...rest, coverage: { ...rest.coverage, drawn } },
    events: packEvents(events),
    lastAt: all[0] && all[0].timestamp > 0 ? all[0].timestamp : null,
    history: vaultHoldingHistory(all, {
      shareDecimals,
      claimRaw,
      blockNumber: block,
      replayed: economics != null && flows != null,
      near: (e) => {
        const p = near[e.id];
        return p ? { raw: BigInt(Math.round(p.price * 10 ** asset.decimals)), day: p.day, block: p.block } : null;
      },
    }),
    economics,
    flows: withChanges(flows, changes),
    near,
    peakRaw: peakWorth(all, shareDecimals, claimRaw),
  };
}

/** The page's data where the history did not come back: what the vault answered,
 *  with no event and nothing added up. */
export const vaultHolderUnread = (facts: VaultHolderFacts): VaultHolderData =>
  vaultHolderData(
    facts,
    {
      vault: facts.vault.address,
      holder: facts.holder,
      blockNumber: facts.block,
      blockTimestamp: 0,
      unread: "a read on this path did not answer",
      reconcile: null,
      events: [],
      notes: [],
      coverage: { fromDeployment: true, logCount: 0, withheldAbove: null, logCountIsLowerBound: false },
    },
    [],
    [],
  );
