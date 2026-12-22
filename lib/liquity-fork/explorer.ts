// The Liquity V2 forks' explorer adapter (rails-ops TO-DO-ui-jobs 307):
// Asymmetry, Basedollar and Ebisu share one view shape, so they share one
// adapter with a deployment field. For now the event page's contract (ui-jobs
// 236): the branch, the Trove id and its holder linked to the deployment's
// listing, then the shared rows.

import { liquityForkHolder } from "@/lib/liquity/trove-holder";
import type { EventPageSlot, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { listingHrefForWallet } from "@/lib/shared/protocols";
import { formatDateLong } from "@/lib/date";
import {
  isAsymmetryEvent,
  isBasedollarEvent,
  isEbisuEvent,
  type BaseActivityEvent,
} from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle, type EventTitleAmount } from "@/lib/shared/event-title";
import { COLL_VERB, DEBT_VERB, FORK_DEBT_DUST_FLOAT, forkCollMove, forkDebtMove } from "@/lib/shared/liquity-fork-ops";
import { liquityForkT1Words } from "@/lib/shared/liquity-fork-head-words";
import { DEBT_SYMBOL as ASYMMETRY_DEBT_SYMBOL } from "@/lib/asymmetry/asset-catalog";
import { DEBT_SYMBOL as BASEDOLLAR_DEBT_SYMBOL } from "@/lib/basedollar/asset-catalog";
import { DEBT_SYMBOL as EBISU_DEBT_SYMBOL } from "@/lib/ebisu/asset-catalog";

export type LiquityForkDeployment = "asymmetry" | "basedollar" | "ebisu";

const NAMES: Record<LiquityForkDeployment, string> = {
  asymmetry: "Asymmetry",
  basedollar: "Basedollar",
  ebisu: "Ebisu",
};

export { liquityForkHolder };

const WORDS = {
  timeline_link: "See the whole history in the timeline.",
  branch: "Branch",
  trove: "Trove",
  copy_trove: "Copy the Trove id",
  holder: "Holder",
  last_holder: "Last holder",
  held_by: (holder: string) => `held by ${holder}`,
  last_held_by: (holder: string) => `last held by ${holder}`,
  description: (protocol: string, branch: string, trove: string, holder: string, day: string) =>
    `One transaction from the ${protocol} ${branch} Trove ${trove}${holder ? `, ${holder}` : ""}, on ${day}.`,
};

const short = (hex: string) => (hex.length > 12 ? `${hex.slice(0, 6)}…${hex.slice(-4)}` : hex);

export interface LiquityForkEventPageInput extends EventPageSlot {
  deployment: LiquityForkDeployment;
  /** The route's branch segment. */
  collateralType: string;
  troveId: string;
  owner: string | null;
  lastOwner: string | null;
  ownerEns?: string | null;
  /** The one-Trove read's change of hands (rails-server mig 485). */
  changedHands?: boolean;
}

const DEBT_SYMBOL_OF: Record<LiquityForkDeployment, string> = {
  asymmetry: ASYMMETRY_DEBT_SYMBOL,
  basedollar: BASEDOLLAR_DEBT_SYMBOL,
  ebisu: EBISU_DEBT_SYMBOL,
};

/** The fork contexts are structural twins; any of them drives the title. */
function forkContext(event: BaseActivityEvent, deployment: LiquityForkDeployment) {
  if (deployment === "ebisu") return isEbisuEvent(event) ? event.context.data : null;
  if (deployment === "asymmetry") return isAsymmetryEvent(event) ? event.context.data : null;
  return isBasedollarEvent(event) ? event.context.data : null;
}

/** The title's word for the act: the timeline head's kind
 *  (lib/shared/liquity-fork-head-words.ts), its delegate clause where the
 *  clause carries the act ("Rate to …"), else the row label. */
function headKind(event: BaseActivityEvent, ctx: NonNullable<ReturnType<typeof forkContext>>): string {
  const t1 = liquityForkT1Words(ctx, { noChange: event.actionType === "adjustTrove_noChange" });
  if (t1.kind) return t1.kind;
  const c = t1.clauses[0];
  return c && "delegate" in c ? `${c.lead} ${c.delegate}` : event.actionLabel;
}

/** The event's title: T1's word and the amounts its head states (an open's
 *  and adjust's verbs on each axis, a redemption's cleared debt and reduced
 *  collateral, else what the Trove moved). Also read on the server. */
export function liquityForkEventTitle(event: BaseActivityEvent, deployment: LiquityForkDeployment): EventTitle {
  const ctx = forkContext(event, deployment);
  if (!ctx) return makeEventTitle(event, event.actionLabel, []);
  const debtSymbol = DEBT_SYMBOL_OF[deployment];
  const isOpen = ctx.eventType === "openTrove" || ctx.eventType === "openTroveAndJoinBatch";
  const isRedemption = ctx.eventType === "redeemCollateral";
  const isAdjust = ctx.eventType === "adjustTrove";
  const perAxis = isOpen || isAdjust;
  const coll = forkCollMove(ctx);
  const debt = forkDebtMove(ctx).value;
  const collAmount: EventTitleAmount | null =
    coll !== 0
      ? {
          value: coll,
          symbol: ctx.collateralSymbol,
          label: isRedemption ? "Reduced" : perAxis ? (coll > 0 ? COLL_VERB.add : COLL_VERB.withdraw) : undefined,
        }
      : null;
  const debtAmount: EventTitleAmount | null =
    Math.abs(debt) >= FORK_DEBT_DUST_FLOAT
      ? {
          value: debt,
          symbol: debtSymbol,
          label: isRedemption ? "Cleared" : perAxis ? (debt > 0 ? DEBT_VERB.borrow : DEBT_VERB.repay) : undefined,
        }
      : null;
  // A redemption states the debt first, as the head does.
  const kind = isOpen ? "Open" : headKind(event, ctx);
  const title = makeEventTitle(event, kind, isRedemption ? [debtAmount, collAmount] : [collAmount, debtAmount]);
  return isAdjust && title.amounts.length > 0 ? { ...title, kind: "" } : title;
}

/** The event's heading: the title in words. Also read on the server. */
export function liquityForkEventHeading(event: BaseActivityEvent, deployment: LiquityForkDeployment): string {
  return eventTitleWords(liquityForkEventTitle(event, deployment));
}

/** The page's metadata description, also read on the server. */
export function liquityForkEventPageDescription(o: {
  deployment: LiquityForkDeployment;
  collateralType: string;
  troveId: string;
  owner: string | null;
  lastOwner: string | null;
  ownerEns?: string | null;
  changedHands?: boolean;
  timestamp: number;
}): string {
  const holder = liquityForkHolder(o);
  const name = o.ownerEns || (holder.address ? short(holder.address) : "");
  const held = name ? (holder.last ? WORDS.last_held_by(name) : WORDS.held_by(name)) : "";
  return `${WORDS.description(NAMES[o.deployment], o.collateralType, short(o.troveId), held, formatDateLong(o.timestamp))} ${WORDS.timeline_link}`;
}

export const liquityForkExplorer: ExplorerAdapter<LiquityForkEventPageInput> = {
  eventPage: ({ deployment, collateralType, troveId, owner, lastOwner, ownerEns, changedHands, event, ...slot }) => {
    const holder = liquityForkHolder({ owner, lastOwner, changedHands });
    return {
      heading: liquityForkEventHeading(event, deployment),
      title: liquityForkEventTitle(event, deployment),
      facts: [
        { key: "branch", label: WORDS.branch, value: collateralType },
        { key: "trove", label: WORDS.trove, value: troveId, mono: true, copy: WORDS.copy_trove },
        {
          key: "holder",
          label: holder.last ? WORDS.last_holder : WORDS.holder,
          value: ownerEns || (holder.address ? short(holder.address) : "Unknown"),
          full: holder.address ?? undefined,
          href: (holder.address && listingHrefForWallet(deployment, holder.address)) || undefined,
        },
      ],
      ...slot,
      blockNumber: event.blockNumber,
      txHash: event.txHash,
      eventId: event.id,
      description: liquityForkEventPageDescription({
        deployment,
        collateralType,
        troveId,
        owner,
        lastOwner,
        ownerEns,
        changedHands,
        timestamp: event.timestamp,
      }),
    };
  },
  eventMarkdown: { off: "No Markdown route serves this family's events yet.", standard: "S140" },
};
