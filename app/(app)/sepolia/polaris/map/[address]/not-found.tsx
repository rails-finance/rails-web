// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";
import { POLARIS_BASE_PATH } from "@/lib/polaris/routes";

export default function PolarisMapNotFound() {
  return (
    <RouteNotFound
      session="polaris"
      heading="Not a Polaris map"
      backHref={POLARIS_BASE_PATH}
      backLabel="Browse Polaris positions"
    >
      A Polaris map on Sepolia is named by an address or an ENS name.
    </RouteNotFound>
  );
}
