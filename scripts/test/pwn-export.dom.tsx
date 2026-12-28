// The browser entry pwn-export.test.mjs bundles: a PWN loan's page over a
// fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import PwnLoanView from "@/app/(app)/ethereum/pwn/[wallet]/position-view";
import type { PwnFixture } from "@/lib/pwn/position-page-fixture";
import { probeCopy } from "./export-page-mount";

type Saved = { wallet: string; loan?: string; now: number } & PwnFixture["tail"];

probeCopy(({ wallet, loan, now, summaries, events, cutoffBlock, opening }: Saved) => ({
  path: `/ethereum/pwn/${wallet}`,
  params: { wallet },
  element: h(PwnLoanView, {
    wallet,
    loanParam: loan ?? null,
    initialSummaries: summaries,
    initialEvents: events,
    initialCutoffBlock: cutoffBlock,
    initialOpening: opening,
    readAt: now,
  }),
}));
