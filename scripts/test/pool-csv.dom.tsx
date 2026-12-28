// The browser entry pool-csv.test.mjs bundles: a Liquity pool position's page
// whose first read held the newest rows, over reads the test answers.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import V1DepositView from "@/app/(app)/ethereum/liquity-v1/stability-pool/[wallet]/deposit-view";
import V1StakeView from "@/app/(app)/ethereum/liquity-v1/staking/[wallet]/stake-view";
import { SpDepositView } from "@/components/protocol/liquity/pages/sp-deposit-view";
import { SP_DEPLOYMENTS } from "@/lib/liquity-v2/sp-deployment";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const asked: string[] = [];
/** Each read of the whole history, waiting for the test's answer. */
const waiting: ((r: Response) => void)[] = [];
window.fetch = (input) => {
  const url = String(input);
  if (!url.includes("order=asc")) return Promise.resolve(new Response("", { status: 404 }));
  asked.push(url);
  return new Promise((answer) => waiting.push(answer));
};

type Saved = { wallet: string; collateralType: string; capturedAt: number; timeline: { rows: unknown[] } };
const v2Deposit = (id: keyof typeof SP_DEPLOYMENTS) => (f: Saved, initial: never) =>
  h(SpDepositView, {
    dep: SP_DEPLOYMENTS[id],
    branch: f.collateralType,
    depositor: f.wallet,
    initial,
    nowSec: f.capturedAt,
  });
const PAGES: Record<string, (f: Saved, initial: never) => ReactNode> = {
  "liquity-v2": v2Deposit("liquity-v2"),
  ebisu: v2Deposit("ebisu"),
  "liquity-v1-stability-pool": (f, initial) => h(V1DepositView, { depositor: f.wallet, initial, nowSec: f.capturedAt }),
  "liquity-v1-staking": (f, initial) => h(V1StakeView, { staker: f.wallet, initial, nowSec: f.capturedAt }),
};

let whole: unknown;
(window as unknown as { probe: unknown }).probe = {
  asked,
  /** Every read out: with the whole history, or refused. */
  answer(ok: boolean) {
    for (const go of waiting.splice(0)) go(ok ? Response.json(whole) : new Response("", { status: 503 }));
  },
  mount(page: string, saved: Saved, held: number) {
    const { rows } = saved.timeline;
    whole = { ...saved.timeline, rows: [...rows].reverse() };
    const initial = { ...saved.timeline, rows: rows.slice(0, held) } as never;
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: `/ethereum/x/${saved.wallet}` },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(
                PathParamsContext.Provider,
                { value: { wallet: saved.wallet } },
                h(PositionCardStripProvider, null, PAGES[page](saved, initial)),
              ),
            ),
          ),
        ),
      ),
    );
  },
};
