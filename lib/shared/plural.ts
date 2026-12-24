/** An event's noun for more than one: "repayments", "supplies". */
export const pluralNoun = (noun: string): string => (/[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`);

/** A group's name: "7 repayments", or "3 liquidations + 2 other" where it
 *  holds events besides its own kind. */
export const groupName = (
  { n, other }: { n: number; other: number },
  noun: string,
  plural = pluralNoun(noun),
): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? noun : plural}${other > 0 ? ` + ${other.toLocaleString("en-US")} other` : ""}`;
