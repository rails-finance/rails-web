// Read by group-names.render.mjs: each family's folder register, as the
// names its groups take beside a pane.
import { groupName } from "@/lib/shared/plural";
import { AAVE_FAMILY_FOLDER_REGISTER } from "@/lib/shared/aave-family-folders";
import { COMPOUND_V2_FOLDER_REGISTER } from "@/lib/compound-v2/folder-register";
import { COMPOUND_FOLDER_REGISTER } from "@/lib/compound/folder-register";
import { MORPHO_FOLDER_REGISTER } from "@/lib/morpho/timeline-runs";
import { MAPLE_FOLDER_REGISTER } from "@/lib/maple/timeline-runs";
import { MAKERDAO_FOLDER_REGISTER } from "@/lib/makerdao/timeline-runs";
import { MOONWELL_FOLDER_REGISTER } from "@/lib/moonwell/timeline-runs";
import {
  folderNamed,
  type FolderRegisterEntry,
  type ServedFolder,
  type ServedFolderRegister,
} from "@/lib/shared/timeline-folder";
import { LIQUITY_FORK_FOLDER_REGISTER } from "@/lib/shared/liquity-fork-timeline-runs";

type Folder = Pick<ServedFolder, "count" | "counts" | "other">;
const name = (folder: Folder, entry: Pick<FolderRegisterEntry, "memberNoun" | "countKey" | "alsoKind">) =>
  groupName(folderNamed(folder, entry), entry.memberNoun);
const of = (register: ServedFolderRegister, keys: string[]) =>
  keys.map((key) => {
    const folder = {
      kind: "owner_run",
      count: 7,
      counts: [{ key, count: 7 }],
      other: 0,
      legs: [],
    } as unknown as ServedFolder;
    return name(folder, register(folder));
  });
const liq = { memberNoun: "liquidation" };
export const NAMES = {
  runs: {
    aave: of(AAVE_FAMILY_FOLDER_REGISTER, ["supply", "withdraw", "borrow", "repay"]),
    compoundV2: of(COMPOUND_V2_FOLDER_REGISTER, ["mint", "redeem", "borrow", "repay", "transfer_in", "transfer_out"]),
    compoundV3: of(COMPOUND_FOLDER_REGISTER, [
      "supply",
      "withdraw",
      "supply_collateral",
      "withdraw_collateral",
      "transfer_in",
      "transfer_out",
      "transfer_collateral_in",
      "transfer_collateral_out",
    ]),
    morpho: of(MORPHO_FOLDER_REGISTER, ["supply_collateral", "withdraw_collateral", "borrow", "repay"]),
    maple: of(MAPLE_FOLDER_REGISTER, ["deposit", "withdraw", "transfer_in", "transfer_out"]),
    makerdao: of(MAKERDAO_FOLDER_REGISTER, ["Deposit", "Withdraw", "Generate USDS", "Repay DAI"]),
    liquity: of(LIQUITY_FORK_FOLDER_REGISTER, ["adjustTrove", "adjustTrove_noChange", "adjustTroveInterestRate"]),
  },
  named: {
    ...Object.fromEntries(
      (
        [
          [
            "moonwell",
            {
              count: 9,
              counts: [
                { key: "liquidation", count: 3 },
                { key: "repay", count: 4 },
              ],
              other: 2,
            },
          ],
          ["moonwellRepays", { count: 9, counts: [{ key: "repay", count: 9 }], other: 0 }],
        ] as [string, Folder][]
      ).map(([k, f]) => [k, name(f, MOONWELL_FOLDER_REGISTER(f as ServedFolder))]),
    ),
    ...Object.fromEntries(
      (
        [
          [
            "transfersWithFee",
            [
              ["transfer_in", 2],
              ["transfer_out", 3],
              ["liquidation_fee", 1],
            ],
          ],
          [
            "transferWithFees",
            [
              ["transfer_in", 1],
              ["liquidation_fee", 5],
            ],
          ],
          ["feesAlone", [["liquidation_fee", 6]]],
          [
            "transfersAlone",
            [
              ["transfer_in", 2],
              ["transfer_out", 4],
              ["liquidation_fee", 0],
            ],
          ],
        ] as [string, [string, number][]][]
      ).map(([k, kinds]) => {
        const folder = { kind: "transfer", count: 6, counts: kinds.map(([key, count]) => ({ key, count })), other: 0 };
        return [k, name(folder, AAVE_FAMILY_FOLDER_REGISTER(folder as unknown as ServedFolder))];
      }),
    ),
    liquidationsWithWriteOffs: name(
      {
        count: 5,
        counts: [
          { key: "liquidation", count: 3 },
          { key: "bad_debt_written_off", count: 2 },
        ],
        other: 0,
      },
      liq,
    ),
    liquidationsWithOther: name({ count: 5, counts: [{ key: "liquidation", count: 3 }], other: 2 }, liq),
    companionRowsAreNoOthers: name(
      {
        count: 6,
        counts: [
          { key: "liquidation", count: 3 },
          { key: "repay", count: 3 },
        ],
        other: 0,
      },
      { ...liq, countKey: "liquidation" },
    ),
    mixed: name({ count: 5, counts: [{ key: "supply", count: 3 }], other: 2 }, { memberNoun: "event" }),
    one: name({ count: 1, counts: [{ key: "liquidation", count: 1 }], other: 0 }, liq),
  },
};
