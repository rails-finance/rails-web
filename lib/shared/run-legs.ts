// A closed group's legs beside the spine (components/shared/timeline-run-card.tsx):
// each asset on the side it moved to, in its position side's strand, as its
// members' rows draw it (rails-ops decision 0075, points 6 and 7). An asset
// that moved both ways has a leg on each side. Pure, so the tests read it.

/** A verb that moves the token to the wallet; every other one into the
 *  position. */
const OUT_VERB = /^(withdr|borrow|generated|received|paid out|claimed|redeemed|sent)/i;
/** A verb on the debt side of an owner's leg. */
const DEBT_VERB = /^(borrow|generated|repa|cleared|debt)/i;
/** A verb on the collateral or deposit side of an owner's leg. */
const COLL_VERB = /^(add|deposit|suppl|withdr|stak|unstak)/i;

/** The index's net over one asset's moves both ways ("Net borrowed"), less the
 *  word that says so; null on a sum of one direction. */
const netOf = (verb: string): string | null => (/^net /i.test(verb) ? verb.slice(4) : null);

/** What an asset moved each way, where the group's sum is its net. */
export interface BothWays {
  in: { verb: string; value: number; digits?: string };
  out: { verb: string; value: number; digits?: string };
}

/** The sums as the group's panel and Explanation state them: a net gives way
 *  to its two amounts, the larger first, where they are held. */
export function eachWay<
  T extends { verb: string; value: number; digits?: string; provWhat: string; count?: number; bothWays?: BothWays },
>(sums: readonly T[]): T[] {
  return sums.flatMap((s) => {
    if (!s.bothWays) return [s];
    return [s.bothWays.in, s.bothWays.out]
      .sort((a, b) => b.value - a.value)
      .map(({ verb, value, digits }) => {
        const word = verb[0].toUpperCase() + verb.slice(1);
        // The index's count is of the asset's rows, both ways together.
        return { ...s, verb: word, provWhat: word, value, digits, count: undefined, bothWays: undefined };
      });
  });
}

export interface RunLegInput {
  verb: string;
  value: number;
  symbol: string;
  iconSymbol?: string;
  /** The token's address, for its icon. */
  address?: string;
  bothWays?: BothWays;
}

export interface RunLeg {
  symbol: string;
  iconSymbol?: string;
  /** The token's address, for its icon. */
  address?: string;
  direction: "left" | "right";
  value: number;
  /** The amount is a net of moves both ways, whose two sums are not held. */
  net?: true;
  side?: "collateral" | "debt";
  verb: string;
}

/** The legs, the collateral's first, so the spine draws it below the debt. */
export function runLegs(sums: readonly RunLegInput[]): RunLeg[] {
  const legs = new Map<string, RunLeg>();
  const add = (s: RunLegInput, verb: string, value: number, net: boolean) => {
    if (!(value > 0)) return;
    const side = DEBT_VERB.test(verb) ? "debt" : COLL_VERB.test(verb) ? "collateral" : undefined;
    const direction = OUT_VERB.test(verb) ? "left" : "right";
    const key = `${s.symbol} ${direction} ${side ?? ""}`;
    const at = legs.get(key);
    if (at) {
      at.value += value;
      if (net) at.net = true;
    } else
      legs.set(key, {
        symbol: s.symbol,
        ...(s.iconSymbol ? { iconSymbol: s.iconSymbol } : {}),
        ...(s.address ? { address: s.address } : {}),
        direction,
        value,
        ...(net ? { net: true as const } : {}),
        ...(side ? { side } : {}),
        verb: verb.toLowerCase(),
      });
  };
  for (const s of sums) {
    if (s.bothWays) for (const w of [s.bothWays.in, s.bothWays.out]) add(s, w.verb, w.value, false);
    else add(s, netOf(s.verb) ?? s.verb, s.value, netOf(s.verb) != null);
  }
  return [...legs.values()].sort((a, b) => Number(a.side === "debt") - Number(b.side === "debt"));
}

/** The names a family's flow reduction gives a move, by the verb of its net. */
const FLOW_LEGS: { of: RegExp; in: string[]; out: string[] }[] = [
  { of: DEBT_VERB, in: ["repaid"], out: ["borrowed", "generated"] },
  { of: COLL_VERB, in: ["supplied", "deposited", "added"], out: ["withdrawn"] },
];

/** The two sums behind a leg the index sent as a net, from the same group's
 *  flows, in base units. Null where the flows do not come to that net: a family that
 *  counts them in other units, or with other moves among them. */
export function bothWaysOf(
  leg: { verb: string; asset: string; amount: string; symbol: string | null },
  flows: readonly { key: string; sourceKey?: string; legs: Record<string, string> }[] | null,
): { in: { verb: string; amount: string }; out: { verb: string; amount: string } } | null {
  const verb = netOf(leg.verb);
  const names = verb && FLOW_LEGS.find((l) => l.of.test(verb));
  if (!verb || !names || !flows) return null;
  const is = (k: string | null | undefined) =>
    k != null && (k.toLowerCase() === leg.asset.toLowerCase() || k === leg.symbol);
  for (const f of flows) {
    if (!is(f.key) && !is(f.sourceKey)) continue;
    const inKey = names.in.find((k) => k in f.legs);
    const outKey = names.out.find((k) => k in f.legs);
    if (!inKey || !outKey) continue;
    try {
      const [into, out] = [BigInt(f.legs[inKey]), BigInt(f.legs[outKey])];
      const net = OUT_VERB.test(verb) ? out - into : into - out;
      if (into > BigInt(0) && out > BigInt(0) && net === BigInt(leg.amount))
        return { in: { verb: inKey, amount: into.toString() }, out: { verb: outKey, amount: out.toString() } };
    } catch {
      return null;
    }
  }
  return null;
}
