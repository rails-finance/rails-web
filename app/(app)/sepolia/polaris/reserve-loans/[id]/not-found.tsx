// The 404 body for a URL that names no Floor Loan.
import { POLARIS_2026_08 as DEPLOYMENT } from "@/lib/polaris/deployments";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { polarisPaths } from "@/lib/polaris/routes";

export default function PolarisLoanNotFound() {
  return (
    <RouteNotFound
      session="polaris"
      heading="Not a loan"
      backHref={polarisPaths(DEPLOYMENT).loans}
      backLabel="Browse Floor Loans"
    >
      A Polaris Floor Loan is named by its number. Either the URL does not carry one, or no loan with that number has
      been opened.
    </RouteNotFound>
  );
}
