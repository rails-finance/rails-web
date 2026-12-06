"use client";

// One Lido Lend position: an account in one market. The listing row and the
// position page draw it through the shared position card.
//
// An owner can hold three sides in a market: a borrow position and a lend
// position in the core, and shares of the market's lender vault. A listing
// row is one side; the position page merges them.
//
// Heads: collateral (the core's position(id, user).collateral, active,
// activating and dust together), debt and supply (shares at the market's
// replayed totals), vault shares. On the position page the head read
// (lib/lido-lend/head.ts) adds the LTV and the liquidation price against the
// total collateral, borrow capacity against active collateral only, the
// controller's split with the unlock time, the guardian strikes and ban, the
// settlement LTV and the settlement queue. Every figure is in the market's
// tokens: Lido Lend has no USD oracle, so the card states no dollar value.

import { useState, type ReactNode } from "react";
import { Hash, Link2 } from "lucide-react";
import { Icon } from "@/components/icons/icon";
import {
  PositionCard,
  type PositionCardExports,
  type PositionCardHead,
  type PositionCardSlots,
} from "@/components/shared/position-card";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatCompact } from "@/lib/shared/format-compact";
import { MORPHO_TERMS } from "@/lib/morpho/terms";
import { positionName } from "@/lib/shared/position-name";
import { positionLink } from "@/lib/shared/position-link";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import {
  lidoLendMarket,
  lidoLendPositionHref,
  WETH_WSTETH_MARKET,
  type LidoLendMarket,
} from "@/lib/lido-lend/deployment";
import { lidoLendPositionContent } from "@/lib/lido-lend/learn-more";
import type { Amount, LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import type { HeadAmount, LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { timeWords } from "@/lib/lido-lend/words";
import {
  headFigureProv,
  headOraclePriceProv,
  headRateProv,
  collateralAfterProv,
  debtProv,
  vaultSharesProv,
  suppliedProv,
  type LidoLendCoords,
} from "@/lib/lido-lend/provenance";

function MenuRows({ positionId, href }: { positionId: string; href: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  return (
    <>
      <ToolsMenuItem
        icon={copied === "id" ? <Icon name="check" size={16} /> : <Hash size={16} />}
        title="Position ID"
        subtitle={copied === "id" ? "Copied" : "Copy the market id and account"}
        onClick={() => copy("id", positionId)}
      />
      <ToolsMenuItem
        icon={copied === "link" ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this position"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(href))}
      />
    </>
  );
}

const toAmount = (h: HeadAmount): Amount => ({ raw: h.raw, n: h.n, text: String(h.n) });
const wethText = (h: HeadAmount) =>
  `${h.n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} WETH`;

const amountNode = (a: Amount, token: { symbol: string; address: string }, info: Provenance) => (
  <Prov info={info}>
    <AssetAmount value={a.n} symbol={token.symbol} address={token.address} exact={a.text} />
  </Prov>
);

export interface LidoLendPositionCardProps {
  p: LidoLendPositionSummary;
  surface?: "listing" | "detail";
  explanation?: ReactNode;
  /** The position page's head read: `null` while it is out, absent where the
   *  page makes none. */
  live?: LidoLendHeadResponse | null;
  /** The ⋮'s export shapes (Copy for LLM, Markdown, CSV). */
  exports?: PositionCardExports | null;
}

const pct = (f: number, places = 1) => `${(f * 100).toFixed(places)}%`;
const price4 = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

type Head = { block: number; pos: NonNullable<LidoLendHeadResponse["position"]>; mkt: LidoLendHeadResponse["market"] };

/** The left column at the head: the rate, and what the active collateral
 *  backs with the room it leaves. */
function borrowRows(head: Head, m: LidoLendMarket, account: string, hasDebt: boolean): PositionPanelRow[] {
  const L = { symbol: m.loan.symbol, address: m.loan.address };
  const rows: PositionPanelRow[] = [];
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
  const cap = head.pos.capacity;
  const room = head.pos.roomToBorrow;
  if (cap)
    rows.push({
      id: "borrow-capacity",
      label: "Borrow capacity",
      value: (
        <Prov
          info={headFigureProv("Borrow capacity", m, head.block, {
            account,
            source: "both",
            formula: "active × price ÷ 1e36 × LLTV, 0 below minActivationAmount",
            body: `What the position's active collateral backs at the LLTV. The controller's borrow and withdraw checks count active collateral only, and active collateral under ${head.pos.minActivation ? `${formatCompact(head.pos.minActivation.n)} ${m.collateral.symbol}` : "the activation threshold"} backs nothing.`,
            raw: cap.raw,
          })}
        >
          {formatCompact(cap.n)}
        </Prov>
      ),
      asset: L,
      sub: head.pos.belowActivation ? (
        "active collateral is under the activation threshold"
      ) : room && hasDebt ? (
        <>
          <Prov
            info={headFigureProv("Room to borrow", m, head.block, {
              account,
              source: "both",
              formula: "borrow capacity − debt, not below 0",
              body: "Borrow capacity less the debt with interest to the block.",
              raw: room.raw,
            })}
          >
            {formatCompact(room.n)}
          </Prov>{" "}
          {m.loan.symbol} more than it owes
        </>
      ) : undefined,
      tip: "How much the position can owe in all: its active collateral at the market's oracle times the LLTV. Activating collateral and dust protect the position from liquidation but back no borrowing.",
    });
  return rows;
}

/** The right column at the head: the controller's collateral split and the
 *  settlement queue. */
function headRightRows(head: Head, m: LidoLendMarket, account: string): PositionPanelRow[] {
  const C = { symbol: m.collateral.symbol, address: m.collateral.address };
  const rows: PositionPanelRow[] = [];
  const sp = head.pos.split;
  const part = (id: "active" | "activating" | "dust", label: string, body: string) => (
    <Prov
      info={headFigureProv(`${label} collateral`, m, head.block, {
        account,
        source: "controller",
        body,
        raw: sp![id].raw,
      })}
    >
      {formatCompact(sp![id].n)}
    </Prov>
  );
  if (sp && head.pos.collateral.n > 0)
    rows.push({
      id: "collateral-split",
      label: "Active collateral",
      value: part(
        "active",
        "Active",
        "The controller's positionOf. The position's collateral outside the activating and dust buckets.",
      ),
      asset: C,
      sub:
        sp.activating.n > 0 || sp.dust.n > 0 ? (
          <>
            {sp.activating.n > 0 && (
              <>
                {part(
                  "activating",
                  "Activating",
                  "The controller's positionOf. Collateral inside its activation timer, which protects the position and backs no borrowing yet.",
                )}{" "}
                activating{sp.unlockTime != null ? `, can activate from ${timeWords(sp.unlockTime)}` : ""}
              </>
            )}
            {sp.activating.n > 0 && sp.dust.n > 0 && " · "}
            {sp.dust.n > 0 && (
              <>
                {part(
                  "dust",
                  "Dust",
                  "The controller's positionOf. Collateral held without a timer, from supplies under the amount that starts activation; it backs no borrowing.",
                )}{" "}
                dust
              </>
            )}
          </>
        ) : undefined,
      tip: "Collateral that backs borrowing. New collateral is activating until its delay ends, and a supply under the amount that starts activation is held as dust: both protect the position from liquidation and back no borrowing.",
    });
  if (head.pos.debt.n > 0 && head.pos.isNextToSettle != null)
    rows.push({
      id: "settlement",
      label: "Settlement LTV",
      value: (
        <Prov
          info={headFigureProv("The settlement LTV and the settlement queue", m, head.block, {
            account,
            source: "controller",
            body: "The controller's positionOf. The LTV the borrower asked a settlement to bring the position down to (none where unset), and whether the position is the root of the settlement queue, the next a lender's settlement reaches.",
          })}
        >
          {head.pos.settlementLtv != null ? pct(head.pos.settlementLtv) : "None set"}
        </Prov>
      ),
      sub: head.pos.isNextToSettle
        ? `next to settle${head.pos.queueRootSlice && head.pos.queueRootSlice.n > 0 ? `, up to ${formatCompact(head.pos.queueRootSlice.n)} ${m.loan.symbol} of its debt` : ""}`
        : "not next to settle",
      tip: "A lender can exit by settling against a borrower: the lender's supply cancels part of the borrower's debt and takes collateral at the oracle price, with no incentive. The controller picks the borrower at the root of its queue, or one above its own settlement LTV.",
    });
  return rows;
}
export function lidoLendCardSlots({
  p,
  surface = "listing",
  explanation,
  live,
  exports,
}: LidoLendPositionCardProps): PositionCardSlots {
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
          ? amountNode(b.collateral, C, collateralAfterProv(C.symbol, { ...coords, blockNumber: p.lastBlock }))
          : null,
      ...(head && b.collateral.n > 0
        ? {
            usd: (
              <span className="text-rb-500">
                <Prov
                  info={headFigureProv("The collateral's value in WETH", m, head.block, {
                    account: p.account,
                    source: "core",
                    formula: "collateral × price ÷ 1e36",
                    body: "All of the position's collateral at the oracle's price, rounded down as the core values it.",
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
              formula: "ceil(shares × (totalBorrowAssets + 1) ÷ (totalBorrowShares + 10^6))",
              body: "Its borrow shares at the market's totals, with interest accrued to the block as the core accrues it on its next action, rounded up as the core rounds a debt. The controller's positionOf gives the same figure.",
              raw: headDebt.raw,
            }),
          )
        : b.debt.n > 0
          ? amountNode(
              b.debt,
              L,
              debtProv(L.symbol, coords, { raw: b.debt.raw, shares: b.borrowShares, totals: p.totals ?? undefined }),
            )
          : null,
    });
  if (b?.debt && b.debt.n > 0 && surface === "detail" && live !== undefined && p.status === "open")
    heads.push({
      id: "ltv",
      label: "LTV",
      tier: "measure",
      pending: live === null,
      labelTip:
        "The debt over the collateral's value at the market's oracle: all of the collateral, as the core's liquidation test counts it. Liquidation starts at the LLTV.",
      value:
        head?.pos.ltv != null ? (
          <Prov
            info={headFigureProv("Loan-to-value", m, head.block, {
              account: p.account,
              source: "core",
              formula: "debt ÷ (collateral × price ÷ 1e36)",
              body: "The debt with interest to the block over all of the position's collateral at the oracle's price: active, activating and dust, as the core's health test counts it.",
            })}
          >
            {pct(head.pos.ltv)}
          </Prov>
        ) : null,
      sub: head ? (
        <span className="whitespace-nowrap">
          LLTV {pct(m.lltv, 0)}
          {head.pos.liquidationPrice != null && (
            <>
              {" · liquidated below "}
              <Prov
                info={headFigureProv("The liquidation price", m, head.block, {
                  account: p.account,
                  source: "core",
                  formula: "debt ÷ (collateral × LLTV)",
                  body: `The ${C.symbol} price in ${L.symbol} at which the debt reaches the LLTV on all of the collateral, the line the core's health test draws.`,
                })}
              >
                {price4(head.pos.liquidationPrice)}
              </Prov>{" "}
              {L.symbol}
            </>
          )}
        </span>
      ) : undefined,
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
              suppliedProv(L.symbol, coords, {
                raw: l.supplied.raw,
                shares: l.supplyShares,
                totals: p.totals ?? undefined,
              }),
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
  else if (p.vault)
    heads.push({
      id: "vault",
      label: "Vault shares",
      tier: "amount",
      labelTip: `The account's shares of ${m.vault.name}, the market's lender vault.`,
      value:
        p.vault.shares.n > 0 ? (
          <Prov info={vaultSharesProv(m, coords)}>
            <span className="tabular-nums">{formatCompact(p.vault.shares.n)}</span>
          </Prov>
        ) : null,
    });

  const counters = {
    lastActivityAt: p.lastTimestamp,
    eventCount: p.eventCount,
    eventCountNoun: "event",
    ...(surface === "detail" ? { order: "age-last" as const } : {}),
  };
  const identity = <WalletPill wallet={p.account} ensName={null} filterProtocol="lido-lend" bookmark />;

  if (surface === "listing") return { surface: "listing", status, heads, counters, menu: null, identity };

  const left: PositionPanelRow[] = b?.badDebt
    ? [
        {
          id: "bad-debt",
          label: "Bad debt",
          tip: "Debt a liquidation left unbacked, which the market's lenders bore.",
          value: amountNode(b.badDebt, L, debtProv(L.symbol, coords, { raw: b.badDebt.raw })),
        },
      ]
    : head && b && p.status === "open"
      ? borrowRows(head, m, p.account, b.debt != null && b.debt.n > 0)
      : [];
  // The guardians' view: the head read's strikes and ban where it has them,
  // else the index's ban.
  const guardian: PositionPanelRow | null =
    head && head.pos.banned != null
      ? {
          id: "guardian",
          label: "Guardian strikes",
          value: (
            <Prov
              info={headFigureProv("Guardian strikes and ban", m, head.block, {
                account: p.account,
                source: "controller",
                body: "The controller's positionOf. The guardian flags on the account and whether they ban it, the stored ban or a flag count at the guardians' quorum.",
              })}
            >
              {`${head.pos.strikes ?? 0}${head.pos.banned ? " · banned" : ""}`}
            </Prov>
          ),
          tip: "Flags the market's guardians have raised against this account. A banned account cannot borrow, and its activating collateral cannot become active.",
        }
      : p.banned
        ? {
            id: "banned",
            label: "Guardian ban",
            tip: "A guardian has banned this account from the market.",
            value: "Banned",
          }
        : null;
  const right: PositionPanelRow[] = [
    ...(head ? headRightRows(head, m, p.account) : []),
    ...(guardian ? [guardian] : []),
    {
      id: "market",
      label: "Market",
      tip: `The market this position is in: WETH lent against wstETH, liquidated above its ${Math.round(m.lltv * 100)}% ${MORPHO_TERMS.lltv}.`,
      value: m.label,
    },
  ];
  const href = lidoLendPositionHref(m.id, p.account);
  const shell = {
    surface: "detail" as const,
    status,
    heads,
    counters,
    identity,
    name: positionName({ noun: POSITION_NOUN["lido-lend"], id: p.positionId, market: m.label }),
    explainer: { body: explanation ?? null },
    learnMore: lidoLendPositionContent(),
    menu: { leading: () => <MenuRows positionId={p.positionId} href={href} />, exports: exports ?? null },
  };
  if (p.status !== "open")
    return {
      ...shell,
      outcome: {
        word: p.status === "liquidated" ? "Liquidated" : p.status === "settled" ? "Settled" : "Closed",
        ...(p.lastTimestamp != null ? { dates: [{ at: p.lastTimestamp }] } : {}),
      },
      panel: [left, right],
    };
  return { ...shell, panel: [left, right] };
}

export function LidoLendPositionCard(props: LidoLendPositionCardProps) {
  return <PositionCard slots={lidoLendCardSlots(props)} />;
}
