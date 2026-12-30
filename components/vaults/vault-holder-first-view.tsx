"use client";

// A vault holder's overview, on every family: the shared first view
// (components/shared/first-view/) over what the page read at its block and what
// the replay of the holder's transfers adds up to (lib/vaults/holder-data.ts).
// A deposit has no debt, so the glance is the holder's share of the vault. Each
// figure is in the vault's asset, but the shares held, which name their token.

import Link from "next/link";
import type { ReactNode } from "react";
import { AssetAmount } from "@/components/shared/asset-amount";
import { FirstViewWithReceipts, NoAmount } from "@/components/shared/first-view/card-extras";
import {
  NOT_READ,
  glanceSharePct,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { unavailableWords } from "@/components/shared/position-card-panel";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { VaultVenueMark } from "@/components/vaults/vault-venue-mark";
import { formatDate } from "@/lib/date";
import { formatCompact } from "@/lib/shared/format-compact";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { positionName } from "@/lib/shared/position-name";
import { HOLDING_NOUN } from "@/lib/shared/protocols";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { sharePriceText } from "@/lib/shared/vault-amount-text";
import type { VaultTimelineCoords } from "@/lib/shared/vault-holder-timeline";
import type { RawAmount } from "@/lib/sources/chain/morpho-base-vault";
import { formatUnitsExact } from "@/lib/utils/format";
import type { VaultEarned } from "@/lib/vaults/earned";
import type { VaultHolderData } from "@/lib/vaults/holder-data";
import { HOLDER_FAMILY, HOLDER_WORDS as W } from "@/lib/vaults/holder-words";
import {
  holdingClaimProv,
  holdingEarnedProv,
  holdingFirstSeenProv,
  holdingFlowSideProv,
  holdingFractionProv,
  holdingNoSumProv,
  holdingUnpricedProv,
  holdingProfitPctProv,
  holdingSharesProv,
  holdingWithdrawProv,
  type HoldingCoords,
} from "@/lib/vaults/holding-provenance";
import { yearnVaultEndorsedProv } from "@/lib/yearn/vault-provenance";

// check:prov reads this.
const PROV_EXEMPT = "FirstViewWithReceipts (components/shared/first-view/card-extras.tsx) mounts the receipts scope";

const ZERO = BigInt(0);
const capital = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;

/** Why the sums of what went in and out have no figure. */
const NO_SUM: Record<Exclude<VaultEarned["status"], "ok">, string> = {
  carried: "The vault's share price on the day of one of this address's transfers could not be read.",
  unreplayed: "This address's history does not add up to its balance at this read.",
  unread: "The vault did not answer how much this balance converts to, so there is no worth to count from.",
};

/** One decimal from 1%, two figures under it, a true minus. */
const pct = (fraction: number): string => {
  const a = Math.abs(fraction * 100);
  if (a === 0) return "0%";
  // exponent-safe: toPrecision runs on 0.0001 ≤ a < 1 only
  const text = a >= 1 ? a.toFixed(1) : a < 0.0001 ? "under 0.0001" : a.toPrecision(2);
  return `${fraction < 0 ? "−" : ""}${text}%`;
};

/** The Lifetime flows are drawn, and their More states the check of the events
 *  against the balance; the summary states it where they are not. */
const checkedInMore = (d: VaultHolderData): boolean => !d.withheld && d.economics != null && d.flows != null;

/** That check for More: the block it was made at and its receipt. */
export function checkedOf(d: VaultHolderData, coords: VaultTimelineCoords, terms: VaultHolderTerms) {
  const r = d.timeline.reconcile;
  return checkedInMore(d) && r?.reconciled ? { block: r.toBlock, info: terms.gate(coords, r) } : null;
}

export function VaultHolderFirstView({
  data: d,
  terms,
  coords,
  priceAssets,
  priceReason,
  menu,
}: {
  data: VaultHolderData;
  terms: VaultHolderTerms;
  coords: VaultTimelineCoords;
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  /** The holding's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const { vault, asset, shares, claim, history, withheld } = d;
  const { earned, firstSeen } = history;
  const c: HoldingCoords = {
    readBy: d.readBy,
    chainId: 1,
    blockNumber: d.block,
    vault: vault.address,
    vaultName: vault.name,
    shareSymbol: vault.symbol,
    shareDecimals: d.shareDecimals,
    assetSymbol: asset.symbol,
    assetDecimals: asset.decimals,
    holder: d.holder,
  };
  const open = BigInt(shares.raw) > ZERO;
  const never = !open && d.timeline.unread == null && d.timeline.coverage.logCount === 0;
  const family = HOLDER_FAMILY[d.family];

  // ── amounts in the asset ───────────────────────────────────────────────────
  const amountOf = (raw: string): RawAmount => ({ raw, value: Number(raw) / 10 ** asset.decimals });
  const amount = (a: RawAmount, info: Provenance, signed = false): ReactNode => (
    <Prov info={info}>
      <AssetAmount
        value={a.value}
        symbol={asset.symbol}
        address={asset.address}
        exact={formatUnitsExact(a.raw, asset.decimals)}
        display={a.value === 0 ? "0" : signed && a.value > 0 ? `+${formatCompact(a.value)}` : undefined}
        signed={signed}
      />
    </Prov>
  );
  /** One of the lower figures: the amount, or None. */
  const lower = (a: RawAmount, info: Provenance): ReactNode =>
    BigInt(a.raw) === ZERO ? (
      <Prov info={info}>
        <NoAmount />
      </Prov>
    ) : (
      amount(a, info)
    );
  /** An amount said in the summary, with no receipt of its own there. */
  const plain = (a: RawAmount): ReactNode => (
    <span data-prov-exempt="">
      {formatCompact(Math.abs(a.value))} {asset.symbol}
    </span>
  );
  /** A figure with none says why in its place. */
  const none = (why: string): Pick<FirstViewHeadline, "value" | "unavailable"> => ({
    value: unavailableWords(why),
    unavailable: true,
  });

  const fraction =
    d.totalSupply && BigInt(d.totalSupply.raw) > ZERO ? Number(shares.raw) / Number(d.totalSupply.raw) : null;
  const fractionProv = holdingFractionProv(c, {
    shares: shares.raw,
    totalSupply: d.totalSupply?.raw ?? "not read",
  });
  const worth: FirstViewHeadline = {
    hook: "worth-now",
    label: "Worth now",
    tip:
      withheld ??
      (claim
        ? `What this address's shares are worth in ${asset.symbol} now, by the vault's conversion.`
        : W.vaultUnread),
    ...(withheld
      ? none("decimals disagree")
      : claim
        ? { value: amount(claim, holdingClaimProv(c, "Worth now")) }
        : none(NOT_READ)),
  };
  // What went in and out needs no worth of the balance.
  const sums = (earned.status === "ok" || earned.status === "unread") && !withheld ? earned : null;
  const unpriced = sums?.unpriced ?? [];
  const leftOut = unpriced.length;
  /** A side whose every amount was left out has no figure. */
  const unpricedSide = (dir: "in" | "out"): boolean =>
    sums != null && unpriced.some((l) => l.dir === dir) && BigInt(sums[`${dir}Raw`]) === ZERO;
  /** "not read" for a figure these transfers leave without one. */
  const noneUnpriced = (legs: typeof unpriced) => ({
    value: <Prov info={holdingUnpricedProv(c, legs)}>{unavailableWords(NOT_READ)}</Prov>,
    unavailable: true as const,
  });
  // With a transfer left out the profit can have the wrong sign, so it has none.
  const ok = earned.status === "ok" && !withheld && leftOut === 0 ? earned : null;
  const unpricedWords = (count: number) => `${count.toLocaleString("en-US")} transfer${count === 1 ? "" : "s"}`;
  const unpricedTip = (count: number) =>
    count > 0
      ? ` It leaves out ${unpricedWords(count)}: no share price was read within ${NEAR_DAYS} days of ${count === 1 ? "it" : "them"}.`
      : "";
  // Money that went in and out many times makes a percentage of all of it read
  // as a return it is not: none past ten times the most ever held.
  const put =
    ok && BigInt(ok.inRaw) > ZERO && BigInt(ok.inRaw) <= BigInt(d.peakRaw) * BigInt(10)
      ? Number(ok.earnedRaw) / Number(ok.inRaw)
      : null;
  const life = d.timeline;
  // A history not read, or too long to draw, was never held against the balance.
  const whole = life.reconcile != null;
  const noSumTip =
    withheld ??
    (earned.status === "ok"
      ? undefined
      : earned.status === "unreplayed" && !whole
        ? life.unread
          ? "This address's history in the vault did not come back from Ethereum just now."
          : "This address's history is not drawn, so nothing is added up."
        : NO_SUM[earned.status]);
  const whyNoSum = withheld ? "decimals disagree" : NOT_READ;
  // The notice under the overview says why a history is not drawn.
  const noSumSaid = noSumTip != null && !(earned.status === "unreplayed" && !withheld);
  const noSum = (label: string, tip: string) => ({
    label,
    tip: noSumTip ?? tip,
    ...(withheld || earned.status === "ok" || (earned.status === "unreplayed" && !whole)
      ? none(whyNoSum)
      : {
          value: <Prov info={holdingNoSumProv(c, earned)}>{unavailableWords(whyNoSum)}</Prov>,
          unavailable: true as const,
        }),
  });
  const profitTip = `${open ? "Worth now plus what was taken out, minus what was put in" : "What was taken out, minus what was put in"}, in ${asset.symbol}. ${put != null ? "The percentage is of everything put in. " : ""}${capital(terms.rewards)} are left out.`;
  const profit: FirstViewHeadline = {
    hook: "profit",
    ...(ok
      ? {
          label: "Profit or loss",
          tip: profitTip,
          value: amount(amountOf(ok.earnedRaw), holdingEarnedProv(c, ok, "Profit or loss"), true),
          ...(put != null
            ? {
                below: (
                  <span className="tabular-nums">
                    <Prov info={holdingProfitPctProv(c, ok)}>{pct(put)}</Prov> of the {plain(amountOf(ok.inRaw))} put in
                  </span>
                ),
              }
            : {}),
        }
      : sums?.status === "ok"
        ? {
            label: "Profit or loss",
            tip: `No share price was read within ${NEAR_DAYS} days of ${unpricedWords(leftOut)}, so what ${leftOut === 1 ? "it was" : "they were"} worth is not known and the profit cannot be worked out.`,
            ...noneUnpriced(unpriced),
          }
        : noSum("Profit or loss", profitTip)),
  };
  const side = (dir: "in" | "out", draw = lower): FirstViewFigure => {
    const label = dir === "in" ? "Put in" : "Taken out";
    const tip =
      dir === "in"
        ? `Every amount of ${asset.symbol} this address put into the vault. Shares received from another address count at their worth when they arrived.`
        : `Every amount of ${asset.symbol} this address took out of the vault. Shares sent to another address count at their worth when they left.`;
    if (!sums) return noSum(label, tip);
    const legs = unpriced.filter((l) => l.dir === dir);
    const count = legs.length;
    const said = `${tip}${unpricedTip(count)}`;
    if (unpricedSide(dir)) return { label, tip: said, ...noneUnpriced(legs) };
    return {
      label,
      tip: said,
      value: draw(amountOf(sums[`${dir}Raw`]), holdingFlowSideProv(c, sums, dir)),
      ...(count > 0 ? { under: `short by ${unpricedWords(count)} with no share price` } : {}),
    };
  };
  /** A side as a closed holding's headline. */
  const sideHead = (hook: string, dir: "in" | "out"): FirstViewHeadline => {
    const { under, ...f } = side(dir, amount);
    return { hook, ...f, ...(under ? { below: under } : {}) };
  };
  const since: FirstViewFigure = {
    label: W.since,
    tip: firstSeen?.at ? W.sinceTip : whole || !noSumTip ? W.sinceUnread : noSumTip,
    ...(firstSeen?.at
      ? { value: <Prov info={holdingFirstSeenProv(c, firstSeen.block)}>{formatDate(firstSeen.at)}</Prov> }
      : none(NOT_READ)),
  };
  const sharesHeld: FirstViewFigure = {
    label: W.shares,
    tip: W.sharesTip(vault.symbol),
    value: (
      <Prov info={holdingSharesProv(c)}>
        <AssetAmount
          value={shares.value}
          symbol={vault.symbol}
          address={vault.address}
          exact={formatUnitsExact(shares.raw, d.shareDecimals)}
          display={open ? undefined : "0"}
        />
      </Prov>
    ),
  };
  const endorsed: FirstViewFigure[] =
    d.family === "yearn"
      ? [
          {
            label: W.endorsement,
            tip: d.vault.endorsed == null ? W.endorsementUnread : W.endorsementTip,
            ...(d.vault.endorsed == null
              ? none(NOT_READ)
              : {
                  value: (
                    <Prov info={yearnVaultEndorsedProv({ ...c, blockNumber: d.block }, d.vault.endorsed)}>
                      <span className="inline-flex items-center gap-1.5">
                        {d.vault.endorsed && <VaultVenueMark family="yearn" />}
                        {d.vault.endorsed ? "Endorsed" : "Not endorsed"}
                      </span>
                    </Prov>
                  ),
                }),
          },
        ]
      : [];
  const price: FirstViewFigure = {
    label: W.sharePrice,
    tip: withheld ?? (d.sharePrice ? W.sharePriceTip(vault.symbol, asset.symbol) : W.vaultUnread),
    ...(withheld
      ? none("decimals disagree")
      : d.sharePrice
        ? {
            value: (
              <Prov info={terms.sharePrice(d)} value={formatUnitsExact(d.sharePrice.raw, asset.decimals)}>
                {sharePriceText(d.sharePrice, asset.decimals)} {asset.symbol}
              </Prov>
            ),
          }
        : none(NOT_READ)),
  };
  const withdraw: FirstViewFigure = {
    label: W.withdraw,
    tip: withheld ?? (d.maxWithdraw ? W.withdrawTip(asset.symbol) : W.vaultUnread),
    ...(withheld
      ? none("decimals disagree")
      : d.maxWithdraw
        ? { value: lower(d.maxWithdraw, holdingWithdrawProv(c)) }
        : none(NOT_READ)),
  };

  // ── the glance ─────────────────────────────────────────────────────────────
  const glance: FirstViewGlance = {
    label: W.glance,
    tip: fraction == null ? W.glanceTipUnread : W.glanceTip(pct(fraction)),
    ...(fraction != null
      ? { tipFigures: [{ label: W.glance, value: pct(fraction), info: fractionProv }] }
      : { unavailable: NOT_READ }),
    share: fraction == null ? null : Math.min(1, fraction),
    ...(fraction != null
      ? {
          figure: {
            value: glanceSharePct(fraction),
            info: fractionProv,
          },
        }
      : {}),
    mark: null,
  };

  // ── the summary ────────────────────────────────────────────────────────────
  const r = d.timeline.reconcile;
  const inVault = (
    <Link href={terms.vaultHref} className={INLINE_LINK} prefetch={false} data-link="vault-market">
      {vault.name}
    </Link>
  );
  const lost = ok != null && ok.earnedRaw.startsWith("-");
  const result = ok && ok.earnedRaw !== "0" && (
    <>
      {" "}
      It has made a {lost ? "loss" : "profit"} of {plain(amountOf(ok.earnedRaw))}
      {firstSeen?.at ? <> since {formatDate(firstSeen.at)}</> : null}.
    </>
  );
  const checked = r?.reconciled && !never && !checkedInMore(d) && (
    <>
      {" "}
      <span data-figure="timeline-reconciled">
        Its events add up to the vault&rsquo;s balance at block{" "}
        <Prov info={terms.gate(coords, r)}>{r.toBlock.toLocaleString("en-US")}</Prov>.
      </span>
    </>
  );
  const summary = never ? (
    <>
      {W.neverHeld} The vault is {inVault}.
    </>
  ) : (
    <>
      This address {open ? "holds" : "no longer holds"} shares of {inVault}
      {open && claim && !withheld ? <>, worth {plain(claim)}</> : null}.{result}
      {noSumSaid ? <> {noSumTip}</> : null}
      {checked}
    </>
  );

  const slots: FirstViewSlots = {
    hook: "vault-holder-first-view",
    noun: HOLDING_NOUN,
    heading: {
      protocol: family.protocol,
      market: {
        text: vault.symbol,
        label: vault.name,
        tip: W.marketTip(family.kind, vault.name, vault.symbol, asset.symbol),
      },
      // A holding is its holder's address, which the heading above names.
      id: null,
      name: positionName({ market: vault.symbol, noun: HOLDING_NOUN, id: d.holder }),
      status: open ? null : { word: never ? W.never : W.closed, tone: "muted" },
      menu,
    },
    glance: open ? glance : null,
    outcome: open
      ? null
      : {
          label: W.outcome,
          ...(never ? {} : { tip: W.outcomeTip }),
          word: never ? W.never : W.closed,
          date: never || d.lastAt == null ? null : formatDate(d.lastAt),
          tone: "muted",
        },
    headlines: never ? [worth] : open ? [worth, profit] : [sideHead("taken-out", "out"), profit],
    summary,
    figures: never
      ? [price]
      : open
        ? [side("in"), side("out"), sharesHeld, price, withdraw, since, ...endorsed]
        : [side("in"), price, since, ...endorsed],
    foot: {
      readBlock: d.block,
      readAt: d.at,
      prices: { assets: priceAssets, reason: priceReason, subject: HOLDING_NOUN },
      counters: null,
    },
    map: null,
  };
  return <FirstViewWithReceipts slots={slots} />;
}
