// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export default function CompoundV3BaseMapNotFound() {
  return (
    <RouteNotFound
      session="compound-base"
      heading="Not a Compound V3 map on Base"
      backHref="/base/compound-v3"
      backLabel="Browse Compound V3 positions on Base"
    >
      A Compound V3 map is named by an address.
    </RouteNotFound>
  );
}
