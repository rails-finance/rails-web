// "Include testnets" on the wallet page (rails-ops ui-jobs 952): which
// Protocol pills and rows stand while the switch is off, and the line that
// says what it hid. `testnet` on a held protocol is set where the read builds
// it (lib/wallet/read-wallet.ts `heldOf`): every row and position it counts is
// on a testnet, so a narrowed view still knows. A protocol of that kind that
// the reader chose (`?protocol=polaris`, the target of a Polaris row) is a
// direct link, so it keeps its rows, its pill and its trail crumb.

interface Held {
  slug: string;
  testnet: boolean;
}

/** Whether testnet rows stand: the switch is on, or the chosen protocol is held on testnets alone. */
export function testnetsStand(include: boolean, chosen: string | undefined, held: Held[]): boolean {
  if (include) return true;
  return chosen != null && held.some((h) => h.slug === chosen && h.testnet);
}

/** The Protocol pill's options: a protocol held on testnets alone goes while
 *  the switch is off, unless it is the chosen one. */
export function heldUnder<H extends Held>(held: H[], include: boolean, chosen: string | undefined): H[] {
  return include ? held : held.filter((h) => !h.testnet || h.slug === chosen);
}

/** The line under the wallet where the switch hid rows: "2 Sepolia positions
 *  are hidden while Include testnets is off." */
export function hiddenTestnetLine(chainNames: string[], n: number): string {
  const names = [...new Set(chainNames)];
  const who = names.length === 1 ? names[0] : "testnet";
  return `${n.toLocaleString("en-US")} ${who} ${n === 1 ? "position is" : "positions are"} hidden while Include testnets is off.`;
}

/** Whether a protocol is held on testnets alone: each summary row and each
 *  position read at visit that it counts is on a testnet (`heldOf`). */
export function holdsTestnetsAlone(rowsOnTestnet: boolean[], seenOnTestnet: boolean[]): boolean {
  return rowsOnTestnet.every(Boolean) && seenOnTestnet.every(Boolean);
}
