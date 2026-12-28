// The fetch options of a GET of the api kept for `seconds`: no answer older
// than that is served.
//
// Next's fetch cache serves an answer past its `revalidate` to one more reader,
// whatever its age, while it asks again, and Vercel keeps it across deployments.
// So the interval's number goes into the key, as a header the api ignores: the
// next interval looks for an entry that is not there and waits for the read. A
// read that fails is not kept.

/** The longest a page waits for a read. */
export const READ_WAIT_MS = 15_000;

export const keptRead = (seconds: number, now = Date.now()): RequestInit => ({
  next: { revalidate: seconds },
  headers: { "X-Rails-Kept": `${seconds}:${Math.floor(now / (seconds * 1000))}` },
  signal: AbortSignal.timeout(READ_WAIT_MS),
});
