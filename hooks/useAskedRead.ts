"use client";

// A read made once, when something on the page asks for it. A failed one stands
// until it is asked for again.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface AskedRead<T> {
  got: T | null;
  read: "idle" | "reading" | "failed" | "done";
  /** Starts the read, if none was made. */
  ask: () => void;
  /** Starts it, or makes a failed one again. */
  retry: () => void;
}

export function useAskedRead<T>(load: () => Promise<T>): AskedRead<T> {
  const [state, setState] = useState<Pick<AskedRead<T>, "got" | "read">>({ got: null, read: "idle" });
  const at = useRef<AskedRead<T>["read"]>("idle");
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  const start = useCallback((from: readonly AskedRead<T>["read"][]) => {
    if (!from.includes(at.current)) return;
    const put = (read: AskedRead<T>["read"], got: T | null = null) => {
      at.current = read;
      setState({ read, got });
    };
    put("reading");
    latest.current().then(
      (got) => put("done", got),
      (err) => {
        console.warn("The history was not read:", err);
        put("failed");
      },
    );
  }, []);
  const ask = useCallback(() => start(["idle"]), [start]);
  const retry = useCallback(() => start(["idle", "failed"]), [start]);
  return useMemo(() => ({ ...state, ask, retry }), [state, ask, retry]);
}
