"use client";

// MakerDAO vault position card: a slot builder for the shared position card
// (components/shared/position-card.tsx). `makerVaultCardSlots` turns the
// vault's view and the page's live overlay into one `PositionCardSlots`; the
// shell draws the frame, the tag, the ⋮, the headlines, the panel, the (i) and
// the counters (rails-ops TO-DO-position-card 322).
//
// Every headline value is the on-chain record: collateral (ink) and normalized debt
// (art) are Vat slots — read live via eth_call on the detail page, or
// reconstructed by replay on the listing; both reconcile at T. DAI debt is the §2
// art × rate multiply and USD is the §3 ink × OSM-price overlay — arithmetic over
// on-chain inputs (chain-derived). The collateral RATIO — (ink × price) / (art ×
// rate) — is more steps out, but EVERY leaf is still on-chain: ink/art/rate are
// Vat slots and the price is Maker's own OSM (Spotter) oracle, NOT an off-chain
// feed. What makes a value chain-state is on-chain provenance, not a step count
// (view-tiers.md), so the ratio classifies as `chain-derived`. (Only an off-chain
// leaf — a DefiLlama price, a projection — would push it out; cf. Compound's
// parked USD.)

import Link from "next/link";
import { ListingTag } from "@/components/shared/listing-tag";
import { makerIlkHref } from "@/lib/makerdao/ilk-page";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { listingTagId, positionName, type PositionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { useContext, useState } from "react";
import { PositionCardEdgeContext } from "@/components/shared/position-card-edge";
import { auctionsOffNext } from "@/lib/makerdao/auctions-off";
import { Check, Copy, Link2 } from "lucide-react";
import {
  PositionCard,
  type PositionCardExports,
  type PositionCardHead,
  type PositionCardMenu,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
} from "@/components/shared/position-card";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { usdPrice } from "@/lib/makerdao/price-format";
import { AssetAmount } from "@/components/shared/asset-amount";
import { FadeNumber } from "@/components/ui/FadeNumber";
import { Prov } from "@/components/shared/provenance";
import { WalletPill } from "@/components/shared/wallet-pill";
import { RevealTip } from "@/components/shared/reveal-tip";
import {
  vaultInkProv,
  vaultArtProv,
  daiDebtProv,
  collateralRatioProv,
  peakInkProv,
  peakDebtProv,
} from "@/lib/makerdao/event-provenance";
import { formatNumber, formatUsdValue } from "@/lib/utils/format";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { makerVaultCollateralUsd, makerVaultDebtUsd } from "@/lib/makerdao/usd-receipt";
import { makerPositionModal } from "@/lib/makerdao/event-templates";
import { CARD_VOCAB, ratioLabel } from "@/lib/shared/card-vocab";
import { makerdaoPanelColumns } from "./makerdao-risk-slot";
import { serverReadAt, stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import type { MakerVaultState } from "@/lib/sources/chain/makerdao-position";
import type { MakerDripRead } from "@/lib/makerdao/drip";

export interface MakerVaultView {
  cdpId: string | null;
  urn: string;
  ilk: string;
  collateralSymbol: string;
  owner: string | null;
  status: "open" | "closed" | "liquidated";
  ink: number;
  art: number;
  /** The rate the debt is taken at (ray): on a live read, the Vat's carried
   *  to the read block as Jug.drip would set it (`drip`). */
  rate: string | null;
  debtDai: number | null;
  /** The live read's drip operands; absent on a replay or summary view, whose
   *  debt counts the fee up to the ilk's last drip. */
  drip?: MakerDripRead | null;
  priceUsd: number | null;
  collateralUsd: number | null;
  /** Highest recorded collateral (ink) + DAI debt over the vault's life — shown on
   *  closed/liquidated cards where the live ink/art have settled to 0. */
  peakInk: number;
  peakDebtDai: number | null;
  /** The peaks are the vault's last life's (`makerLifeView`). */
  peaksOfLastLife?: boolean;
  /** Activity-meta. txCount = distinct transactions of the vault's OWN record
   *  (grab seizures and lse-* auction markers excluded — what the chip's title
   *  claims); eventCount keeps the raw MV row count for surfaces that speak in
   *  events; lastActivityAt = unix seconds of the most recent event (doubles
   *  as the closure date on terminal cards). */
  eventCount: number;
  txCount: number;
  lastActivityAt: number | null;
  everLiquidated: boolean;
  // Whether this view's ink/art came from a live eth_call ("chain") or the replay
  // summary ("api") — a primary-truth data field, NOT the retired user toggle.
  source: "api" | "chain";
  atBlock?: number;
  /** rails-server's read of `atBlock` (source "chain" only). */
  readBy?: ServerRead;
  // Live-overlay-only fields (present when source === "chain"; the replay
  // summary can't supply them, and the risk surfaces decline to render rather
  // than degrade to a wrong value).
  /** Liquidation ratio as a multiplier (1.45 = 145%) — Spotter mat. */
  matRatio?: number | null;
  /** Price at which the Vat safety line is crossed = debtDai × mat ÷ ink. */
  liquidationPriceUsd?: number | null;
  /** Live stability fee APR from Jug base + duty. */
  stabilityFeeApr?: number | null;
  /** The ilk's minimum vault debt (dust, DAI). */
  dustDai?: number | null;
  /** The ilk's ceiling (line, DAI). */
  lineDai?: number | null;
  /** The ilk's total drawn debt (Art × rate, DAI). */
  ilkDebtDai?: number | null;
  /** The global ceiling (Vat.Line, DAI) and the Vat's total debt. */
  systemLineDai?: number | null;
  systemDebtDai?: number | null;
  /** The DssAutoLine's maximum for the ilk; null on a fixed line. */
  maxLineDai?: number | null;
  /** The rest of the ilk's DssAutoLine entry (gap, ttl, last lift) and the
   *  block's time; null on a fixed line. */
  autoline?: { gapDai: number; ttlSeconds: number; lastIncAt: number; at: number } | null;
  /** A capped price feed (LockStake): the governance cap and the OSM price
   *  behind it; priceUsd is the lower. */
  priceCap?: { capUsd: number; oracleUsd: number | null } | null;
  /** The ilk's auction terms: Clipper breaker (0 run; 1–3 new auctions
   *  refused) and the penalty multiplier. */
  auction?: { stopped: number; chop: number } | null;
  /** A LockStake urn's engine settings. */
  lockstake?: { exitFee: number; farm: string | null; voteDelegate: string | null } | null;
  /** LockStake Engine urn (decision 0013): cdp-less — the urn address is the
   *  identity — with SKY collateral and USDS debt. */
  lse?: boolean;
  /** DAI drawn, net of repayments, since the vault last owed nothing
   *  (lib/makerdao/vault-history.tsx); the debt less this is the stability fee
   *  in it, which the overview's note states. Null where that start is not loaded.
   *  Set by the detail page. */
  drawnDai?: number | null;
}

export const URN_TIP =
  "The vault's address in the Vat, Maker's core accounting contract. This vault has no vault number, so it is named by that address.";
export const LOCKSTAKE_TIP =
  "A vault in Sky's LockStake Engine: SKY locked as collateral against USDS. The engine opens it without the CDP manager, so it has no vault number.";
export const DIRECT_TIP =
  "Opened on the Vat, Maker's core accounting contract, without the CDP manager, so it has no vault number; its address is its owner.";

/** The capped feed in one sentence (lib/sources/chain/makerdao-lse-oracle.ts). */
const capTip = (v: MakerVaultView): string =>
  `Governance caps the price Maker uses for ${v.ilk} at ${usdPrice(v.priceCap!.capUsd)}` +
  (v.priceCap!.oracleUsd != null
    ? `; the oracle reads ${v.collateralSymbol} at ${usdPrice(v.priceCap!.oracleUsd)}, so the vault is valued at the cap.`
    : ".");

/** The vault's name (ui-jobs 703): the ilk, and the cdp id where the CdpManager
 *  gave one; LockStake urns and direct-Vat urns have only their urn address
 *  (there is no global LSE ordinal — Open.index is owner-scoped). */
function vaultName(v: MakerVaultView): PositionName {
  return positionName({ market: v.ilk, noun: POSITION_NOUN.makerdao, id: v.cdpId ?? v.urn });
}

/** "Vault #31245", "Vault 0x3df8…67da". */
function vaultIdentityLabel(v: MakerVaultView): string {
  const name = vaultName(v);
  return `${name.noun} ${name.id}`;
}

const chipClass =
  "rounded-sm bg-rb-300 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground/60 dark:bg-rb-700";

/** A neutral chip with its tip. */
function KindChip({ word, tip }: { word: string; tip: string }) {
  return (
    <RevealTip tip={tip} label={`${word}: ${tip}`} focusable>
      <span className={chipClass}>{word}</span>
    </RevealTip>
  );
}

/** What kind of vault this is, where it is not a plain CdpManager vault with
 *  a number: a LockStake engine urn, or a urn opened on the Vat with no
 *  manager. The tag's urn address carries the urn's tip. */
function VaultKindChips({ v }: { v: MakerVaultView }) {
  if (v.cdpId != null && !v.lse) return null;
  return (
    <>
      {v.lse ? (
        <KindChip word="LockStake" tip={LOCKSTAKE_TIP} />
      ) : v.cdpId == null ? (
        <KindChip word="Direct" tip={DIRECT_TIP} />
      ) : null}
    </>
  );
}

/** The vault's number or address on the card's ⋮ with a copy, and the link to
 *  this position. */
function MakerMenuRows({ v }: { v: MakerVaultView }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  const id = v.cdpId ?? v.urn;
  return (
    <>
      <ToolsMenuItem
        icon={copied === "id" ? <Check size={16} /> : <Copy size={16} />}
        title={vaultIdentityLabel(v)}
        subtitle={copied === "id" ? "Copied" : v.cdpId != null ? "Copy the vault number" : "Copy the urn address"}
        onClick={() => copy("id", id)}
      />
      <ToolsMenuItem
        icon={copied === "link" ? <Check size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this position"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(`/ethereum/makerdao/${id}`))}
      />
    </>
  );
}

/** What a Maker vault page or listing hands the card. */
interface MakerVaultCardBase {
  v: MakerVaultView;
  /** On the wallet: the head read found the ilk's auctions switched off. An
   *  at-risk vault's status then says what a sale would need (ui-jobs 894). */
  auctionsOff?: { capped: boolean };
}

/** The position page's card or a listing row. The page's card names its ⋮
 *  exports (S57): `null` or `undefined` while they are not built, so a page
 *  that forgets them fails tsc. */
export type MakerVaultCardProps = MakerVaultCardBase &
  (
    | { surface?: "listing"; exports?: undefined }
    | { surface: "detail"; exports: PositionCardExports | null | undefined }
  );

/** The Maker vault's slots for the shared position card. */
export function makerVaultCardSlots({ v, surface = "listing", exports }: MakerVaultCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const artHuman = formatNumber(v.art);
  // DAI for CdpManager vaults, USDS for LockStake urns — same Vat accounting,
  // different join mints the token (asset-catalog).
  const debtSym = ilkDebtSymbol(v.ilk);
  // The dollars each head draws: the shown products (ui-jobs 743).
  const collUsd = makerVaultCollateralUsd(v);
  const debtUsd =
    v.debtDai != null && v.rate && v.debtDai >= 0 ? makerVaultDebtUsd(debtSym, v.debtDai, v.drip != null) : null;
  const ratio = collUsd && debtUsd && debtUsd.usd > 0 ? (collUsd.usd / debtUsd.usd) * 100 : null;
  // A capped feed valued at its cap: the oracle reads above it.
  const capBinds = v.priceCap != null && v.priceCap.oracleUsd != null && v.priceCap.oracleUsd > v.priceCap.capUsd;

  const status: PositionCardStatus | null =
    v.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" }
      : v.status === "closed"
        ? { word: "Closed", tone: "muted" }
        : null;

  const counters = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.txCount,
    eventTotal: v.eventCount,
    liquidated: v.everLiquidated,
    // The foot strip reads transactions, warnings, then the age.
    ...(detail ? { order: "age-last" as const } : {}),
  };

  // The vault's kind labels the card. The listing adds the owner; the detail
  // page names the owner in its wallet row.
  const name = vaultName(v);
  // The detail card's ilk opens its ilk page (ui-jobs 893); the page's trail
  // names the vault and leaves the card's tag out, so the ilk stands here.
  const identity = detail ? (
    <span className="flex items-center gap-2 text-xs">
      <Link
        href={makerIlkHref(v.ilk)}
        prefetch={false}
        className={INLINE_LINK}
        aria-label={`${v.ilk} collateral type`}
        data-maker-ilk-link=""
      >
        {v.ilk}
      </Link>
      <VaultKindChips v={v} />
    </span>
  ) : (
    <span className="flex items-center gap-2 text-xs font-semibold text-rb-500">
      {v.owner ? (
        <WalletPill wallet={v.owner} ensName={null} filterProtocol="makerdao" bookmark />
      ) : (
        <span className="font-normal tabular-nums text-rb-400">—</span>
      )}
      <VaultKindChips v={v} />
    </span>
  );
  // The ilk and the vault's number or urn as the tag on both surfaces (ui-jobs 807);
  // on the vault's page the ilk stands in the identity instead, as its link.
  const tag = (
    <ListingTag
      market={detail ? undefined : v.ilk}
      id={
        v.cdpId == null ? (
          <RevealTip tip={URN_TIP} label={`${vaultIdentityLabel(v)}: ${URN_TIP}`} focusable>
            <span className="tip-underline">{listingTagId(v.urn)}</span>
          </RevealTip>
        ) : (
          v.cdpId
        )
      }
    />
  );

  const common = { status, identity, tag, counters, name };
  const menu: PositionCardMenu = {
    leading: () => <MakerMenuRows v={v} />,
    exports: exports ?? undefined,
  };
  const detailCommon = {
    surface: "detail" as const,
    explainer: { body: null },
    learnMore: makerPositionModal(v.status, !!v.lse),
    menu,
  };

  // Closed / liquidated: ink and art have settled to 0, so the headline is what
  // the vault held at its height — highest recorded collateral + DAI debt (the
  // MAX of the per-event balances, each event's art repriced at its own historic
  // rate). DAI is measured at recorded on-chain events, so between-event fee
  // accrual is not reflected.
  if (v.status === "closed" || v.status === "liquidated") {
    const since = v.peaksOfLastLife ? " since it was last opened" : "";
    const heads: PositionCardHead[] = [
      {
        id: "peak-collateral",
        label: CARD_VOCAB.peakCollateral,
        labelTip: `The most collateral the vault held at any of its events${since}.`,
        value:
          v.peakInk > 0 ? (
            <Prov info={peakInkProv(v.collateralSymbol, { ilk: v.ilk }, v.peaksOfLastLife)}>
              <AssetAmount value={v.peakInk} symbol={v.collateralSymbol} />
            </Prov>
          ) : null,
      },
      {
        id: "peak-debt",
        label: CARD_VOCAB.peakDebt,
        labelTip: `The most the vault owed at any of its events${since}, stability fee accrued to that event included.`,
        value:
          v.peakDebtDai != null && v.peakDebtDai > 0 ? (
            <Prov info={peakDebtProv(debtSym, { ilk: v.ilk }, v.peaksOfLastLife)}>
              <AssetAmount value={v.peakDebtDai} symbol={debtSym} />
            </Prov>
          ) : null,
        sub: v.peakDebtDai != null && v.peakDebtDai > 0 ? "the most it owed at any event, fee included" : undefined,
      },
    ];
    const endTip =
      v.status === "liquidated"
        ? "A liquidation emptied this vault. It still belongs to its owner and can take a new deposit."
        : "This vault owes nothing and its collateral has been taken out. It still belongs to its owner and can take a new deposit.";
    const outcome: PositionCardOutcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: v.lastActivityAt != null ? [{ at: v.lastActivityAt }] : undefined,
      tip: endTip,
    };
    if (!detail) return { ...common, heads, outcome, surface: "listing", menu: null };
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...common,
      ...detailCommon,
      heads,
      outcome,
    };
  }

  const heads: PositionCardHead[] = [
    {
      id: "collateral",
      label: CARD_VOCAB.collateral,
      labelTip: v.priceCap
        ? `The ${v.collateralSymbol} locked in the vault, valued at Maker's price: the oracle's, capped by governance.`
        : `The ${v.collateralSymbol} locked in the vault, valued at Maker's oracle price.`,
      value: (
        <Prov info={stampServerRead(vaultInkProv(v.collateralSymbol, v.atBlock, false, v.source), v.readBy)}>
          <AssetAmount value={v.ink} symbol={v.collateralSymbol} />
        </Prov>
      ),
      usd: collUsd ? (
        <Prov info={stampServerRead(collUsd.prov, v.readBy)}>
          <span className="font-bold text-green-400">{formatUsdValue(collUsd.usd)}</span>
        </Prov>
      ) : null,
      // The feed is capped under the oracle, so the value is at the cap
      // (TO-DO-ui-jobs 189).
      sub:
        capBinds && v.priceCap ? (
          <RevealTip tip={capTip(v)} label={`Capped price: ${capTip(v)}`} focusable className="focus-ring rounded-sm">
            <span className="tip-underline">at the {usdPrice(v.priceCap.capUsd)} cap</span>
          </RevealTip>
        ) : undefined,
    },
    {
      id: "debt",
      label: CARD_VOCAB.debt,
      labelTip: v.drip
        ? `The ${debtSym} the vault owes: what it drew plus the stability fee up to the block it was read at.`
        : `The ${debtSym} the vault owes: what it drew plus the stability fee up to the last update of ${v.ilk}'s rate (Jug.drip, which anyone can call).`,
      value:
        v.debtDai != null && v.rate ? (
          <Prov info={stampServerRead(daiDebtProv(artHuman, v.rate, debtSym, v.drip), v.readBy)}>
            <AssetAmount value={v.debtDai} symbol={debtSym} />
          </Prov>
        ) : (
          <Prov info={stampServerRead(vaultArtProv(v.atBlock, false, v.source), v.readBy)}>{artHuman} art</Prov>
        ),
      usd:
        // A zero debt states its zero dollars, as Liquity V2's does.
        debtUsd ? (
          <Prov info={debtUsd.prov}>
            <span className="font-bold text-green-400">{formatUsdValue(debtUsd.usd)}</span>
          </Prov>
        ) : null,
    },
    {
      id: "collateral-ratio",
      label: ratioLabel("cdp"),
      labelTip:
        "The collateral's value divided by the debt. Below the collateral type's minimum the vault can be liquidated.",
      value:
        ratio != null ? (
          <Prov
            info={stampServerRead(
              collateralRatioProv(
                collUsd ? formatUsdValue(collUsd.usd) : "—",
                debtUsd ? formatUsdValue(debtUsd.usd) : "—",
              ),
              v.readBy,
            )}
          >
            <FadeNumber value={ratio} decimals={1} />%
          </Prov>
        ) : null,
    },
  ];

  if (!detail) return { ...common, heads, surface: "listing", menu: null };
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...common,
    ...detailCommon,
    heads,
    outcome: undefined,
    panel: makerdaoPanelColumns(v),
  };
}

/** The Maker vault card: its slots, drawn by the shared card. */
export function MakerVaultCard(props: MakerVaultCardProps) {
  const edge = useContext(PositionCardEdgeContext);
  const slots = makerVaultCardSlots(props);
  // The edge's "At risk" takes the tip a vault under its minimum has while its
  // auctions are off; the status stays live.
  if (edge?.atRisk && props.auctionsOff && props.v.status === "open")
    slots.statusTip = auctionsOffNext(props.v.ilk, props.v.collateralSymbol, props.auctionsOff.capped);
  return <PositionCard slots={slots} />;
}

/** Build a card view from a listing row (MakerVaultSummary, the api builder's presentation shape). */
import type { MakerVaultSummary } from "@/lib/sources/api/makerdao-vaults";
import { positionLink } from "@/lib/shared/position-link";
export function viewFromSummary(s: MakerVaultSummary): MakerVaultView {
  return {
    cdpId: s.cdpId,
    urn: s.urn,
    ilk: s.ilk,
    collateralSymbol: s.collateralSymbol,
    owner: s.owner,
    status: s.status,
    ink: s.collateral.amount,
    art: Number(s.debt.artRaw) / 1e18,
    rate: s.ilkState.rate,
    debtDai: s.debt.dai,
    priceUsd: s.ilkState.priceUsd,
    collateralUsd: s.collateral.valueUsd,
    peakInk: s.peak.collateral,
    peakDebtDai: s.peak.debtDai,
    eventCount: s.activity.eventCount,
    txCount: s.activity.txCount,
    lastActivityAt: s.activity.lastEventAt,
    everLiquidated: s.everLiquidated,
    source: "api",
    lse: s.lse,
  };
}

/** Merge the live chain state (authoritative ink/art/debt) with the replay
 *  summary (status / liquidated flag, which the slot read can't infer). The
 *  position page and the wallet card after its head read both take it. */
export function mergeView(chain: MakerVaultState | null, summary: MakerVaultSummary | null): MakerVaultView | null {
  if (chain) {
    return {
      cdpId: chain.cdpId,
      urn: chain.urn,
      ilk: chain.ilk,
      collateralSymbol: chain.collateralSymbol,
      owner: chain.owner,
      status: summary?.status ?? (chain.ink > 0 || chain.art > 0 ? "open" : "closed"),
      ink: chain.ink,
      art: chain.art,
      rate: chain.rate,
      debtDai: chain.debtDai,
      drip: chain.drip ?? null,
      priceUsd: chain.priceUsd,
      collateralUsd: chain.collateralUsd,
      // Peak is a whole-life aggregate the slot read can't infer — carry it from
      // the replay summary; fall back to the current live values.
      peakInk: summary?.peak.collateral ?? chain.ink,
      peakDebtDai: summary?.peak.debtDai ?? chain.debtDai,
      eventCount: summary?.activity.eventCount ?? 0,
      txCount: summary?.activity.txCount ?? 0,
      lastActivityAt: summary?.activity.lastEventAt ?? null,
      everLiquidated: summary?.everLiquidated ?? false,
      source: "chain",
      atBlock: chain.atBlock || undefined,
      readBy: serverReadAt(chain.head, chain.atBlock),
      lse: chain.lse || (summary?.lse ?? false),
      // Live-overlay-only risk facts (runway / CR strip / fee captions).
      matRatio: chain.matRatio,
      liquidationPriceUsd: chain.liquidationPriceUsd,
      stabilityFeeApr: chain.stabilityFeeApr,
      dustDai: chain.dustDai,
      lineDai: chain.lineDai,
      ilkDebtDai: chain.ilkDebtDai,
      systemLineDai: chain.systemLineDai,
      systemDebtDai: chain.systemDebtDai,
      maxLineDai: chain.maxLineDai,
      autoline: chain.autoline,
      priceCap: chain.priceCap ?? null,
      auction: chain.auction ?? null,
      lockstake: chain.lockstake ?? null,
    };
  }
  return summary ? viewFromSummary(summary) : null;
}
