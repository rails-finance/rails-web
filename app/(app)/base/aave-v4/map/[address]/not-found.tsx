// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export default function AaveV4BaseMapNotFound() {
  return (
    <RouteNotFound
      session="aave-v4-base"
      heading="Not an Aave V4 map on Base"
      backHref="/base/aave-v4"
      backLabel="Browse Aave V4 positions on Base"
    >
      An Aave V4 map is named by an address.
    </RouteNotFound>
  );
}
