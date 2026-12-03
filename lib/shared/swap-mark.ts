// The swap mark (ui-jobs 960): lucide `arrow-down-up` in a 24 box, drawn
// turned 45°. The timeline's swap node (components/shared/spine-column.tsx)
// strokes its down arrow and its up arrow apart; the rail map draws both in
// one colour for the Swap router. Pure.

/** The down arrow's paths, then the up arrow's. */
export const SWAP_MARK_PATHS = {
  down: ["m3 16 4 4 4-4", "M7 20V4"],
  up: ["m21 8-4-4-4 4", "M17 4v16"],
} as const;
