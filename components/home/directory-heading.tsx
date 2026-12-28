import Link from "next/link";
import { countedChainNames } from "@/lib/home/counted-protocols";
import { ReadTimeLine } from "@/components/shared/read-time-line";

// The home directory's heading (S10, ui-jobs 507; wording ui-jobs 1040): the roster counted,
// "Explore N positions across Ethereum DeFi", at the home sections' heading size on the
// column's left edge. N is the all-time position count (getCoveredPositions), drawn over
// COUNTED_PROTOCOLS, which leaves testnet explorers out, so the scope phrase is true of it.
// The count is all-or-nothing: when any roster fails to resolve it is null and the heading
// drops the figure. N links to how the figures are counted (ui-jobs 785): the figure is the
// link's name, and "How the figures are counted" its description, a hidden span after the h2
// (aria-describedby reads hidden text), so the heading reads as one sentence and a straight
// read does not meet the description.

const COUNTED_SCOPE = countedChainNames();
const FIGURES_NOTE = "directory-figures-note";

/** The count in the logo's middle green: #52A83A in dark; in light a darker shade of it,
 *  3.77:1 on the off-white canvas where the logo value is 2.82:1. */
const COUNT_GREEN = "text-[#43912F] dark:text-[#52A83A]";

export function DirectoryHeading({ total, readAt = null }: { total: number | null; readAt?: number | null }) {
  const figure = total === null ? null : total.toLocaleString("en-US");
  return (
    <div className="mx-auto max-w-7xl px-4 pb-8" data-anatomy="S10">
      <h2 className="text-3xl font-semibold tracking-tight text-foreground" data-home-directory-heading="">
        Explore{" "}
        {figure && (
          <>
            <Link
              href="/about/figures"
              className={`tip-underline rounded-sm tabular-nums focus-ring ${COUNT_GREEN}`}
              aria-describedby={FIGURES_NOTE}
              data-anatomy="S3.3"
            >
              {figure}
            </Link>{" "}
          </>
        )}
        positions across {COUNTED_SCOPE} DeFi
      </h2>
      {figure && (
        <span id={FIGURES_NOTE} hidden>
          How the figures are counted
        </span>
      )}
      {figure && <ReadTimeLine at={readAt} verb="Counted" className="mt-2" />}
    </div>
  );
}
