// MakerDAO — one collateral type (/ethereum/makerdao/ilks/<ilk>, ui-jobs 893).
// The system page draws the ilk as one row; this is the row opened: its
// figures from one read of the ilk at a head block, then every vault in it
// through the listing fixed to the ilk, each with its share of the ilk's debt.
//
// The 404 needs a real answer: the roster without the ilk and the chain not
// knowing it either, or no roster and a chain read that does not know it. An
// ilk the chain knows with no indexed vault draws with an empty listing; a
// failed read draws the error state. A lower-case path redirects to the
// chain's capitals, its query kept.

import { cache } from "react";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { MakerIlkListing, MakerIlkPage, type MakerIlkHeadData } from "@/components/protocol/makerdao/makerdao-ilk-page";
import { loadMakerIlkFromChain } from "@/lib/sources/chain/makerdao-ilk";
import { fetchMakerIlkRoster } from "@/lib/api/fetch-makerdao-ilk-roster";
import { fetchMakerVaultPage } from "@/lib/makerdao/list-fetch";
import { makerIlkDimensions, MAKER_ILK_LIST_DEFAULTS } from "@/lib/makerdao/ilk-listing";
import { makerIlkHref, parseIlkParam } from "@/lib/makerdao/ilk-page";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { toURLSearchParams, ssrDecode, ssrHop, ssrInitial, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";

export const dynamic = "force-dynamic";
// The function limit the listing SSR bound sits under (lib/shared/listing-ssr.ts).
export const maxDuration = 30;

const loadIlk = cache((ilk: string) => loadMakerIlkFromChain(ilk));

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
    title: `${ilk} collateral type · MakerDAO`,
    description: `MakerDAO's ${ilk} collateral type: debt, ceiling, drawable amount and stability fee, and each vault's share of the debt.`,
    alternates: { canonical: makerIlkHref(ilk) },
  };
}

export default async function MakerIlkRoute({ params, searchParams }: Params) {
  const raw = (await params).ilk;
  const ilk = parseIlkParam(raw);
  if (!ilk) notFound();
  const sp = toURLSearchParams(await searchParams);
  if (decodeURIComponent(raw) !== ilk) {
    const q = sp.toString();
    permanentRedirect(`${makerIlkHref(ilk)}${q ? `?${q}` : ""}`);
  }

  const dims = makerIlkDimensions(MAKER_ILK_LIST_DEFAULTS);
  const { filters, page } = ssrDecode(dims, sp, MAKER_ILK_LIST_DEFAULTS);

  const [known, read, initial] = await Promise.all([
    inRoster(ilk),
    loadIlk(ilk),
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
  // `unknown` is the chain's answer that the Vat never inited the ilk.
  if (read.state === "unknown" && known !== true) notFound();
  if (known === false && read.state !== "ok") notFound();

  const d: MakerIlkHeadData | null = read.state === "ok" ? { ...read.ilk, debtSymbol: ilkDebtSymbol(ilk) } : null;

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
