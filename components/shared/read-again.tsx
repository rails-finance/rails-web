"use client";

// A page's failed read, with the button that asks the server for it again. A
// read that failed is not kept (lib/api/kept-read.ts), so the press makes a new one.

import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { TryAgain } from "@/components/shared/try-again";

export function ReadAgain({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [asking, start] = useTransition();
  return asking ? (
    <span role="status">Reading…</span>
  ) : (
    <TryAgain ask={() => start(() => router.refresh())}>{children}</TryAgain>
  );
}
