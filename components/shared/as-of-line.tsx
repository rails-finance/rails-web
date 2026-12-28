// The small line under a balance that is not today's: its date and block
// (lib/shared/as-of.ts), one piece for every family.

import { asOfWords, type AsOf } from "@/lib/shared/as-of";

export function AsOfLine({ asOf }: { asOf: AsOf }) {
  return (
    <span className="block" data-as-of={asOf.block}>
      {asOfWords(asOf)}
    </span>
  );
}
