"use client";

// One Lido Lend position: an account in one market. A listing row draws it
// through the shared position card, and the position page's overview takes its
// figures from the same slots (lido-lend-first-view.tsx).
//
// An owner can hold three sides in a market: a borrow position and a lend
// position in the core, and shares of the market's lender vault. A listing
// row is one side; the position page merges them.
//
// Heads: collateral (the core's position(id, user).collateral, active,
// activating and dust together), debt and supply (shares at the market's
// replayed totals), vault shares. On the position page the head read
// (lib/lido-lend/head.ts) adds the LTV and the liquidation price against the
// total collateral, borrow capacity against active collateral only and the
// controller's split; what puts the position at risk now is the page's notice
// (lido-lend-position-notice.tsx). Every figure is in the market's tokens:
// Lido Lend has no USD oracle, so the card states no dollar value.

import { numberText } from "@/lib/utils/format";
import { RevealTip } from "@/components/shared/reveal-tip";
import { PositionCard, type PositionCardHead, type PositionCardSlots } from "@/components/shared/position-card";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatCompact } from "@/lib/shared/format-compact";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { lidoLendMarket, WETH_WSTETH_MARKET, type LidoLendMarket } from "@/lib/lido-lend/deployment";
import type { Amount, LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import { lidoLendMatured, type HeadAmount, type LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { LIDO_MATURED_LINE, LIDO_MATURING_RULE, lidoLendUnlockWords } from "@/lib/lido-lend/words";
import {
  headFigureProv,
  headRows,
  shareRows,
  headRateProv,
  collateralAfterProv,
  debtProv,
  vaultSharesProv,
  splitNowProv,
  vaultValueProv,
  suppliedProv,
  type LidoLendCoords,
} from "@/lib/lido-lend/provenance";
import { LIDO_LEND_POSITION_NOTES as N, lidoLendPartNow } from "@/lib/lido-lend/receipt-notes";

const toAmount = (h: HeadAmount): Amount => ({ raw: h.raw, n: h.n, text: String(h.n) });
const wethText = (h: HeadAmount) => `${numberText(h.n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} WETH`;

const amountNode = (a: Amount, token: { symbol: string; address: string }, info: Provenance) => (
  <Prov info={info}>
    <AssetAmount value={a.n} symbol={token.symbol} address={token.address} exact={a.text} />
  </Prov>
);

export interface LidoLendPositionCardProps {
  p: LidoLendPositionSummary;
  surface?: "listing" | "detail";
  /** The position page's head read: `null` while it is out, absent where the
   *  page makes none. */
  live?: LidoLendHeadResponse | null;
}

const pct = (f: number, places = 1) => `${(f * 100).toFixed(places)}%`;
const price4 = (v: number) => numberText(v, { minimumFractionDigits: 4, maximumFractionDigits: 4 });

type Head = { block: number; pos: NonNullable<LidoLendHeadResponse["position"]>; mkt: LidoLendHeadResponse["market"] };

/** The rows at the head: the liquidation price, the rate, and what the active
 *  collateral backs with the room it leaves. */
const NO_ORACLE_PRICE = "The market's oracle gave no price at the block the card was read at.";

function borrowRows(
  head: Head,
  m: LidoLendMarket,
  account: string,
  hasDebt: boolean,
  matured: boolean,
): PositionPanelRow[] {
  // A matured lot counts as active: capacity, room and the threshold test
  // take it in, as the split row's Active does.
  const g = matured && head.pos.ifMatured ? head.pos.ifMatured : null;
  const grown = g
    ? " The activating lot is past its unlock time and nothing holds it, so it is counted as active."
    : "";
  const read = headRows(m, head.pos, head.mkt.priceRaw);
  const rows: PositionPanelRow[] = [];
  if (head.pos.liquidationPrice != null)
    rows.push({
      id: "liquidates-at",
      label: "Liquidates at",
      value: (
        <Prov
          info={headFigureProv("The liquidation price", m, head.block, {
            account,
            source: "core",
            words: N.liquidatesAt,
            formula: "debt ÷ (collateral × LLTV)",
            body: `The ${m.collateral.symbol} price in ${m.loan.symbol} at which the debt reaches the LLTV on all of the collateral, the line the core's health test draws.`,
            inputs: [read.debt, read.collateral, read.lltv],
          })}
        >
          {price4(head.pos.liquidationPrice)} {m.loan.symbol}
        </Prov>
      ),
      tip: `The ${m.collateral.symbol} price at the market's oracle below which anyone can liquidate the position. Activating collateral and dust count toward it.`,
    });
  if (hasDebt)
    rows.push({
      id: "borrow-rate",
      label: "Borrow APY",
      value: (
        <Prov
          info={headRateProv("Borrow APY", m, head.block, head.mkt.ratePerSecond, head.mkt.utilization, head.mkt.fee)}
        >
          {pct(head.mkt.borrowApy, 2)}
        </Prov>
      ),
      tip: "The market's borrow rate at the head block, compounded over a year. It moves with how much of the market's WETH is lent out.",
    });
  const cap = g ? g.capacity : head.pos.capacity;
  const room = g ? g.roomToBorrow : head.pos.roomToBorrow;
  // With no price the two rest on nothing.
  const priced = head.mkt.oraclePrice > 0;
  const noPrice = <RevealTip tip={NO_ORACLE_PRICE}>—</RevealTip>;
  if (cap || !priced)
    rows.push({
      id: "borrow-capacity",
      label: "Borrow capacity",
      value: !cap ? (
        noPrice
      ) : (
        <Prov
          info={headFigureProv("Borrow capacity", m, head.block, {
            account,
            source: "both",
            words: g ? N.capacityMatured : N.capacity,
            formula: g
              ? "(active + activating) × price ÷ 1e36 × LLTV, 0 below minActivationAmount"
              : "active × price ÷ 1e36 × LLTV, 0 below minActivationAmount",
            body: `What the position's active collateral backs at the LLTV. The controller's borrow and withdraw checks count active collateral only, and active collateral under ${head.pos.minActivation ? `${formatCompact(head.pos.minActivation.n)} ${m.collateral.symbol}` : "the activation threshold"} backs nothing.${grown}`,
            inputs: [
              read.active,
              ...(g ? [read.activating] : []),
              read.price,
              read.lltv,
              ...(read.minActivation ? [read.minActivation] : []),
            ],
            raw: cap.raw,
          })}
        >
          {formatCompact(cap.n)} {m.loan.symbol}
        </Prov>
      ),
      tip: "How much the position can owe in all: its active collateral at the market's oracle times the LLTV. Activating collateral and dust protect the position from liquidation but back no borrowing.",
    });
  if ((room || !priced) && hasDebt)
    rows.push({
      id: "room-to-borrow",
      label: "Room to borrow",
      value: !room ? (
        noPrice
      ) : (
        <Prov
          info={headFigureProv("Room to borrow", m, head.block, {
            account,
            source: "both",
            words: N.room,
            formula: "max(0, borrow capacity − debt)",
            body: `Borrow capacity less the debt with interest to the block.${grown}`,
            inputs: [
              {
                label: "borrow capacity",
                value: read.weth(cap!.raw),
                kind: "chain-derived",
                note: "active collateral × price × LLTV",
              },
              read.debt,
            ],
            raw: room.raw,
          })}
        >
          {formatCompact(room.n)} {m.loan.symbol}
        </Prov>
      ),
      tip: "What the position can still borrow: its borrow capacity less its debt.",
    });
  return rows;
}

type ServedSplit = NonNullable<NonNullable<LidoLendPositionSummary["borrow"]>["split"]>;

/** The split's tooltip: what each bucket is, and how a lot matures. */
const SPLIT_TIP = `Collateral that backs borrowing. New collateral is activating until its delay ends, and a supply under the amount that starts activation is held as dust: both protect the position from liquidation and back no borrowing. ${LIDO_MATURING_RULE}`;

/** The split's active part where the page has no head read: the positions
 *  route's `activation`. */
function servedSplitRow(sp: ServedSplit, m: LidoLendMarket, c: LidoLendCoords): PositionPanelRow {
  return {
    id: "collateral-split",
    label: "Active collateral",
    value: (
      <span data-anatomy="C25·lido-lend">
        <Prov info={splitNowProv("Active", m, c, sp.active.raw, sp.state === "matured")}>
          {formatCompact(sp.active.n)} {m.collateral.symbol}
        </Prov>
      </span>
    ),
    tip: SPLIT_TIP,
  };
}

/** The split's active part at the head: what backs borrowing. */
function activeRow(head: Head, m: LidoLendMarket, account: string, served: ServedSplit | null): PositionPanelRow[] {
  const sp = head.pos.split;
  if (!sp || !(head.pos.collateral.n > 0)) return [];
  // The controller matures a lot only at the account's next action, so
  // positionOf still holds a lot past its unlock time as activating; Rails
  // states it as active where nothing holds it (the served split's state).
  const matured = lidoLendMatured(head.pos, served?.state) != null;
  const raw = matured ? (BigInt(sp.active.raw) + BigInt(sp.activating.raw)).toString() : sp.active.raw;
  return [
    {
      id: "collateral-split",
      label: "Active collateral",
      value: (
        <span data-anatomy="C25·lido-lend">
          <Prov
            info={headFigureProv("Active collateral", m, head.block, {
              account,
              source: "controller",
              words: lidoLendPartNow("Active", matured),
              body: matured
                ? `Read from the market's controller: its active bucket and its activating lot together, the lot being past its unlock time with nothing holding it. ${LIDO_MATURED_LINE}`
                : "Read from the market's controller. The position's collateral outside the activating and dust buckets.",
              raw,
            })}
          >
            {formatCompact(sp.active.n + (matured ? sp.activating.n : 0))} {m.collateral.symbol}
          </Prov>
        </span>
      ),
      tip: SPLIT_TIP,
    },
  ];
}

export function lidoLendCardSlots({ p, surface = "listing", live }: LidoLendPositionCardProps): PositionCardSlots {
  const m = lidoLendMarket(p.marketId) ?? WETH_WSTETH_MARKET;
  const C = m.collateral;
  const L = m.loan;
  const coords: LidoLendCoords = { marketId: m.id, account: p.account, blockNumber: p.totalsBlock ?? undefined };
  const status =
    p.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" as const }
      : p.status === "settled"
        ? { word: "Settled", tone: "muted" as const }
        : p.status === "closed"
          ? { word: "Closed", tone: "muted" as const }
          : null;

  const b = p.borrow;
  const l = p.lend;
  // The head read counts only on the position page, for this account.
  const head =
    surface === "detail" && live?.position && live.user === p.account
      ? { block: live.market.blockNumber, pos: live.position, mkt: live.market }
      : null;
  const read = head && headRows(m, head.pos, head.mkt.priceRaw);
  // The debt at the head stands where the read's borrow shares are the index's.
  const headDebt =
    head && b && head.pos.borrowShares === b.borrowShares && head.pos.debt.n > 0 ? toAmount(head.pos.debt) : null;
  const heads: PositionCardHead[] = [];
  if (b)
    heads.push({
      id: "collateral",
      label: "Collateral",
      tier: "amount",
      labelTip: "The wstETH the position holds in the market: active, activating and dust together.",
      value:
        b.collateral.n > 0
          ? amountNode(
              b.collateral,
              C,
              b.headBlock != null
                ? headFigureProv("The collateral the position holds", m, b.headBlock, {
                    account: p.account,
                    source: "core",
                    words: N.collateral,
                    body: "The core's position(id, user).collateral: active, activating and dust together. Its newest events are not listed here yet.",
                    raw: b.collateral.raw,
                  })
                : collateralAfterProv(C.symbol, { ...coords, blockNumber: p.lastBlock }, N.collateral),
            )
          : null,
      ...(head && b.collateral.n > 0
        ? {
            usd: !(head.mkt.oraclePrice > 0) ? (
              <RevealTip tip={NO_ORACLE_PRICE} wrap>
                <span className="text-rb-500">no oracle price at that block</span>
              </RevealTip>
            ) : (
              <span className="text-rb-500">
                <Prov
                  info={headFigureProv("The collateral's value in WETH", m, head.block, {
                    account: p.account,
                    source: "core",
                    words: N.collateralWorth,
                    formula: "collateral × price ÷ 1e36",
                    body: "All of the position's collateral at the oracle's price, rounded down as the core values it.",
                    inputs: [read!.collateral, read!.price],
                    raw: head.pos.collateralValue.raw,
                  })}
                >
                  <span className="font-bold text-foreground">{wethText(head.pos.collateralValue)}</span>
                </Prov>{" "}
                at the market&apos;s oracle
              </span>
            ),
          }
        : {}),
    });
  if (b?.debt)
    heads.push({
      id: "debt",
      label: "Debt",
      tier: "amount",
      labelTip: "The WETH the position owes, interest included: its borrow shares at the market's totals.",
      value: headDebt
        ? amountNode(
            headDebt,
            L,
            headFigureProv("The WETH the position owes", m, head!.block, {
              account: p.account,
              source: "core",
              words: N.owed,
              formula: "ceil(shares × (totalBorrowAssets + 1) ÷ (totalBorrowShares + 10^6))",
              body: "Its borrow shares at the market's totals, with interest accrued to the block as the core accrues it on its next action, rounded up as the core rounds a debt. The market's controller gives the same figure.",
              inputs: shareRows("Borrow", {
                shares: head!.pos.borrowShares,
                assets: head!.mkt.borrowAssets.raw,
                total: head!.mkt.borrowShares,
              }),
              raw: headDebt.raw,
            }),
          )
        : b.debt.n > 0
          ? amountNode(
              b.debt,
              L,
              debtProv(
                L.symbol,
                coords,
                { raw: b.debt.raw, shares: b.borrowShares, totals: p.totals ?? undefined },
                N.owedToRead,
              ),
            )
          : null,
    });
  if (b?.debt && b.debt.n > 0 && surface === "detail" && live !== undefined && p.status === "open")
    heads.push({
      id: "ltv",
      label: "LTV",
      tier: "measure",
      pending: live === null,
      labelTip: `The debt over the collateral's value at the market's oracle: all of the collateral, as the core's liquidation test counts it. Liquidation starts at the ${pct(m.lltv, 0)} LLTV.${
        head?.pos.settlementLtv != null
          ? ` The borrower has set a settlement LTV of ${pct(head.pos.settlementLtv)}: with its LTV above that, a lender can settle against it out of the queue's order.`
          : ""
      }`,
      value:
        head?.pos.ltv != null ? (
          <Prov
            info={headFigureProv("Loan-to-value", m, head.block, {
              account: p.account,
              source: "core",
              words: N.ltv,
              formula: "debt ÷ (collateral × price ÷ 1e36)",
              body: "The debt with interest to the block over all of the position's collateral at the oracle's price: active, activating and dust, as the core's health test counts it.",
              inputs: [read!.debt, read!.collateral, read!.price],
            })}
          >
            {pct(head.pos.ltv)}
          </Prov>
        ) : null,
    });
  if (l?.supplied && (l.supplied.n > 0 || !b))
    heads.push({
      id: "supplied",
      label: p.isVault ? "Supplied by the vault" : "Supplied",
      tier: "amount",
      labelTip: "The WETH the position has lent, interest earned included: its supply shares at the market's totals.",
      value:
        l.supplied.n > 0
          ? amountNode(
              l.supplied,
              L,
              l.headBlock != null
                ? headFigureProv("The WETH the position has lent", m, l.headBlock, {
                    account: p.account,
                    source: "core",
                    words: N.supplied,
                    formula: "floor(shares × (totalSupplyAssets + 1) ÷ (totalSupplyShares + 10^6))",
                    body: "Its supply shares at the market's totals, with interest accrued to the block. Its newest events are not listed here yet.",
                    inputs:
                      head && head.block === l.headBlock
                        ? shareRows("Supply", {
                            shares: head.pos.supplyShares,
                            assets: head.mkt.supplyAssets.raw,
                            total: head.mkt.supplyShares,
                          })
                        : [],
                    raw: l.supplied.raw,
                  })
                : suppliedProv(
                    L.symbol,
                    coords,
                    {
                      raw: l.supplied.raw,
                      shares: l.supplyShares,
                      totals: p.totals ?? undefined,
                    },
                    N.suppliedToRead,
                  ),
            )
          : null,
      // An account that lends directly and holds vault shares states the
      // shares under its supply.
      ...(p.vault && p.vault.shares.n > 0
        ? {
            sub: (
              <>
                and{" "}
                <Prov info={vaultSharesProv(m, coords)}>
                  <span className="tabular-nums">{formatCompact(p.vault.shares.n)}</span>
                </Prov>{" "}
                shares of {m.vault.name}
              </>
            ),
          }
        : {}),
    });
  else if (p.vault) {
    const vv = p.vault;
    const vCoords = { ...coords, blockNumber: p.totalsBlock ?? undefined };
    heads.push({
      id: "vault",
      label: "In the vault",
      tier: "amount",
      labelTip: `The account's shares of ${m.vault.name}, the market's lender vault, in WETH: what the vault's supply in the market is worth per share.`,
      value:
        vv.shares.n > 0 ? (
          vv.value ? (
            amountNode(
              vv.value,
              L,
              vaultValueProv(m, vCoords, {
                shares: vv.shares.raw,
                vaultTotalShares: vv.vaultTotalShares,
                vaultCoreShares: vv.vaultCoreShares,
                totals: p.totals ?? null,
              }),
            )
          ) : (
            <Prov info={vaultSharesProv(m, coords)}>
              <span className="tabular-nums">{formatCompact(vv.shares.n)}</span>
            </Prov>
          )
        ) : null,
      ...(vv.value && vv.shares.n > 0
        ? {
            sub: (
              <>
                <Prov info={vaultSharesProv(m, coords)}>
                  <span className="tabular-nums">{formatCompact(vv.shares.n)}</span>
                </Prov>{" "}
                shares of {m.vault.name}
              </>
            ),
          }
        : {}),
    });
  }

  const counters = {
    lastActivityAt: p.lastTimestamp,
    eventCount: p.eventCount,
    eventCountNoun: "event",
    ...(surface === "detail" ? { order: "age-last" as const } : {}),
  };
  const identity = <WalletPill wallet={p.account} ensName={null} filterProtocol="lido-lend" bookmark />;

  if (surface === "listing") return { surface: "listing", status, heads, counters, menu: null, identity };

  const rows: PositionPanelRow[] =
    head && b && p.status === "open"
      ? [
          ...borrowRows(
            head,
            m,
            p.account,
            b.debt != null && b.debt.n > 0,
            lidoLendMatured(head.pos, b.split?.state) != null,
          ),
          ...activeRow(head, m, p.account, b.split),
        ]
      : b?.split && b.collateral.n > 0 && p.status === "open"
        ? [servedSplitRow(b.split, m, coords)]
        : [];
  const shell = {
    surface: "detail" as const,
    status,
    heads,
    counters,
    identity,
    name: positionName({ noun: POSITION_NOUN["lido-lend"], id: p.account, market: m.label }),
    explainer: { body: null },
    learnMore: undefined,
    menu: null,
  };
  if (p.status !== "open")
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...shell,
      outcome: {
        word: p.status === "liquidated" ? "Liquidated" : p.status === "settled" ? "Settled" : "Closed",
        ...(p.lastTimestamp != null ? { dates: [{ at: p.lastTimestamp }] } : {}),
      },
      panel: [[], []],
    };
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...shell,
    panel: [rows, []],
  };
}

export function LidoLendPositionCard(props: LidoLendPositionCardProps) {
  return <PositionCard slots={lidoLendCardSlots(props)} />;
}
