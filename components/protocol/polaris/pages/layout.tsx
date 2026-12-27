import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

/** The layout over one testnet's pages. Without a record it answers 404, above
 *  the listings' loading boundary, so the status is a real one. */
export const polarisLayout = (d: PolarisDeployment | null) =>
  function PolarisLayout({ children }: { children: ReactNode }) {
    if (!d) notFound();
    return <PolarisDeploymentProvider apiId={d.apiId}>{children}</PolarisDeploymentProvider>;
  };
