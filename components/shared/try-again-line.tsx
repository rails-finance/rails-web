"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { TryAgain } from "@/components/shared/try-again";

/** A line for a read that did not answer, with the button that renders the page again.
 *  Some failed reads are asked again on each press, others only after half a minute or a minute, so a
 *  line that stands after a press says when to ask next. */
export function TryAgainLine({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [reading, start] = useTransition();
  const [asked, setAsked] = useState(false);
  return reading ? (
    <span role="status">Reading again…</span>
  ) : (
    <TryAgain
      ask={() => {
        setAsked(true);
        start(router.refresh);
      }}
    >
      {children}
      {asked && " Try again in a minute."}
    </TryAgain>
  );
}
