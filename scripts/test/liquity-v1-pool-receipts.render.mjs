// Run by scripts/test/liquity-v1-pool-receipts.test.mjs through tsx: each saved
// event's receipts, with the operands its formula names and no row lists. Prints
// them as JSON.
import { readdirSync, readFileSync } from "node:fs";
import { spDepositSheet } from "@/components/protocol/liquity/v1-sp-sheet";
import { stStakeSheet } from "@/components/protocol/liquity/v1-staking-sheet";
import { untracedInputs } from "@/lib/shared/prov-untraced";

const DIR = new URL("../fixtures/liquity-v1-pool-pages/", import.meta.url);
const figuresOf = (sheet) =>
  sheet.sides.flatMap((s) => [
    ...[...s.carry, ...(s.before ? [s.before] : []), ...s.rows].map((r) => r.amount),
    ...(s.totalAmount ? [s.totalAmount] : []),
  ]);

const events = readdirSync(DIR).flatMap((file) =>
  JSON.parse(readFileSync(new URL(file, DIR), "utf8")).timeline.rows.map((row) => ({
    event: `${file} ${row.event_key}`,
    receipts: figuresOf((file.startsWith("deposit") ? spDepositSheet : stStakeSheet)(row)).map(({ info }) => ({
      summary: info.summary,
      untraced: untracedInputs(info.formula, info.inputs ?? []),
    })),
  })),
);
console.log(JSON.stringify(events));
