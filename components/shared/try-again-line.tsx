"use client";

import { useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { TryAgain } from "@/components/shared/try-again";

/** A line for a read that did not answer, with the button that renders the page again. */
export function TryAgainLine({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [reading, start] = useTransition();
  return reading ? (
    <span role="status">Reading again…</span>
  ) : (
    <TryAgain ask={() => start(router.refresh)}>{children}</TryAgain>
  );
}
