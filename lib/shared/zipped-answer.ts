// A long answer sent compressed. SERVER-ONLY. A function on Vercel may answer
// with 4.5 MB, counted as it is sent. Next takes `Content-Encoding` off a
// route's answer, so the browser does not unpack this one: the page asks for
// it with `ZIPPED` and unpacks it (lib/api/fetch-zipped.ts).

import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { ZIPPED, ZIPPED_TYPE } from "@/lib/api/fetch-zipped";
import { respondWith, type ProxyAnswer } from "@/lib/shared/proxy-answer";

const zip = promisify(gzip);

/** The route's Response, compressed where the request asked for that and the
 *  read answered. */
export async function respondZipped(asked: URLSearchParams, answer: ProxyAnswer<unknown>): Promise<Response> {
  if (!answer.ok || asked.get(ZIPPED) !== "1") return respondWith(answer);
  const body = new Uint8Array(await zip(JSON.stringify(answer.body)));
  return new Response(body, { headers: { ...answer.headers, "Content-Type": ZIPPED_TYPE } });
}
