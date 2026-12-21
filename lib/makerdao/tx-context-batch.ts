// The vault page's transaction contexts asked in batches: one request carries
// up to TX_CONTEXT_BATCH_MAX transactions, and the route reads them at most
// TX_CONTEXT_BATCH_CONCURRENCY at a time, the most a browser sends to one host
// at once. A transaction that fails reads as null and leaves the rest of its
// batch. Import-free, so the unit tests load it.

/** The most transactions one request carries. */
export const TX_CONTEXT_BATCH_MAX = 20;
/** How many of a batch's transactions the route reads at once. */
export const TX_CONTEXT_BATCH_CONCURRENCY = 6;
/** The query a batch keeps under, so the URL stays well inside an edge's limit. */
export const TX_CONTEXT_BATCH_CHARS = 6000;
/** The most addresses one transaction's read names (the single route's cap). */
export const TX_CONTEXT_ADDRESSES_MAX = 8;

export interface TxContextItem {
  tx: string;
  addresses: string[];
}

const TX = /^0x[0-9a-f]{64}$/;
const ADDRESS = /^0x[0-9a-f]{40}$/;

/** `tx:addr,addr;tx;…`, lower case. */
export function encodeTxContextItems(items: readonly TxContextItem[]): string {
  return items.map((i) => (i.addresses.length ? `${i.tx}:${i.addresses.join(",")}` : i.tx)).join(";");
}

/** The batch a query names; null where it is empty, too long or malformed. */
export function parseTxContextItems(param: string | null): TxContextItem[] | null {
  if (!param) return null;
  const items: TxContextItem[] = [];
  for (const part of param.toLowerCase().split(";")) {
    const [tx, addrs = ""] = part.split(":");
    const addresses = addrs.split(",").filter(Boolean);
    if (!TX.test(tx) || addresses.length > TX_CONTEXT_ADDRESSES_MAX || !addresses.every((a) => ADDRESS.test(a)))
      return null;
    items.push({ tx, addresses });
  }
  return items.length > 0 && items.length <= TX_CONTEXT_BATCH_MAX ? items : null;
}

/** The items in batches of at most TX_CONTEXT_BATCH_MAX, each query under TX_CONTEXT_BATCH_CHARS. */
export function txContextBatches(items: readonly TxContextItem[]): TxContextItem[][] {
  const out: TxContextItem[][] = [];
  let cur: TxContextItem[] = [];
  for (const item of items) {
    const next = [...cur, item];
    if (
      cur.length > 0 &&
      (next.length > TX_CONTEXT_BATCH_MAX || encodeTxContextItems(next).length > TX_CONTEXT_BATCH_CHARS)
    ) {
      out.push(cur);
      cur = [item];
    } else cur = next;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** `read` over `items`, at most `limit` at once; a read that throws gives null. */
export async function readEachLimited<T, R>(
  items: readonly T[],
  limit: number,
  read: (item: T) => Promise<R>,
): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await read(items[i]);
      } catch {
        out[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** The key a batch's answer files an item under. */
export const txContextKey = (i: TxContextItem) => `${i.tx}|${i.addresses.join(",")}`;

/** A batch's answers by key. The items `read` left without an answer go again
 *  after 1.5 s and then 3 s, the single route's retries; an item still without
 *  one after that is absent. `read` answers null where its request failed
 *  whole (fetchJson has retried it). */
export async function readTxBatchWithRetry<C>(
  batch: readonly TxContextItem[],
  read: (items: readonly TxContextItem[]) => Promise<Record<string, C | null> | null>,
  wait: (ms: number) => Promise<unknown>,
): Promise<Map<string, C>> {
  const got = new Map<string, C>();
  let left = [...batch];
  for (let attempt = 0; attempt < 3 && left.length > 0; attempt++) {
    if (attempt > 0) await wait(1500 * attempt);
    const answer = await read(left);
    if (answer == null) break;
    for (const item of left) {
      const c = answer[txContextKey(item)];
      if (c != null) got.set(txContextKey(item), c);
    }
    left = left.filter((item) => !got.has(txContextKey(item)));
  }
  return got;
}
