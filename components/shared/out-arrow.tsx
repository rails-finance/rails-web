// The arrow of a link that leaves Rails, drawn as an icon: an iPhone draws the
// character "↗" as a blue emoji tile.

import { ArrowUpRight } from "lucide-react";

export function OutArrow() {
  return <ArrowUpRight className="inline size-[1.1em] align-[-0.15em]" data-out-arrow="" aria-hidden />;
}

/** Words that may end in "↗" ("View on Etherscan ↗"), with the icon for it. */
export function OutArrowed({ words }: { words: string }) {
  if (!words.endsWith("↗")) return <>{words}</>;
  return (
    <>
      {words.slice(0, -1)}
      <OutArrow />
    </>
  );
}
