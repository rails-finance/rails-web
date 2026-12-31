// The body for a market or loan token the baked Morpho Blue roster lacks where
// the index's newer markets were not read (lib/sources/chain/morpho-roster.ts):
// it may be newer than the census, so the page does not say it does not exist.

import { RouteNotFound } from "@/components/shared/route-not-found";

export function MorphoRosterUnread({ what, censusBlock }: { what: "market" | "loan token"; censusBlock: number }) {
  return (
    <RouteNotFound
      unread
      session="morpho"
      heading={`This ${what} could not be looked up just now`}
      backHref="/ethereum/morpho/markets"
      backLabel="Browse the markets"
    >
      The list of newer markets is not available, and this {what} is not among the markets made by block{" "}
      {censusBlock.toLocaleString("en-US")}. It may be a newer one; reloading the page asks again.
    </RouteNotFound>
  );
}
