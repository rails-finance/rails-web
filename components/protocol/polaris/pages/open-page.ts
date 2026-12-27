// A page of one Polaris testnet, built from its record. The route files under
// app/(app)/sepolia/polaris and polaris-testnet name their record and hold no
// logic. A testnet with no record, or none on the roster, has no pages: each
// answers 404 and reads nothing.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { protocolForHref } from "@/lib/shared/protocols";

export interface PolarisPage<P> {
  generateMetadata: (props: P) => Promise<Metadata> | Metadata;
  Page: (props: P) => Promise<ReactNode> | ReactNode;
}

const CLOSED: PolarisPage<unknown> = {
  generateMetadata: () => ({ title: "Not found", robots: { index: false } }),
  Page: () => notFound(),
};

/** The record where its testnet is open: it has one, and the roster names its
 *  address, which the pages' headers are drawn from. */
export const opened = (d: PolarisDeployment | null): PolarisDeployment | null =>
  d && protocolForHref(d.basePath) ? d : null;

/** `build`'s page for the record, or the 404 without one. */
export const openPage = <P>(record: PolarisDeployment | null, build: (d: PolarisDeployment) => PolarisPage<P>) => {
  const d = opened(record);
  return d ? build(d) : (CLOSED as PolarisPage<P>);
};
