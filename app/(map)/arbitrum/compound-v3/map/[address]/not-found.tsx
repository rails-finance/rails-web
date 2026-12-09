// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export default function CompoundV3ArbitrumMapNotFound() {
  return (
    <RouteNotFound
      session="compound-v3-arbitrum"
      heading="Not a Compound V3 map on Arbitrum"
      backHref="/arbitrum/compound-v3"
      backLabel="Browse Compound V3 positions on Arbitrum"
    >
      A Compound V3 map is named by an address.
    </RouteNotFound>
  );
}
