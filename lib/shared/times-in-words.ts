/** How often something happened, in words: "once", "8 times". */
export const timesInWords = (n: number): string => (n === 1 ? "once" : `${n.toLocaleString("en-US")} times`);
