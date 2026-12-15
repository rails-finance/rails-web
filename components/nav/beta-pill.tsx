// The release-stage pill (H25, ui-jobs 769): an outlined "Beta" that is part
// of the Rails home link, under the mark on the rail from 768px (H1) and to
// its right in the phone header bar below it (H2). A label: no button role, no
// tab stop. Its look is shared with each explorer's badge (BetaBadge, ui-jobs
// 1036), which replaces it once every explorer carries its own.

export const BETA_PILL =
  "rounded-full border border-rb-300 px-1.5 text-[9px] font-semibold uppercase leading-[14px] tracking-wider text-rb-500 dark:border-rb-500";

export function BetaPill({ placement }: { placement: "rail" | "header" }) {
  return (
    <span className={BETA_PILL} data-beta-pill={placement} data-anatomy="H25">
      Beta
    </span>
  );
}
