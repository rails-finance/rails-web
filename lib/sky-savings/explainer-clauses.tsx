// T3 for a Sky Savings event: this event's figures, in plain words. An amount
// has two decimals, and four significant digits below one
// (lib/shared/prose-amount.ts; ui-jobs 1322); Figures and the receipts hold
// every digit. Each event states what it did, the interest earned since the
// previous one, and adds the parts up to the running total where they add up
// as printed. The lesson that holds for any holder is T4
// (lib/sky-savings/learn-more.ts).

import { isValidElement, type ReactNode } from "react";
import { H, splitFirstSentence } from "@/lib/shared/explainer-prose";
import { proseAmount } from "@/lib/shared/prose-amount";
import { decimalAdd, formatExactDecimal } from "@/lib/utils/format";
import type { SkySavingsContext } from "@/lib/shared/types/event-shape";
import { formatDate } from "@/lib/date";
import { annualRate, exact, pct, pctString, rayNumber, skyTransition } from "@/lib/sky-savings/math";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const abs = (v: bigint) => (v < BigInt(0) ? -v : v);

/** The event before this one on the holder's timeline: its figures and time.
 *  `null` when this is the holder's first event; `undefined` when it is older
 *  than the rows the page holds. */
export interface SkyPreviousEvent {
  ctx: SkySavingsContext;
  timestamp: number;
  blockNumber: number;
  /** The Savings Rate changes after the previous event and up to this one:
   *  how many, the rate before the first ("0.040000") and after the last. */
  rateChanges?: { count: number; from: string; to: string };
}

/** Interest the balance earned between the previous event and this one: the
 *  worth just before this event less the worth just after the previous one.
 *  Null where the previous event is not on the page. */
export function skyInterestSince(c: SkySavingsContext, prev: SkyPreviousEvent | null | undefined): bigint | null {
  if (prev === undefined) return null;
  if (prev === null) return BigInt(0);
  return skyTransition(c).earnedBefore - BigInt(prev.ctx.earnedAfter);
}

export function skyEventBullets(
  c: SkySavingsContext,
  prev?: SkyPreviousEvent | null,
  /** Every digit in place of the page's rounded amounts: the position's copy, which has no Figures. */
  { full = false }: { full?: boolean } = {},
): ReactNode[] {
  /** An amount as the sentences state it, with a real minus. */
  const said = (v: bigint) => `${v < BigInt(0) ? "−" : ""}${full ? formatExactDecimal(exact(abs(v))) : proseAmount(v)}`;
  /** Whether a + b makes `total` as each is printed. */
  const addsUp = (a: bigint, b: bigint, total: bigint) => {
    const [x, y, z] = [a, b, total].map((v) => said(v).replace(/,/g, "").replace("−", "-"));
    return decimalAdd(x, y) === decimalAdd(z, "0");
  };
  const t = skyTransition(c);
  const price = rayNumber(c.chi).toFixed(6);
  const rate = pct(annualRate(c.ssr));
  const holder = c.holder.toLowerCase();
  const other = c.counterparty?.toLowerCase() ?? null;
  const moved = said(abs(t.sharesDelta));
  const usds = said(t.usds);
  const to = said(t.sharesAfter);
  /** The balance's move; its end alone where both ends print the same. */
  const moves = (verb: string) => (
    <>
      The balance {verb}{" "}
      {said(t.sharesBefore) !== to ? (
        <>
          from <H>{said(t.sharesBefore)}</H> to <H>{to} sUSDS</H>
        </>
      ) : (
        <>
          to <H>{to} sUSDS</H>
        </>
      )}
    </>
  );
  const since = skyInterestSince(c, prev);
  const rounding = t.earnedAfter - t.earnedBefore;
  const out: ReactNode[] = [];

  // 1. What the balance earned since the previous event.
  if (prev === null) out.push(<>This is the address&rsquo;s first event, so no interest had built up before it.</>);
  else if (prev && t.sharesBefore === BigInt(0))
    out.push(
      <>
        The address held no sUSDS between the previous event ({formatDate(prev.timestamp)}) and this one, so it earned
        no interest in between.
      </>,
    );
  else if (prev && since != null)
    out.push(
      <>
        Since the previous event ({formatDate(prev.timestamp)}), the <H>{said(t.sharesBefore)} sUSDS</H> held earned{" "}
        <H>{said(since)} USDS</H> of interest: their worth rose{" "}
        {said(BigInt(prev.ctx.valueAfter)) !== said(t.valueBefore) ? (
          <>
            from <H>{said(BigInt(prev.ctx.valueAfter))}</H>{" "}
          </>
        ) : null}
        to <H>{said(t.valueBefore)} USDS</H> as the share price rose to <H>{price} USDS</H>
        {prev.rateChanges && prev.rateChanges.count > 0 ? (
          <>
            , across {prev.rateChanges.count} Savings Rate change{prev.rateChanges.count === 1 ? "" : "s"},{" "}
            <H>{pctString(prev.rateChanges.from)}</H> &rarr; <H>{pctString(prev.rateChanges.to)}</H>
          </>
        ) : null}
        .
      </>,
    );
  else
    out.push(
      <>
        The previous event is older than the rows this page draws. Just before this event the position had earned{" "}
        <H>{said(t.earnedBefore)} USDS</H> of interest.
      </>,
    );

  // 2. What the event did, with the balance before and after.
  switch (c.eventType) {
    case "deposit":
      out.push(
        <>
          {other && other !== holder ? (
            <>
              The sender {short(other)} deposited <H>{usds} USDS</H> for this address
            </>
          ) : (
            <>
              This address deposited <H>{usds} USDS</H>
            </>
          )}{" "}
          and <H>{moved} sUSDS</H> were minted to it at <H>{price} USDS</H> per sUSDS. {moves("grew")}, worth{" "}
          <H>{said(t.valueAfter)} USDS</H>.
        </>,
      );
      if (other && other !== holder)
        out.push(<>Any address can deposit into any other, and this address did not have to act.</>);
      if (c.referral != null)
        out.push(
          <>
            The deposit carried referral code <H>{c.referral}</H>, a number the front end that sent it chose
            {c.referral === 0 ? "; 0 is a code like any other, and a deposit sent without a code shows none" : ""}. The
            code changes no figure and pays the depositor nothing on chain.
          </>,
        );
      break;
    case "withdrawal":
      out.push(
        <>
          <H>{moved} sUSDS</H> were burned and paid out <H>{usds} USDS</H> at <H>{price} USDS</H> per sUSDS.{" "}
          {moves("fell")}.
        </>,
      );
      if (other && other !== holder)
        out.push(<>The USDS went to the recipient {short(other)}, the address the withdrawal named.</>);
      if (c.actor && c.actor.toLowerCase() !== holder)
        out.push(
          <>
            Another address, {short(c.actor)}, made the withdrawal on the holder&rsquo;s behalf, with an allowance the
            holder had granted.
          </>,
        );
      break;
    case "received":
      out.push(
        <>
          The sender {other ? short(other) : "another address"} transferred <H>{moved} sUSDS</H> to this address, worth{" "}
          <H>{usds} USDS</H> at <H>{price} USDS</H> per sUSDS. {moves("grew")}.
        </>,
      );
      break;
    case "sent":
      out.push(
        <>
          This address transferred <H>{moved} sUSDS</H> to the recipient {other ? short(other) : "another address"},
          worth <H>{usds} USDS</H> at <H>{price} USDS</H> per sUSDS. {moves("fell")}.
        </>,
      );
      break;
    case "self":
      out.push(<>This address transferred sUSDS to the same address, so the balance stayed where it was.</>);
      break;
  }

  // The event's own act leads: the explanation's first sentence is the event
  // page's title (rails-ops decision 0045, "Ruled since"), so it states what
  // this event did; what the balance earned since the previous one follows.
  out.push(...out.splice(0, 1));

  // 3. Why the event itself moved no interest.
  const still =
    c.eventType === "deposit"
      ? "The deposit counts its USDS as money that came in and adds the same worth to the balance, so it moved no interest."
      : c.eventType === "withdrawal"
        ? "The withdrawal paid out what the shares were worth at this block, and that payout counts as money that left, so it moved no interest."
        : c.eventType === "received"
          ? "The shares count as money that came in at their worth on arrival, so the transfer moved no interest. The sender keeps the interest the shares earned while it held them, and from then on they earn for this address."
          : c.eventType === "sent"
            ? "The shares count as money that left at their worth at this block, so the transfer moved no interest. This address keeps the interest the shares earned while it held them, and from then on they earn for the recipient."
            : null;
  if (still || rounding !== BigInt(0))
    out.push(
      <>
        {still}
        {rounding !== BigInt(0) && (
          <>
            {still ? " " : ""}The one exception is rounding: the contract rounds in its own favour, by at most one wei
            (0.000000000000000001 USDS) a step, and here that moved interest earned by <H>{said(rounding)} USDS</H>.
          </>
        )}
      </>,
    );

  // 4. The running total, added up.
  const total = <H>{said(t.earnedAfter)} USDS</H>;
  const exactTotal = t.earnedAfter === BigInt(-1) ? " (−1 wei, the vault's rounding)" : "";
  out.push(
    since != null && prev && (full || addsUp(BigInt(prev.ctx.earnedAfter), since, t.earnedAfter)) ? (
      <>
        Interest earned since the first event: <H>{said(BigInt(prev.ctx.earnedAfter))}</H> before, plus{" "}
        <H>{said(since)}</H> since
        {rounding !== BigInt(0) ? ", with the rounding," : ""} makes {total}
        {exactTotal}. The Savings Rate was <H>{rate}</H> a year.
      </>
    ) : (
      <>
        Interest earned since the first event stood at {total}
        {exactTotal}, with the Savings Rate at <H>{rate}</H> a year.
      </>
    ),
  );
  return out;
}

/** A node's words: its strings, its elements' children, in order. */
function nodeText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return "";
}

/** The Explanation's first sentence as text: the event page's browser title
 *  (rails-ops decision 0045, "Ruled since"), which its h1 states. It reads the
 *  event alone; the act's bullet needs nothing of the previous event. */
export function skyFirstSentence(c: SkySavingsContext): string | null {
  const lead = skyEventBullets(c, undefined)[0];
  if (lead == null) return null;
  const head = splitFirstSentence(nodeText(lead)).head;
  const text = typeof head === "string" ? head.replace(/\s+/g, " ").trim() : "";
  return text || null;
}
