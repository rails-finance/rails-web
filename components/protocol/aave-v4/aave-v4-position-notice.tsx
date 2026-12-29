"use client";

// What an Aave V4 position's page on Ethereum states above its strip: a
// health factor at or under 1, with who may liquidate for what in Learn more, a spoke read
// that failed, nothing owed, the room left to borrow, interest that cannot be
// worked out in full, and that a position manager has acted on it. The words
// are content/aave-v4/event-prose.yaml's `position_words`.

import { Fragment, type ReactNode } from "react";
import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import type { AaveV4LiveRead } from "@/components/protocol/aave-v4/aave-v4-first-view";
import { interestBullet } from "@/components/protocol/aave-v4/aave-v4-position-lines";
import { Prov } from "@/components/shared/provenance";
import { fmtUsd, hfProseV4 } from "@/lib/aave-v4/format";
import { positionWords } from "@/lib/aave-v4/event-templates";
import { positionNodes } from "@/lib/aave-v4/position-nodes";
import {
  borrowRoomProv,
  INTEREST_AT_EVENTS_PROVS,
  healthFactorProv,
  LIQ_BONUS_PROV,
  LIQ_DUST_PROV,
} from "@/lib/aave-v4/position-provenance";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { liquidationBuffer, type AaveSpokeCardInfo } from "@/lib/aave-v4/spoke-cards";
import { aaveV4SpokeSideUsd } from "@/lib/aave-v4/spoke-usd";
import { useEnsName } from "@/lib/ens/use-ens-names";
import type { ExternalActorSummary } from "@/lib/shared/external-actor";
import { shortAddr } from "@/lib/shared/format-event";
import { liquidationNext, sayKey } from "@/lib/shared/liquidation-next";

const hfLine = (spoke: AaveSpokeCardInfo): NoticeSentence => ({
  id: "hf",
  node: positionNodes("hf_only", {
    hf: <Prov info={healthFactorProv(spoke)}>{hfProseV4(spoke.healthFactor!)}</Prov>,
  }),
});

/** Learn more's words below a health factor of 1: who may repay, for what bonus,
 *  and the pause Rails does not read. The read carries no target health factor,
 *  so the target goes unnamed, and the bonus is said where the read carries
 *  every collateral's. */
function pastText(spoke: AaveSpokeCardInfo): ReactNode {
  const terms = { who: "not_borrower", repay: "to_target", bonus: null, pause: null } as const;
  const out: ReactNode[] = [
    positionWords(sayKey(`${liquidationNext(terms).key}_unnamed`, ["next_not_borrower_to_target_unnamed"])),
    positionNodes("remainder_whole", { dust: <Prov info={LIQ_DUST_PROV}>$1,000</Prov> }),
  ];
  const bps = (spoke.heldReserves ?? []).filter((r) => r.collateral).map((r) => r.maxLiquidationBonusBps);
  if (bps.length > 0 && bps.every((b) => b != null && b > 10_000)) {
    const over = bps.map((b) => b! / 10_000 - 1);
    const { vars } = liquidationNext({
      ...terms,
      bonus: { kind: "range", min: Math.min(...over), max: Math.max(...over) },
    });
    const figure = (v: string) => <Prov info={LIQ_BONUS_PROV}>{v}</Prov>;
    out.push(
      vars.bonus === ""
        ? positionNodes("bonus_position_range", {
            bonus_min: figure(vars.bonus_min),
            bonus_max: figure(vars.bonus_max),
          })
        : positionNodes("bonus_position_up_to", { bonus: figure(vars.bonus) }),
    );
  }
  out.push(positionWords("pause_unread"));
  return out.map((said, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      {said}
    </Fragment>
  ));
}

/** At a health factor of 1 or just over it: what takes it below. */
function atLine(spoke: AaveSpokeCardInfo): NoticeSentence[] {
  const { sameAsset, borrowedCollateral, single } = liquidationBuffer(spoke);
  const node = sameAsset
    ? positionNodes("at_line_same")
    : borrowedCollateral
      ? positionNodes("at_line_borrowed")
      : single?.against
        ? positionNodes("at_line_against", {
            liq_symbol: aaveV4DisplaySymbol(single.symbol),
            against_symbol: aaveV4DisplaySymbol(single.against.symbol),
          })
        : single
          ? positionNodes("at_line", { liq_symbol: aaveV4DisplaySymbol(single.symbol) })
          : positionNodes("at_line_basket");
  return [hfLine(spoke), { id: "at-line", node }];
}

export function AaveV4PositionNotice({
  spokeName,
  spoke,
  live,
  externalActivity: ext,
}: {
  spokeName: string;
  /** Absent where the wallet holds no position here and the rows are ones it
   *  sent for other accounts. */
  spoke: AaveSpokeCardInfo | undefined;
  live: AaveV4LiveRead;
  /** Who executed the position's loaded events. */
  externalActivity: ExternalActorSummary;
}) {
  const one = ext.actors.length === 1 ? ext.actors[0] : null;
  const actorName = useEnsName(one?.address ?? null);
  if (!spoke)
    return (
      <PositionNotice
        caution={[]}
        lines={[{ id: "no-position", node: positionNodes("no_position", { spoke: spokeName }) }]}
      />
    );
  if (spoke.isClosed || spoke.openUnknown || live === null) return null;
  // The thresholds and the health factor are the spoke's read's to give.
  const read = live !== "failed" && !live.chainStale;
  const priced = spoke.oracleRead != null && !spoke.oracleRead.failed;
  const buf = liquidationBuffer(spoke);
  const caution = !read || !spoke.owes ? [] : buf.liquidatable ? [hfLine(spoke)] : buf.atLine ? atLine(spoke) : [];
  // Room to borrow counts every debt, so none is stated while one has no
  // price.
  const room = read && priced && spoke.borrowingPowerUsd > 1 && aaveV4SpokeSideUsd(spoke, "debt")?.prov !== null;
  const capacity = <Prov info={borrowRoomProv(spoke)}>{fmtUsd(spoke.borrowingPowerUsd).display}</Prov>;
  // The overview states the interest; a part no event explains is said here.
  const interest = spoke.interestPnl?.unattributed ? interestBullet(spoke.interestPnl, INTEREST_AT_EVENTS_PROVS) : null;
  const external = ext.external.toLocaleString("en-US");
  const total = ext.total.toLocaleString("en-US");
  const lines: NoticeSentence[] = [
    ...(!read ? [{ id: "unread", node: positionNodes(spoke.owes ? "unread_debt" : "unread") }] : []),
    ...(!spoke.owes ? [{ id: "no-debt", node: positionNodes("no_debt") }] : []),
    ...(room ? [{ id: "room", node: positionNodes(spoke.owes ? "capacity" : "capacity_no_debt", { capacity }) }] : []),
    ...(interest ? [{ id: "interest", node: interest }] : []),
    ...(ext.external > 0
      ? [
          {
            id: "operators",
            node: one
              ? positionNodes("operators_one", { external, total, actor: actorName ?? shortAddr(one.address) })
              : positionNodes("operators", { external, total }),
          },
        ]
      : []),
  ];
  return (
    <PositionNotice
      caution={caution}
      lines={lines}
      pastLine={caution.length > 0 && buf.liquidatable ? pastText(spoke) : null}
    />
  );
}
