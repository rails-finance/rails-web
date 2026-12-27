// The 404 body for a URL that names no address.
import { POLARIS_2026_08 as DEPLOYMENT } from "@/lib/polaris/deployments";
import { RouteNotFound } from "@/components/shared/route-not-found";

export default function PolarisPethNotFound() {
  return (
    <RouteNotFound
      session="polaris"
      heading="Not a pETH account"
      backHref={DEPLOYMENT.basePath}
      backLabel="Browse Polaris positions"
    >
      A Polaris pETH account on Sepolia is named by an address or an ENS name.
    </RouteNotFound>
  );
}
