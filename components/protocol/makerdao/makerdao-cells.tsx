"use client";

// MakerDAO's T2 (ui-jobs 309 step 8): the card's `cells`, `notes` and `price`
// slots. Collateral and Debt over the Vat state after this event: the
// collateral is urn.ink, the debt urn.art × the ilk's rate at the block — what
// the vault owed there, the stability fee since the previous event a sub-line
// of Debt. Opened, the ilk read at the event's block (lib/makerdao/
// use-chain-history.ts) adds the collateral ratio before → after against the
// minimum and the OSM price to the price row. A give's owner before → after
// and a liquidation's auction (what it had to raise, what it sold, what it
// handed back) stand as notes under the grid. The index carries no gas for
// Maker's rows, so the row states none. Each figure traces via <Prov>.

import { priceDigits } from "@/lib/shared/price-operand";
import type { ReactNode } from "react";
import { collAmount, debtDigits, usdPrice } from "@/lib/makerdao/price-format";
import type { MakerDAOContext } from "@/lib/shared/types/event-shape";
import { Prov, type Provenance, type ProvInput } from "@/components/shared/provenance";
import { chainTruthDeltaValue, reconstructTransition } from "@/components/shared/chain-truth-event";
import {
  EventNotes,
  NoteLine,
  useChainTruthCells,
  type ChainTruthCellStat,
} from "@/components/shared/chain-truth-cells";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { EventCardOpened } from "@/components/shared/event-card";
import type { EventCardPrice } from "@/components/shared/event-price-row";
import {
  inkAfterProv,
  dinkProv,
  inkBeforeProv,
  debtAfterProv,
  debtBeforeProv,
  debtChangeProv,
  interestSincePreviousProv,
  eventPriceProv,
  atBlockPriceProv,
  eventChangeProv,
  eventRatioProv,
  matAtBlockProv,
  roomAtBlockProv,
  auctionProv,
  giveDstProv,
  giveOwnerProv,
  ownerBeforeProv,
  type MakerCoords,
} from "@/lib/makerdao/event-provenance";
import { formatExactDecimal, formatNumber, formatUsdValue, numberText } from "@/lib/utils/format";
import { ilkDebtSymbol, isLseIlk } from "@/lib/makerdao/asset-catalog";
import { MAKER_LEFTOVER } from "@/lib/makerdao/first-view-words";
import { MAKER_EVENT_NOTES } from "@/lib/makerdao/receipt-notes";
import { useMakerVaultHistory, type MakerOwnerRef, type MakerOwnershipStep } from "@/lib/makerdao/vault-history";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { useMakerLedgerCells } from "./makerdao-ledger";
import { useMakerFlowPrice } from "@/lib/makerdao/flow-prices";
import { makerCollateralUsd, makerFlowUsd } from "@/lib/makerdao/usd-receipt";
import type { MakerAuctionRead, MakerTxContext } from "@/lib/makerdao/chain-history-types";
import { formatDate } from "@/lib/date";
import { knownContract } from "@/lib/makerdao/known-contracts";
import { shortAddr } from "@/lib/makerdao/ownership-prose";
import { useMakerIlkAt } from "@/lib/makerdao/use-chain-history";
import type { MakerIlkAt } from "@/lib/makerdao/chain-history-types";
import type { MakerPriceCap } from "@/lib/makerdao/usd-receipt";

const fmt = (human: string): string => formatNumber(Number(human));
/** A running balance the answer did not carry is stated, never filled in. */
const fmtAfter = (human: string | undefined): string => (human == null ? "Not loaded" : fmt(human));

/** DAI at the cent, the grain every DAI figure on a row is stated in. */
export const fmtDai = (n: number): string => numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** A collateral ratio at two decimals: 169.94%. */
export const fmtRatio = (r: number): string =>
  `${numberText(r * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
/** A minimum ratio at its own grain: 145%, 170%, 175%. */
export const fmtMat = (m: number): string => `${Number((m * 100).toFixed(2))}%`;

/** The collateral transition at the Maker grain (collAmount), where the
 *  shared form would state 0.254 beside a row header of 0.2538. */
export function collTransition<
  T extends { before: string; beforeExact?: string; change: string; changeExact?: string },
>(t: T | undefined): T | undefined {
  if (!t) return t;
  const num = (x: string | undefined) => (x == null ? NaN : Number(x.replace(/[^0-9.eE-]/g, "")));
  const b = num(t.beforeExact);
  const c = num(t.changeExact);
  return {
    ...t,
    ...(Number.isFinite(b) && Math.abs(b) < 1 ? { before: collAmount(b) } : {}),
    ...(Number.isFinite(c) && Math.abs(c) < 1 ? { change: `${t.change.slice(0, 1)}${collAmount(c)}` } : {}),
  };
}

/** The ilk at this row's block: the page's read when it holds one, else, with
 *  `readOwn`, this row's own. The opened card's grid and explanation pass it
 *  (they mount when the card opens); the closed card does not, so a long
 *  history never reads a block per row. */
export function useIlkAtRow(ctx: MakerDAOContext, blockNumber?: number, readOwn = true): MakerIlkAt | null {
  const history = useMakerVaultHistory();
  const held = blockNumber != null ? history.ilkAt.get(blockNumber) : undefined;
  const own = useMakerIlkAt(
    held || blockNumber == null || !readOwn ? null : ctx.ilk,
    blockNumber != null ? [blockNumber] : [],
  );
  return held ?? (blockNumber != null ? (own?.reads.get(blockNumber) ?? null) : null);
}

/** The collateral ratio before and after a frob at the row's own price. Null
 *  where the side owes nothing (no ratio) or a figure is missing. */
export function rowRatios(ctx: MakerDAOContext, price: number | null) {
  if (price == null || ctx.inkAfter == null || ctx.debtAfter == null) return null;
  const inkAfter = Number(ctx.inkAfter);
  const inkBefore = inkAfter - (Number(ctx.dink) || 0);
  const debtAfter = Number(ctx.debtAfter);
  const debtBefore = debtAfter - (Number(ctx.debtChange) || 0);
  // Each side's collateral dollars as the Collateral cell draws them: the
  // shown product (ui-jobs 743).
  const usd = (ink: number) =>
    makerCollateralUsd({ what: "", symbol: "", ink, inkSource: "api", price, priceBlock: null })?.usd ?? 0;
  const collUsdAfter = usd(inkAfter);
  const collUsdBefore = usd(inkBefore);
  const r = (collUsd: number, debt: number) => (debt > 1e-9 ? collUsd / debt : null);
  return {
    before: r(collUsdBefore, debtBefore),
    after: r(collUsdAfter, debtAfter),
    inkBefore,
    inkAfter,
    debtBefore,
    debtAfter,
    collUsdBefore,
    collUsdAfter,
  };
}

/** The Collateral and Debt cells, with the collateral's value at `price`
 *  (the ledger's price where the cell opens into the Lifetime flows ledger,
 *  else the OSM price at the block, where read). */
/** A cell's dollars from a receipt: the drawn figure is its product. */
const usdOf = (r: { prov: Provenance; usd: number } | null) => (r ? { usd: { value: r.usd, prov: r.prov } } : {});

function useMakerStats(
  ctx: MakerDAOContext,
  coords: MakerCoords,
  eventId: string,
  price: number | null,
  /** LockStake's capped feed at the block, named where it binds. */
  cap?: MakerPriceCap | null,
) {
  const debtSym = ilkDebtSymbol(ctx.ilk);
  const collSym = ctx.collateralSymbol;
  const isGrab = ctx.eventType === "grab";
  const isFrob = ctx.eventType === "frob";
  const inkAfter = ctx.inkAfter != null ? Number(ctx.inkAfter) : null;
  const dink = Number(ctx.dink) || 0;
  const debtMove = Number(ctx.debtChange) || 0;
  // The row's own amount under the box it moved, and "unchanged" under the
  // one it did not, so the grid states what this event did without the toggle.
  const collSub = isFrob
    ? dink > 0
      ? `deposited ${collAmount(dink)} ${collSym}`
      : dink < 0
        ? `withdrew ${collAmount(-dink)} ${collSym}`
        : "unchanged"
    : undefined;
  const debtSub = isFrob
    ? debtMove > 0
      ? `drew ${fmtDai(debtMove)} ${debtSym}`
      : debtMove < 0
        ? `repaid ${debtDigits(-debtMove)} ${debtSym}`
        : "unchanged by this event"
    : undefined;

  // The cells that open into the Lifetime flows ledgers, where the page has
  // them; while the model is on its way, the cells that will open stand as
  // placeholder rows. A give or an auction marker moves no balance and has
  // no ledger.
  const cells = useMakerLedgerCells();
  const focus = useFlowFocus();
  const flowsPending = useFlowModelPending();
  const flowRow = isFrob || isGrab || ctx.eventType === "fork-in" || ctx.eventType === "fork-out";
  const owes = (Number(ctx.debtAfter ?? "0") || 0) > 0 || debtMove !== 0;
  // The price the Lifetime flows replay took for this row, and its read.
  const flowAt = useMakerFlowPrice(eventId);
  const flowPrice = focus?.model ? (flowAt?.price ?? null) : null;
  const collLedger = flowRow && (cells != null || flowsPending) ? { ledger: "collateral" as const } : {};
  const debtLedger = flowRow && (cells?.debt || (flowsPending && owes)) ? { ledger: "debt" as const } : {};

  const stats: ChainTruthCellStat[] = [
    {
      key: "collateral",
      label: "Collateral",
      // The exact decimal the row carries (0.2500008), so the hover and the
      // receipt state what the face (collAmount, four significant digits)
      // rounds; `fmt` would round it a second time (TO-DO-ui-jobs 186).
      value: ctx.inkAfter != null ? formatExactDecimal(ctx.inkAfter) : fmtAfter(ctx.inkAfter),
      ...(ctx.inkAfter != null ? { display: collAmount(Number(ctx.inkAfter)) } : {}),
      symbol: collSym,
      prov: inkAfterProv(collSym, coords),
      transition: collTransition(
        reconstructTransition({
          after: ctx.inkAfter,
          change: ctx.dink,
          changeProv: dinkProv(collSym, coords),
          beforeProv: inkBeforeProv(collSym, coords, ctx),
        }),
      ),
      changed: dink !== 0,
      ...(collSub ? { sub: <>{collSub}</> } : {}),
      ...collLedger,
      // Where the cell opens into the Lifetime flows ledger, the collateral's
      // value at the ledger's price, so the closed cell and the opened ledger
      // state one figure; otherwise at this block's OSM price.
      // Each the shown product, its receipt naming the price's blocks (ui-jobs 743).
      ...(isFrob && flowPrice != null && flowAt && inkAfter != null && inkAfter > 1e-9 && collLedger.ledger
        ? usdOf(
            makerFlowUsd({
              what: `The ${collSym} in the vault after this event, at the Lifetime flows ledger's price`,
              symbol: collSym,
              amount: inkAfter,
              amountNote: `the vault's ink after this event${coords.blockNumber != null ? ` at block ${coords.blockNumber.toLocaleString("en-US")}` : ""}`,
              price: flowPrice,
              from: flowAt.at,
            }),
          )
        : isFrob && price != null && inkAfter != null && inkAfter > 1e-9
          ? usdOf(
              makerCollateralUsd({
                what: `The ${collSym} in the vault after this event, at the OSM price of its block`,
                symbol: collSym,
                ink: inkAfter,
                inkSource: "api",
                inkBlock: coords.blockNumber ?? null,
                price,
                priceBlock: coords.blockNumber ?? null,
                cap,
              }),
            )
          : {}),
    },
    // The debt owed: art × the rate at the block (DAI, or USDS on LockStake
    // urns). Before = after − dart × rate; the gap from the previous row's
    // after is the stability fee accrued between them.
    {
      key: "debt",
      label: "Debt",
      value: fmtAfter(ctx.debtAfter),
      symbol: debtSym,
      prov: debtAfterProv(debtSym, coords, ctx),
      transition: reconstructTransition({
        after: ctx.debtAfter,
        change: ctx.debtChange,
        changeProv: debtChangeProv(debtSym, coords, ctx),
        beforeProv: debtBeforeProv(debtSym, coords, ctx),
      }),
      changed: Number(ctx.dart) !== 0,
      ...(debtSub ? { sub: <>{debtSub}</> } : {}),
      ...debtLedger,
      ...(ctx.interestSincePrevious
        ? {
            interestSincePrevious: {
              value: ctx.interestSincePrevious,
              prov: interestSincePreviousProv(debtSym, coords, ctx),
              label: "Stability fee since previous event",
              labelTip:
                "Fee added to the debt since the previous event. Maker adds it only when someone updates the collateral type's rate (a call to Jug.drip), so it lands in lumps: a row can carry fee that built up before the previous event, and the second row of one transaction can carry a little.",
            },
          }
        : {}),
    },
  ];
  return stats;
}

/** The cells before the card opens: Collateral and Debt. */
export function useMakerCells(ctx: MakerDAOContext, coords: MakerCoords, eventId: string): EventCellSpec[] {
  return useChainTruthCells(useMakerStats(ctx, coords, eventId, null));
}

/** The opened card: the ilk read at the block adds the collateral ratio and
 *  the OSM price; a give's owner and a liquidation's auction stand as notes. */
export function useMakerOpened(
  ctx: MakerDAOContext,
  rowCoords: MakerCoords,
  eventId: string,
  price0: EventCardPrice | undefined,
): EventCardOpened {
  const { txHash, blockNumber } = rowCoords;
  const debtSym = ilkDebtSymbol(ctx.ilk);
  const collSym = ctx.collateralSymbol;
  const history = useMakerVaultHistory();
  const isGrab = ctx.eventType === "grab";
  const ilkAt = useIlkAtRow(ctx, blockNumber);
  // A grab carries its price (the index's, the Dog's test); a frob reads it.
  const price = isGrab ? (ctx.priceAtBlock?.usd ?? ilkAt?.priceUsd ?? null) : (ilkAt?.priceUsd ?? null);
  const captured = isGrab && ctx.priceAtBlock?.usd != null;
  const coords: MakerCoords = {
    ...rowCoords,
    priceExact: captured ? rowCoords.priceExact : ilkAt?.priceExact,
    ...(ilkAt ? { ilkAt } : {}),
  };
  const mat = ilkAt?.mat ?? null;
  const ratios = ctx.eventType === "frob" ? rowRatios(ctx, price) : null;
  const stats = useMakerStats(ctx, coords, eventId, price, ilkAt?.priceCap ?? null);

  if (ratios && (ratios.after != null || ratios.before != null)) {
    const a = ratios.after;
    const b = ratios.before;
    const room =
      mat != null && price != null && a != null ? Math.max(0, ratios.collUsdAfter / mat - ratios.debtAfter) : null;
    stats.push({
      key: "ratio",
      inputs: ["collateral", "debt"],
      label: "Collateral ratio",
      value: a != null ? String(a * 100) : "no debt",
      display: a != null ? fmtRatio(a) : "no debt",
      symbol: "",
      prov: eventRatioProv("after", coords, {
        collateralUsd: formatUsdValue(ratios.collUsdAfter),
        debt: `${fmtDai(ratios.debtAfter)} ${debtSym}`,
      }),
      transition:
        b != null && (a == null || Math.abs(a - b) > 1e-9)
          ? {
              before: fmtRatio(b),
              beforeExact: String(b * 100),
              beforeProv: eventRatioProv("before", coords, {
                collateralUsd: formatUsdValue(ratios.collUsdBefore),
                debt: `${fmtDai(ratios.debtBefore)} ${debtSym}`,
              }),
              change: a == null ? "debt cleared" : `${a >= b ? "+" : "−"}${(Math.abs(a - b) * 100).toFixed(2)} pts`,
              changeExact: a == null ? "debt cleared" : `${a >= b ? "+" : "−"}${Math.abs(a - b) * 100}`,
              changeProv:
                a != null
                  ? eventChangeProv(
                      "Collateral ratio change over this event, in percentage points",
                      fmtRatio(a),
                      fmtRatio(b),
                    )
                  : {
                      kind: "derived",
                      words: MAKER_EVENT_NOTES.ratioGone,
                      summary:
                        "No ratio after this event. It cleared the vault's debt, so there is nothing to compare the collateral with.",
                    },
              shownAsIs: true,
            }
          : undefined,
      changed: a !== b,
      sub:
        mat != null ? (
          <>
            minimum{" "}
            <Prov info={matAtBlockProv(ctx.ilk, coords)} value={fmtMat(mat)}>
              <span>{fmtMat(mat)}</span>
            </Prov>
            {room != null ? (
              <>
                {" · can borrow "}
                <Prov
                  info={roomAtBlockProv(coords, {
                    collateralUsd: formatUsdValue(ratios.collUsdAfter),
                    mat: fmtMat(mat),
                    debt: `${fmtDai(ratios.debtAfter)} ${debtSym}`,
                  })}
                  value={fmtDai(room)}
                >
                  <span>{fmtDai(room)}</span>
                </Prov>{" "}
                {debtSym} more
              </>
            ) : null}
          </>
        ) : undefined,
    });
  }
  const cells = useChainTruthCells(stats);

  // The collateral's price at the block, in the price row: the OSM price on
  // a frob (LockStake's feed is capped: the lower of the cap and the OSM),
  // the price the liquidation was tested at on a grab.
  const cap = ilkAt?.priceCap;
  const atCap = cap != null && cap.oracleUsd != null && cap.oracleUsd > cap.capUsd;
  const blockWords = blockNumber != null ? ` · block ${blockNumber.toLocaleString("en-US")}` : "";
  const priceChip =
    (ctx.eventType === "frob" || isGrab) && price != null
      ? {
          symbol: collSym,
          usd: price,
          info: isGrab ? atBlockPriceProv(collSym, coords, price) : eventPriceProv(collSym, coords, price),
          value: priceDigits(price, coords.priceExact),
          title: isGrab
            ? `OSM price at the liquidation's block${blockWords}`
            : atCap
              ? `The cap governance set on Maker's price; the oracle read ${usdPrice(cap.oracleUsd as number)}${blockWords}`
              : `Maker's oracle price, one hour behind the market${blockWords}`,
        }
      : null;
  const row: EventCardPrice | undefined = priceChip
    ? { gas: price0?.gas, prices: [...(price0?.prices ?? []), priceChip], figures: price0?.figures }
    : price0;

  const auction = isGrab && txHash ? history.auctions.get(txHash.toLowerCase()) : undefined;
  const step = ctx.eventType === "give" ? history.ownership.get(eventId) : undefined;
  const idTx = eventId.split(":")[1];
  const txCtx = history.txContext.get((txHash || idTx || "").toLowerCase());
  const notes = step ? (
    <EventNotes>
      <MakerOwnerNote step={step} ctx={ctx} coords={coords} txCtx={txCtx} />
    </EventNotes>
  ) : isGrab ? (
    <MakerAuctionNotes ctx={ctx} coords={coords} price={row} auction={auction} cap={cap ?? null} />
  ) : undefined;
  return { cells, notes, price: row };
}

/** A liquidation's outcome as notes: the ratio it was seized at against the
 *  minimum, then the auction — what it had to raise (the debt plus the
 *  penalty), what it sold and for how much, and what it handed back or left
 *  unpaid. */
function MakerAuctionNotes({
  ctx,
  coords,
  price,
  auction,
  cap,
}: {
  cap: MakerPriceCap | null;
  ctx: MakerDAOContext;
  coords: MakerCoords;
  price: EventCardPrice | undefined;
  auction: MakerAuctionRead | undefined;
}) {
  const collSym = ctx.collateralSymbol;
  const debtSym = ilkDebtSymbol(ctx.ilk);
  const seized = Math.abs(Number(ctx.dink));
  const rate = ctx.rateAtBlock != null ? Number(ctx.rateAtBlock) / 1e27 : null;
  const cleared = rate != null ? Math.abs(Number(ctx.dart)) * rate : null;
  const a = auction?.kind === "clipper" ? auction : null;
  const mat = a?.mat ?? null;
  const usd = price?.prices.find((p) => p.symbol === collSym)?.usd ?? null;
  // The seized collateral's dollars: the shown product at the OSM price of
  // the grab's block (ui-jobs 743).
  const seizedUsd =
    usd != null
      ? makerCollateralUsd({
          what: "What the seized collateral was worth at the grab",
          symbol: collSym,
          ink: seized,
          inkSource: "api",
          inkBlock: coords.blockNumber ?? null,
          price: usd,
          priceBlock: coords.blockNumber ?? null,
          cap,
        })
      : null;
  const ratio = seizedUsd != null && cleared != null && cleared > 0 ? seizedUsd.usd / cleared : null;
  const vals = { clip: a?.clip, auctionId: a?.auctionId };
  const operand = (label: string, value: string, note?: string): ProvInput => ({
    label,
    value,
    kind: "chain",
    ...(note ? { note } : {}),
  });
  const lines: ReactNode[] = [];
  if (ratio != null)
    lines.push(
      <NoteLine key="ratio" label="Collateral ratio at seizure">
        <Prov
          info={auctionProv("ratio", coords, {}, [
            operand("collateral value", formatUsdValue(seizedUsd!.usd), "ink × price at the block"),
            operand("debt", `${fmtDai(cleared!)} ${debtSym}`, "cleared by the liquidation: dart × rate"),
          ])}
          value={fmtRatio(ratio)}
        >
          {fmtRatio(ratio)}
        </Prov>
        {mat != null && (
          <span className="font-normal text-rb-500">
            {" "}
            under the {ctx.ilk} minimum{" "}
            <Prov info={matAtBlockProv(ctx.ilk, coords)} value={fmtMat(mat)}>
              {fmtMat(mat)}
            </Prov>
          </span>
        )}
      </NoteLine>,
    );
  if (seizedUsd != null)
    lines.push(
      <NoteLine key="seized" label="Seized">
        {/* The exact figure the head's collateral delta registers. */}
        <Prov info={dinkProv(collSym, coords)} value={chainTruthDeltaValue(seized, true, ctx.dink)} symbol={collSym}>
          {formatNumber(seized)} {collSym}
        </Prov>{" "}
        <span className="font-normal text-rb-500">
          ={" "}
          <Prov info={seizedUsd.prov} value={formatUsdValue(seizedUsd.usd)}>
            {formatUsdValue(seizedUsd.usd)}
          </Prov>{" "}
          at the OSM price then
        </span>
      </NoteLine>,
    );
  if (a) {
    const tab = Number(a.tabDai);
    const due = Number(a.dueDai);
    const penalty = Number(a.penaltyDai);
    const share = Math.round((penalty / due) * 100);
    lines.push(
      <NoteLine key="tab" label="Auction had to raise">
        <Prov
          info={auctionProv("tab", coords, { ...vals, value: a.tabDai }, [operand("due", a.dueDai, "Dog Bark · due")])}
          value={fmtDai(tab)}
        >
          {fmtDai(tab)} {debtSym}
        </Prov>
        <span className="font-normal text-rb-500">
          {" "}
          ({fmtDai(due)} debt +{" "}
          <Prov
            info={auctionProv("penalty", coords, { ...vals, value: a.penaltyDai }, [
              operand("tab", a.tabDai, "Clipper Kick · tab"),
              operand("due", a.dueDai, "Dog Bark · due"),
            ])}
            value={fmtDai(penalty)}
          >
            {fmtDai(penalty)}
          </Prov>{" "}
          penalty
          {due > 0 ? (
            <>
              ,{" "}
              <Prov
                info={auctionProv("penalty share", coords, { ...vals, value: `${share}%` }, [
                  operand("penalty", a.penaltyDai, "tab − due"),
                  operand("due", a.dueDai, "Dog Bark · due"),
                ])}
                value={`${share}%`}
              >
                {share}%
              </Prov>
            </>
          ) : null}
          )
        </span>
      </NoteLine>,
    );
    if (a.settled) {
      const sold = Number(a.soldInk);
      const raised = Number(a.raisedDai);
      lines.push(
        <NoteLine key="sold" label="Sold">
          <Prov
            info={auctionProv("sold", coords, { ...vals, value: a.soldInk }, [
              operand("lot", a.lot, "Clipper Kick · lot"),
              operand("lot left", a.leftoverInk, "after the closing Take"),
            ])}
            value={formatNumber(sold)}
          >
            {formatNumber(sold)} {collSym}
          </Prov>
          <span className="font-normal text-rb-500">
            {" "}
            for{" "}
            <Prov
              info={auctionProv(
                "raised",
                coords,
                { ...vals, value: a.raisedDai },
                a.takes.map((t) => operand("owe", t.oweDai, `Take at block ${t.block.toLocaleString("en-US")}`)),
              )}
              value={fmtDai(raised)}
            >
              {fmtDai(raised)}
            </Prov>{" "}
            {debtSym}
            {a.settledAt != null ? <> · {formatDate(a.settledAt)}</> : null}
          </span>
        </NoteLine>,
      );
      const left = Number(a.leftoverInk);
      const relocked = isLseIlk(ctx.ilk);
      const short = Number(a.shortfallDai);
      if (left > 0)
        lines.push(
          <NoteLine key="left" label={relocked ? MAKER_LEFTOVER.relocked : MAKER_LEFTOVER.credited}>
            <Prov
              info={auctionProv(relocked ? "leftover relocked" : "leftover", coords, {
                ...vals,
                value: a.leftoverInk,
              })}
              value={formatNumber(left)}
            >
              {formatNumber(left)} {collSym}
            </Prov>
            <span className="font-normal text-rb-500">
              {" "}
              {relocked ? MAKER_LEFTOVER.relockedTail : MAKER_LEFTOVER.creditedTail}
            </span>
          </NoteLine>,
        );
      else if (short > 0)
        lines.push(
          <NoteLine key="short" label="Left unpaid by the auction">
            <Prov info={auctionProv("shortfall", coords, { ...vals, value: a.shortfallDai })} value={fmtDai(short)}>
              {fmtDai(short)} {debtSym}
            </Prov>
            <span className="font-normal text-rb-500"> of the debt and penalty</span>
          </NoteLine>,
        );
    }
  }
  if (lines.length === 0) return null;
  return <EventNotes>{lines}</EventNotes>;
}

/** A give's owner before → after: the account, and beside it what the CDP
 *  manager records (a DSProxy, an Instadapp account, a known contract). */
function MakerOwnerNote({
  step,
  ctx,
  coords,
  txCtx,
}: {
  step: MakerOwnershipStep;
  ctx: MakerDAOContext;
  coords: MakerCoords;
  txCtx?: MakerTxContext;
}) {
  const side = (ref: MakerOwnerRef, after: boolean) => {
    const holder = ref.holder;
    const known = knownContract(holder);
    const party = holder ? txCtx?.parties[holder] : undefined;
    const head = known ? known.short : shortAddr(party?.kind === "instadapp-account" ? holder : (ref.owner ?? holder));
    const sub = known
      ? shortAddr(holder)
      : party?.kind === "instadapp-account"
        ? `Instadapp account${ref.owner ? ` for ${shortAddr(ref.owner)}` : ""}`
        : holder && ref.owner && holder !== ref.owner
          ? `through ${party?.kind === "dsproxy" ? "DSProxy" : "proxy"} ${shortAddr(holder)}`
          : party?.kind === "eoa"
            ? "a wallet"
            : null;
    const prov = after ? (ctx.giveDstOwner ? giveOwnerProv(coords) : giveDstProv(coords)) : ownerBeforeProv(coords);
    return (
      <span className={after ? "text-foreground" : "text-rb-500"}>
        <Prov info={prov} value={ref.owner ?? holder ?? ""}>
          {head}
        </Prov>
        {sub && <span className="font-normal"> ({sub})</span>}
      </span>
    );
  };
  return (
    <NoteLine label="Owner">
      {side(step.before, false)}
      <span aria-hidden="true" className="font-normal text-rb-500">
        {" "}
        →{" "}
      </span>
      {side(step.after, true)}
    </NoteLine>
  );
}
