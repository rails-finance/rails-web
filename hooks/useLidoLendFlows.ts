"use client";

// The Lifetime flows timeline for a Lido Lend position page: the rows as
// Morpho's replay reads them (lib/lido-lend/flows.ts) through Morpho's flows
// (lib/morpho/flows.ts), in WETH. The page's events must be the whole
// history; a window draws nothing. Collateral is valued at the oracle price a
// row stored (a settlement or a liquidation), else once a UTC day at the
// block of the day's last row, read through /api/chain/lido-lend/at-block
// (the price at the end of that block), at most LIDO_LEND_FLOW_PRICE_DAYS
// days a page, two reads at a time. It also gives the page the value that ties
// the panel to the timeline (components/shared/flow-focus-context.tsx).

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { useFlowsHealth } from "@/hooks/useFlowsHealth";
import { MORPHO_COLL_KEY, morphoHealthSource, morphoLiqPrice, morphoLltvReads } from "@/lib/morpho/flows-health";
import {
  MO,
  morphoFlowMarks,
  morphoFlowReplay,
  morphoFlowTimeline,
  morphoFocusEvents,
  morphoUnpriced,
  type MorphoLive,
  type MorphoRoles,
} from "@/lib/morpho/flows";
import { type MorphoDayMiss, morphoDayPriceMap, morphoMissedDays, morphoPriceDayBlocks } from "@/lib/morpho/price-days";
import {
  LIDO_LEND_FLOW_PRICE_DAYS,
  lidoLendFlowEvents,
  lidoLendFlowSums,
  lidoLendNeedsPrices,
  lidoLendVaultSupply,
  type LidoLendFlowRow,
} from "@/lib/lido-lend/flows";
import { loadLidoLendAtBlock, type LidoLendFixturePrices } from "@/lib/lido-lend/use-at-block";
import { tokensNow, type FlowSums, type TokensNow } from "@/lib/shared/flow-sums";
import type { LidoLendMarket } from "@/lib/lido-lend/deployment";
import type { LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";

const NO_EVENTS: never[] = [];

export interface LidoLendFlowsInput {
  /** The page's rows when they are the whole history; null otherwise. */
  wholeRows: LidoLendFlowRow[] | null;
  market: LidoLendMarket;
  open: boolean;
  /** The head read, where the page has it for this account. */
  live: LidoLendHeadResponse | null;
  /** What a vault depositor supplies, at the index's block (`lidoLendVaultSupply`). */
  vaultSupply?: ReturnType<typeof lidoLendVaultSupply>;
  /** That read failed. */
  liveFailed?: boolean;
  /** A page fixture's oracle prices, by block, in place of the at-block reads. */
  fixture?: LidoLendFixturePrices;
}

export interface LidoLendFlowsNoteFacts {
  /** Each line's tokens over the position's life, and what is held now. */
  sums: FlowSums;
  /** The rows with no vault rate of their own, which the sums leave out, and their shares. */
  unrated: ReturnType<typeof lidoLendFlowSums>["unrated"];
  now: TokensNow | null;
  /** The block a vault depositor's supply is stated at, where not the head read's. */
  supplyBlock?: number;
  /** The live read answered with no balance, or failed. */
  todayUnread: boolean;
  roles: MorphoRoles;
  /** Collateral flows valued at a stored or a read price, at the nearest one's
   *  within 7 days, and with none that near. */
  priced: number;
  nearest: number;
  noFigure: number;
  /** Of those two, the flows on a day the page did not ask the oracle about. */
  notAsked: number;
  /** Oracle reads the panel made for this page. */
  reads: number;
  liquidations: number;
  badDebt: number;
  settlements: number;
  /** The rows include a vault depositor's. */
  vault: boolean;
}

export function useLidoLendFlows(p: LidoLendFlowsInput): {
  timeline: FlowTimeline | null;
  /** Why nothing is drawn, with the history read. */
  undrawn: string | undefined;
  /** The flow history over these events alone, for the strip's marks. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  read: FlowsRead;
  focus: FlowFocusValue;
  facts: LidoLendFlowsNoteFacts | null;
} {
  const { wholeRows, market, fixture } = p;
  const bare = useMemo(() => (wholeRows ? lidoLendFlowEvents(wholeRows, market) : []), [wholeRows, market]);
  const blocks = useMemo(
    () => (lidoLendNeedsPrices(bare) ? morphoPriceDayBlocks(bare, LIDO_LEND_FLOW_PRICE_DAYS) : []),
    [bare],
  );
  const blocksKey = `${market.id}:${blocks.join(",")}`;
  const [prices, setPrices] = useState<{
    key: string;
    map: Map<number, number>;
    reads: number;
    missed: ReadonlyMap<number, MorphoDayMiss>;
  } | null>(null);
  useEffect(() => {
    if (wholeRows == null) return;
    let live = true;
    const reads = new Map<number, number>();
    const answered = new Set<number>();
    let next = 0;
    // The price at the end of the day's last block: the at-block read of the
    // block after it.
    const worker = async () => {
      while (live && next < blocks.length) {
        const b = blocks[next++];
        const r = fixture ? fixture[b + 1] : await loadLidoLendAtBlock(market.id, b + 1);
        if (r) answered.add(b);
        if (r && r.price > 0) reads.set(b, r.price);
      }
    };
    Promise.all(Array.from({ length: Math.min(2, blocks.length) }, worker)).then(() => {
      if (live)
        setPrices({
          key: blocksKey,
          map: morphoDayPriceMap(bare, reads),
          reads: blocks.length,
          missed: morphoMissedDays(bare, blocks, (b) => answered.has(b)),
        });
    });
    return () => {
      live = false;
    };
    // `blocksKey` stands for the market and the blocks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocksKey, wholeRows == null]);
  const priced = prices?.key === blocksKey ? prices.map : null;
  const missed = prices?.key === blocksKey ? prices.missed : undefined;
  const rows = useMemo(
    () => (wholeRows && priced ? lidoLendFlowEvents(wholeRows, market, priced) : null),
    [wholeRows, market, priced],
  );

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const h = p.live;
  const { vaultSupply } = p;
  const flowLive = useMemo<MorphoLive | null>(
    () =>
      h
        ? {
            price: h.market.oraclePrice > 0 ? h.market.oraclePrice : null,
            coll: h.position?.collateral.n ?? null,
            debt: h.position?.debt.n ?? null,
            supply: !h.position
              ? null
              : vaultSupply === undefined
                ? h.position.supplied.n || null
                : (vaultSupply?.amount ?? null),
            borrowApr: h.market.borrowApr,
            supplyApr: h.market.supplyApr,
          }
        : null,
    [h, vaultSupply],
  );
  const opts = useMemo(
    () =>
      now != null
        ? {
            loanSymbol: market.loan.symbol,
            collSymbol: market.collateral.symbol,
            loanAddress: market.loan.address,
            collAddress: market.collateral.address,
            lltv: market.lltv,
            now,
            live: p.open ? flowLive : null,
            missed,
            nearOnly: true,
          }
        : null,
    [now, market, p.open, flowLive, missed],
  );
  const replay = useMemo(() => (rows && opts && rows.length > 0 ? morphoFlowReplay(rows, opts) : null), [rows, opts]);
  const over = useCallback(
    (only: ReadonlySet<string>) => (replay && opts ? morphoFlowMarks(replay, opts, only) : null),
    [replay, opts],
  );
  const replayedTimeline = useMemo(() => (rows && opts ? morphoFlowTimeline(rows, opts) : null), [rows, opts]);
  const given = useMemo(
    () =>
      replay?.roles.borrower
        ? morphoLltvReads(
            replay.replayed.map((r) => r.ev),
            market.lltv,
          )
        : null,
    [replay, market.lltv],
  );
  const healthSource = useMemo(() => morphoHealthSource(MAINNET_CHAIN_ID, market.loan.symbol), [market.loan.symbol]);
  const pos = p.open ? (h?.position ?? null) : null;
  const risk = pos && pos.ltv != null && pos.ltv > 0 && pos.debt.n > 0 ? pos : null;
  const grain = 10 ** (replayedTimeline?.unit?.scale ?? 0);
  const [rColl, rDebt] = [risk?.collateral.n ?? 0, risk?.debt.n ?? 0];
  const liveLevels = useMemo(
    () => (rColl > 0 ? { [MORPHO_COLL_KEY]: morphoLiqPrice(rColl, rDebt, market.lltv) * grain } : null),
    [rColl, rDebt, market.lltv, grain],
  );
  const timeline = useFlowsHealth(replayedTimeline, {
    reader: null,
    given,
    source: healthSource,
    events: NO_EVENTS,
    liveHf: risk?.ltv ? market.lltv / risk.ltv : null,
    liveLevels,
    liveLine: risk ? market.lltv : null,
  });
  const focusEvents = useMemo(
    () => (replay ? morphoFocusEvents(replay, market.loan.symbol, market.collateral.symbol) : []),
    [replay, market],
  );
  const read: FlowsRead = wholeRows == null ? "withheld" : now == null || priced == null ? "reading" : "done";
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, read);
  const facts = useMemo<LidoLendFlowsNoteFacts | null>(() => {
    if (!replay) return null;
    const collFlows = replay.replayed.filter((r) =>
      r.legs.some(
        (l) =>
          l.bucket === MO.collIn ||
          l.bucket === MO.collOut ||
          l.bucket === MO.collSeized ||
          l.bucket === MO.collSettled,
      ),
    );
    const { near, none, notAsked } = morphoUnpriced(replay, missed);
    const liq = replay.replayed.filter((r) => r.ev.kind === "liquidation");
    const last = replay.replayed[replay.replayed.length - 1];
    const held = tokensNow(p.open, h ? (flowLive ?? {}) : null, last);
    const stated = lidoLendFlowSums(replay.replayed);
    return {
      ...stated,
      // With a move left out, the supply now is not what the sums come to.
      now: held && stated.unrated ? { ...held, supply: null } : held,
      ...(p.open && held?.supply && vaultSupply && !stated.unrated ? { supplyBlock: vaultSupply.block } : {}),
      todayUnread: held ? Object.values(held).includes(null) : p.liveFailed === true,
      roles: replay.roles,
      priced: collFlows.length - near - none,
      nearest: near,
      noFigure: none,
      notAsked,
      reads: prices?.reads ?? 0,
      liquidations: liq.length,
      badDebt: liq.filter((r) => r.legs.some((l) => l.bucket === MO.badDebt)).length,
      settlements: replay.replayed.filter((r) => r.ev.settled != null).length,
      vault: (wholeRows ?? []).some((f) => f.row.side === "vault"),
    };
  }, [replay, prices, missed, wholeRows, p.open, p.liveFailed, h, flowLive, vaultSupply]);
  const undrawn = facts?.unrated?.noRate ? "The vault's rate was not stored for any of its events." : undefined;
  return { timeline: undrawn ? null : timeline, undrawn, read, focus, facts, over };
}
