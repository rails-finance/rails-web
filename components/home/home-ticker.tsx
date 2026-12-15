import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProtocolGlyph, hasProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { protocolIconSrc } from "@/lib/shared/protocols";

type TickerItem = {
  /** Roster id; picks the protocol's mark. */
  protocolId: string;
  protocolLabel: string;
  message: string;
  href: string;
};

// The topical items under the hero's terms (Miles, 15 Dec 2026). One ships.
// With more than one, the row would rotate through them here (cycle on a timer,
// pause on hover and focus, stay static under prefers-reduced-motion).
const ITEMS: TickerItem[] = [
  {
    protocolId: "sky-savings",
    protocolLabel: "Sky Savings",
    message: "Follow rune.eth’s Sky positions for the latest on-chain state",
    // The holder route takes an ENS name and resolves it server-side.
    href: "/ethereum/sky-savings/rune.eth",
  },
];

/** "Live:" row under the hero's ticked terms: the protocol's mark and name, then
 *  a one-line message. The whole row is one link; its accessible name is the
 *  protocol and message as one sentence, with "Live:" and the arrow decorative.
 *  Below sm the message wraps onto its own line under "Live:" and the name. */
export function HomeTicker() {
  const item = ITEMS[0];
  return (
    <Link
      href={item.href}
      aria-label={`${item.protocolLabel}. ${item.message}.`}
      className="relative mt-8 flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-1.5 px-4 text-sm text-foreground animate-hero-fade-up hover:underline underline-offset-4 sm:text-base"
      style={{ animationDelay: "0.3s" }}
      data-hero-ticker=""
    >
      <span className="inline-flex items-center gap-3">
        <span aria-hidden="true">Live:</span>
        <span className="inline-flex items-center gap-2" aria-hidden="true">
          {hasProtocolGlyph(item.protocolId) ? (
            <ProtocolGlyph id={item.protocolId} className="h-5 w-5 shrink-0" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={protocolIconSrc(item.protocolId)} alt="" className="h-5 w-5 shrink-0 rounded" />
          )}
          {item.protocolLabel}
        </span>
      </span>
      <span className="basis-full text-balance sm:basis-auto">
        {item.message}
        <ArrowRight className="ml-1.5 inline h-4 w-4 align-[-0.15em]" aria-hidden="true" />
      </span>
    </Link>
  );
}
