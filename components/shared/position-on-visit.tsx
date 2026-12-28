// A position page read on visit (rails-ops decisions/0061): what stands while
// its read is out, and where it did not answer.

import { Suspense, type ReactNode } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { ReadAgain } from "@/components/shared/read-again";
import { UnansweredLine } from "@/components/shared/unanswered-line";
import type { SessionProtocol } from "@/lib/shared/sessions";

/** How long the page waits before it draws the placeholder. A read back by
 *  then draws no placeholder, and an unknown position answers 404; once the
 *  placeholder is sent the status is 200. */
const QUICK_MS = 800;

interface Named {
  session: SessionProtocol;
  /** Where Back lands on a fresh tab. */
  home: string;
  /** The position by what its address says: "Position #50,101". */
  title: string;
  /** The wallet, where the address names it. */
  wallet?: string;
}

function Head({ session, home, title, wallet }: Named) {
  return (
    <>
      <DetailTopRow
        session={session}
        fallbackHref={home}
        showStamp={false}
        tools={false}
        owner={{ wallet, filterProtocol: null, titleReserve: false }}
      />
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
    </>
  );
}

/** `children` draws the page once `read` is in; the placeholder until then. */
export async function PositionRead({
  read,
  children,
  ...named
}: Named & { read: Promise<unknown>; children: ReactNode }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((done) => (timer = setTimeout(() => done(true), QUICK_MS)));
  const quick = () => false;
  // A read that throws is the page's to report.
  const waits = await Promise.race([read.then(quick, quick), late]);
  clearTimeout(timer);
  if (!waits) return children;
  return (
    <Suspense
      fallback={
        <div className="py-8 space-y-6">
          <Head {...named} />
          <PositionLoading />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

/** The page of a read that failed: its heading, the reason, and "Try again"
 *  but at the day's ceiling, which a new read meets too. */
export function PositionUnread({
  ceiling,
  why,
  code = "",
  ...named
}: Named & { ceiling: boolean; why: string; /** The route's refusal. */ code?: string }) {
  return (
    <div className="py-8">
      <Head {...named} />
      <UnansweredLine ceiling={ceiling} className="mt-6 text-sm text-rb-500" data-position-unanswered={code}>
        <ReadAgain>{why}</ReadAgain>
      </UnansweredLine>
    </div>
  );
}
