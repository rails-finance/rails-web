// JSON-RPC batching that keeps each POST under a byte budget (ui-jobs 933).
// ----------------------------------------------------------------------------
// viem's `http` batching caps a batch by call count only, and viem 2.33 has no
// fetch hook, so this is the batch client's transport in its place. Calls
// arriving within `wait` ms are queued, up to `batchSize` per batch, as viem
// does. Each batch is cut into consecutive chunks whose JSON body stays within
// `maxBodyBytes` (a single call over the budget goes alone), the chunks are
// POSTed together, and the answers are matched to their calls by id.
//
// A chunk answered HTTP 413 is halved and each half sent again, down to single
// calls; a single call refused 413 throws. Any other failure (an HTTP error, a
// timeout on the headers or the body, a network error) rejects the calls in
// the POST it hit and no others, at any depth of the halving.
// Errors are viem's classes with viem's fields (`status`, `code`), so the
// retry and rate-limit layers above treat them as they treat `http`'s.
//
// Imports nothing through `@/` and is not server-only, so a test loads it
// directly.

import {
  HttpRequestError,
  RpcRequestError,
  TimeoutError,
  createTransport,
  stringify,
  type EIP1193RequestFn,
  type Transport,
} from "viem";

type RpcCall = {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: unknown;
};

interface RpcAnswer {
  id?: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const bytesOf = (s: string): number => Buffer.byteLength(s, "utf8");

/** One server log line for a POST that failed with an HTTP 5xx or a timeout.
 *  Host only: the URL carries the provider key. Written so a day of production
 *  logs shows whether the gateway's failures hit single calls or batches
 *  (ui-jobs 959, to decide 943). */
function logFailedPost(url: string, calls: number, bytes: number, startedAt: number, outcome: number | "timeout") {
  let host = "unknown";
  try {
    host = new URL(url).host;
  } catch {}
  console.warn(
    `[chain-post-failed] host=${host} calls=${calls} bytes=${bytes} ms=${Math.round(performance.now() - startedAt)} status=${outcome}`,
  );
}

/** Consecutive chunks of `items` whose JSON array body (each item's
 *  `bodyOf`) is at most `maxBytes`; an item over the budget on its own is a
 *  chunk of one. Throws if an item cannot be serialised. */
export function splitByBytes<T>(items: T[], maxBytes: number, bodyOf: (item: T) => unknown = (i) => i): T[][] {
  const chunks: T[][] = [];
  let chunk: T[] = [];
  let size = 2; // the brackets
  for (const item of items) {
    const n = bytesOf(stringify(bodyOf(item)));
    const added = chunk.length ? n + 1 : n; // a comma between items
    if (chunk.length && size + added > maxBytes) {
      chunks.push(chunk);
      chunk = [];
      size = 2;
    }
    size += chunk.length ? n + 1 : n;
    chunk.push(item);
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}

export interface ByteBatchOptions {
  /** Most calls in one batch before it is sent. */
  batchSize: number;
  /** How long the first call of a batch waits for others, in ms. */
  wait: number;
  /** Most bytes in one POST body. */
  maxBodyBytes: number;
  /** Per-POST timeout in ms. */
  timeout?: number;
}

/** What one call got back: its JSON-RPC answer, or the error that stopped it. */
type Outcome = { answer: RpcAnswer } | { error: unknown };

/** POST `calls` as one JSON-RPC array, halving on a 413. Never rejects: one
 *  outcome per call, in call order, so a failure anywhere in the halving tree
 *  stays with the calls it reached. The timeout covers the body read too, so a
 *  healthy answer slower than `timeout` fails, where viem's `http` stops timing
 *  at the headers (ruled on ui-jobs 933). */
async function postChunk(url: string, calls: RpcCall[], timeout: number): Promise<Outcome[]> {
  const fail = (error: unknown): Outcome[] => calls.map(() => ({ error }));
  const signal = AbortSignal.timeout(timeout);
  const startedAt = performance.now();
  const body = stringify(calls);
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal,
    });
    if (response.status === 413 && calls.length > 1) {
      // Release the connection before the halves go out.
      await response.body?.cancel().catch(() => {});
      const half = Math.ceil(calls.length / 2);
      const [a, b] = await Promise.all([
        postChunk(url, calls.slice(0, half), timeout),
        postChunk(url, calls.slice(half), timeout),
      ]);
      return [...a, ...b];
    }
    text = await response.text();
  } catch (error) {
    if (signal.aborted) {
      logFailedPost(url, calls.length, bytesOf(body), startedAt, "timeout");
      return fail(new TimeoutError({ body: calls, url }));
    }
    return fail(new HttpRequestError({ body: calls, cause: error as Error, url }));
  }
  let data: unknown;
  try {
    data = JSON.parse(text || "{}");
  } catch (error) {
    if (response.ok) return fail(new HttpRequestError({ body: calls, cause: error as Error, url }));
    data = { error: text };
  }
  if (response.status >= 500) logFailedPost(url, calls.length, bytesOf(body), startedAt, response.status);
  if (!response.ok) {
    const details = (data as { error?: unknown })?.error;
    return fail(
      new HttpRequestError({
        body: calls,
        details: details ? stringify(details) : response.statusText,
        headers: response.headers,
        status: response.status,
        url,
      }),
    );
  }
  if (!Array.isArray(data)) {
    // One error body for the whole batch: every call in it carries that error.
    const error = (data as RpcAnswer)?.error ?? { code: -32603, message: "batch answered without an array" };
    return calls.map((c) => ({ answer: { id: c.id, error } }));
  }
  const byId = new Map((data as RpcAnswer[]).map((a) => [a?.id, a]));
  return calls.map((c): Outcome => {
    const answer = byId.get(c.id);
    if (answer) return { answer };
    return { error: new HttpRequestError({ body: c, details: "no answer for this call's id", url }) };
  });
}

/** A transport for `url` that queues calls into batches by count and wait, as
 *  viem's `http` does, then sends each batch as POSTs under a byte budget,
 *  settled per call. Each call is sent once: retries belong to the layers
 *  wrapped around it. */
export function byteBatchedHttp(url: string, options: ByteBatchOptions): Transport {
  const { batchSize, wait, maxBodyBytes, timeout = 10_000 } = options;
  return () => {
    let nextId = 1;
    let queue: { call: RpcCall; resolve: (a: RpcAnswer) => void; reject: (e: unknown) => void }[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const send = (batch: typeof queue) => {
      try {
        for (const chunk of splitByBytes(batch, maxBodyBytes, (p) => p.call)) {
          postChunk(
            url,
            chunk.map((p) => p.call),
            timeout,
          ).then(
            (outcomes) =>
              chunk.forEach((p, i) => {
                const o = outcomes[i];
                if ("answer" in o) p.resolve(o.answer);
                else p.reject(o.error);
              }),
            (error) => chunk.forEach((p) => p.reject(error)),
          );
        }
      } catch (error) {
        // A call that cannot be serialised fails the whole batch.
        for (const p of batch)
          p.reject(new HttpRequestError({ body: { calls: batch.length }, cause: error as Error, url }));
      }
    };

    const flush = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      const batch = queue;
      queue = [];
      if (batch.length) send(batch);
    };

    return createTransport(
      {
        key: "http",
        name: "HTTP JSON-RPC, byte-budget batches",
        type: "http",
        retryCount: 0,
        timeout,
        request: (async ({ method, params }: { method: string; params?: unknown }) => {
          const call: RpcCall = { jsonrpc: "2.0", id: nextId++, method, params };
          const answer = await new Promise<RpcAnswer>((resolve, reject) => {
            if (queue.length >= batchSize) flush();
            queue.push({ call, resolve, reject });
            if (!timer) timer = setTimeout(flush, wait);
          });
          if (answer.error) throw new RpcRequestError({ body: { method, params }, error: answer.error, url });
          return answer.result;
        }) as EIP1193RequestFn,
      },
      { url },
    );
  };
}
