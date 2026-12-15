// An explorer's beta badge (app-anatomy H25; rails-ops TO-DO-ui-jobs 1036): an
// outlined "Beta", never filled, shown while the explorer's coverage cells hold
// a gap. The hover text names what is missing. A label: no button role, no tab
// stop.

const BETA_PILL =
  "rounded-full border border-rb-300 px-1.5 text-[9px] font-semibold uppercase leading-[14px] tracking-wider text-rb-500 dark:border-rb-500";

export function BetaBadge({ note, placement }: { note: string; placement: "chooser" | "directory" | "heading" }) {
  return (
    <span className={`shrink-0 ${BETA_PILL}`} title={note} data-beta-badge={placement} data-anatomy="H25">
      Beta
    </span>
  );
}
