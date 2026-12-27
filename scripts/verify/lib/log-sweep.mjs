// Every log of one topic on one contract, in ranges the provider accepts.
// ----------------------------------------------------------------------------
// A provider refuses a wide `eth_getLogs` in one of two ways: -32005 (its limit
// on one answer, by range or by count) and -32602 with "Block range too large:
// maximum 1500 blocks". A stated maximum is used from then on; without one the
// refused range is halved. Either code without a word of a range or of too many
// results is another refusal: a rate limit throws ProviderRefused, a bad
// request throws a plain Error.
//
// `limit` caps the requests one sweep may send. A sweep that would pass it
// throws SweepTooLong before sending the rest, so a caller can report the
// check as not made. Any other error throws: a short answer is a failure.

export class SweepTooLong extends Error {}

/** The provider would not answer now (HTTP 429, or -32005 with no word of a
 *  range), so the caller reports the check as not made. */
export class ProviderRefused extends Error {}

const said = (e) => [e?.message, typeof e?.data === "string" ? e.data : JSON.stringify(e?.data ?? "")].join(" ");

/** Whether an RPC error refuses the range asked for, and the widest one it
 *  says it takes: null for any other error. */
export function rangeRefusal(error) {
  if (error?.code !== -32005 && error?.code !== -32602) return null;
  const words = said(error);
  const max = /maximum (?:of )?([\d,]+) blocks|exceeds the ([\d,]+)-block limit/i.exec(words);
  if (!max && !/\brange\b|more than [\d,]+ (?:results|logs)/i.test(words)) return null;
  return { max: max ? Number((max[1] ?? max[2]).replace(/,/g, "")) : null };
}

/** The logs of `topic0` on `address` in [from, to], in requests of at most
 *  `chunk` blocks. `fetcher` sends one request, as `fetch` does. */
export async function sweepLogs(fetcher, url, { address, topic0, from, to, chunk, limit = 400 }) {
  const out = [];
  let width = chunk;
  let sent = 0;
  for (let lo = from; lo <= to; ) {
    const left = Math.ceil((to - lo + 1) / width);
    if (sent + left > limit)
      throw new SweepTooLong(
        `${address} needs ${(sent + left).toLocaleString("en-US")} reads of ${width.toLocaleString("en-US")} blocks, over the ${limit} a sweep may send`,
      );
    const hi = Math.min(lo + width - 1, to);
    sent++;
    const res = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getLogs",
        params: [{ address, topics: [topic0], fromBlock: `0x${lo.toString(16)}`, toBlock: `0x${hi.toString(16)}` }],
      }),
    });
    if (res.status === 429) throw new ProviderRefused(`eth_getLogs [${lo},${hi}] on ${address}: HTTP 429`);
    const j = await res.json();
    const refused = rangeRefusal(j.error);
    const asked = hi - lo + 1;
    if (refused && asked > 1) {
      const half = Math.floor(asked / 2);
      width = refused.max && refused.max < asked ? refused.max : half;
      continue;
    }
    if (j.error?.code === -32005 && !refused)
      throw new ProviderRefused(`eth_getLogs [${lo},${hi}] on ${address}: error -32005`);
    if (j.error || !Array.isArray(j.result))
      throw new Error(`eth_getLogs [${lo},${hi}] on ${address}: error ${j.error?.code ?? res.status}`);
    for (const l of j.result) {
      const b = parseInt(l.blockNumber, 16);
      if (b < lo || b > hi) throw new Error(`eth_getLogs: a log at ${b} outside [${lo},${hi}]`);
      if (l.address.toLowerCase() !== address.toLowerCase() || l.topics[0] !== topic0) continue;
      out.push(l);
    }
    lo = hi + 1;
  }
  return out;
}
