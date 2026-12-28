/** The longest a page waits for two reads in turn, and the least the second has of it. */
export const TWO_STEPS_MS = 20_000;
export const SECOND_STEP_MS = 5_000;

/** Called as the first of two reads starts; gives the second's wait as it starts. */
export function secondWait(now: () => number = Date.now): () => number {
  const until = now() + TWO_STEPS_MS;
  return () => Math.max(SECOND_STEP_MS, until - now());
}

/** `read`'s answer, or `instead()` once `ms` have passed; `goesOn` is then
 *  given the read, which has not ended and whose failure is caught. */
export async function withinWait<T>(
  read: Promise<T>,
  instead: () => T | Promise<T>,
  ms: number,
  goesOn?: (rest: Promise<unknown>) => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = Symbol("late");
  const limit = new Promise<typeof late>((resolve) => {
    timer = setTimeout(() => resolve(late), ms);
  });
  try {
    const first = await Promise.race([read, limit]);
    if (first !== late) return first as T;
    goesOn?.(read.catch(() => undefined));
    return instead();
  } finally {
    clearTimeout(timer);
  }
}
