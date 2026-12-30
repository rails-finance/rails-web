// The receipt of a position's peak where it counts from its last opening.

import { formatDate } from "@/lib/date";
import { sinceOpened } from "@/lib/shared/event-notes";
import type { Provenance } from "@/components/shared/provenance";

/** A peak's receipt where it counts from the account's last opening. */
export const peakSince = (prov: Provenance, from: number | undefined): Provenance =>
  from == null
    ? prov
    : {
        ...prov,
        ...(prov.words ? { words: sinceOpened(prov.words) } : {}),
        inputs: [
          ...(prov.inputs ?? []),
          {
            label: "counted from",
            value: formatDate(from),
            kind: "derived",
            note: "the event that last opened the account; the highest balance stated by its events since then",
          },
        ],
      };
