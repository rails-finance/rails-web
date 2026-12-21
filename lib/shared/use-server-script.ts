"use client";

// An inline script in a client component renders only where it arrives in the
// server's HTML. React runs no script it mounts on the client, and in
// development it logs an error for each one. Each component that renders one
// does the script's work in its own layout or mount effect, so a client mount
// (a page rendered after its server read failed, a client navigation) leaves
// the script out.

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Whether to render the inline `<script>`: true on the server and while
 *  hydrating the server's HTML, false on a client mount and after hydration. */
export function useServerScript(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
}
