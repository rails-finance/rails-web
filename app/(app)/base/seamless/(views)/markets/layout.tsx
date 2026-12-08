// The market overview is a client page, which cannot state metadata; this layout carries the
// `noindex` an unlaunched explorer's routes take (decision 0076), as its siblings' pages do.

import type { ReactNode } from "react";
import { unlaunchedRobotsForPath } from "@/lib/shared/page-metadata";

export const metadata = unlaunchedRobotsForPath("/base/seamless/markets");

export default function SeamlessMarketsLayout({ children }: { children: ReactNode }) {
  return children;
}
