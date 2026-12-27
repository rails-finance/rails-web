// Whether a page draws saved data in place of live reads, and so asks nothing
// about the address it names (rails-ops ui-jobs 1212). There are two ways:
//   - its URL names a sample the family's reader accepts (`?fixture=<name>`);
//   - a variable, outside production, answers a whole explorer's reads from
//     fixtures, holders included (`BY_VARIABLE`).
// The other *_FIXTURE and *_FIXTURES variables put saved figures on a real
// position, or draw a map: those holders are real and are looked up.

/** Explorer to the variable that makes every one of its pages a fixture. */
const BY_VARIABLE: Record<string, string | undefined> = { "lido-lend": "LIDO_LEND_FIXTURES" };

export function explorerIsFixture(explorer: string): boolean {
  const variable = BY_VARIABLE[explorer];
  return process.env.NODE_ENV !== "production" && variable != null && process.env[variable] === "1";
}

export interface PageSource {
  /** The explorer's session id. */
  explorer: string;
  /** The sample the page's URL named, once accepted; null on a page that takes none. */
  sample: unknown;
}

export const pageIsFixture = ({ explorer, sample }: PageSource): boolean =>
  Boolean(sample) || explorerIsFixture(explorer);
