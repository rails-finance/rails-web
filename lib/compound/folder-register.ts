// How Compound V3's served folders draw (lib/compound/timeline-runs.tsx):
// the liquidation kind and the owner run. Plain TS, so the tests call it.

import type { FolderRegisterEntry, ServedFolder, ServedFolderRegister } from "@/lib/shared/timeline-folder";
import { OWNER_RUN_KIND, ownerRunEntry } from "../shared/owner-run-folders";

/** One absorption is a debt row and a row per seized collateral, so the group
 *  counts its debt rows (`countKey`). */
const LIQUIDATION_FOLDER: FolderRegisterEntry = {
  memberNoun: "liquidation",
  countKey: "absorb_debt",
  tone: "critical",
  kindWord: "Liquidations",
  readingLine: true,
  effectivePrice: false,
};

/** One member of an owner run, by the action it repeats. */
const OWNER_RUN_NOUN: Record<string, string> = {
  supply: "deposit",
  withdraw: "withdrawal",
  supply_collateral: "collateral deposit",
  withdraw_collateral: "collateral withdrawal",
  transfer_in: "receipt",
  transfer_out: "transfer",
  transfer_collateral_in: "collateral receipt",
  transfer_collateral_out: "collateral transfer",
};

/** What Comet's `withdraw` and `supply` did over the run, as its rows say it: a
 *  borrow or a repayment where no part of them moved a lent balance. */
function baseNoun(folder: ServedFolder, action: string): string | null {
  const sum = (leg: string) => (folder.flows ?? []).reduce((n, f) => n + BigInt(f.legs[leg] ?? 0), BigInt(0));
  const none = BigInt(0);
  if (action === "withdraw" && sum("borrowed") > none && sum("withdrawn") === none) return "borrow";
  if (action === "supply" && sum("repaid") > none && sum("deposited") === none) return "repayment";
  return null;
}

export const COMPOUND_FOLDER_REGISTER: ServedFolderRegister = (folder: ServedFolder): FolderRegisterEntry =>
  folder.kind === OWNER_RUN_KIND
    ? { ...ownerRunEntry(folder, (a) => baseNoun(folder, a) ?? OWNER_RUN_NOUN[a] ?? "event"), readingLine: true }
    : LIQUIDATION_FOLDER;
