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
// replayed totals), vault shares. How much collateral is active is a read of
// the market's controller the index does not make yet; the timeline carries
// each activation step. Every figure is in the market's tokens: Lido Lend has
// no USD oracle, so the card states no dollar value.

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
import type { Amount, LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import {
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
      : p.status === "settled"
        ? { word: "Settled", tone: "muted" as const }
        : p.status === "closed"
          ? { word: "Closed", tone: "muted" as const }
          : null;

  const b = p.borrow;
  const l = p.lend;
  const heads: PositionCardHead[] = [];
  if (b)
    heads.push({
      id: "collateral",
      label: "Collateral",
      tier: "amount",
      labelTip:
        "The wstETH the position holds in the market: active, activating and dust together, as the core stores it.",
      value:
        b.collateral.n > 0
          ? amountNode(b.collateral, C, collateralAfterProv(C.symbol, { ...coords, blockNumber: p.lastBlock }))
          : null,
    });
  if (b?.debt)
    heads.push({
      id: "debt",
      label: "Debt",
      tier: "amount",
      labelTip:
        "The WETH the position owes, interest included: its borrow shares at the market's totals, rounded up as the core rounds a debt.",
      value:
        b.debt.n > 0
          ? amountNode(
              b.debt,
              L,
              debtProv(L.symbol, coords, { raw: b.debt.raw, shares: b.borrowShares, totals: p.totals ?? undefined }),
            )
          : null,
    });
  if (l?.supplied && (l.supplied.n > 0 || !b))
    heads.push({
      id: "supplied",
      label: p.isVault ? "Supplied by the vault" : "Supplied",
      tier: "amount",
      labelTip:
        "The WETH the position has lent, interest earned included: its supply shares at the market's totals, rounded down as the core rounds a lender's claim.",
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
    });
  if (p.vault)
    heads.push({
      id: "vault",
      label: "Vault shares",
      tier: "amount",
      labelTip: `The account's shares of ${m.vault.name}, the market's lender vault, from the vault's Transfer logs.`,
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
