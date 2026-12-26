// A route's answer for several past blocks (`blocks=` in place of `block=`),
// each the route's own answer for that block (rails-ops
// reference/lifetime-price-chart.md, "The liquidation price's reads").
//
// RULES.
// - Each block is the route's own read of it, from rails-server's store, which is
//   keyed by block: one it holds is not read from the chain again in another
//   group. Aave V4's route reads the chain where the store does not answer in
//   time; LlamaLend's does so only for `start=1`, which no group asks for.
// - Where the route names a `whole` (rails-server's at-block health reads), the
//   blocks go to rails-server in one request, which answers the ones it holds
//   first. A server without `blocks=` refuses it, and the blocks are asked for
//   one by one; one that failed is not asked again here.
// - A block that fails answers null and the others keep theirs. One the route
//   refuses for good (400, 404) is named in `refused` too.
// - No block is started after STOP_STARTING_MS, and the answer leaves by
//   ANSWER_BY_MS with what is done, the rest null: the browser gives up at 25 s
//   (lib/shared/level-reads.ts). The code assumes the function may run that long.
// - An answer with a null in it, or an incomplete state, is not cached. A whole one takes the shortest
//   life its blocks' answers name, and none where one of them names none.
//
// SERVER-ONLY.

import { NextRequest } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { proxyCacheControl } from "@/lib/api/proxy-cache";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { GROUP_BLOCKS, parseBlocks, type GroupedAnswer } from "@/lib/shared/grouped-blocks";

const STOP_STARTING_MS = 15_000;
const ANSWER_BY_MS = 20_000;

export interface GroupClock {
  stopStartingMs?: number;
  answerByMs?: number;
}

/** A rails-server at-block read: its path under /api/at-block and its
 *  parameters without the block. */
export interface AtBlockRead {
  path: string;
  params: URLSearchParams;
}

const atBlockUrl = ({ path, params }: AtBlockRead, name: "block" | "blocks", value: string) =>
  `${process.env.RAILS_API_URL}/api/at-block/${path}?${params}&${name}=${value}`;

/** rails-server's answer to the read at one block. */
export const readAtBlock = (request: NextRequest, read: AtBlockRead, block: number): Promise<Response> =>
  fetch(atBlockUrl(read, "block", String(block)), createAuthFetchOptions(undefined, readerIpFromRequest(request)));

/** The read at every block of the group, in one request; null where the server
 *  takes no `blocks=`. */
async function readTogether(
  request: NextRequest,
  read: AtBlockRead,
  names: readonly string[],
  answerByMs: number,
): Promise<Response | null> {
  const none = (status: number) =>
    Response.json(
      { reads: Object.fromEntries(names.map((n) => [n, null])) },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  try {
    const res = await fetch(atBlockUrl(read, "blocks", names.join(",")), {
      ...createAuthFetchOptions(undefined, readerIpFromRequest(request)),
      signal: AbortSignal.timeout(answerByMs),
    });
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok) {
      console.error(`Backend API error: ${res.status} ${res.statusText}`);
      return none(502);
    }
    const { reads } = (await res.json()) as { reads?: Record<string, unknown> };
    if (!reads) return null;
    const answer: GroupedAnswer = { reads: Object.fromEntries(names.map((n) => [n, reads[n] ?? null])) };
    const missed = Object.values(answer.reads).some((x) => x == null);
    return Response.json(answer, { headers: missed ? { "Cache-Control": "no-store" } : proxyCacheControl(res) });
  } catch (error) {
    console.error(`Grouped read, ${read.path}:`, error);
    return none(502);
  }
}

const lifeOf = (cache: string): number => Number(/(?:s-maxage|max-age)=(\d+)/.exec(cache)?.[1] ?? 0);

/** The answer to a request that names `blocks`, null where it names none and
 *  is the route's own to answer. `one` answers it for a block; at most `atOnce`
 *  run together. */
export async function answerBlocks(
  request: NextRequest,
  atOnce: number,
  one: (request: NextRequest) => Promise<Response>,
  {
    stopStartingMs = STOP_STARTING_MS,
    answerByMs = ANSWER_BY_MS,
    whole,
  }: GroupClock & { whole?: (q: URLSearchParams) => AtBlockRead | null } = {},
): Promise<Response | null> {
  const began = Date.now();
  const raw = request.nextUrl.searchParams.get("blocks");
  if (raw == null) return null;
  const picks = parseBlocks(raw);
  if (!picks) return Response.json({ error: `blocks names 1 to ${GROUP_BLOCKS} blocks` }, { status: 400 });

  const read = process.env.RAILS_API_URL ? whole?.(request.nextUrl.searchParams) : null;
  if (read && picks.every((p) => !p.tx)) {
    const together = await readTogether(
      request,
      read,
      picks.map((p) => p.name),
      answerByMs,
    );
    if (together) return together;
  }

  const bodies = new Map<string, unknown>();
  const caches: (string | null)[] = [];
  const refused: string[] = [];
  let settled = true;
  let left = false;
  let next = 0;
  const worker = async () => {
    while (next < picks.length && !left && Date.now() - began < stopStartingMs) {
      const { name, block, tx, log, kind } = picks[next++];
      const url = new URL(request.url);
      url.searchParams.delete("blocks");
      url.searchParams.set("block", block);
      if (tx) url.searchParams.set("tx", tx);
      if (log) url.searchParams.set("log", log);
      if (kind) url.searchParams.set("kind", kind);
      try {
        const res = await one(new NextRequest(url, { headers: request.headers }));
        if (!left && (res.status === 400 || res.status === 404)) refused.push(name);
        const body = res.ok ? ((await res.json()) as { chainStale?: boolean; complete?: boolean } | null) : null;
        // `chainStale` is a route's 200 for a read that failed.
        if (body == null || body.chainStale || left) continue;
        bodies.set(name, body);
        // An Aave V3 family's state whose settings or prices are not in yet.
        if (body.complete === false) settled = false;
        caches.push(res.headers.get("cache-control"));
      } catch (error) {
        console.error(`Grouped read, block ${name}:`, error);
      }
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(Array.from({ length: Math.min(atOnce, picks.length) }, worker)),
    new Promise<void>((go) => (timer = setTimeout(go, answerByMs))),
  ]);
  clearTimeout(timer);
  left = true;

  const answer: GroupedAnswer = {
    reads: Object.fromEntries(picks.map((p) => [p.name, bodies.get(p.name) ?? null])),
    ...(refused.length ? { refused: [...refused] } : {}),
  };
  if (bodies.size < picks.length)
    // With no block answered at all the group failed.
    return Response.json(answer, {
      status: bodies.size + refused.length === 0 ? 502 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  const named = caches.filter((c): c is string => !!c);
  if (!settled) return Response.json(answer, { headers: { "Cache-Control": "no-store" } });
  if (named.length < caches.length) return Response.json(answer);
  const cache = named.reduce((a, b) => (lifeOf(b) < lifeOf(a) ? b : a));
  return Response.json(answer, { headers: { "Cache-Control": cache } });
}
