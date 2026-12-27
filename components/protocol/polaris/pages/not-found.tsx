// The 404 bodies of the Polaris pages, each linking back to its testnet's
// listing.
import type { ReactNode } from "react";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { opened } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { polarisPaths } from "@/lib/polaris/routes";

/** The body as a component; empty without a record, whose layout answers. */
const bodyFor = (record: PolarisDeployment | null, body: (d: PolarisDeployment) => ReactNode) =>
  function PolarisNotFound() {
    const d = opened(record);
    return d ? body(d) : null;
  };

// The 404 body for a URL that names no address.
export const pethNotFound = (record: PolarisDeployment | null) =>
  bodyFor(record, (d) => (
    <RouteNotFound
      session={d.session}
      heading="Not a pETH account"
      backHref={d.basePath}
      backLabel="Browse Polaris positions"
    >
      A Polaris pETH account on Sepolia is named by an address or an ENS name.
    </RouteNotFound>
  ));

// The 404 body for a URL that names no address.
export const mapNotFound = (record: PolarisDeployment | null) =>
  bodyFor(record, (d) => (
    <RouteNotFound
      session={d.session}
      heading="Not a Polaris map"
      backHref={d.basePath}
      backLabel="Browse Polaris positions"
    >
      A Polaris map on Sepolia is named by an address or an ENS name.
    </RouteNotFound>
  ));

// The 404 body for a URL that names no Earn Pool deposit.
export const depositNotFound = (record: PolarisDeployment | null) =>
  bodyFor(record, (d) => (
    <RouteNotFound
      session={d.session}
      heading="Not a deposit"
      backHref={polarisPaths(d).deposits}
      backLabel="Browse Earn Pool deposits"
    >
      A Polaris deposit is named by its market (usdp or goldp) and its number. Either the URL does not carry that pair,
      or no deposit with that number has been made in that market&rsquo;s pool.
    </RouteNotFound>
  ));

// The 404 body for a URL that names no Floor Loan.
export const loanNotFound = (record: PolarisDeployment | null) =>
  bodyFor(record, (d) => (
    <RouteNotFound
      session={d.session}
      heading="Not a loan"
      backHref={polarisPaths(d).loans}
      backLabel="Browse Floor Loans"
    >
      A Polaris Floor Loan is named by its number. Either the URL does not carry one, or no loan with that number has
      been opened.
    </RouteNotFound>
  ));

// The 404 body for a URL that cannot name a CDP. The status comes from the
// `(views)` route group beside this route; see
// components/shared/route-not-found.tsx.
//
// It now covers TWO cases, and Next hands a not-found boundary no params, so
// the one sentence has to hold both: a URL whose segments are not a market
// and a number, and a well-formed pair naming a number that was never minted
// on that market (page.tsx calls notFound() on the second).
export const cdpNotFound = (record: PolarisDeployment | null) =>
  bodyFor(record, (d) => (
    <RouteNotFound
      session={d.session}
      heading="Not a position"
      backHref={d.basePath}
      backLabel="Browse Polaris positions"
    >
      A Polaris position is named by its market (usdp or goldp) and its number. Either the URL does not carry that pair,
      or no position with that number has been minted on that market.
    </RouteNotFound>
  ));
