// Renders a Polaris card or page part in the August testnet's context, as its
// route's layout does (app/(app)/sepolia/polaris/layout.tsx).
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export { POLARIS_2026_08 };
export const renderOnPolaris = (el: ReactNode) =>
  renderToStaticMarkup(<PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>{el}</PolarisDeploymentProvider>);
