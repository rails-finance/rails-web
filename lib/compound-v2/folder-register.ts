// How Compound V2's served folders draw (lib/compound-v2/timeline-runs.tsx):
// the liquidation kind and the owner run. Plain TS, so the tests call it.

import type { FolderRegisterEntry, ServedFolder, ServedFolderRegister } from "@/lib/shared/timeline-folder";
import { OWNER_RUN_KIND, ownerRunEntry } from "../shared/owner-run-folders";

/** One liquidation is a repayment row and a row per seizure leg, so the group
 *  counts its repayments (`countKey`). */
const LIQUIDATION_FOLDER: FolderRegisterEntry = {
  memberNoun: "liquidation",
  countKey: "liquidation",
  tone: "critical",
  kindWord: "Liquidations",
  effectivePrice: false,
};

/** One member of an owner run, by the action it repeats. */
const OWNER_RUN_NOUN: Record<string, string> = {
  mint: "deposit",
  redeem: "withdrawal",
  borrow: "borrow",
  repay: "repayment",
  transfer_in: "cToken receipt",
  transfer_out: "cToken transfer",
};

export const COMPOUND_V2_FOLDER_REGISTER: ServedFolderRegister = (folder: ServedFolder): FolderRegisterEntry =>
  folder.kind === OWNER_RUN_KIND ? ownerRunEntry(folder, (a) => OWNER_RUN_NOUN[a] ?? "event") : LIQUIDATION_FOLDER;
