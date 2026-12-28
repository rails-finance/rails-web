/* Which live notes a page's head slot must hold, may hold and must not, from
 * the sides an account holds (verify-aave-family-rate-step.mjs, check 2). */

/** A live move below this rounds to 0.00 points and draws no note, in points. */
export const FLAT_PP = 0.005;
/** How far a rate may move between the page's live read and the script's own,
 *  in points: check 2d's tolerance. */
export const READ_APART_PP = 0.05;

/** `sides`: the held sides with an earlier rate, each `{ id, movePp, aboveFloor }`,
 *  `movePp` unrounded. `head`: the ids of the head rows drawn. `sameRead`: the
 *  sides are from the live read the page drew from, so a move near FLAT_PP is
 *  decided; from another read it may fall on either side.
 *
 *  `missing`: a row the page owes. `flat`: a row whose move rounds to 0.00
 *  points. `faults`: a row for a side below the floor, or that is not held. */
export function headNotes(sides, head, sameRead) {
  const byId = new Map(sides.map((s) => [s.id, s]));
  const move = (s) => Math.abs(s.movePp);
  const least = sameRead ? FLAT_PP : FLAT_PP + READ_APART_PP;
  const owed = sides.filter((s) => s.aboveFloor && move(s) >= least);
  const undecided = sameRead ? [] : sides.filter((s) => s.aboveFloor && move(s) < least);
  return {
    owed: owed.map((s) => s.id),
    undecided: undecided.map((s) => s.id),
    missing: owed.filter((s) => !head.includes(s.id)).map((s) => s.id),
    flat: sameRead ? head.filter((id) => byId.get(id)?.aboveFloor && move(byId.get(id)) < FLAT_PP) : [],
    faults: head.filter((id) => !byId.get(id)?.aboveFloor),
  };
}
