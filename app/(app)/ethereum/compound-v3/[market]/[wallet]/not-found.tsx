// The 404 body for a URL that cannot be an address. The status comes from the
// `(views)` route group beside this route; see components/shared/route-not-found.tsx.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function CompoundPositionNotFound() {
  return (
    <RouteNotFound
      session="compound"
      heading="Not an account address"
      backHref="/ethereum/compound-v3"
      backLabel="Browse Compound V3 accounts"
    >
      This page is about one account on one Comet, named by its 20-byte address. The URL does not carry one, so there is
      no account to look up. An address the market has simply never seen would still resolve, and say so.
    </RouteNotFound>
  );
}
