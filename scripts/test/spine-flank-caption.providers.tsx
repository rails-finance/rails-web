// The timeline row the flank-caption cases render in: imported by
// spine-flank-caption.render.mjs from a .tsx file so the context is the same
// module instance the spine reads (an .mjs import of mobile-spine loads a
// second copy under tsx).
import type { ReactNode } from "react";
import { SpineRowContext } from "@/components/shared/mobile-spine";

export const InRow = ({ children }: { children: ReactNode }) => (
  <SpineRowContext.Provider value={{ legsId: "row-legs", target: false, byOwner: true }}>
    {children}
  </SpineRowContext.Provider>
);
