// The 404 body for a CoW trade page whose id names no trade of the wallet (ui-jobs 988).
import { RouteNotFound } from "@/components/shared/route-not-found";
import { COW_EVENT_PAGE_WORDS } from "@/lib/cow/terms";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function CowTradeNotFound() {
  return (
    <RouteNotFound session="cow" heading="No such trade" backHref="/ethereum/cow" backLabel="Look up a wallet">
      {COW_EVENT_PAGE_WORDS.missing} A trade&rsquo;s id is its block, transaction index and log index.
    </RouteNotFound>
  );
}
