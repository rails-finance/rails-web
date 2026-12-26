// Bundled by scripts/test/debt-in-front.test.mjs: a Liquity V2 Trove's
// redemption queue read (hooks/useDebtInFront.ts), its request answered by
// the test when it calls `settle`.
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { useDebtInFront, type TroveQueue, type TroveQueueAnswer } from "@/hooks/useDebtInFront";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

const asked: string[] = [];
const waiting: ((r: Response) => void)[] = [];
window.fetch = ((url: string) => {
  asked.push(url);
  return new Promise<Response>((resolve) => waiting.push(resolve));
}) as typeof fetch;

let last: TroveQueue | null = null;
function Reads({ open }: { open: boolean }) {
  last = useDebtInFront(open ? "WETH" : undefined, open ? "7" : undefined);
  return null;
}

let root: ReturnType<typeof createRoot> | null = null;
const read = () => ({ asked, last });
Object.assign(window, {
  t: {
    draw: (open: boolean, fixture?: { troveQueue?: TroveQueueAnswer }) => {
      root ??= createRoot(document.body.appendChild(document.createElement("div")));
      flushSync(() =>
        root!.render(
          <PageFixtureProvider value={fixture ? { name: "sample", ...fixture } : null}>
            <Reads open={open} />
          </PageFixtureProvider>,
        ),
      );
      return read();
    },
    settle: async (status: number, body: unknown) => {
      waiting.shift()!(new Response(JSON.stringify(body), { status }));
      await new Promise((r) => setTimeout(r, 20));
      return read();
    },
  },
});
