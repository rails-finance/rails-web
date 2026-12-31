// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function AaveV4MapNotFound() {
  return (
    <RouteNotFound
      session="aave-v4"
      heading="Not an Aave V4 map"
      backHref="/ethereum/aave-v4"
      backLabel="Browse Aave V4 positions"
    >
      An Aave V4 map is named by an address.
    </RouteNotFound>
  );
}
