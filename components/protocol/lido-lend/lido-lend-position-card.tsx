"use client";

// One Lido Lend position: an account in one market. The listing row and the
// position page draw it through the shared position card.
//
// Heads: collateral (the core's position(id, user).collateral, active,
// activating and dust together), debt and supply (shares at the market's
// replayed totals). The panel splits the collateral as the market's
// controller holds it: active collateral counts toward borrowing, activating
// collateral waits out its delay. Every figure is in the market's tokens:
// Lido Lend has no USD oracle, so the card states no dollar value.

import { useState, type ReactNode } from "react";
import { Hash, Link2 } from "lucide-react";
import { Icon } from "@/components/icons/icon";
import { PositionCard, type PositionCardHead, type PositionCardSlots } from "@/components/shared/position-card";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatCompact } from "@/lib/shared/format-compact";
import { positionName } from "@/lib/shared/position-name";
import { positionLink } from "@/lib/shared/position-link";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { lidoLendMarket, lidoLendPositionHref, WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";
import { lidoLendPositionContent } from "@/lib/lido-lend/learn-more";
import { timeWords } from "@/lib/lido-lend/words";
import type { Amount, LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import {
  collateralAfterProv,
  debtProv,
  splitProv,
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

const amountNode = (a: Amount, token: { symbol: string; address: string }, info: Provenance) => (
  <Prov info={info}>
    <AssetAmount value={a.n} symbol={token.symbol} address={token.address} exact={a.text} />
  </Prov>
);

export interface LidoLendPositionCardProps {
  p: LidoLendPositionSummary;
  surface?: "listing" | "detail";
  explanation?: ReactNode;
}

export function lidoLendCardSlots({
  p,
  surface = "listing",
  explanation,
}: LidoLendPositionCardProps): PositionCardSlots {
  const m = lidoLendMarket(p.marketId) ?? WETH_WSTETH_MARKET;
  const C = m.collateral;
  const L = m.loan;
  const coords: LidoLendCoords = { marketId: m.id, account: p.account, blockNumber: p.totalsBlock ?? undefined };
  const status =
    p.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" as const }
      : p.status === "closed"
        ? { word: "Closed", tone: "muted" as const }
        : null;

  const heads: PositionCardHead[] = [];
  if (p.collateral.n > 0 || !p.isVault)
    heads.push({
      id: "collateral",
      label: "Collateral",
      tier: "amount",
      labelTip:
        "The wstETH the position holds in the market: active, activating and dust together, as the core stores it.",
      value:
        p.collateral.n > 0
          ? amountNode(p.collateral, C, collateralAfterProv(C.symbol, { ...coords, blockNumber: p.lastBlock }))
          : null,
      sub:
        p.split && p.split.activating.n > 0
          ? `${formatCompact(p.split.active.n)} active · ${formatCompact(p.split.activating.n)} activating`
          : undefined,
    });
  if (p.debt && (p.debt.n > 0 || !p.isVault))
    heads.push({
      id: "debt",
      label: "Debt",
      tier: "amount",
      labelTip:
        "The WETH the position owes, interest included: its borrow shares at the market's totals, rounded up as the core rounds a debt.",
      value:
        p.debt.n > 0
          ? amountNode(
              p.debt,
              L,
              debtProv(L.symbol, coords, { raw: p.debt.raw, shares: p.borrowShares, totals: p.totals ?? undefined }),
            )
          : null,
    });
  if (p.supplied && p.supplied.n > 0)
    heads.push({
      id: "supplied",
      label: p.isVault ? "Supplied by the vault" : "Supplied",
      tier: "amount",
      labelTip:
        "The WETH the position has lent, interest earned included: its supply shares at the market's totals, rounded down as the core rounds a lender's claim.",
      value: amountNode(
        p.supplied,
        L,
        suppliedProv(L.symbol, coords, { raw: p.supplied.raw, shares: p.supplyShares, totals: p.totals ?? undefined }),
      ),
    });

  const counters = {
    lastActivityAt: p.lastTimestamp,
    eventCount: p.eventCount,
    eventCountNoun: "event",
    ...(surface === "detail" ? { order: "age-last" as const } : {}),
  };
  const identity = <WalletPill wallet={p.account} ensName={null} filterProtocol="lido-lend" bookmark />;

  if (surface === "listing") return { surface: "listing", status, heads, counters, menu: null, identity };

  const split = p.split;
  const left: PositionPanelRow[] = split
    ? [
        {
          id: "active",
          label: "Active collateral",
          tip: "The part of the collateral that counts toward borrow capacity, as the market's controller holds it.",
          value: (
            <Prov info={splitProv("active", C.symbol, m, split.block, split.active.raw)}>
              <span className="tabular-nums">{formatCompact(split.active.n)}</span>
            </Prov>
          ),
          asset: { symbol: C.symbol, address: C.address, figure: `${split.active.text} ${C.symbol}` },
        },
        {
          id: "activating",
          label: "Activating",
          tip: "Collateral waiting out its activation delay. It protects the position in a liquidation and backs no borrowing until it is active.",
          value: (
            <Prov info={splitProv("activating", C.symbol, m, split.block, split.activating.raw)}>
              <span className="tabular-nums">{formatCompact(split.activating.n)}</span>
            </Prov>
          ),
          sub:
            split.activating.n > 0 && split.unlockTime != null
              ? `active from ${timeWords(split.unlockTime)}`
              : undefined,
          asset: { symbol: C.symbol, address: C.address, figure: `${split.activating.text} ${C.symbol}` },
        },
        ...(split.dust.n > 0
          ? [
              {
                id: "dust",
                label: "Dust",
                tip: "Inactive collateral with no timer, from a supply below the 10 wstETH that starts activation.",
                value: (
                  <Prov info={splitProv("dust", C.symbol, m, split.block, split.dust.raw)}>
                    <span className="tabular-nums">{formatCompact(split.dust.n)}</span>
                  </Prov>
                ),
                asset: { symbol: C.symbol, address: C.address, figure: `${split.dust.text} ${C.symbol}` },
              },
            ]
          : []),
      ]
    : [];
  const right: PositionPanelRow[] = [
    {
      id: "market",
      label: "Market",
      tip: "The market this position is in: WETH lent against wstETH, liquidated above 98% loan-to-value.",
      value: m.label,
    },
    ...(p.banned
      ? [
          {
            id: "banned",
            label: "Guardian ban",
            tip: "A guardian has banned this account from the market.",
            value: "Banned",
          },
        ]
      : []),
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
    menu: { leading: () => <MenuRows positionId={p.positionId} href={href} />, exports: null },
  };
  if (p.status !== "open")
    return {
      ...shell,
      outcome: {
        word: p.status === "liquidated" ? "Liquidated" : "Closed",
        ...(p.lastTimestamp != null ? { dates: [{ at: p.lastTimestamp }] } : {}),
      },
      panel: [left, right],
    };
  return { ...shell, panel: [left, right] };
}

export function LidoLendPositionCard(props: LidoLendPositionCardProps) {
  return <PositionCard slots={lidoLendCardSlots(props)} />;
}
