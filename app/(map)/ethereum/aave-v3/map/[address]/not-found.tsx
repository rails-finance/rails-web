// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function AaveMapNotFound() {
  return (
    <RouteNotFound
      session="aave-v3"
      heading="Not an Aave V3 map"
      backHref="/ethereum/aave-v3"
      backLabel="Browse Aave V3 positions"
    >
      An Aave V3 map is named by an address.
    </RouteNotFound>
  );
}
