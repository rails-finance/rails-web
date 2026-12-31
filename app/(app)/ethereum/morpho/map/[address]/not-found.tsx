// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function MorphoMapNotFound() {
  return (
    <RouteNotFound
      session="morpho"
      heading="Not a Morpho map"
      backHref="/ethereum/morpho"
      backLabel="Browse Morpho positions"
    >
      A Morpho map is named by an address.
    </RouteNotFound>
  );
}
