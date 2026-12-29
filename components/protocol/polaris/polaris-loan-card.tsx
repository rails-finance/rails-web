"use client";

// A Polaris Floor Loan on the shared position card: WETH borrowed from the
// reserve against fpETH (rails-ops TO-DO-polaris-scoping.md §8b).
//
// On its page the headlines are the loans manager's getters at head: the
// fpETH collateral (loans(id)), the debt (getLoanDebt(id)) and the cost so
// far (the debt less the WETH borrowed net of repayments). The loan cannot be
// liquidated, so its one safety fact is the collateral at the floor beside
// the debt, both in WETH (C23·polaris). A listing row states the index's
// figures: the collateral, the debt at the stored index, the cost.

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
import { PanelFigure } from "@/components/shared/position-card-panel";
import { TokenFigure } from "@/components/shared/token-figure";
import { Prov } from "@/components/shared/provenance";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { PolarisMapMenuItem } from "./polaris-map-menu-item";
import { WalletPill } from "@/components/shared/wallet-pill";
import { ListingTag } from "@/components/shared/listing-tag";
import { positionName, shortPositionId } from "@/lib/shared/position-name";
import { FPETH, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import { polarisPaths, polarisLoanHref, polarisLoanNftUrl } from "@/lib/polaris/routes";
import { big, exactUnits, type LoanLifetime } from "@/lib/polaris/sp-loan-math";
import {
  loanAtFloorProv,
  loanCostProv,
  loanLiveProv,
  loanRowProv,
  loanSumProv,
  type PolarisRowVia,
} from "@/lib/polaris/sp-loan-provenance";
import type { PolarisLoanRow } from "@/lib/sources/api/polaris-sp-loans";
import { LIVE_UNREAD, RawFigure, tokenIcon } from "./polaris-sp-loan-parts";
import { positionLink } from "@/lib/shared/position-link";

const NOUN = "Loan";

/** The live figures the page lays over the index. */
export interface PolarisLoanNow {
  coll: bigint;
  debt: bigint;
  cost: bigint;
  /** Borrowed less repaid, which `cost` is the debt less. */
  netBorrowed: bigint;
  /** The bonding curve's floorPrice(). */
  floor: bigint;
  atFloor: bigint;
}

export interface PolarisLoanCardProps {
  row: PolarisLoanRow;
  /** The wallet in the page's header, for the ⋮'s "Polaris map" row
   *  (ui-jobs 942). */
  wallet?: string | null;
  surface?: "listing" | "detail";
  lifetime?: LoanLifetime | null;
  now?: PolarisLoanNow | null;
  pending?: boolean;
  explanation?: ReactNode;
  /** The wallet page: each listing figure carries its receipt, the row read
   *  through `via` with its debt at the loan's last touch or at the
   *  deployment's latest index. */
  receipts?: {
    via: PolarisRowVia;
    debtAt: "touch" | "index";
    /** The blocks the row states its collateral, and its debt and cost, at. */
    collBlock?: number;
    debtBlock?: number;
  };
}

export function LoanMenuRows({
  row,
  wallet,
  close,
}: {
  row: PolarisLoanRow;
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
        title={`${NOUN} ${shortPositionId(row.loan_id)}`}
        subtitle={copied === "id" ? "Copied" : "Copy the loan number"}
        onClick={() => copy("id", row.loan_id)}
      />
      <ToolsMenuItem
        icon={<ImageIcon size={16} />}
        title="Loan NFT"
        subtitle="Open it on Etherscan"
        opensPage
        onClick={() => window.open(polarisLoanNftUrl(deployment, row.loan_id), "_blank", "noopener")}
      />
      <PolarisMapMenuItem wallet={wallet} close={close} />
      <ToolsMenuItem
        icon={copied === "link" ? <Check size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this loan"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(polarisLoanHref(deployment, row.loan_id)))}
      />
    </>
  );
}

const W = POLARIS_WETH;
const F = FPETH;

export function polarisLoanSlots(
  deployment: PolarisDeployment,
  { row, wallet, surface = "detail", lifetime, now, pending = false, explanation, receipts }: PolarisLoanCardProps,
): PositionCardSlots {
  const detail = surface === "detail";
  const closed = row.status === "closed";
  const name = positionName({ noun: "Floor Loan", id: row.loan_id });
  // The loan and its ID as the tag on both surfaces (ui-jobs 807).
  const tag = <ListingTag market="Floor Loan" id={row.loan_id} />;
  const counters = {
    lastActivityAt: Number(row.last_timestamp),
    eventCount: row.tx_count,
    liquidationCount: null,
    ...(detail ? { order: "age-last" as const } : {}),
  };
  const status = closed ? { word: "Closed", tone: "muted" as const } : null;

  if (!detail) {
    const coll = big(row.coll_raw);
    const debt = big(row.debt_at_index_raw);
    const cost = big(row.cost_raw);
    // The wallet page's stored row states the debt at the loan's last touch;
    // a listing row states it at the deployment's latest index.
    const atTouch = receipts?.debtAt === "touch";
    const prov = (what: Parameters<typeof loanRowProv>[1], figure: ReactNode) =>
      receipts ? (
        <Prov
          info={loanRowProv(deployment, what, receipts.via, what === "coll" ? receipts.collBlock : receipts.debtBlock)}
        >
          {figure}
        </Prov>
      ) : (
        figure
      );
    const heads: PositionCardHead[] = closed
      ? [
          {
            id: "cost",
            label: "Cost",
            value: prov(atTouch ? "costAtTouch" : "costAtIndex", <RawFigure raw={cost} symbol={W.symbol} />),
            assets: tokenIcon(W.symbol, deployment.contracts.tokens.weth, cost),
          },
        ]
      : [
          {
            id: "collateral",
            label: "Collateral",
            value: prov("coll", <RawFigure raw={coll} symbol={F.symbol} />),
            assets: tokenIcon(F.symbol, deployment.contracts.tokens.fpeth, coll),
          },
          {
            id: "debt",
            label: "Debt",
            labelTip: atTouch
              ? "As of the last event. Fees accrued since are left out."
              : "At the deployment's latest fee index. Fees accrued since that log are left out.",
            labelTipOnListing: true,
            value: prov(atTouch ? "debtAtTouch" : "debtAtIndex", <RawFigure raw={debt} symbol={W.symbol} approx />),
            assets: tokenIcon(W.symbol, deployment.contracts.tokens.weth, debt),
          },
          {
            id: "cost",
            label: "Cost so far",
            value: prov(atTouch ? "costAtTouch" : "costAtIndex", <RawFigure raw={cost} symbol={W.symbol} approx />),
            assets: tokenIcon(W.symbol, deployment.contracts.tokens.weth, cost),
          },
        ];
    return {
      surface: "listing",
      status,
      heads,
      identity: row.holder ? (
        <WalletPill
          wallet={row.holder}
          ensName={null}
          href={`${polarisPaths(deployment).loans}?q=${row.holder}`}
          bookmark
        />
      ) : null,
      counters,
      name,
      menu: null,
      tag,
    };
  }

  const menu: PositionCardMenu = {
    leading: (close: () => void) => <LoanMenuRows row={row} wallet={wallet} close={close} />,
    noun: "loan",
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
          id: "borrowed",
          label: "Borrowed",
          labelIcon: tokenIcon(W.symbol, deployment.contracts.tokens.weth, l?.borrowed ?? BigInt(0), 16),
          value: l ? (
            <Prov info={loanSumProv(deployment, "borrowed")}>
              <span className="text-rb-500">
                <RawFigure raw={l.borrowed} symbol={W.symbol} />
              </span>
            </Prov>
          ) : null,
        },
        {
          id: "collateral-deposited",
          label: "Collateral deposited",
          labelIcon: tokenIcon(F.symbol, deployment.contracts.tokens.fpeth, l?.collDeposited ?? BigInt(0), 16),
          value: l ? (
            <Prov info={loanSumProv(deployment, "collDeposited")}>
              <span className="text-rb-500">
                <RawFigure raw={l.collDeposited} symbol={F.symbol} />
              </span>
            </Prov>
          ) : null,
        },
      ],
      tag,
      counters,
      name,
      explainer,
      learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
      menu,
      outcome: {
        word: "Closed",
        dates: [{ at: Number(row.last_timestamp) }],
        extra: l
          ? {
              label: "Cost",
              value: (
                <Prov info={loanSumProv(deployment, "fees")}>
                  <RawFigure raw={l.feesAtTouches} symbol={W.symbol} />
                </Prov>
              ),
            }
          : undefined,
      },
    };
  }

  const heads: PositionCardHead[] = [
    {
      id: "collateral",
      label: "Collateral",
      value: now ? (
        <Prov info={loanLiveProv(deployment, "coll")}>
          <RawFigure raw={now.coll} symbol={F.symbol} />
        </Prov>
      ) : null,
      pending: now == null && pending,
      unavailable: now == null && !pending ? LIVE_UNREAD : undefined,
      assets: now ? tokenIcon(F.symbol, deployment.contracts.tokens.fpeth, now.coll) : undefined,
    },
    {
      id: "debt",
      label: "Debt",
      value: now ? (
        <Prov info={loanLiveProv(deployment, "debt")}>
          <RawFigure raw={now.debt} symbol={W.symbol} />
        </Prov>
      ) : null,
      pending: now == null && pending,
      unavailable: now == null && !pending ? LIVE_UNREAD : undefined,
      assets: now ? tokenIcon(W.symbol, deployment.contracts.tokens.weth, now.debt) : undefined,
    },
    {
      id: "cost",
      label: "Cost so far",
      labelTip: "The fees the loan has been charged since it opened.",
      value: now ? (
        <Prov info={loanCostProv(deployment, exactUnits(now.debt), exactUnits(now.netBorrowed))}>
          <RawFigure raw={now.cost} symbol={W.symbol} />
        </Prov>
      ) : null,
      pending: now == null && pending,
      unavailable: now == null && !pending ? LIVE_UNREAD : undefined,
      assets: now ? tokenIcon(W.symbol, deployment.contracts.tokens.weth, now.cost) : undefined,
    },
  ];

  const left: PositionPanelRow[] = [];
  if (now)
    left.push({
      id: "at-floor",
      label: "Collateral at the floor",
      tip: `The ${F.symbol} valued at the bonding curve's floor price.`,
      // Each figure carries its icon and keeps its word, so a narrow card
      // breaks the line between the two figures.
      value: (
        <span className="flex flex-wrap items-center gap-x-1.5" data-anatomy="C23·polaris" data-floor-line="">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <TokenFigure symbol={W.symbol} address={deployment.contracts.tokens.weth}>
              <PanelFigure>
                <Prov info={loanAtFloorProv(deployment, exactUnits(now.coll), exactUnits(now.floor))}>
                  <RawFigure raw={now.atFloor} symbol={W.symbol} />
                </Prov>
              </PanelFigure>
            </TokenFigure>
            against
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <TokenFigure symbol={W.symbol} address={deployment.contracts.tokens.weth}>
              <PanelFigure>
                <Prov info={loanLiveProv(deployment, "debt")} echo>
                  <RawFigure raw={now.debt} symbol={W.symbol} />
                </Prov>
              </PanelFigure>
            </TokenFigure>
            debt
          </span>
        </span>
      ),
    });

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    status,
    heads,
    tag,
    counters,
    name,
    explainer,
    learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
    menu,
    panel: [left, []],
  };
}

export function PolarisLoanCard(props: PolarisLoanCardProps) {
  return <PositionCard slots={polarisLoanSlots(usePolarisDeployment(), props)} />;
}
