// How Compound V3's served folders draw (lib/compound/timeline-runs.tsx):
// the liquidation kind and the owner run. Plain TS, so the tests call it.

import type { FolderRegisterEntry, ServedFolder, ServedFolderRegister } from "@/lib/shared/timeline-folder";
import { OWNER_RUN_KIND, ownerRunEntry } from "../shared/owner-run-folders";

/** A served liquidation folder counts its ROWS (the wire's `count`), where the
 *  client spec above counts absorptions, so its member is an event: one
 *  absorption is a debt row and a row per seized collateral. */
const LIQUIDATION_FOLDER: FolderRegisterEntry = {
  memberNoun: "event",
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

export const COMPOUND_FOLDER_REGISTER: ServedFolderRegister = (folder: ServedFolder): FolderRegisterEntry =>
  folder.kind === OWNER_RUN_KIND
    ? { ...ownerRunEntry(folder, (a) => OWNER_RUN_NOUN[a] ?? "event"), readingLine: true }
    : LIQUIDATION_FOLDER;
