// Compound V3 prose: the typed loader for content/compound/event-prose.yaml,
// the one file that holds every string a Compound V3 event's explanation, the
// position card's explanation and the "?" modals print. The logic that picks a
// template and variant and fills the figures is lib/compound/event-prose.ts;
// the engine is lib/shared/event-prose/engine.ts. A string written here is a
// string the prose writer cannot see (`pnpm check:prose` fails on one).

import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { eventProseEngine } from "@/lib/shared/event-prose/engine";
import type { ProseFile, Words } from "@/lib/shared/event-prose/types";
import type { CompoundEchoKey } from "@/lib/compound/event-prose";
import raw from "@/content/compound/event-prose.yaml";

export type CompoundL5Key =
  | "supply"
  | "withdraw"
  | "collateral_in"
  | "collateral_out"
  | "absorb"
  | "transfer_base"
  | "transfer_collateral"
  | "fallback"
  | "position_borrowing"
  | "position_lending"
  | "position_closed"
  | "position_liquidated";

/** The file's sections beyond the ones every family has. */
interface CompoundProseFile extends ProseFile<CompoundL5Key> {
  words: Words;
  position_words: Words;
  doc_urls: Words;
}

const FILE = raw as CompoundProseFile;

/** The shared engine over this file; modal links resolve through `doc_urls`. */
export const PROSE = eventProseEngine<CompoundL5Key, CompoundEchoKey>(FILE, { doc: FILE.doc_urls });

/** Words the code puts into a sentence or between a list's items. */
export const COMPOUND_WORDS = FILE.words;

/** The timeline head's words (lib/compound/head-words.ts). */
export const COMPOUND_HEAD_WORDS = {
  sep: COMPOUND_WORDS.t1_sep,
  supplied: COMPOUND_WORDS.t1_supplied,
  withdrew: COMPOUND_WORDS.t1_withdrew,
  borrowed: COMPOUND_WORDS.t1_borrowed,
  repaid: COMPOUND_WORDS.t1_repaid,
  addedColl: COMPOUND_WORDS.t1_added_coll,
  withdrewColl: COMPOUND_WORDS.t1_withdrew_coll,
  zeroAmount: COMPOUND_WORDS.t1_zero_amount,
  liquidated: COMPOUND_WORDS.t1_liquidated,
  debtAbsorbed: COMPOUND_WORDS.t1_debt_absorbed,
  collAbsorbed: COMPOUND_WORDS.t1_coll_absorbed,
  transferred: COMPOUND_WORDS.t1_transferred,
  to: COMPOUND_WORDS.t1_to,
  from: COMPOUND_WORDS.t1_from,
  legSent: COMPOUND_WORDS.t1_leg_sent,
  legReceived: COMPOUND_WORDS.t1_leg_received,
  legPaidOff: COMPOUND_WORDS.t1_leg_paid_off,
  legTaken: COMPOUND_WORDS.t1_leg_taken,
};

const POSITION = PROSE.words(FILE.position_words, "position_words");

/** A position_words string as written, for a bullet that draws its {name}s as
 *  nodes (lib/shared/event-prose/nodes.tsx). */
export function positionText(id: string): string {
  return POSITION.text(id);
}

/** A position_words string with each {name} printed as given. */
export function positionWords(id: string, values: Record<string, string | number> = {}): string {
  return POSITION.fill(id, values);
}

/** A "?" modal from the file. */
export function compoundModal(key: CompoundL5Key, form: string[] = []): LearnMoreContent {
  return PROSE.modal(FILE.L5[key], form);
}

/** Which Comet deployment the card belongs to. */
export type CompoundPositionDeployment = "compound" | "compound-base" | "compound-v3-arbitrum";

/** The position card's "?": by how the position stands, in the deployment's words. */
export function compoundPositionModal(opts: {
  /** "unread" (no state recorded yet, 0018) reads as open: the concepts hold
   *  and no lifecycle claim is made. */
  status: "open" | "closed" | "liquidated" | "unread";
  deployment?: CompoundPositionDeployment;
  side?: "lend" | "borrow" | "flat";
}): LearnMoreContent {
  // Arbitrum's history, like Base's swept one, carries no block state, so its
  // peaks take the Base words where the file has no Arbitrum form.
  const form =
    opts.deployment === "compound-base"
      ? ["base"]
      : opts.deployment === "compound-v3-arbitrum"
        ? ["arbitrum", "base"]
        : [];
  if (opts.status === "liquidated") return compoundModal("position_liquidated", form);
  if (opts.status === "closed") return compoundModal("position_closed", form);
  return compoundModal(opts.side === "borrow" ? "position_borrowing" : "position_lending", form);
}
