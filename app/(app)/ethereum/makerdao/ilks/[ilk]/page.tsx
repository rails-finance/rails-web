// MakerDAO — one collateral type (/ethereum/makerdao/ilks/<ilk>, ui-jobs 893).
// The system page draws the ilk as one row; this is the row opened: its
// figures from the system read at one head block, then every vault in it
// through the listing fixed to the ilk, each with its share of the ilk's debt
// at that block.
//
// The ilk must be one the index holds (the ilk roster; the system read's vault
// types where the roster does not answer); anything else is the 404. A
// lower-case path redirects to the chain's capitals.

import { cache } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MakerIlkListing, MakerIlkPage, type MakerIlkHeadData } from "@/components/protocol/makerdao/makerdao-ilk-page";
import { loadMakerSystemFromChain } from "@/lib/sources/chain/makerdao-system";
import { fetchMakerIlkRoster } from "@/lib/api/fetch-makerdao-ilk-roster";
import { fetchMakerVaultPage } from "@/lib/makerdao/list-fetch";
import { makerIlkDimensions, MAKER_ILK_LIST_DEFAULTS } from "@/lib/makerdao/ilk-listing";
import { ilkArtFromDebt, makerIlkHref, parseIlkParam } from "@/lib/makerdao/ilk-page";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { toURLSearchParams, ssrDecode, ssrHop, ssrInitial, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";

export const dynamic = "force-dynamic";
// The function limit the listing SSR bound sits under (lib/shared/listing-ssr.ts).
export const maxDuration = 30;

const loadSystem = cache(() => loadMakerSystemFromChain());

/** Whether the index holds the ilk: true, false, or null where the roster did not answer. */
const inRoster = cache(async (ilk: string): Promise<boolean | null> => {
  try {
    const hop = await ssrHop();
    if (!hop) return null;
    const roster = await fetchMakerIlkRoster(hop);
    return roster.ilks.some((e) => e.ilk === ilk);
  } catch {
    return null;
  }
});

type Params = { params: Promise<{ ilk: string }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const ilk = parseIlkParam((await params).ilk);
  if (!ilk) return { title: "MakerDAO collateral type" };
  return {
    title: `${ilk} · MakerDAO`,
    description: `MakerDAO's ${ilk} collateral type: its debt, ceiling, what can still be drawn and its stability fee, and every vault in it with its share of the debt.`,
    alternates: { canonical: makerIlkHref(ilk) },
  };
}

export default async function MakerIlkRoute({ params, searchParams }: Params) {
  const raw = (await params).ilk;
  const ilk = parseIlkParam(raw);
  if (!ilk) notFound();
  if (decodeURIComponent(raw) !== ilk) redirect(makerIlkHref(ilk));

  const dims = makerIlkDimensions(MAKER_ILK_LIST_DEFAULTS);
  const sp = toURLSearchParams(await searchParams);
  const { filters, page } = ssrDecode(dims, sp, MAKER_ILK_LIST_DEFAULTS);

  const [known, system, initial] = await Promise.all([
    inRoster(ilk),
    loadSystem(),
    ssrInitial({
      dims,
      defaults: MAKER_ILK_LIST_DEFAULTS,
      filters,
      page,
      label: "MakerDAO ilk",
      fetchPage: (baseUrl, signal, headers) =>
        fetchMakerVaultPage({ ...filters, ilks: [ilk] }, page, undefined, baseUrl, signal, headers),
    }),
  ]);
  const row = system.chainStale ? undefined : system.ilks.find((r) => r.ilk === ilk);
  if (known === false || (known == null && !row?.userVaultType)) notFound();

  const d: MakerIlkHeadData | null = row
    ? {
        row,
        block: system.blockNumber,
        head: system.head,
        ilkArt: ilkArtFromDebt(row.debtRad, row.rate),
        debtSymbol: ilkDebtSymbol(ilk),
      }
    : null;

  return (
    <>
      <MakerIlkPage
        ilk={ilk}
        d={d}
        listing={d && <MakerIlkListing ilk={ilk} d={d} {...initial} initialSearch={sp.toString()} />}
      />
      <ProvInspectorLayer />
    </>
  );
}
