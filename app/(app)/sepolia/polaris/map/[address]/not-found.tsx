// The 404 body for a URL that names no address.
import { POLARIS_2026_08 as DEPLOYMENT } from "@/lib/polaris/deployments";
import { RouteNotFound } from "@/components/shared/route-not-found";

export default function PolarisMapNotFound() {
  return (
    <RouteNotFound
      session="polaris"
      heading="Not a Polaris map"
      backHref={DEPLOYMENT.basePath}
      backLabel="Browse Polaris positions"
    >
      A Polaris map on Sepolia is named by an address or an ENS name.
    </RouteNotFound>
  );
}
