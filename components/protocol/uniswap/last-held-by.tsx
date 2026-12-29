import { Prov } from "@/components/shared/provenance";
import { cardProv, type UniReceiptContext } from "@/lib/uniswap/provenance";
import { CARD_WORDS } from "@/lib/uniswap/words";

/** The words before the address of a burned position, whose holder is the last one (ui-jobs 1230): undefined on any other. */
export function lastHeldBy(c: UniReceiptContext) {
  if (!c.p.burned) return undefined;
  return (
    <Prov info={cardProv("burned", c)} value={c.p.holder}>
      <span className="shrink-0 whitespace-nowrap text-rb-400" title={CARD_WORDS.lastHeldByTip}>
        {CARD_WORDS.lastHeldBy}
      </span>
    </Prov>
  );
}
