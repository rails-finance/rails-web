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
// calls; a single call refused 413 throws. Any other failure of a chunk (an
// HTTP error, a timeout, a network error) rejects that chunk's calls only.
// Errors are viem's own classes with viem's fields (`status`, `code`), so the
// retry and rate-limit layers above treat them as they treat `http`'s.
//
// Imports nothing through `@/` and is not server-only, so a test loads it
// directly.

import {
  HttpRequestError,
  RpcRequestError,
  TimeoutError,
  createTransport,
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

/** Consecutive chunks of `items` whose JSON array body is at most `maxBytes`;
 *  an item over the budget on its own is a chunk of one. */
export function splitByBytes<T>(items: T[], maxBytes: number): T[][] {
  const chunks: T[][] = [];
  let chunk: T[] = [];
  let size = 2; // the brackets
  for (const item of items) {
    const n = bytesOf(JSON.stringify(item));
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

/** POST `calls` as one JSON-RPC array, halving on a 413. Answers in any order. */
async function postChunk(url: string, calls: RpcCall[], timeout: number): Promise<RpcAnswer[]> {
  const body = JSON.stringify(calls);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    if ((error as { name?: string })?.name === "TimeoutError") throw new TimeoutError({ body: calls, url });
    throw new HttpRequestError({ body: calls, cause: error as Error, url });
  }
  if (response.status === 413 && calls.length > 1) {
    const half = Math.ceil(calls.length / 2);
    const [a, b] = await Promise.all([
      postChunk(url, calls.slice(0, half), timeout),
      postChunk(url, calls.slice(half), timeout),
    ]);
    return [...a, ...b];
  }
  const text = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(text || "{}");
  } catch (error) {
    if (response.ok) throw new HttpRequestError({ body: calls, cause: error as Error, url });
    data = { error: text };
  }
  if (!response.ok) {
    const details = (data as { error?: unknown })?.error;
    throw new HttpRequestError({
      body: calls,
      details: details ? JSON.stringify(details) : response.statusText,
      headers: response.headers,
      status: response.status,
      url,
    });
  }
  if (!Array.isArray(data)) {
    // One error body for the whole batch: every call in it carries that error.
    const error = (data as RpcAnswer)?.error ?? { code: -32603, message: "batch answered without an array" };
    return calls.map((c) => ({ id: c.id, error }));
  }
  return data as RpcAnswer[];
}

/** A transport for `url` that batches as viem's `http` does, under a byte
 *  budget per POST. Each call is sent once: retries belong to the layers
 *  wrapped around it. */
export function byteBatchedHttp(url: string, options: ByteBatchOptions): Transport {
  const { batchSize, wait, maxBodyBytes, timeout = 10_000 } = options;
  return () => {
    let nextId = 1;
    let queue: { call: RpcCall; resolve: (a: RpcAnswer) => void; reject: (e: unknown) => void }[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const send = (batch: typeof queue) => {
      for (const chunk of splitByBytes(batch, maxBodyBytes)) {
        postChunk(
          url,
          chunk.map((p) => p.call),
          timeout,
        ).then(
          (answers) => {
            const byId = new Map(answers.map((a) => [a.id, a]));
            for (const p of chunk) {
              const answer = byId.get(p.call.id);
              if (answer) p.resolve(answer);
              else p.reject(new HttpRequestError({ body: p.call, details: "no answer for this call's id", url }));
            }
          },
          (error) => {
            for (const p of chunk) p.reject(error);
          },
        );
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
