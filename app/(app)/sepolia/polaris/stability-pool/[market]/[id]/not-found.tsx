// The 404 body for a URL that names no Earn Pool deposit.
import { POLARIS_2026_08 as DEPLOYMENT } from "@/lib/polaris/deployments";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { polarisPaths } from "@/lib/polaris/routes";

export default function PolarisDepositNotFound() {
  return (
    <RouteNotFound
      session="polaris"
      heading="Not a deposit"
      backHref={polarisPaths(DEPLOYMENT).deposits}
      backLabel="Browse Earn Pool deposits"
    >
      A Polaris deposit is named by its market (usdp or goldp) and its number. Either the URL does not carry that pair,
      or no deposit with that number has been made in that market&rsquo;s pool.
    </RouteNotFound>
  );
}
