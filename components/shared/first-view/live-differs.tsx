// The line under an overview's balances where the live read finds a side
// empty that the page still shows, or finds collateral or a debt the page's
// events do not show. The balances stay the events', as the history below them is; this
// says whose they are. One sentence for every family, built from what the
// family's live read says (`LiveSides`).

import { Fragment, type ReactNode } from "react";
import { ExactSpan } from "@/components/shared/amount-text";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatCompact } from "@/lib/shared/format-compact";
import type { UnlistedDebt } from "@/lib/shared/unlisted-debt";
import { formatUnitsExact } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT = "a line of the overview, inside FirstViewWithReceipts, which holds the receipts scope";

/** What the live read says of the two sides. A side it cannot speak for (an
 *  asset with no price, a head that is not collateral) is left out. */
export interface LiveSides {
  /** What was read, opening the sentence ("The Pool"). */
  reader: string;
  block: number;
  holds?: boolean;
  owes?: boolean;
  /** The debts it finds that the events do not show, each with its receipt. */
  unlisted?: readonly { debt: UnlistedDebt; info: Provenance }[];
}

/** "a debt of 1,200 USDC and 0.4 WETH" */
function debtWords(unlisted: NonNullable<LiveSides["unlisted"]>): ReactNode {
  return (
    <>
      a debt of{" "}
      {unlisted.map(({ debt: d, info }, i) => (
        <Fragment key={d.key}>
          {i > 0 && (i === unlisted.length - 1 ? " and " : ", ")}
          <Prov info={info}>
            <ExactSpan exact={formatUnitsExact(d.raw, d.decimals)} symbol={d.symbol}>
              {formatCompact(d.amount)} {d.symbol}
            </ExactSpan>
          </Prov>
        </Fragment>
      ))}
    </>
  );
}

/** `shown`: the sides the overview states a balance for. Null where the two
 *  agree. `stale`: a balance shown is one the read no longer finds. */
export function liveDiffers(
  live: LiveSides | null | undefined,
  shown: { holds: boolean; owes: boolean },
): { stale: boolean; line: ReactNode } | null {
  if (!live) return null;
  const block = live.block.toLocaleString("en-US");
  const gone = [
    ...(shown.holds && live.holds === false ? ["no collateral"] : []),
    ...(shown.owes && live.owes === false ? ["no debt"] : []),
  ];
  const debts = live.unlisted?.length ? debtWords(live.unlisted) : null;
  if (gone.length > 0) {
    const line = `${live.reader} reads ${gone.join(" and ")} at block ${block}; the balances shown are from the last event we hold.`;
    return {
      stale: true,
      line: debts ? (
        <>
          {line} It reads {debts} that the events we hold do not show.
        </>
      ) : (
        line
      ),
    };
  }
  const held = !shown.holds && live.holds === true;
  if (!held && !debts) return null;
  return {
    stale: false,
    line: (
      <>
        {live.reader} reads {held && "collateral"}
        {held && debts && " and "}
        {debts} at block {block} that the events we hold do not show.
      </>
    ),
  };
}
