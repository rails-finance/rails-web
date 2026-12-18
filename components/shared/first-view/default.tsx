"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PositionView } from "@/lib/shared/position-view";

const FirstViewDefaultContext = createContext(false);

/** The page's `positionView`, handed to the cards under it. */
export function PositionViewScope({ view, children }: { view: PositionView; children: ReactNode }) {
  return <FirstViewDefaultContext.Provider value={view.firstByDefault}>{children}</FirstViewDefaultContext.Provider>;
}

/** Whether the page's family has the first view as its default page. */
export function useFirstViewDefault(): boolean {
  return useContext(FirstViewDefaultContext);
}
