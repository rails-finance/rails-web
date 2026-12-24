// A long answer asked for compressed (lib/shared/zipped-answer.ts), and unpacked
// here. A browser that cannot unpack it asks for it plain.

/** The query key that asks. */
export const ZIPPED = "zip";
export const ZIPPED_TYPE = "application/gzip";

export const canUnzip = (): boolean => typeof DecompressionStream !== "undefined";

/** The answer's JSON, whichever way it was sent. */
export async function jsonOf<T>(res: Response): Promise<T> {
  if (res.headers.get("content-type") !== ZIPPED_TYPE || !res.body) return (await res.json()) as T;
  return (await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json()) as T;
}
