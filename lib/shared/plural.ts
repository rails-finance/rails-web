/** A count as every page prints it: "17,287", or "—" where it was not read. */
export const printCount = (n: number | null | undefined): string =>
  n == null || Number.isNaN(n) ? "—" : n.toLocaleString("en-US");

/** An event's noun for more than one: "repayments", "supplies". */
export const pluralNoun = (noun: string): string => (/[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`);

/** The counts a group's name states: the events of the kind it is named
 *  for, those of a second kind it names, and the rest. */
export interface GroupCounts {
  n: number;
  also?: { n: number; noun: string };
  other: number;
}

const counted = (n: number, noun: string, plural = pluralNoun(noun)) => `${printCount(n)} ${n === 1 ? noun : plural}`;

/** A group's name: "7 repayments", "5 transfers and 1 liquidation fee", or
 *  "3 liquidations + 2 other" where it holds events besides those it names. */
export const groupName = ({ n, also, other }: GroupCounts, noun: string, plural = pluralNoun(noun)): string => {
  const second = also?.n ? counted(also.n, also.noun) : null;
  const named = !second ? counted(n, noun, plural) : n > 0 ? `${counted(n, noun, plural)} and ${second}` : second;
  return `${named}${other > 0 ? ` + ${printCount(other)} other` : ""}`;
};
