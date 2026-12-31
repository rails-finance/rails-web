// The 404 body for a URL that cannot be an address. The status comes from the
// `(views)` route group beside this route; see components/shared/route-not-found.tsx.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function MoonwellPositionNotFound() {
  return (
    <RouteNotFound
      session="moonwell"
      heading="Not an account address"
      backHref="/ethereum/moonwell"
      backLabel="Browse Moonwell positions"
    >
      This page is about one account, named by its 20-byte address. The URL does not carry one, so there is no account
      to look up — an address Moonwell has simply never seen would still resolve, and say so.
    </RouteNotFound>
  );
}
