"use client";

// The Explanation of a Balancer V3 pool share: what the BPT is a claim on, what
// its value's growth counts and leaves out, what went in and came out, and what
// the pool's own rows mean.

import Link from "next/link";
import type { ReactNode } from "react";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { Prov } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { balChain } from "@/lib/balancer/chains";
import { BPT } from "@/lib/balancer/explorer";
import { units } from "@/lib/balancer/position";
import {
  balTotals,
  tailUnreadWords,
  type BalEventKind,
  type BalGrowth,
  type BalHistory,
  type BalUnplaced,
} from "@/lib/balancer/position-events";
import { growthProv, holdingUnread, totalProv, unplacedProv, type BalReceiptContext } from "@/lib/balancer/provenance";
import type { BalShareValues } from "@/lib/balancer/types";
import { CARD_WORDS, OVERVIEW as W, cardExplainer, listed, readoutExplainer, UNPLACED } from "@/lib/balancer/words";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { num, pct } from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT = "LifetimeFlowsPanel mounts the receipts scope the Explanation draws in";

const n = (v: number) => v.toLocaleString("en-US");

/** Where the record of the wallet's moves ends, and the BPT that left after it. */
export function Unplaced({ u, c }: { u: BalUnplaced; c: BalReceiptContext }) {
  return (
    <span data-balancer-unplaced="">
      {UNPLACED.record(u.throughBlock)}{" "}
      {u.raw == null ? (
        UNPLACED.some
      ) : (
        <Prov info={unplacedProv({ ...u, raw: u.raw }, c)}>{`${num(units(u.raw, 18))} ${BPT}`}</Prov>
      )}{" "}
      {UNPLACED.left}
    </span>
  );
}

export function balancerExplanation(
  c: BalReceiptContext,
  { events, undrawn, unplaced }: BalHistory,
  growth: BalGrowth | null,
  { values, read }: { values: BalShareValues | null; read: "reading" | "done" | "failed" },
): ReactNode {
  const { p } = c;
  // The oldest moves of a long history are not read, so these are its least.
  const whole = c.r.transfers?.complete === true;
  const t = balTotals(events, p.tokens.length);
  const tail = c.r.tail?.unread && c.r.transfers ? tailUnreadWords(c.r.transfers.throughBlock) : null;
  const holdings = cardExplainer(p, holdingUnread(c)).find((g) => g.title === "Holdings")?.bullets ?? [];
  const total = (kind: "add" | "remove") => {
    const x = kind === "add" ? t.added : t.removed;
    return (
      <Prov info={totalProv(kind, x, c)} value={x.amounts.join("|")}>
        <span className="font-semibold tabular-nums text-foreground">
          {listed(p.tokens.flatMap((tok, i) => (x.amounts[i] > 0 ? [`${num(x.amounts[i])} ${tok.symbol}`] : []))) ||
            "no tokens"}
        </span>
      </Prov>
    );
  };
  /** "Received 12 BPT in 2 transfers." */
  const moved = (kind: BalEventKind, verb: string) => {
    const of = events.filter((e) => e.kind === kind && e.sharesRaw != null);
    if (of.length === 0) return null;
    const sum = units(
      of.reduce((s, e) => s + BigInt(e.sharesRaw!), BigInt(0)),
      18,
    );
    return (
      <ExplainBullet key={kind}>
        {verb} {whole ? "" : "at least "}
        {num(sum)} {BPT} in {whole ? "" : "at least "}
        {n(of.length)} {of.length === 1 ? "transfer" : "transfers"}.
      </ExplainBullet>
    );
  };
  const unread = values?.values.filter((v) => v.bptRate == null).length ?? 0;
  const left = values?.left.events ?? 0;
  return (
    <div data-balancer-explanation="">
      {(holdings.length > 0 || unplaced || tail) && (
        <ExplainGroup title="Holdings">
          {tail && <ExplainBullet>{tail}</ExplainBullet>}
          {unplaced && (
            <ExplainBullet>
              <Unplaced u={unplaced} c={c} />
            </ExplainBullet>
          )}
          {holdings.map((b, i) => (
            <ExplainBullet key={i}>{b}</ExplainBullet>
          ))}
        </ExplainGroup>
      )}
      <ExplainGroup title={CARD_WORDS.rate}>
        {growth && (
          <ExplainBullet>
            It changed by{" "}
            <Prov info={growthProv(growth.change, growth.from, growth.to, c)}>
              <span className="font-semibold tabular-nums text-foreground">{pct(growth.change)}</span>
            </Prov>{" "}
            from {formatDate(growth.from.time)} to {formatDate(growth.to.time)}.{" "}
            {growth.since === "event" ? W.sinceEvent : W.sinceWindow}
          </ExplainBullet>
        )}
        {W.valueBullets.map((b) => (
          <ExplainBullet key={b}>{b}</ExplainBullet>
        ))}
        {read === "failed" && <ExplainBullet>{W.valuesFailed}</ExplainBullet>}
        {unread > 0 && <ExplainBullet>{W.valuesUnread(unread)}</ExplainBullet>}
        {left > 0 && <ExplainBullet>{W.valuesLeft(left)}</ExplainBullet>}
      </ExplainGroup>
      {events.length > 0 && (
        <ExplainGroup title="In and out" data-balancer-flows="">
          {t.added.events > 0 && <ExplainBullet data-balancer-flow="added">Put in {total("add")}.</ExplainBullet>}
          {t.removed.events > 0 && (
            <ExplainBullet data-balancer-flow="removed">Taken out {total("remove")}.</ExplainBullet>
          )}
          {moved("received", "Received")}
          {moved("sent", "Sent")}
          {undrawn && undrawn !== tail && <ExplainBullet>{undrawn}</ExplainBullet>}
        </ExplainGroup>
      )}
      {readoutExplainer(p.chainId).map((g) => (
        <ExplainGroup key={g.title} title={g.title === "How it compares" ? W.compareTitle : g.title}>
          {g.bullets.map((b, i) => (
            <ExplainBullet key={i}>{b}</ExplainBullet>
          ))}
        </ExplainGroup>
      ))}
      <p className="mt-3 text-sm">
        <Link href={`${balChain(p.chainId).home}/info`} className={FOOT_LINK}>
          {CARD_WORDS.infoLink}
        </Link>
      </p>
    </div>
  );
}
