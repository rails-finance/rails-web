// An explorer's beta badge (app-anatomy H25; rails-ops TO-DO-ui-jobs 1036): an
// outlined "Beta", never filled, shown while the explorer's coverage cells hold
// a gap. The hover text names what is missing. A label: no button role, no tab
// stop.

const BETA_PILL =
  "rounded-full border border-rb-300 text-[9px] font-semibold uppercase leading-[14px] text-rb-500 dark:border-rb-500";
const ROOMY = "px-1.5 tracking-wider";
/** The side panel's two columns leave a long name little room beside it (ui-jobs 1297). */
const TIGHT = "px-1 tracking-normal";

export function BetaBadge({
  note,
  placement,
}: {
  note: string;
  placement: "chooser" | "directory" | "heading" | "coverage";
}) {
  return (
    <span
      className={`shrink-0 ${BETA_PILL} ${placement === "chooser" ? TIGHT : ROOMY}`}
      title={note}
      data-beta-badge={placement}
      data-anatomy="H25"
    >
      Beta
    </span>
  );
}

/** The badge as the coverage legend's sample (ui-jobs 1036): the same pill,
 *  with no hover text, since it stands for every badge in the matrix above. */
export function BetaLegendTag() {
  return (
    <span className={`shrink-0 ${BETA_PILL} ${ROOMY}`} data-beta-legend-tag="">
      Beta
    </span>
  );
}

/** The testnet pill on a directory tile or a chooser row (ui-jobs 1040): H3.1's
 *  filled pill (protocol-page-heading.tsx, the muted status tag, C6), so "Testnet"
 *  has one look across the site, at 16px tall to stand level with the beta
 *  badge (14px line + its 1px border). On an explorer whose chain is a testnet
 *  (`testnet: true` in lib/shared/chains.ts), shown only under "Include
 *  testnets" (H20). */
export function TestnetBadge({ chain, placement }: { chain: string; placement: "chooser" | "directory" }) {
  return (
    <span
      className="shrink-0 rounded-xs bg-rb-300 px-1.5 text-[11px] font-semibold leading-4 text-foreground/70 dark:bg-rb-700"
      title={`On ${chain}, a test network`}
      data-testnet-pill={placement}
    >
      Testnet
    </span>
  );
}
