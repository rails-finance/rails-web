"use client";

// A read that threw past every loader's catch lands here instead of Next's
// default error page (rails-ops ui-jobs 461). The look is RouteNotFound's body
// (components/shared/route-not-found.tsx). Retry reads the page again: `reset`
// alone redraws the answer that failed.

import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  useEffect(() => {
    console.error("page render failed:", error);
  }, [error]);
  return (
    <div className="py-8">
      <div className="py-12 text-center text-sm text-rb-500" data-page-error="" data-anatomy="H18">
        <p>
          This page could not be read.{" "}
          <button type="button" onClick={retry} className="text-rb-700 underline underline-offset-4 dark:text-rb-300">
            Retry
          </button>
        </p>
      </div>
    </div>
  );
}
