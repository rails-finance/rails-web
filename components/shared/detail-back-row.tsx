"use client";

// The one detail-page top row. Every detail route used to hand-inline this
// skeleton (back affordance + recency stamp on the left, export menu on the
// right), and the copies drifted: five different back labels and two visual
// treatments across 19 routes. This file is now the single source — routes
// compose `DetailTopRow` (or `DetailBackButton` alone in loading / notice
// branches) instead of re-rolling the row.

import { LifecycleLine } from "@/components/shared/lifecycle-line";
import { useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
import { ArrowLeft } from "lucide-react";
import { NAV_BUTTON, PROFILE_CLEARANCE } from "@/lib/shared/ui-grammar";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { listingHrefForWallet, protocolForSession } from "@/lib/shared/protocols";
import { walletProtocol } from "@/lib/wallet/wallet-filters";
import { RecencyStamp } from "@/components/shared/recency-stamp";
import { LatestPrices, type LatestPriceAsset, type PricesAt } from "@/components/shared/latest-prices";
import { usePublishTodayPrices } from "@/components/shared/price-basis";
import { usePublishPositionCardStrip } from "@/components/shared/position-card-strip";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { HeadingRow, PositionWalletHeading, type PositionOwner } from "@/components/shared/wallet-heading";
import { usePublishHeadingWallet } from "@/components/shared/event-page-aside";
import { featureOn, type Feature } from "@/lib/shared/feature-off";

/** The one back affordance on every detail page. NAV_BUTTON pill + ArrowLeft(14)
 *  + "Back". Smart-back: returns to the listing the viewer actually came from
 *  (filter intact) when there is browser history; on a fresh tab / direct link
 *  it pushes the wallet-filtered listing — or the bare listing when the route
 *  is id-keyed and carries no wallet — so it never dead-ends or leaves the
 *  site. (A bulletproof internal-vs-external check would need a nav-tracking
 *  provider; this hybrid covers the common cases in two lines.)
 *
 *  A SURFACE THAT IS NOT AN EXPLORER PASSES ITS OWN FALLBACK INSTEAD. The
 *  Vaults section has no roster entry to derive a listing from (rails-ops
 *  decision 0017), so it hands `fallbackHref` — its chain's section listing —
 *  and no session at all. `fallbackHref` wins wherever it is set, so a route
 *  that carries both is stating deliberately where a fresh tab should land.
 *  The LABEL never changes: smart-back still returns the viewer to wherever
 *  they came from, and only the fresh-tab case is what this names. */
export function DetailBackButton({
  session,
  wallet,
  fallbackHref: given,
  compact = false,
}: {
  session?: SessionProtocol;
  wallet?: string | null;
  fallbackHref?: string;
  /** Drop the word "Back" below sm, leaving the arrow. For the detail pages'
   *  latest row, which carries four controls across 390px and would otherwise
   *  wrap; the accessible name is unchanged. */
  compact?: boolean;
}) {
  const router = useRouter();
  const entryHref = (session ? protocolForSession(session)?.href : undefined) ?? "/";
  const derived = session && wallet ? (listingHrefForWallet(session, wallet) ?? entryHref) : entryHref;
  const fallbackHref = given ?? derived;
  const onBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      startNavigationProgress(fallbackHref);
      router.push(fallbackHref);
    }
  };
  return (
    <button type="button" onClick={onBack} aria-label="Back" className={NAV_BUTTON} data-anatomy="H7.1">
      <ArrowLeft size={14} aria-hidden="true" />
      <span className={compact ? "hidden sm:inline" : undefined}>Back</span>
    </button>
  );
}

/** A closed position's prices at its closing row's block. */
export interface ClosingPrices extends PricesAt {
  assets: LatestPriceAsset[];
}

/** The closing row, the newest of `events` that `isClosing` accepts (every row
 *  by default; a family passes a test where rows can follow the close, such
 *  as an NFT transfer), and the prices `price` reads off it. Undefined when
 *  the row carries no price, which leaves the dropdown out. */
export function closingPricesAt<E extends { blockNumber: number; timestamp: number }>(
  events: readonly E[],
  price: (row: E) => LatestPriceAsset[] | undefined,
  isClosing: (row: E) => boolean = () => true,
): ClosingPrices | undefined {
  let row: E | undefined;
  for (const e of events) if (isClosing(e) && (!row || e.blockNumber >= row.blockNumber)) row = e;
  if (!row) return undefined;
  const assets = price(row);
  return assets && assets.length > 0 ? { block: row.blockNumber, timestamp: row.timestamp, assets } : undefined;
}

/** The top of a position page: Back, then the wallet heading (rails-ops
 *  decisions/0052; ui-jobs 429), which carries the page's h1 and the Tools
 *  menu (`children`). Back's row is the page's first, level with the profile
 *  control (H20) at the column's top right from md (ui-jobs 480, Miles 4 Nov
 *  2026): `min-h-[38px]` gives the row H20's height, so the two centre on one
 *  line. The heading's 40px facehash then stands over the cards' 40px
 *  sidebar bar (C20, P2.1, P3.1). A position page draws no protocol title and no chain
 *  chooser; below md the header bar keeps the chain trigger.
 *
 *  The price strip and the chain's recency stand at the left of the detail
 *  card's heading row where the page draws one (ui-jobs 430,
 *  `position-card-strip.tsx`), and at the heading's right end where it draws
 *  none (an event page, a loading branch).
 *
 *  The strip is what replaced the fixed bottom price dock on these views
 *  (rails-ops TO-DO-ui-jobs 48).
 *
 *  `showStamp={false}` is for routes with no chain overlay (PWN) — rendering a
 *  stamp there would assert a freshness the page doesn't have. A closed
 *  position hides it too: the chain head's age says nothing about it.
 *
 *  `assets` is what the dock used to be handed, and every position view passes
 *  what it holds (ui-jobs 56) — priced, or named with no figure where the
 *  protocol states none. `priceReason` is that protocol's own recorded
 *  sentence, which the dropdown shows in place of the generic "not yet";
 *  `ORACLE_USD_REASON` in lib/shared/oracle-usd-reasons.ts holds them, and the
 *  coverage matrix's `oracleUsd: { why }` cell reads the same string. A view
 *  that has simply not been wired passes neither and keeps the generic line.
 *
 *  `owner` draws the wallet heading under Back: the wallet the page belongs
 *  to, with Tools at its right. The card then leaves the wallet out of its
 *  header. Without `owner`, the strip and Tools share Back's row.
 *
 *  An event page (a route with `eventId`) is about one event: its heading
 *  draws no prices, no recency stamp and no Tools (ui-jobs 236's design
 *  round, 6 Nov 2026); the event's ⋮ beside its h1 carries the actions.
 *
 *  The heading's trail (H13.4; Miles, 25 Nov 2026) replaces Back on a
 *  position page with an owner whose protocol the wallet view reads
 *  (`walletProtocol`), where Back would land on the wallet's positions in
 *  the protocol: no `fallbackHref` (the listing searched by the wallet), or
 *  one naming the wallet (the family's wallet page). The trail's protocol
 *  crumb opens the wallet view narrowed to the protocol, and the heading
 *  takes Back's row. Back returns where the summary has no row for the page
 *  (`onCrumb`). It stays on an event page, whose parent is the position, and
 *  where `fallbackHref` is a listing the trail does not hold. A wallet page
 *  (`walletPage`) is the protocol crumb and draws Back only where the trail
 *  finds none. */
/** A position page's open or closed state. The position is closed: today's
 *  prices say nothing about it, so the dropdown shows `closing` in their
 *  place, or is left out when the family has no price at the closing block.
 *  A page that passes `closed` passes `closing` with it: the prices at the
 *  closing row's block (`closingPricesAt`, S68), `undefined` while the
 *  position is open or the row is unread, `{ off }` where the family reads
 *  none yet, or `{ none }` where the surface has none by design (row 3.80). */
type DetailTopRowLifecycle =
  | { closed?: undefined; closing?: undefined }
  | { closed: boolean; closing: Feature<ClosingPrices | undefined> };

export function DetailTopRow({
  session,
  wallet,
  showStamp = true,
  showPrices = true,
  assets = [],
  priceReason,
  pricesSubject,
  closed = false,
  closing: closingFeature,
  owner,
  tools = true,
  fallbackHref,
  card = false,
  walletPage = false,
  children,
}: {
  /** The page's explorer; absent on a page no explorer owns (sBOLD's holder
   *  page, ui-jobs 765): Back's fresh-tab fallback is then `fallbackHref`. */
  session?: SessionProtocol;
  wallet?: string | null;
  showStamp?: boolean;
  /** False on a page that draws the recency alone (a map page, ui-jobs 961). */
  showPrices?: boolean;
  assets?: LatestPriceAsset[];
  priceReason?: string;
  /** What the Prices control prices, from the family's terms; "position"
   *  where none is given. */
  pricesSubject?: string;
  /** The wallet heading (PositionWalletHeading); omitted, Tools stays on
   *  Back's row. */
  owner?: PositionOwner;
  /** False on a page whose position card carries the menu (ui-jobs 270): the
   *  heading then draws no Tools. Only read with `owner`. */
  tools?: boolean;
  /** Where Back lands on a fresh tab; see DetailBackButton. */
  fallbackHref?: string;
  /** The page draws a detail card under the heading, or will once its read
   *  lands: the heading leaves the strip to the card from the first frame,
   *  so the server's paint does not stand it in the heading for the card to
   *  take after hydration (below sm a line of the heading's height). */
  card?: boolean;
  /** The page lists the wallet's positions in one protocol: the trail's
   *  protocol crumb is the page. */
  walletPage?: boolean;
  children?: ReactNode;
} & DetailTopRowLifecycle) {
  const closing = featureOn(closingFeature);
  const eventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const entry = session ? protocolForSession(session) : undefined;
  const lifecycleId = entry?.lifecycle ? entry.id : null;
  // The event page's facts table leaves out a row repeating this address.
  usePublishHeadingWallet(eventPage ? (owner?.wallet ?? null) : null);
  const closingPriced = closing != null && closing.assets.some((a) => typeof a.price === "number" && a.price > 0);
  // Its own scope (the towers' and panels' convention) for the strip while it
  // stands in the row: the row is a sibling of the position card (rails-ops
  // provenance-receipts-grammar.md §7, the unscoped-sibling gap). In the
  // card's heading row the strip is in the card's scope.
  const registry = useReceiptRegistry();
  // The event cards' "today" side reads the prices this chip states.
  usePublishTodayPrices(assets);
  const prices = (bare: boolean) =>
    eventPage || !showPrices ? null : !closed ? (
      <LatestPrices assets={assets} reason={priceReason} bare={bare} subject={pricesSubject} />
    ) : (
      closingPriced && (
        <LatestPrices
          assets={closing.assets}
          reason={priceReason}
          bare={bare}
          subject={pricesSubject}
          at={{ block: closing.block, timestamp: closing.timestamp }}
        />
      )
    );
  const priced = prices(true);
  const stamped = showStamp && !closed && !eventPage;
  // With the trail drawn (a position page that knows its wallet; ui-jobs
  // 856), the card takes the price alone, into its footer row before the
  // counts, and the recency stays in the row under the heading (H7).
  const trailing = owner != null && !eventPage && !walletPage && !!owner.wallet;
  const claimed = usePublishPositionCardStrip(
    // In the card the stamp stands before the price, next to the ⋮.
    owner && (priced || stamped) ? (
      trailing ? (
        priced || null
      ) : (
        <>
          {stamped && <RecencyStamp />}
          {priced}
        </>
      )
    ) : null,
  );
  const inCard = claimed || card;
  const page = eventPage ? "event" : walletPage ? "wallet" : "position";
  // The trail's protocol crumb goes where Back's fallback would: Back
  // goes. Where that rests on the summary read, Back stays out until the
  // read settles and lands in the row held under the heading (HeadingRow).
  // Keyed by the owner: a new wallet's trail starts pending (ui-jobs 856).
  const ownerWallet = owner?.wallet?.toLowerCase();
  const [told, setTold] = useState<{ wallet: string | undefined; crumb: "found" | "none" } | null>(null);
  const crumb = told && told.wallet === ownerWallet ? told.crumb : "pending";
  const trailed =
    owner != null &&
    page === "position" &&
    entry != null &&
    walletProtocol(entry.slug) != null &&
    !entry.unlaunched &&
    (fallbackHref == null || (ownerWallet != null && fallbackHref.toLowerCase().includes(ownerWallet)));
  const unowned = owner != null && !owner.wallet && !owner.pending;
  // A wallet page whose trail draws its protocol crumb has no Back; where
  // the summary holds no row for it (Pendle, Uniswap and the other families
  // without one) Back stays, as on a position page (ui-jobs 856).
  const back = page === "wallet" ? unowned || crumb === "none" : !trailed || unowned || crumb === "none";
  const heading = owner && (
    // In the row's scope: a holder can carry a receipt (Polaris).
    <ProvReceiptsScope registry={registry}>
      <PositionWalletHeading
        owner={owner}
        session={session}
        page={page}
        onCrumb={(found) => setTold({ wallet: ownerWallet, crumb: found ? "found" : "none" })}
        // The heading is the column's first row, clear of the profile
        // control (H20) at the top right from md.
        className={PROFILE_CLEARANCE}
        tools={tools && !eventPage ? children : false}
      />
      {/* A closing or closed explorer's state under the heading (H24.1; ui-jobs 621). */}
      {lifecycleId && <LifecycleLine id={lifecycleId} className="mt-2" />}
      {/* The row under the heading (H7), held on every page: Back where the
          page keeps it, and with no card to hold them the price and the
          chain's recency, price first (ui-jobs 272). */}
      <HeadingRow
        start={
          back && (
            <span className="flex" data-back-row="">
              <DetailBackButton session={session} wallet={wallet} fallbackHref={fallbackHref} compact />
            </span>
          )
        }
        // On a phone the trail's recency stands at the row's left.
        endFirstOnPhone={trailing}
        end={
          trailing ? (
            (stamped || (!inCard && priced)) && (
              <>
                {!inCard && priced && (
                  <span className="flex items-center gap-1 sm:gap-2" data-position-strip="">
                    {priced}
                  </span>
                )}
                {stamped && <RecencyStamp />}
              </>
            )
          ) : !inCard && (priced || stamped) ? (
            <span className="flex items-center gap-1 sm:gap-2" data-position-strip="">
              {priced}
              {stamped && <RecencyStamp />}
            </span>
          ) : undefined
        }
      />
    </ProvReceiptsScope>
  );
  if (heading) return <div className="mb-4">{heading}</div>;
  // A page without the heading: Back's row, with the strip and Tools.
  return (
    <div>
      <div
        className={`flex min-h-[38px] flex-wrap items-center justify-between gap-x-1 gap-y-2 sm:gap-x-2 ${PROFILE_CLEARANCE}`}
        data-anatomy="H7"
        data-back-row
      >
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <DetailBackButton session={session} wallet={wallet} fallbackHref={fallbackHref} compact />
          {/* A page without a heading keeps the strip beside Back. */}
          {stamped && <RecencyStamp compact />}
          <ProvReceiptsScope registry={registry}>{prices(false)}</ProvReceiptsScope>
        </div>
        {/* The page's Tools menu, once the caller has export shapes to give. */}
        {!eventPage && children}
      </div>
    </div>
  );
}
