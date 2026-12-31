// The words of a Frankencoin position's overview (the first view): one
// position contract holding one collateral, ZCHF minted against it, at a
// liquidation price its owner declared. No oracle prices the collateral, so
// nothing here is in dollars.

import { printCount } from "../shared/plural.ts";

export const FRANKENCOIN_FIRST_VIEW = {
  protocolTip:
    "Frankencoin mints ZCHF, a franc stablecoin, against collateral. Each position is a contract of its own whose owner declares its liquidation price; anyone can challenge that price in an auction.",
  marketTip: (sym: string) => `This position's collateral is ${sym}. A Frankencoin position holds one token.`,
  idLabel: "Position contract",
  idTip: (hub: "v1" | "v2", lineage: string) =>
    `The position's contract address. It was opened on ${hub === "v1" ? "Minting Hub V1 (2023)" : "Minting Hub V2 (2024)"}, which runs its challenges. ${lineage}`,
  glance: "At a glance",
  glanceTip: (sym: string) =>
    `The collateral in blue and the debt in green, on one scale, in ZCHF at the liquidation price the owner declared per ${sym}. No oracle checks that price.`,
  challenges: "Challenges",
  challengesTip:
    "How many times anyone has challenged the position's declared price, and whether a challenge is running at the latest block.",
  expiryTip:
    "When the position expires, from its expiration() at the latest block. It is fixed for the life of the position.",
  /** How many challenges and whether one runs, each null where it is not
   *  read; null where neither is. */
  challengeState: (count: number | null, running: boolean | null): string | null => {
    if (count == null || (count === 0 && running))
      return running == null ? null : running ? "Running now" : "None running";
    if (count === 0) return "None";
    const n = count.toLocaleString("en-US");
    return running == null ? n : `${n}, ${running ? "running now" : "none running"}`;
  },
  unstated: "an unstated amount",
  outcome: "Outcome",
  word: {
    closed: "Closed",
    challenge: "Challenge sale",
    forced: "Forced sale",
    denied: "Denied",
    expired: "Expired",
  },
  outcomeTip: {
    closed: "The owner took out collateral, which left less than the minimum a position must hold.",
    unread: "The page has not read the position's whole history, so how it closed is not stated.",
    challenge:
      "Nobody averted a challenge of the declared price, and the sale that followed left less collateral than a position may hold.",
    forced: "The position expired with collateral in it, and someone bought that collateral in a forced sale.",
    denied: "Holders of enough of Frankencoin's votes vetoed the position in its veto window, so it can never mint.",
    expired: "The position reached its expiry with no collateral in it.",
  },
  ended: {
    repaid: "This position on Frankencoin ({market}) was closed on {ended}, its debt repaid.",
    closed: "This position on Frankencoin ({market}) was closed on {ended}.",
    challenge:
      "This position on Frankencoin ({market}) was closed on {ended}, when a challenge sale left less than its minimum collateral.",
    forced: "This position on Frankencoin ({market}) expired on {expiry}, and a forced sale closed it on {ended}.",
    forcedNoExpiry: "This position on Frankencoin ({market}) was closed by a forced sale on {ended}.",
    denied: "This position on Frankencoin ({market}) was denied on {ended}, in its veto window, so it never minted.",
    expired: "This position on Frankencoin ({market}) expired on {ended} with no collateral in it.",
    undated: "This position on Frankencoin ({market}) has ended.",
  },
  /** After an ended sentence, each side the index has a peak of. */
  peaks: " The most it held was {coll} and the most it owed was {debt}.",
  peakColl: " The most it held was {coll}.",
  openForTip: "From the event that opened the position to the one that closed it.",
  minted: "Minted",
  mintedTip:
    "The ZCHF minted over the position's life: each mint's whole amount, its reserve share and interest in it.",
  repaid: "Repaid",
  repaidTip: "The debt repayments cleared, the reserve share they released in it.",
  cleared: "Cleared by sales",
  clearedTip: "The debt that challenge sales and forced sales cleared.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  /** The challenge line. `closed` puts it in the past. */
  challenged: (
    t: { count: number; averted: number; sold: number; running: number },
    last: string | null,
    closed: boolean,
  ): string => {
    const was = closed ? "It was challenged" : "It has been challenged";
    if (t.count === 1) {
      const how =
        t.sold > 0
          ? ", and the sale took collateral from it"
          : t.running > 0
            ? ", and that challenge is still running"
            : t.averted > 0
              ? ", and the challenge was averted"
              : "";
      return `${was} once${last ? `, on ${last}` : ""}${how}.`;
    }
    const parts = [
      t.averted > 0 ? `${t.averted} averted` : null,
      t.sold > 0 ? `${t.sold} that sold collateral` : null,
      t.running > 0 ? `${t.running} still running` : null,
    ].filter((p): p is string => p != null);
    return `${was} ${printCount(t.count)} times${last ? `, last on ${last}` : ""}${parts.length > 0 ? `: ${listWords(parts)}` : ""}.`;
  },
  showChallenges: "Show the challenges",
  showAll: "Show every event",
  showBefore: "Restore the earlier filters",
  copyHub: "Copy the Hub's address",
  copyOriginal: "Copy the original's address",
  original: (short: string) => `This position is a clone of ${short}`,
} as const;

const listWords = (parts: string[]): string =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
