"use client";

// One MakerDAO collateral type (/ethereum/makerdao/ilks/<ilk>, ui-jobs 893) on
// the R2 market shell, as the Morpho market page draws one market: the head
// (the ilk's ceiling, debt, what can still be drawn and the stability fee, from
// the one-ilk read at a head block, lib/sources/chain/makerdao-ilk.ts), then the vault listing fixed to the ilk,
// sorted by debt, each card adding its share of the ilk's debt at that block.
// On the ilk stUSDS sets, the stUSDS strip sits between them (ui-jobs 902).

import type { ReactNode } from "react";
import Link from "next/link";
import { MarketPage } from "@/components/shared/product/market-page";
import { readStampProv } from "@/components/shared/read-stamp";
import { Prov } from "@/components/shared/provenance";
import { ProvSection, SectionHeading, SectionMenu, type SectionMenuLink } from "@/components/shared/section-menu";
import { PositionCard, type PositionCardHead } from "@/components/shared/position-card";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { AmountText } from "@/components/shared/amount-text";
import { makerVaultCardSlots, viewFromSummary } from "@/components/protocol/makerdao/makerdao-vault-card";
import { useMakerIlkTerms } from "@/lib/makerdao/use-chain-history";
import { fetchMakerVaultPage, countMakerVaults } from "@/lib/makerdao/list-fetch";
import { makerCountLine } from "@/lib/makerdao/listing-visibility";
import { MAKER_ITEMS_PER_PAGE, MAKER_SORT_OPTIONS, type MakerListFilters } from "@/lib/makerdao/list-filter-dimensions";
import { makerIlkDimensions, MAKER_ILK_LIST_DEFAULTS } from "@/lib/makerdao/ilk-listing";
import { ilkVaultShare, makerIlkHref, shareText } from "@/lib/makerdao/ilk-page";
import {
  ilkDrawableProv,
  ilkHeadVia,
  ilkLineProv,
  ilkVaultShareProv,
  stusdsRateProv,
  stusdsStripVia,
  stusdsTotalAssetsProv,
  stusdsWithdrawableProv,
} from "@/lib/makerdao/ilk-provenance";
import { ceilingProv, ilkDebtProv, systemFeeProv } from "@/lib/makerdao/system-provenance";
import { MAKER_ADDRESSES } from "@/lib/makerdao/asset-catalog";
import { serverReadAt, stampHeadRead, type ServerRead } from "@/lib/shared/server-head-read";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { protocolForHref } from "@/lib/shared/protocols";
import { formatExact, formatExactDecimal } from "@/lib/utils/format";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import type { MakerVaultSummary } from "@/lib/sources/api/makerdao-vaults";
import type { MakerCeilingState } from "@/lib/makerdao/ceiling-state";
import type { MakerIlkHead } from "@/lib/sources/chain/makerdao-ilk";
import { RevealTip } from "@/components/shared/reveal-tip";
import type { Loadable, MarketModel, ProductSection } from "@/lib/shared/product/model";
import { VitalsBand } from "@/components/shared/vitals-band";

const ROOT = "/ethereum/makerdao";

/** The ilk at one head block (`Art` is what the shares divide by), and the
 *  token its debt is in. */
export type MakerIlkHeadData = MakerIlkHead & { debtSymbol: string };

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

const CEILING_WORD: Record<MakerCeilingState, string> = {
  auto: "set by the autoline",
  fixed: "fixed by governance",
  stusds: "set by stUSDS",
  closed: "closed",
  dormant: "dormant",
};

function headOf(d: MakerIlkHeadData, readBy: ServerRead | undefined): MarketModel["head"] {
  const r = d;
  const via = ilkHeadVia(d.blockNumber);
  const sym = d.debtSymbol;
  // Where the line sits on the debt the room is a sliver (LSEV2-SKY-A: 3e-8);
  // the figure shows it to the cent and the receipt keeps the exact value.
  const drawable = Math.round(r.availableDai * 100) / 100;
  const links: SectionMenuLink[] = [
    {
      item: "positions",
      title: "All MakerDAO vaults",
      subtitle: "Every vault Rails holds",
      href: ROOT,
      internal: true,
    },
    {
      item: "system",
      title: "The Vat",
      subtitle: "Every collateral type on its terms",
      href: `${ROOT}/system`,
      internal: true,
    },
    {
      item: "vat",
      title: "The Vat on Etherscan",
      subtitle: "The contract that holds every collateral type's debt",
      href: explorerUrl(MAINNET_CHAIN_ID, "address", MAKER_ADDRESSES.VAT),
    },
  ];
  const contracts = [
    {
      name: "Vat",
      address: MAKER_ADDRESSES.VAT,
      reads: "ilks(ilk): Art, rate and line; Line(), debt() and wards(stUSDS)",
    },
    { name: "Jug", address: MAKER_ADDRESSES.JUG, reads: "base() and ilks(ilk).duty" },
    { name: "DssAutoLine", address: MAKER_ADDRESSES.DSS_AUTO_LINE, reads: "ilks(ilk): line, gap and ttl" },
  ];
  const amount = (v: number) => (
    <>
      <AmountText value={v} format="compact" /> {sym}
    </>
  );
  return {
    scope: "ilk-head",
    title: r.ilk,
    subtitle: (
      <p className="mt-1 text-[13px] text-rb-500" data-maker-ilk-line="">
        {r.collateralSymbol} locked against {sym} · ceiling{" "}
        <Prov info={stampHeadRead(ceilingProv(r.ilk, r.ceilingState, via), readBy)}>
          <span data-maker-ceiling-state={r.ceilingState}>{CEILING_WORD[r.ceilingState]}</span>
        </Prov>{" "}
        ·{" "}
        <Link href={`${ROOT}/system`} prefetch={false} className={INLINE_LINK}>
          Every collateral type
        </Link>
      </p>
    ),
    figures: [
      {
        slot: "sizeIn",
        label: "Ceiling",
        tip: `The most ${sym} this collateral type may owe now: the Vat's line`,
        value: (
          <span data-vital="line">
            <Prov info={stampHeadRead(ilkLineProv(r.ilk, sym, via), readBy)} value={formatExact(r.lineDai)}>
              {amount(r.lineDai)}
            </Prov>
          </span>
        ),
      },
      {
        slot: "sizeOut",
        label: "Debt",
        tip: `The ${sym} its vaults owe: Art × rate`,
        value: (
          <span data-vital="debt">
            <Prov
              info={stampHeadRead(ilkDebtProv(r.ilk, formatExact(Number(r.artRaw) / 1e18), r.rate, sym, via), readBy)}
              value={formatExact(r.debtDai)}
            >
              {amount(r.debtDai)}
            </Prov>
          </span>
        ),
      },
      {
        slot: "sizeFree",
        label: "Drawable",
        tip: "What can still be drawn now: the ceiling less the debt, within what the whole Vat can take",
        value: (
          <span data-vital="drawable">
            <Prov
              info={stampHeadRead(
                ilkDrawableProv({
                  ilk: r.ilk,
                  via,
                  lineDai: formatExact(r.lineDai),
                  debtDai: formatExact(r.debtDai),
                  globalRoomDai: formatExact(r.globalRoomDai),
                }),
                readBy,
              )}
              value={formatExact(r.availableDai)}
            >
              {amount(drawable)}
            </Prov>
          </span>
        ),
      },
      {
        slot: "rateOut",
        label: "Stability fee",
        tip: "What the debt accrues a year, compounded, as governance sets it",
        value: (
          <span data-vital="fee">
            {r.stabilityFeeApr != null ? (
              <Prov
                info={stampHeadRead(systemFeeProv(r.ilk, via), readBy)}
                value={formatExact(r.stabilityFeeApr * 100)}
              >
                {pct(r.stabilityFeeApr)}
              </Prov>
            ) : (
              <span className="text-rb-500">not read</span>
            )}
          </span>
        ),
      },
    ],
    notes:
      r.maxLineDai != null ? (
        <span>
          The autoline can lift the ceiling to{" "}
          <span className="text-foreground">
            <Prov info={stampHeadRead(ceilingProv(r.ilk, "auto", via), readBy)} value={formatExact(r.maxLineDai)} echo>
              {amount(r.maxLineDai)}
            </Prov>
          </span>
          .
        </span>
      ) : undefined,
    readAt: {
      chainId: MAINNET_CHAIN_ID,
      block: d.blockNumber,
      readBy,
      receipt: (at) =>
        readStampProv({
          chainId: MAINNET_CHAIN_ID,
          block: d.blockNumber,
          at,
          readBy,
          what: `Every figure in the ${r.ilk} head`,
          contracts,
        }),
    },
    tools: { links },
    explainer: {
      body: (
        <p className="text-sm text-rb-500">
          Every {r.ilk} vault pays the same stability fee and shares one ceiling. A vault&apos;s share is its debt over
          the collateral type&apos;s total debt.
        </p>
      ),
      label: "collateral type explanation",
    },
    learnMore: null,
    anatomy: "M3.1",
    bandHooks: { "data-anatomy": "M3.2", "data-reserve-vitals": "" },
  };
}

/** The stUSDS strip (M3.10): its total assets, what can be withdrawn now and
 *  its savings rate, read in the head's multicall. None unless the loader
 *  built one (lib/makerdao/stusds-strip.ts). */
function stusdsSection(d: MakerIlkHeadData, readBy: ServerRead | undefined): ProductSection | null {
  const st = d.stusds;
  if (!st) return null;
  const via = stusdsStripVia(d.blockNumber);
  const usds = (v: number) => (
    <>
      <AmountText value={v} format="compact" /> USDS
    </>
  );
  // Exact figures from the raw integers: a wad (18 places) or a rad (45).
  const exact = (raw: string, places: number) => {
    const s = raw.padStart(places + 1, "0");
    const frac = s.slice(-places).replace(/0+$/, "");
    return formatExactDecimal(frac ? `${s.slice(0, -places)}.${frac}` : s.slice(0, -places));
  };
  return {
    scope: "ilk-stusds",
    anatomy: "M3.10",
    title: "stUSDS",
    tools: {
      links: [
        {
          item: "stusds",
          title: "StUsds on Etherscan",
          subtitle: "The contract that sets this ceiling",
          href: explorerUrl(MAINNET_CHAIN_ID, "address", st.address),
        },
      ],
    },
    hooks: { "data-maker-stusds": "" },
    body: (
      <VitalsBand
        layout="row"
        lead={
          <p className="text-[13px] leading-relaxed text-rb-500">
            stUSDS is a token for USDS deposits. Its contract sets this ceiling from them, under a governance cap.
          </p>
        }
        vitals={[
          {
            slot: "sizeIn",
            label: "Total assets",
            title: "The USDS held for stUSDS holders, savings accrued",
            value: (
              <span data-vital="stusds-assets">
                <Prov
                  info={stampHeadRead(
                    stusdsTotalAssetsProv({ address: st.address, via, raw: st.totalAssetsRaw }),
                    readBy,
                  )}
                  value={exact(st.totalAssetsRaw, 18)}
                >
                  {usds(st.totalAssets)}
                </Prov>
              </span>
            ),
          },
          {
            slot: "sizeFree",
            label: "Redeemable now",
            title: `The most USDS holders can take out now: total assets less ${d.ilk}'s debt and the debt in auctions`,
            value: (
              <span data-vital="stusds-redeemable">
                <Prov
                  info={stampHeadRead(
                    stusdsWithdrawableProv({
                      address: st.address,
                      ilk: d.ilk,
                      via,
                      depositsUsds: exact(st.depositsRad, 45),
                      debtUsds: exact(st.debtRad, 45),
                      dueUsds: exact(st.dueRad, 45),
                      raw: {
                        timestamp: st.timestamp,
                        totalSupply: st.totalSupplyRaw,
                        chi: st.chiRaw,
                        rho: st.rho,
                        str: st.strRaw,
                        Art: st.artRaw,
                        rate: st.rateRaw,
                        duty: st.dutyRaw,
                        jugRho: st.jugRho,
                        due: st.dueRad,
                      },
                    }),
                    readBy,
                  )}
                  value={exact(st.withdrawableRaw, 18)}
                >
                  {usds(Math.round(st.withdrawable * 100) / 100)}
                </Prov>
              </span>
            ),
          },
          {
            slot: "rateIn",
            label: "Savings rate",
            title: "What deposits earn a year, compounded",
            value: (
              <span data-vital="stusds-rate">
                {st.savingsRate != null ? (
                  <Prov
                    info={stampHeadRead(stusdsRateProv({ address: st.address, via, str: st.strRaw }), readBy)}
                    value={formatExact(st.savingsRate * 100)}
                  >
                    {pct(st.savingsRate)}
                  </Prov>
                ) : (
                  <span className="text-rb-500">not read</span>
                )}
              </span>
            ),
          },
        ]}
      />
    ),
  };
}

const OVER_TIP =
  "The index's record of this vault is older than the read of its collateral type, so the card gives no share.";

/** One listing card with its share of the collateral type's debt as a fourth headline. */
function IlkVaultCard({ s, d }: { s: MakerVaultSummary; d: MakerIlkHeadData }) {
  const terms = useMakerIlkTerms(s.lse ? s.ilk : null);
  const v = viewFromSummary(s);
  const slots = makerVaultCardSlots({
    v: terms ? { ...v, priceCap: terms.priceCap, auction: terms.auction } : v,
    surface: "listing",
  });
  const share = s.status === "open" ? ilkVaultShare(s.debt.artRaw, d.artRaw) : null;
  if (share == null) return <PositionCard slots={slots} />;
  const head: PositionCardHead = {
    id: "ilk-share",
    label: "Share of collateral type debt",
    tier: "measure",
    // Over 100%: the vault's art (its last indexed event) and Art (the head) disagree.
    value:
      share > 1 ? (
        <RevealTip tip={OVER_TIP} label={`Share of collateral type debt: ${OVER_TIP}`} focusable>
          <span className="text-rb-500" data-maker-ilk-share="over">
            —
          </span>
        </RevealTip>
      ) : (
        <span data-maker-ilk-share={share.toFixed(6)}>
          <Prov
            info={ilkVaultShareProv({
              ilk: d.ilk,
              block: d.blockNumber,
              artRaw: s.debt.artRaw,
              ilkArt: d.artRaw,
              rate: d.rate,
            })}
            value={formatExact(share * 100)}
          >
            {shareText(share)}
          </Prov>
        </span>
      ),
  };
  return <PositionCard slots={{ ...slots, heads: [...slots.heads, head] }} />;
}

export interface MakerIlkListingProps {
  ilk: string;
  d: MakerIlkHeadData;
  initialItems?: MakerVaultSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

/** The vault listing fixed to one ilk. */
export function MakerIlkListing({
  ilk,
  d,
  initialItems,
  initialTotal,
  initialKey,
  initialSearch,
}: MakerIlkListingProps) {
  const fixed = (f: MakerListFilters): MakerListFilters => ({ ...f, ilks: [ilk] });
  return (
    <ChainTruthListingPage<MakerVaultSummary, MakerListFilters, undefined>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet (standard 3.2).",
        standard: "S11",
      }}
      title={`Vaults in ${ilk}`}
      titleAs="h2"
      titleHidden
      noun="vaults"
      countLine={makerCountLine}
      basePath={makerIlkHref(ilk)}
      defaults={MAKER_ILK_LIST_DEFAULTS}
      sortOptions={MAKER_SORT_OPTIONS}
      searchPlaceholder="Wallet address, ENS or vault #"
      renderCard={(s) => <IlkVaultCard s={s} d={d} />}
      hrefFor={(s) => `${ROOT}/${s.cdpId ?? s.urn}`}
      keyFor={(s) => s.urn}
      strategy={serverStrategy<MakerVaultSummary, MakerListFilters, undefined>({
        dimensions: (f) => makerIlkDimensions(f),
        itemsPerPage: MAKER_ITEMS_PER_PAGE,
        fetchPage: (f, page) => fetchMakerVaultPage(fixed(f), page, undefined),
        countDraft: (f) => countMakerVaults(fixed(f), undefined),
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}

/** The listing in its section, with its own ⋮. */
function VaultsSection({ ilk, children }: { ilk: string; children: ReactNode }) {
  return (
    <ProvSection scope="ilk-vaults" className="mb-8" data-anatomy="R6" data-maker-ilk-vaults="">
      <SectionHeading
        title="Vaults"
        menu={
          <SectionMenu
            scope="ilk-vaults"
            title="Vaults"
            links={[
              {
                item: "positions",
                title: "All MakerDAO vaults",
                subtitle: "Every vault Rails holds",
                href: ROOT,
                internal: true,
              },
            ]}
          />
        }
      >
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-rb-500">
          Every vault in {ilk}, largest debt first.
        </p>
      </SectionHeading>
      <div className="-mt-6">{children}</div>
    </ProvSection>
  );
}

const FAILED = "This collateral type could not be read. Try again shortly.";

export function MakerIlkPage({ ilk, d, listing }: { ilk: string; d: MakerIlkHeadData | null; listing: ReactNode }) {
  const readBy = d ? serverReadAt(d.head, d.blockNumber) : undefined;
  const market: Loadable<MarketModel> = d
    ? (() => {
        const strip = stusdsSection(d, readBy);
        return { state: "ok" as const, data: { head: headOf(d, readBy), ...(strip ? { sections: [strip] } : {}) } };
      })()
    : { state: "error", message: FAILED };
  return (
    <MarketPage
      header={{ protocol: protocolForHref(ROOT)!, title: ilk }}
      market={market}
      what={`the ${ilk} collateral type`}
      hooks={{ "data-maker-ilk-page": ilk }}
    >
      <VaultsSection ilk={ilk}>{listing}</VaultsSection>
    </MarketPage>
  );
}
