// The wait of a copy whose words rest on reads still on their way (ui-jobs 1244).

/** How long a copy waits for an event's reads. */
export const COPY_WAIT_SECONDS = 15;

/** The event's copy once its reads have answered, or as it stands when the
 *  wait is up. */
export async function wholeCopy(now: { readonly current: () => { text: string; whole: boolean } }): Promise<string> {
  const until = Date.now() + COPY_WAIT_SECONDS * 1000;
  // Twice whole: a part drawn by the first answer may make a read of its own.
  for (let was = false; ; ) {
    await new Promise((go) => setTimeout(go, 100));
    const { text, whole } = now.current();
    if ((whole && was) || Date.now() >= until) return text;
    was = whole;
  }
}
