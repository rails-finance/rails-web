"use client";

// What a component does once it has left the page. React mounts one twice in
// development, and that is no leaving.

import { useEffect, useRef } from "react";

export function useOnLeave(leave: () => void): void {
  const here = useRef(false);
  const run = useRef(leave);
  useEffect(() => {
    run.current = leave;
  });
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      queueMicrotask(() => !here.current && run.current());
    };
  }, []);
}
