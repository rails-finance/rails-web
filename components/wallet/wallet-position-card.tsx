"use client";

// One open position on the wallet view (rails-ops decision 0050, steps 2 and 3): the
// family's listing card, drawn by the family's own listing component from its
// listing row exactly as its listing draws it, inside one link to the
// position's page (N2). Through `PositionCardEdgeContext` the page names the
// card's protocol and chain for its sidebar (C20), drops the wallet pill and
// the OPEN pill, and keeps AT RISK; under the card, the read's freshness (H6's
// form). Nothing inside the card changes, except that a Stability Pool
// deposit's card states its head read (the deposit now, the collateral owed)
// where the read answered, a Trove's card takes its branch's shutdown from the
// head read (no ratio; an emptied pool's "pool holds 0"), and a fork deposit
// on an emptied branch states the withdrawal under its collateral gain
// (ui-jobs 802).

import Link from "next/link";
import { PositionCardEdgeContext, type PositionCardEdge } from "@/components/shared/position-card-edge";
import { PROTOCOLS, protocolForPathname } from "@/lib/shared/protocols";
import {
  AaveV3PositionCard,
  notCollateralOf,
  viewFromSummary as aaveView,
} from "@/components/protocol/aave-v3/aave-v3-position-card";
import { AAVE_V3_BASE_CARD_DEPLOYMENT } from "@/lib/aave-v3-base/position-provenance";
import {
  CompoundPositionCard,
  viewFromSummary as compoundView,
  type CompoundCardLane,
} from "@/components/protocol/compound/compound-position-card";
import { COMPOUND_SWEPT_VOCABULARY } from "@/lib/compound/swept-tower-provenance";
import { MorphoPositionCard, viewFromSummary as morphoView } from "@/components/protocol/morpho/morpho-position-card";
import { SparkPositionCard, viewFromSummary as sparkView } from "@/components/protocol/spark/spark-position-card";
import { FluidPositionCard, viewFromSummary as fluidView } from "@/components/protocol/fluid/fluid-position-card";
import { MakerVaultCard, viewFromSummary as makerView } from "@/components/protocol/makerdao/makerdao-vault-card";
import { LiquityPositionCard, viewFromForkSummary } from "@/components/protocol/liquity-family/liquity-position-card";
import { liquityV2TroveCard } from "@/lib/liquity-v2/listing-cards";
import { forkDepositWalletCard } from "@/lib/liquity-fork/deposit-card";
import { SP_DEPLOYMENTS } from "@/lib/liquity-v2/sp-deployment";
import {
  LiquityV1PositionCard,
  viewFromSummary as liquityV1View,
} from "@/components/protocol/liquity-v1/liquity-v1-position-card";
import { LiquityV1DepositCard } from "@/components/protocol/liquity/v1-sp-deposit-card";
import { LiquityV1StakeCard } from "@/components/protocol/liquity/v1-staking-card";
import { stakeNowFromChain } from "@/lib/liquity-v1/staking-math";
import { LiquityV2DepositCard } from "@/components/protocol/liquity/sp-deposit-card";
import { depositNowFromChain as liquityV1DepositNow } from "@/lib/liquity-v1/sp-math";
import { depositNowFromChain as liquityV2DepositNow } from "@/lib/liquity-v2/sp-math";
import {
  CompoundV2PositionCard,
  viewFromSummary as compoundV2View,
} from "@/components/protocol/compound-v2/compound-v2-position-card";
import {
  MoonwellPositionCard,
  viewFromSummary as moonwellView,
} from "@/components/protocol/moonwell/moonwell-position-card";
import { MoonwellDeploymentProvider } from "@/lib/moonwell/deployment-context";
import { MOONWELL_BASE_LISTED_IDENTITY } from "@/lib/moonwell-base/listed-identity";
import { SEAMLESS_CARD_DEPLOYMENT } from "@/lib/seamless/position-provenance";
import { makeListedMorphoReceipts } from "@/lib/morpho/listed-card-provenance";
import { MORPHO_BASE_POSITIONS_ROUTE } from "@/lib/morpho-base/routes";
import { EulerWalletCard } from "@/components/protocol/euler/euler-wallet-card";
import { SkySavingsPositionCard } from "@/components/protocol/sky-savings/sky-savings-position-card";
import {
  LlamalendPositionCard,
  viewFromSummary as llamalendView,
} from "@/components/protocol/llamalend/llamalend-position-card";
import { UniswapPositionCard } from "@/components/protocol/uniswap/uniswap-position-card";
import { AerodromePositionCard } from "@/components/protocol/aerodrome/aerodrome-position-card";
import { BalancerPositionCard } from "@/components/protocol/balancer/balancer-position-card";
import {
  DolomitePositionCard,
  viewFromSummary as dolomiteView,
} from "@/components/protocol/dolomite/dolomite-position-card";
import { AlchemixPositionCard } from "@/components/protocol/alchemix/alchemix-position-card";
import { AlchemixV2PositionCard } from "@/components/protocol/alchemix/v2-position-card";
import { ALCHEMIX_BASE, ALCHEMIX_ETHEREUM } from "@/lib/alchemix/lines";
import { MaplePositionCard, viewFromSummary as mapleView } from "@/components/protocol/maple/maple-position-card";
import { LidoLendPositionCard } from "@/components/protocol/lido-lend/lido-lend-position-card";
import { FxPositionCard, viewFromSummary as fxView } from "@/components/protocol/fx/fx-position-card";
import {
  FrankencoinPositionCard,
  viewFromSummary as frankencoinView,
} from "@/components/protocol/frankencoin/frankencoin-position-card";
import { PwnPositionCard, viewFromSummary as pwnView } from "@/components/protocol/pwn/pwn-position-card";
import {
  PolarisPositionCard,
  viewFromSummary as polarisView,
} from "@/components/protocol/polaris/polaris-position-card";
import { PolarisLoanCard } from "@/components/protocol/polaris/polaris-loan-card";
import { PolarisDepositCard } from "@/components/protocol/polaris/polaris-deposit-card";
import { AaveV4PositionListingCard } from "@/components/aave-v4/AaveV4PositionListingCard";
import { AaveV4ArcWalletCard } from "@/components/protocol/aave-v4-arc/aave-v4-arc-wallet-card";
import { AaveV4DeploymentProvider, BASE_AAVE_V4 } from "@/lib/aave-v4/deployment";
import { ArbitrumReadCard, CometReadCard } from "@/components/shared/arbitrum-positions-listing";
import { VaultPositionCard } from "@/components/vaults/vault-position-card";
import { AaveV3OptimismWalletCard } from "@/components/protocol/aave-v3-optimism/aave-v3-optimism-wallet-card";
import { CompoundV3OptimismWalletCard } from "@/components/protocol/compound-v3-optimism/compound-v3-optimism-wallet-card";
import { MorphoAtBlockWalletCard } from "@/components/protocol/morpho-at-block/morpho-at-block-wallet-card";
import { FluidBaseWalletCard } from "@/components/protocol/fluid-base/fluid-base-wallet-card";
import { LidoWalletCard } from "@/components/protocol/lido/lido-wallet-card";
import { ReadStamp } from "@/components/wallet/read-stamp";
import { HISTORY_NONE } from "@/lib/shared/history-tier";
import { READ_AT_VISIT } from "@/lib/wallet/wallet-sections";
import { chainMeta, BASE_CHAIN_ID } from "@/lib/shared/chains";
import { unreadEdge } from "@/lib/wallet/unread-edge";
import type { WalletCard, WalletPosition } from "@/lib/wallet/types";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import { walletBranchState } from "@/lib/wallet/trove-shutdown";
import { withSearchedName } from "@/lib/wallet/searched-name";
import { useSearchedName } from "@/components/wallet/searched-name-context";

const BASE_LANE: CompoundCardLane = { chainId: BASE_CHAIN_ID, source: "sweep" };

/** A Morpho Base card's receipts: the listing's for a stored row, the wallet
 *  page's head read for an open one. */
const MORPHO_BASE_RECEIPTS = {
  listing: makeListedMorphoReceipts({ chainId: BASE_CHAIN_ID, positionsRoute: MORPHO_BASE_POSITIONS_ROUTE }),
  wallet: makeListedMorphoReceipts({
    chainId: BASE_CHAIN_ID,
    positionsRoute: MORPHO_BASE_POSITIONS_ROUTE,
    custody:
      "read live from the Morpho singleton at the head block the card names, served by GET /api/chain/wallet/<address>",
  }),
};

/** `state`: the position's branch shutdown as the card draws it
 *  (`walletBranchState`). */
function FamilyCard({ card, state }: { card: WalletCard; state: BranchShutdownState | null }) {
  switch (card.kind) {
    case "aave-v3":
      return card.lane === "base" ? (
        <AaveV3PositionCard
          v={aaveView(card.row)}
          deployment={AAVE_V3_BASE_CARD_DEPLOYMENT}
          peaks={false}
          notCollateral={notCollateralOf(card.row)}
        />
      ) : (
        <AaveV3PositionCard v={aaveView(card.row)} notCollateral={notCollateralOf(card.row)} />
      );
    case "aave-v3-arbitrum":
      return <ArbitrumReadCard row={card.row} family="aave-v3" />;
    case "aave-v4":
      // The Base card files under Base's session, as its listing's layout
      // provides; Ethereum's is the context's default.
      if (card.lane === "arc") return <AaveV4ArcWalletCard read={card.read} />;
      return card.lane === "base" ? (
        <AaveV4DeploymentProvider value={BASE_AAVE_V4}>
          <AaveV4PositionListingCard row={card.row} storedAtBlock={card.storedAtBlock} />
        </AaveV4DeploymentProvider>
      ) : (
        <AaveV4PositionListingCard row={card.row} storedAtBlock={card.storedAtBlock} />
      );
    case "compound-v3":
      return card.lane === "base" ? (
        <CompoundPositionCard
          v={compoundView(card.row)}
          vocab={COMPOUND_SWEPT_VOCABULARY}
          session="compound-base"
          lane={BASE_LANE}
          peaks={false}
        />
      ) : (
        <CompoundPositionCard v={compoundView(card.row)} />
      );
    case "compound-v3-arbitrum":
      return card.comet ? (
        <CometReadCard row={card.row} comet={card.comet} />
      ) : (
        <ArbitrumReadCard row={card.row} family="compound-v3" />
      );
    case "morpho":
      return <MorphoPositionCard v={morphoView(card.row)} />;
    case "morpho-base":
      return (
        <MorphoPositionCard
          v={{ ...morphoView(card.row), vaultOwner: card.vaultOwner }}
          session="morpho-base"
          listedReceipts={MORPHO_BASE_RECEIPTS[card.read]}
        />
      );
    case "compound-v2":
      return <CompoundV2PositionCard v={compoundV2View(card.row)} surface="listing" />;
    case "moonwell-base":
      return (
        <MoonwellDeploymentProvider value={MOONWELL_BASE_LISTED_IDENTITY}>
          <MoonwellPositionCard v={moonwellView(card.row)} surface="listing" peaks={false} />
        </MoonwellDeploymentProvider>
      );
    case "seamless":
      return (
        <AaveV3PositionCard
          v={aaveView(card.row)}
          deployment={SEAMLESS_CARD_DEPLOYMENT}
          peaks={false}
          notCollateral={notCollateralOf(card.row)}
        />
      );
    case "moonwell":
      return <MoonwellPositionCard v={moonwellView(card.row)} surface="listing" />;
    case "euler-v2":
      return <EulerWalletCard row={card.row} />;
    case "sky-savings":
      return <SkySavingsPositionCard p={card.row} asOf={card.asOf} surface="listing" />;
    case "llamalend":
      return <LlamalendPositionCard v={llamalendView(card.row)} surface="listing" />;
    case "dolomite":
      return <DolomitePositionCard v={dolomiteView(card.row)} surface="listing" />;
    case "alchemix":
      return (
        <AlchemixPositionCard
          p={card.row}
          session={(card.lane === "base" ? ALCHEMIX_BASE : ALCHEMIX_ETHEREUM).session}
          receipts
        />
      );
    case "alchemix-v2":
      return <AlchemixV2PositionCard p={card.row} session={ALCHEMIX_ETHEREUM.session} receipts />;
    case "maple":
      return <MaplePositionCard v={mapleView(card.row)} surface="listing" />;
    case "fx":
      return <FxPositionCard v={fxView(card.row)} surface="listing" noUsd />;
    case "frankencoin":
      return <FrankencoinPositionCard v={frankencoinView(card.row)} surface="listing" />;
    case "pwn":
      return <PwnPositionCard v={pwnView(card.row)} />;
    case "polaris-cdp":
      // The board gives the ratio; the wallet page states no Polaris dollars.
      return (
        <PolarisPositionCard
          v={{ ...polarisView(card.row, card.markets, false), collUsd: null, debtUsd: null }}
          surface="listing"
        />
      );
    case "polaris-loan":
      return (
        <PolarisLoanCard
          row={card.row}
          surface="listing"
          receipts={{
            via: card.via,
            debtAt: card.via === "listing" ? "index" : "touch",
            collBlock: card.blocks.coll,
            debtBlock: card.blocks.debt,
          }}
        />
      );
    case "polaris-deposit":
      return <PolarisDepositCard row={card.row} surface="listing" receipts={{ via: card.via, block: card.block }} />;
    case "morpho-arbitrum":
      return <ArbitrumReadCard row={card.row} family="morpho" />;
    case "spark":
      return (
        <SparkPositionCard
          v={sparkView(card.row)}
          surface="listing"
          notCollateral={card.row.notCollateral ? new Set(card.row.notCollateral) : null}
        />
      );
    case "fluid":
      return <FluidPositionCard v={fluidView(card.row)} surface="listing" />;
    case "makerdao":
      return <MakerVaultCard v={makerView(card.row)} surface="listing" auctionsOff={card.auctionsOff} />;
    case "liquity-v2":
      return liquityV2TroveCard(card.row, card.prices, state);
    case "liquity-v2-deposit":
      return (
        <LiquityV2DepositCard
          row={card.row}
          surface="listing"
          now={card.head ? liquityV2DepositNow(card.head) : null}
          nowBlock={card.head?.blockNumber}
          shutdown={state}
          onWallet
        />
      );
    case "liquity-v1":
      return (
        <LiquityV1PositionCard
          v={liquityV1View(card.row)}
          surface="listing"
          endedBy={card.row.closedByRedemption ? "redemption" : null}
        />
      );
    case "liquity-v1-deposit":
      return (
        <LiquityV1DepositCard
          row={card.row}
          surface="listing"
          now={card.head ? liquityV1DepositNow(card.head) : null}
          nowBlock={card.head?.blockNumber}
        />
      );
    case "liquity-v1-stake":
      return (
        <LiquityV1StakeCard
          row={card.row}
          surface="listing"
          now={card.head ? stakeNowFromChain(card.head) : null}
          nowBlock={card.head?.blockNumber}
        />
      );
    case "ebisu":
    case "asymmetry":
    case "basedollar":
      return (
        <LiquityPositionCard
          protocol={card.kind}
          surface="listing"
          v={viewFromForkSummary(card.kind, card.row)}
          compact
          shutdown={state}
        />
      );
    case "fork-deposit":
      return forkDepositWalletCard(SP_DEPLOYMENTS[card.fork])(card.row, state);
    // The Liquidity section's cards (W9): each explorer's card as a listing row.
    case "uniswap":
      return <UniswapPositionCard r={card.read} protocol={card.protocol} surface="listing" />;
    case "slipstream":
      return <AerodromePositionCard r={card.read} surface="listing" />;
    case "balancer":
      return <BalancerPositionCard r={card.read} surface="listing" />;
    case "vault":
      return <VaultPositionCard row={card.row} lane={card.lane} />;
    // The families read at visit (lib/wallet/families/visit.ts): each explorer's wallet read.
    case "aave-v3-optimism":
      return <AaveV3OptimismWalletCard read={card.read} />;
    case "compound-v3-optimism":
      return <CompoundV3OptimismWalletCard read={card.read} />;
    case "morpho-at-block":
      return <MorphoAtBlockWalletCard dep={card.dep} read={card.read} />;
    case "fluid-base":
      return <FluidBaseWalletCard read={card.read} />;
    case "lido":
      return <LidoWalletCard read={card.read} />;
    case "lido-lend":
      return <LidoLendPositionCard p={card.row} surface="listing" />;
  }
}

/** A Liquity-family Trove's or deposit's branch, for its shutdown state. */
function branchOf(c: WalletCard): { protocol: string; branch: string } | null {
  switch (c.kind) {
    case "liquity-v2":
      return { protocol: "liquity-v2", branch: c.row.collateralType };
    case "liquity-v2-deposit":
      return { protocol: "liquity-v2", branch: c.row.collateral_type };
    case "ebisu":
    case "asymmetry":
    case "basedollar":
      return { protocol: c.kind, branch: c.row.collateralType };
    case "fork-deposit":
      return { protocol: c.fork, branch: c.row.collateral_type };
    default:
      return null;
  }
}

/** The branch state the card draws: the wallet read's, else the catalog's
 *  record (a head read that failed or timed out). */
const stateOf = (p: WalletPosition): BranchShutdownState | null => {
  const b = branchOf(p.card);
  return b ? walletBranchState(b.protocol, b.branch, p.status, p.shutdown) : null;
};

/** A position is AT RISK past its family's liquidation line, or where the
 *  family says it can be liquidated. */
export const atRisk = (p: WalletPosition): boolean => (p.buffer != null && p.buffer < 0) || p.liquidatable === true;

/** The roster id of a position's explorer, the glyph key; a vault share's is
 *  its holder page's explorer (Morpho Blue, Aave vaults, Yearn V3). */
export const protocolId = (p: WalletPosition): string =>
  PROTOCOLS.find((e) => e.chainId === p.chain && e.slug === p.family)?.id ??
  (p.href ? protocolForPathname(p.href.split("?")[0])?.id : undefined) ??
  p.family;

export function WalletPositionCard({ position: p }: { position: WalletPosition }) {
  const chain = chainMeta(p.chain).name;
  // The MakerDAO vault page names its owner by the searched name (ui-jobs 892).
  const searchedName = useSearchedName();
  const href = p.href && p.family === "makerdao" ? withSearchedName(p.href, searchedName) : p.href;
  // A vault share's figures are the holder census's.
  const read = p.card.kind === "vault" ? "census" : "sweep";
  const edge: PositionCardEdge = {
    surface: "wallet",
    protocol: { id: protocolId(p), name: p.familyName },
    chain: { id: p.chain, name: chain },
    atRisk: atRisk(p),
    // The Arbitrum cards carry their stored read's block in the card.
    // One mark for an unread open position: the stamp, with no lifecycle pill beside it.
    ...unreadEdge(p),
    stamp: p.notRead ? (
      // An Aave V3 Base account the chain has not been read for (open point 8),
      // or an f(x) position with no read stored.
      <span className="text-[11px] font-medium text-rb-500" data-wallet-not-read="">
        Not read
      </span>
    ) : p.closedSince ? (
      <span
        className="text-[11px] font-medium text-rb-500"
        data-wallet-holds-nothing-since={p.closedSince.block}
        title={`At block ${p.closedSince.block.toLocaleString("en-US")} the position holds nothing; the card shows ${read === "census" ? "its stored row, from the last transfer" : "the sweep's earlier read"}.`}
      >
        Holds nothing since the {read}
      </span>
    ) : (
      // A closed position's card states its ending; the read's age is an
      // open position's.
      // A vault share's stored row states its last transfer, not a read.
      p.status === "open" &&
      !p.card.kind.endsWith("-arbitrum") &&
      !(p.card.kind === "vault" && p.card.lane === "stored") &&
      (p.readAtBlock != null || p.readAt != null) &&
      (p.readAtVisit ? (
        // A read at visit says so beside its stamp (decision 0073 point 3).
        <span className="inline-flex items-center gap-1">
          <span className="text-[11px] font-medium text-rb-500" title={READ_AT_VISIT} data-wallet-read-at-visit="">
            {HISTORY_NONE.name}
          </span>
          <ReadStamp block={p.readAtBlock} at={p.readAt} inLink />
        </span>
      ) : (
        <ReadStamp
          block={p.readAtBlock}
          at={p.readAt}
          inLink
          label={p.card.kind === "vault" && p.card.lane === "census" ? "Census" : undefined}
        />
      ))
    ),
  };
  return (
    <div
      data-wallet-position={p.positionId}
      data-family={p.family}
      data-chain={chain.toLowerCase()}
      data-head-read={p.headRead}
    >
      <PositionCardEdgeContext.Provider value={edge}>
        {href ? (
          <Link
            href={href}
            prefetch={false}
            className="group/listing-row block"
            data-anatomy="N2"
            aria-label={`${p.familyName} on ${chain}${p.market ? `, ${p.market}` : ""}`}
          >
            <FamilyCard card={p.card} state={stateOf(p)} />
          </Link>
        ) : (
          <div
            role="group"
            className="block"
            data-anatomy="N2"
            aria-label={`${p.familyName} on ${chain}${p.market ? `, ${p.market}` : ""}`}
          >
            <FamilyCard card={p.card} state={stateOf(p)} />
          </div>
        )}
      </PositionCardEdgeContext.Provider>
    </div>
  );
}
