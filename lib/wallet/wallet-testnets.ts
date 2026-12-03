// "Include testnets" on the wallet page (rails-ops ui-jobs 952): which
// positions and Protocol pills stand while the switch is off, and the line
// that says what it hid. A protocol whose positions are all on a testnet and
// that the reader already chose (`?protocol=polaris`, the target of a Polaris
// row) is a direct link, so it keeps its rows.

interface Placed {
  family: string;
}

/** Whether a position is on a testnet (`onTestnet` in lib/wallet/wallet-sections.ts). */
type OnTestnet<P> = (p: P) => boolean;

/** Whether testnet rows stand: the switch is on, or the chosen protocol is held on testnets alone. */
export function testnetsStand<P extends Placed>(
  include: boolean,
  chosen: string | undefined,
  positions: P[],
  onTestnet: OnTestnet<P>,
): boolean {
  if (include) return true;
  if (!chosen) return false;
  const mine = positions.filter((p) => p.family === chosen);
  return mine.length > 0 && mine.every(onTestnet);
}

/** The Protocol pill's options: a protocol held on testnets alone goes while
 *  the switch is off, unless it is the chosen one. */
export function heldUnder<H extends { slug: string }, P extends Placed>(
  held: H[],
  positions: P[],
  include: boolean,
  chosen: string | undefined,
  onTestnet: OnTestnet<P>,
): H[] {
  if (include) return held;
  return held.filter((h) => {
    if (h.slug === chosen) return true;
    const mine = positions.filter((p) => p.family === h.slug);
    return !(mine.length > 0 && mine.every(onTestnet));
  });
}

/** The line under the wallet where the switch hid rows: "2 Sepolia positions
 *  are hidden while Include testnets is off." */
export function hiddenTestnetLine(chainNames: string[], n: number): string {
  const names = [...new Set(chainNames)];
  const who = names.length === 1 ? names[0] : "testnet";
  return `${n.toLocaleString("en-US")} ${who} ${n === 1 ? "position is" : "positions are"} hidden while Include testnets is off.`;
}
