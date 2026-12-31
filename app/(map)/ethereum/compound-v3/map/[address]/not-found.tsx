// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function CompoundV3MapNotFound() {
  return (
    <RouteNotFound
      session="compound"
      heading="Not a Compound V3 map"
      backHref="/ethereum/compound-v3"
      backLabel="Browse Compound V3 positions"
    >
      A Compound V3 map is named by an address.
    </RouteNotFound>
  );
}
