import type { ReactNode } from "react";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export default function PolarisLayout({ children }: { children: ReactNode }) {
  return <PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>{children}</PolarisDeploymentProvider>;
}
