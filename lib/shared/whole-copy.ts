// The wait of a copy whose words rest on reads still on their way (ui-jobs 1244).

/** How long a copy waits for an event's reads. */
export const COPY_WAIT_SECONDS = 15;

/** The event's copy once its reads have answered, or as it stands when the
 *  wait is up. */
export async function wholeCopy(now: { readonly current: () => { text: string; whole: boolean } }): Promise<string> {
  const until = Date.now() + COPY_WAIT_SECONDS * 1000;
  for (;;) {
    await new Promise((go) => setTimeout(go, 100));
    const { text, whole } = now.current();
    if (whole || Date.now() >= until) return text;
  }
}
