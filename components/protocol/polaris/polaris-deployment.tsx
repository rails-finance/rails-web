"use client";

// The testnet a Polaris page is about, set by the route's layout and read by
// the client components that fetch for it.

import { createContext, useContext, type ReactNode } from "react";
import { polarisDeploymentById, type PolarisDeployment } from "@/lib/polaris/deployments";

const Current = createContext<PolarisDeployment | null>(null);

export function PolarisDeploymentProvider({ apiId, children }: { apiId: string; children: ReactNode }) {
  return <Current.Provider value={polarisDeploymentById(apiId)}>{children}</Current.Provider>;
}

export function usePolarisDeployment(): PolarisDeployment {
  const d = useContext(Current);
  if (!d) throw new Error("usePolarisDeployment: no PolarisDeploymentProvider above this component");
  return d;
}
