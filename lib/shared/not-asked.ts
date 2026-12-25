/** How many of the events a note has just counted the page did not ask about,
 *  after the counts: `of` the events, `what` was not asked for ("the price at
 *  the block"; null for the events themselves), `asks` what the page does ask for. Empty where it asked for all. */
export function notAskedWords(
  k: number,
  of: number,
  [one, many]: readonly [string, string],
  what: string | null,
  asks: string,
): string {
  if (k <= 0) return "";
  const n = (x: number) => x.toLocaleString("en-US");
  const which =
    of === 1 ? `that ${one}` : k === of ? `any of those ${n(of)} ${many}` : `${n(k)} of those ${n(of)} ${many}`;
  return `The page did not ask for ${what ? `${what} of ` : ""}${which}: it asks for ${asks}.`;
}
