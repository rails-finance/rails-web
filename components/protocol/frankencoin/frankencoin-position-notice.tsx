"use client";

// What a Frankencoin position's page states above its strip while the
// position holds something: a running challenge with its two dates and an
// expiry with the forced sale's (in the caution tone), then a contract that
// was not read, a pause and minting that is over. The dates are the
// challenge's phases (lib/frankencoin/challenges.ts) and the expiry plus the
// position's challenge period. PositionNotice draws them. The words are content/frankencoin/event-prose.yaml's `position_words`.

import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import type { FrankencoinPositionView } from "@/components/protocol/frankencoin/frankencoin-position-card";
import { PositionNotice, type NoticeSentence as Sentence } from "@/components/shared/position-page/position-notice";
import { Prov } from "@/components/shared/provenance";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import { formatDate } from "@/lib/date";
import type { FrankencoinChallenge } from "@/lib/frankencoin/challenges";
import { frankencoinPhases, frankencoinRunning } from "@/lib/frankencoin/challenges";
import { positionWords } from "@/lib/frankencoin/event-templates";
import { dateTimeText } from "@/lib/frankencoin/figures";
import { liveChallengedProv } from "@/lib/frankencoin/live-provenance";
import { positionNodes } from "@/lib/frankencoin/position-nodes";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { formatUnitsExact } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT = "a notice's sentences: they draw inside PositionNotice, which holds their receipts scope";

/** A price raise pauses minting and withdrawals for three days. */
const RAISE_PAUSE_S = 3 * 86_400;

const two = (a: ReactNode, b: ReactNode) => (
  <>
    {a} {b}
  </>
);

/** The running challenges: how much, then each one's two dates. */
function challenged(
  chain: FrankencoinChainResponse,
  challenges: readonly FrankencoinChallenge[],
  now: number,
): Sentence[] {
  const amount = chain.challengedAmount ?? 0;
  if (!(amount > 0)) return [];
  const sym = chain.collateralSymbol ?? "";
  const out: Sentence[] = [
    {
      id: "challenged",
      node: positionNodes("challenged_now", {
        challenged: (
          <Prov
            info={liveChallengedProv(chain.position, serverReadOf(chain))}
            value={
              chain.challengedAmountRaw != null
                ? formatUnitsExact(chain.challengedAmountRaw, chain.collateralDecimals ?? 0)
                : undefined
            }
            symbol={sym}
          >
            <AmountText value={amount} />
          </Prov>
        ),
        coll_symbol: sym,
      }),
    },
  ];
  const period = chain.challengePeriod;
  const running = frankencoinRunning(challenges).filter((c) => c.started != null);
  if (period == null) return out;
  running.forEach((c, i) => {
    const ends = frankencoinPhases(chain.hub, c.started!, period, chain.expiration);
    if (!ends) return;
    const { first: phaseEnd, zero } = ends;
    const which =
      running.length > 1 && c.number != null
        ? positionWords("challenge_number", { number: c.number })
        : positionWords("the_challenge");
    const phase_end = dateTimeText(phaseEnd);
    const zeroText = dateTimeText(zero);
    out.push({
      id: `challenge-${c.number ?? i}`,
      node:
        now < phaseEnd
          ? two(
              positionNodes("challenge_one", { which, phase_end }),
              positionNodes("challenge_then", { zero: zeroText }),
            )
          : now < zero
            ? phaseEnd > c.started!
              ? two(
                  positionNodes("challenge_two", { which, phase_end }),
                  positionNodes("challenge_sells", { zero: zeroText }),
                )
              : positionNodes("challenge_sells", { zero: zeroText })
            : positionNodes("challenge_zero", { which, zero: zeroText }),
    });
  });
  return out;
}

/** Past expiry with collateral left: Hub V2 lets anyone buy it. */
function expired(chain: FrankencoinChainResponse, now: number): Sentence[] {
  if (!chain.expired || chain.expiration == null) return [];
  const expiry = formatDate(chain.expiration);
  if (chain.hub === "v1") return [{ id: "expired", node: positionNodes("expired_v1", { expiry }) }];
  // With no collateral left there is nothing to buy.
  if (!((chain.collateral ?? 0) > 0)) return [];
  const out: Sentence[] = [{ id: "expired", node: positionNodes("expired", { expiry }) }];
  const period = chain.challengePeriod;
  if (period == null) return out;
  const one = chain.expiration + period;
  const zero = one + period;
  const oneText = dateTimeText(one);
  const zeroText = dateTimeText(zero);
  out.push({
    id: "expired-price",
    node:
      now < one
        ? positionNodes("expired_first", { one: oneText, zero: zeroText })
        : now < zero
          ? positionNodes("expired_second", { one: oneText, zero: zeroText })
          : positionNodes("expired_zero", { zero: zeroText }),
  });
  return out;
}

/** What stops a mint now, on a position not past its expiry. */
function paused(
  chain: FrankencoinChainResponse,
  view: FrankencoinPositionView,
  priceRaises: readonly number[],
  now: number,
): Sentence[] {
  if (chain.expired) return [];
  // The overview's note states a denial.
  if (chain.mintingDisabledForGood)
    return view.status === "denied" ? [] : [{ id: "disabled", node: positionNodes("disabled") }];
  if (chain.start != null && chain.start > now)
    return [{ id: "veto", node: positionNodes("veto_open", { until: dateTimeText(chain.start) }) }];
  const until = chain.cooldownUntil;
  if (!chain.cooldownActive || until == null) return [];
  // The pause runs from the raise's block; an averted challenge sets a
  // shorter one, which stops minting alone.
  const raised = priceRaises.some((at) => Math.abs(at + RAISE_PAUSE_S - until) < 60);
  return [{ id: "paused", node: positionNodes(raised ? "paused" : "paused_mint", { until: dateTimeText(until) }) }];
}

export function FrankencoinPositionNotice({
  view,
  chain,
  settled,
  challenges,
  priceRaises,
}: {
  view: FrankencoinPositionView;
  /** The live read; null while it is out and where it failed. */
  chain: FrankencoinChainResponse | null;
  /** The live read has answered or failed. */
  settled: boolean;
  challenges: readonly FrankencoinChallenge[];
  /** When the declared price was raised, unix seconds. */
  priceRaises: readonly number[];
}) {
  const now = Date.now() / 1000;
  if (!settled || view.status === "closed") return null;
  const caution = chain && !chain.isClosed ? [...challenged(chain, challenges, now), ...expired(chain, now)] : [];
  const lines: Sentence[] = !chain
    ? [{ id: "unread", node: positionNodes("unread") }]
    : chain.isClosed
      ? []
      : paused(chain, view, priceRaises, now);
  return <PositionNotice caution={caution} lines={lines} />;
}
