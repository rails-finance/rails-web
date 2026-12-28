// A read kept in Next's data cache under the hour as well as its arguments.
// ----------------------------------------------------------------------------
// `revalidate` alone sets no age limit: past it, the next reader gets the old
// answer, whatever its age, while a new one is read behind it. With the hour's
// number in the key, the first reader of an hour waits for the read, and no
// answer older than an hour is served. Within the hour `revalidate` works as before.
//
// Each list's hour starts at its own minute, set by its name, so the lists do
// not all roll over together.
//
// SERVER-ONLY.

import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { keptHour } from "@/lib/api/kept-hour";
import { READ_WAIT_MS } from "@/lib/api/kept-read";
import { withinWait } from "@/lib/api/within-wait";

/** `read`, kept by `name`, `version`, its arguments and the hour. */
export const keptHourly =
  <A extends unknown[], R>(
    name: string,
    read: (...args: A) => Promise<R>,
    { version, revalidate }: { version: string; revalidate: number },
  ) =>
  (...args: A): Promise<R> =>
    unstable_cache(read, [name, version, keptHour([name, ...args].join(":"))], { revalidate })(...args);

/** A page's wait: `ms` from here for the reads begun together, each with what stands
 *  in for it once that is up. A read goes on after the response, for the next reader. */
export function readerWait(ms: number = READ_WAIT_MS) {
  const until = Date.now() + ms;
  return <T>(read: Promise<T>, instead: () => T | Promise<T>): Promise<T> =>
    withinWait(read, instead, Math.max(0, until - Date.now()), (rest) => {
      try {
        after(() => rest);
      } catch {
        // No request to outlive.
      }
    });
}

/** The same for one read. */
export const forReader = <T>(read: Promise<T>, instead: () => T | Promise<T>): Promise<T> =>
  readerWait()(read, instead);
