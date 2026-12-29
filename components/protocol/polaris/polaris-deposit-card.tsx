"use client";

// A Polaris Earn Pool deposit on the shared position card: one
// (market, token id) of the pool's deposit NFT (rails-ops
// TO-DO-stability-pool-deposits.md §2).
//
// On its page the headlines are the pool's getters at head: the deposit now
// (getCompoundedStableTokenDeposit), the pETH a touch would pay
// (getDepositorBcTokenGain + stashedBcTokens) and the stable gain it would
// pay (getDepositorStableTokenGainWithPending). A listing row states the index's
// figures: the deposit recorded at the last touch (≈, since liquidations burn
// it between touches), and the pETH and stable gain paid at touches.
//
// #2 of each market is held by the market's savings vault (sUSDp, sGOLDp),
// and the card says so (C22·polaris); the vault's share holders stay off the
// explorer (decision 0014).

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { useState, type ReactNode } from "react";
import { Check, Copy, Image as ImageIcon, Link2 } from "lucide-react";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardSlots,
  type PositionPanelRow,
  type PositionCardMenu,
} from "@/components/shared/position-card";
import { Prov } from "@/components/shared/provenance";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { PolarisMapMenuItem } from "./polaris-map-menu-item";
import { WalletPill } from "@/components/shared/wallet-pill";
import { ListingTag } from "@/components/shared/listing-tag";
import { HeadingTip } from "@/components/shared/tip-label";
import { positionName, shortPositionId } from "@/lib/shared/position-name";
import { PETH, POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { polarisPaths, polarisDepositHref, polarisDepositNftUrl } from "@/lib/polaris/routes";
import { big, exactUnits, type DepositLifetime, type DepositNow } from "@/lib/polaris/sp-loan-math";
import {
  spLiveProv,
  spPendingLossProv,
  spRowProv,
  spSumProv,
  type PolarisRowVia,
} from "@/lib/polaris/sp-loan-provenance";
import type { PolarisDepositRow } from "@/lib/sources/api/polaris-sp-loans";
import { LIVE_UNREAD, RawFigure, tokenIcon } from "./polaris-sp-loan-parts";
import { positionLink } from "@/lib/shared/position-link";

const NOUN = "Deposit";

export interface PolarisDepositCardProps {
  row: PolarisDepositRow;
  /** The wallet in the page's header, for the ⋮'s "Polaris map" row
   *  (ui-jobs 942). */
  wallet?: string | null;
  surface?: "listing" | "detail";
  lifetime?: DepositLifetime | null;
  /** The chain read laid over the index, where the two agree. */
  now?: DepositNow | null;
  /** The chain read is in flight. */
  pending?: boolean;
  explanation?: ReactNode;
  /** The wallet page: each listing figure carries its receipt, the row read
   *  through `via`. */
  receipts?: { via: PolarisRowVia; block?: number };
}

/** The vault-held tag (C22·polaris). */
export function VaultHeldTag({ market }: { market: PolarisMarket }) {
  const deployment = usePolarisDeployment();
  const vault = POLARIS_MARKET_CONFIG[market].vault;
  return (
    <span
      className="text-xs text-rb-500"
      data-anatomy="C22·polaris"
      data-vault-held={deployment.contracts.markets[market].vault}
    >
      <HeadingTip
        text={`Held by the ${vault.symbol} vault`}
        tip={`The ${vault.symbol} savings vault deposits its holders' ${POLARIS_MARKET_CONFIG[market].stable.symbol} through this one position. Rails does not list the vault's holders.`}
      />
    </span>
  );
}

export function DepositMenuRows({
  row,
  wallet,
  close,
}: {
  row: PolarisDepositRow;
  wallet?: string | null;
  close: () => void;
}) {
  const deployment = usePolarisDeployment();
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
        icon={copied === "id" ? <Check size={16} /> : <Copy size={16} />}
        title={`${NOUN} ${shortPositionId(row.token_id)}`}
        subtitle={copied === "id" ? "Copied" : "Copy the deposit number"}
        onClick={() => copy("id", row.token_id)}
      />
      <ToolsMenuItem
        icon={<ImageIcon size={16} />}
        title="Deposit NFT"
        subtitle="Open it on Etherscan"
        opensPage
        onClick={() => window.open(polarisDepositNftUrl(deployment, row.market, row.token_id), "_blank", "noopener")}
      />
      <PolarisMapMenuItem wallet={wallet} close={close} />
      <ToolsMenuItem
        icon={copied === "link" ? <Check size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this deposit"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(polarisDepositHref(deployment, row.market, row.token_id)))}
      />
    </>
  );
}

export function polarisDepositSlots(
  deployment: PolarisDeployment,
  { row, wallet, surface = "detail", lifetime, now, pending = false, explanation, receipts }: PolarisDepositCardProps,
): PositionCardSlots {
  const detail = surface === "detail";
  const m = row.market;
  const stable = POLARIS_MARKET_CONFIG[m].stable;
  const s = stable.symbol;
  const closed = row.status === "closed";
  const name = positionName({ market: s, noun: NOUN, id: row.token_id });
  // The market and the deposit NFT as the tag on both surfaces (ui-jobs 807).
  const tag = <ListingTag market={s} id={row.token_id} />;
  const counters = {
    lastActivityAt: Number(row.last_timestamp),
    eventCount: row.tx_count,
    liquidationCount: null,
    ...(detail ? { order: "age-last" as const } : {}),
  };
  const status = closed ? { word: "Closed", tone: "muted" as const } : null;
  const vault = row.vault_held ? <VaultHeldTag market={m} /> : null;

  if (!detail) {
    const recorded = big(row.deposit_raw);
    const prov = (what: Parameters<typeof spRowProv>[1], figure: ReactNode) =>
      receipts ? <Prov info={spRowProv(deployment, what, m, receipts.via, receipts.block)}>{figure}</Prov> : figure;
    const heads: PositionCardHead[] = [
      {
        id: "deposit",
        label: "Deposit",
        labelTip: "As of the last deposit, withdrawal or claim. Liquidations since then have not been taken out.",
        labelTipOnListing: true,
        value: closed ? null : prov("recorded", <RawFigure raw={recorded} symbol={s} approx />),
        assets: closed ? undefined : tokenIcon(s, deployment.contracts.markets[m].stable, recorded),
      },
      {
        id: "peth-paid",
        label: "pETH paid in",
        value: prov("bcGain", <RawFigure raw={big(row.bc_gain_raw)} symbol={PETH.symbol} />),
        assets: tokenIcon(PETH.symbol, deployment.contracts.tokens.peth, big(row.bc_gain_raw)),
      },
      {
        id: "stable-gain",
        label: `${s} gain`,
        value: prov("stableGain", <RawFigure raw={big(row.stable_gain_raw)} symbol={s} />),
        assets: tokenIcon(s, deployment.contracts.markets[m].stable, big(row.stable_gain_raw)),
      },
    ];
    return {
      surface: "listing",
      status,
      heads,
      identity:
        vault ??
        (row.holder ? (
          <WalletPill
            wallet={row.holder}
            ensName={null}
            href={`${polarisPaths(deployment).deposits}?q=${row.holder}`}
            bookmark
          />
        ) : null),
      counters,
      name,
      menu: null,
      tag,
    };
  }

  // The vault-held tag stays beside the market and ID.
  const identity = vault ?? undefined;
  const menu: PositionCardMenu = {
    leading: (close: () => void) => <DepositMenuRows row={row} wallet={wallet} close={close} />,
    noun: "deposit",
    exports: { off: "No exports on this card yet.", standard: "S57" },
  };
  const explainer = { body: explanation ?? null };

  if (closed) {
    const l = lifetime;
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      surface: "detail",
      status,
      heads: [
        {
          id: "deposited",
          label: "Deposited",
          labelIcon: tokenIcon(s, deployment.contracts.markets[m].stable, l?.deposited ?? BigInt(0), 16),
          value: l ? (
            <Prov info={spSumProv(deployment, "deposited", m)}>
              <span className="text-rb-500">
                <RawFigure raw={l.deposited} symbol={s} />
              </span>
            </Prov>
          ) : null,
        },
        {
          id: "peth-paid",
          label: "pETH paid in",
          labelIcon: tokenIcon(PETH.symbol, deployment.contracts.tokens.peth, l?.bcGain ?? BigInt(0), 16),
          value: l ? (
            <Prov info={spSumProv(deployment, "bcGain", m)}>
              <span className="text-rb-500">
                <RawFigure raw={l.bcGain} symbol={PETH.symbol} />
              </span>
            </Prov>
          ) : null,
        },
      ],
      identity,
      tag,
      counters,
      name,
      explainer,
      learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
      menu,
      outcome: { word: "Closed", dates: [{ at: Number(row.last_timestamp) }] },
    };
  }

  const heads: PositionCardHead[] = [
    {
      id: "deposit-now",
      label: "Deposit now",
      value: now ? (
        <Prov info={spLiveProv(deployment, "compounded", m)}>
          <RawFigure raw={now.now} symbol={s} />
        </Prov>
      ) : null,
      pending: now == null && pending,
      unavailable: now == null && !pending ? LIVE_UNREAD : undefined,
      assets: now ? tokenIcon(s, deployment.contracts.markets[m].stable, now.now) : undefined,
    },
    {
      id: "pending-peth",
      label: "Pending pETH",
      labelTip:
        "What the next deposit, withdrawal or claim pays the deposit in pETH: the pETH liquidations have paid it since the last, and what earlier ones left unclaimed.",
      value: now ? (
        <Prov info={spLiveProv(deployment, "pendingPeth", m)}>
          <RawFigure raw={now.pendingPeth} symbol={PETH.symbol} />
        </Prov>
      ) : null,
      pending: now == null && pending,
      unavailable: now == null && !pending ? LIVE_UNREAD : undefined,
      assets: now ? tokenIcon(PETH.symbol, deployment.contracts.tokens.peth, now.pendingPeth) : undefined,
    },
    {
      id: "pending-stable",
      label: `Pending ${s} gain`,
      labelTip: `The yield the deposit has earned since the last deposit, withdrawal or claim. The next one pays it.`,
      value: now ? (
        <Prov info={spLiveProv(deployment, "stableGain", m)}>
          <RawFigure raw={now.pendingStable} symbol={s} />
        </Prov>
      ) : null,
      pending: now == null && pending,
      unavailable: now == null && !pending ? LIVE_UNREAD : undefined,
      assets: now ? tokenIcon(s, deployment.contracts.markets[m].stable, now.pendingStable) : undefined,
    },
  ];

  const left: PositionPanelRow[] = [];
  const right: PositionPanelRow[] = [];
  if (lifetime) {
    left.push({
      id: "recorded",
      label: "At the last deposit, withdrawal or claim",
      tip: `The ${s} the deposit held after the last deposit, withdrawal or claim.`,
      asset: { symbol: s, address: deployment.contracts.markets[m].stable },
      value: (
        <Prov info={spSumProv(deployment, "recorded", m)}>
          <RawFigure raw={lifetime.recorded} symbol={s} />
        </Prov>
      ),
    });
    if (lifetime.kept > BigInt(0))
      left.push({
        id: "yield-kept",
        label: "Yield kept",
        tip: `${s} gain the events did not claim. It stays in the deposit and compounds.`,
        asset: { symbol: s, address: deployment.contracts.markets[m].stable },
        value: (
          <Prov info={spSumProv(deployment, "kept", m)}>
            <RawFigure raw={lifetime.kept} symbol={s} />
          </Prov>
        ),
      });
  }
  if (now)
    right.push({
      id: "burned-since",
      label: "Burned by liquidations",
      tip: `${s} liquidations have used from the deposit since the last deposit, withdrawal or claim, in exchange for the pETH pending. The next one writes it.`,
      asset: { symbol: s, address: deployment.contracts.markets[m].stable },
      value: (
        <Prov info={spPendingLossProv(deployment, m, exactUnits(now.recorded), exactUnits(now.now))}>
          <RawFigure raw={now.pendingLoss} symbol={s} />
        </Prov>
      ),
    });

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    status,
    heads,
    identity,
    tag,
    counters,
    name,
    explainer,
    learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
    menu,
    panel: [left, right],
  };
}

export function PolarisDepositCard(props: PolarisDepositCardProps) {
  return <PositionCard slots={polarisDepositSlots(usePolarisDeployment(), props)} />;
}
