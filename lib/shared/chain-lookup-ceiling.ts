// How many chain lookups one server instance makes an hour for the name and the
// account kind of the addresses its pages name (rails-ops ui-jobs 1219). Past
// it a lookup is "not known": nothing is stored or kept, and the page shows the
// plain address. The browser's own routes (chain/address-kind, ens/reverse) are
// outside it.

/** One name, or one kind, is one lookup, however many calls it takes. */
export const CHAIN_LOOKUPS_PER_HOUR = 500;
const HOUR_MS = 3_600_000;

export function lookupCeiling(
  limit = CHAIN_LOOKUPS_PER_HOUR,
  log: (line: string) => void = console.warn,
  now: () => number = Date.now,
) {
  let since = -Infinity;
  let used = 0;
  let said = false;
  /** Whether one more lookup may go to the chain, counting it where it may. */
  return (): boolean => {
    if (now() - since >= HOUR_MS) {
      since = now();
      used = 0;
      said = false;
    }
    if (used < limit) {
      used += 1;
      return true;
    }
    if (!said) {
      said = true;
      log(`holder lookups: this instance reached its ceiling of ${limit} an hour; names and kinds read "not known"`);
    }
    return false;
  };
}

/** The instance's one count, which names and kinds share. */
export const mayLookUpOnChain = lookupCeiling();
