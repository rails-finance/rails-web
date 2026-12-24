// The read behind a Liquity V2 card's "In this transaction" line and its
// redeemer (rails-ops ui-jobs 751, 311): the Trove operations one transaction
// logged, through the proxy at app/api/liquity-v2/tx/[hash]/troves. A mined
// transaction's Troves do not change, so the answer, rows or none, is kept for
// the page (lib/shared/page-read.ts); a failed read is a miss and is asked
// again at a later visit. Beside a pane it starts once the reader has rested
// on the event (hooks/usePageRead.ts). A fixture page makes none.

import { usePageFixture } from "@/components/shared/page-fixture";
import { usePageRead } from "@/hooks/usePageRead";
import { fetchParsed, pageRead } from "@/lib/shared/page-read";
import { parseTxTroves, txTrovesUrl, type TxTrovesResponse } from "./tx-troves-words";

const txTroves = pageRead<TxTrovesResponse>(fetchParsed(parseTxTroves));

/** The transaction's Trove operations: undefined while read, null where none
 *  is made or it failed. */
export function useTxTroves(hash: string): TxTrovesResponse | null | undefined {
  const state = usePageRead(txTroves, txTrovesUrl(hash, usePageFixture() != null), true);
  return state.status === "ok" ? state.value : state.status === "miss" ? null : undefined;
}
