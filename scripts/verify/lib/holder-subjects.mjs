// The Liquity V2 wallets verify-holder-strip.mjs opens, found from the first
// page of open Troves at run time: which wallet holds what changes by the day.
//
//   const { found, tried } = await findHolders({ read });
//
//   read(path)  answers the JSON of a GET on the site, or throws.
//   found       { band, one, pair }: a wallet each, or null.
//                 band  { owner, branches, ended, total }: open Troves on two
//                       branches or more, 20 Troves at most in all
//                 one   an address: one Trove, open, and nothing else
//                 pair  an address: one open Trove, one closed, nothing else
//   tried       how many wallets were asked about, for the INCOMPLETE line.
//
// The listing's rows name each Trove's owner and branch, so the wallets likely
// to fit are asked about first. Tested by scripts/test/holder-subjects.test.mjs.

/** The most wallets one run asks about: for the band, and for the two shapes
 *  together. A shape that fits costs one more read, of its deposits. */
export const MAX_BAND = 10;
export const MAX_SHAPES = 30;

const isOpen = (t) => t.status === "open";
const branchesOf = (rows) => new Set(rows.map((t) => t.collateralType)).size;

export async function findHolders({ read }) {
  const listed = (await read("/api/troves?status=active,zombie&limit=100")).data ?? [];
  const byOwner = new Map();
  for (const t of listed) if (t.owner) byOwner.set(t.owner, [...(byOwner.get(t.owner) ?? []), t]);
  const owners = [...byOwner.keys()];

  const asked = new Map();
  const held = async (owner) => {
    if (!asked.has(owner)) {
      const answer = await read(`/api/troves?ownerAddress=${owner}&limit=50`);
      const rows = answer.data ?? [];
      asked.set(owner, { rows, total: answer.pagination?.total ?? rows.length });
    }
    return asked.get(owner);
  };

  const found = { band: null, one: null, pair: null };
  const tried = { band: 0, shapes: 0 };

  // The listing alone says who holds open Troves on two branches. Those with the
  // fewest are asked about first, as the likeliest to hold 20 at most in all; a
  // wallet with ended ones too is kept over one without.
  const many = owners
    .filter((o) => branchesOf(byOwner.get(o)) > 1 && byOwner.get(o).length <= 20)
    .sort((a, b) => byOwner.get(a).length - byOwner.get(b).length);
  for (const owner of many.slice(0, MAX_BAND)) {
    tried.band++;
    const { rows, total } = await held(owner);
    const open = rows.filter(isOpen);
    const branches = branchesOf(open);
    const ended = rows.length - open.length;
    if (total > 20 || branches < 2) continue;
    if (!found.band || (ended > 0 && found.band.ended === 0)) found.band = { owner, branches, ended, total };
    if (found.band.ended > 0) break;
  }

  const shapes = {
    one: ({ rows, total }) => total === 1 && isOpen(rows[0]),
    pair: ({ rows, total }) =>
      total === 2 && rows.filter(isOpen).length === 1 && rows.some((t) => t.status === "closed"),
  };
  // A deposit counts in the band, so each shape is a wallet with none; one whose
  // deposits did not answer is passed over.
  const noDeposit = async (owner) => {
    const answer = await read(`/api/liquity-v2/stability-pool?wallet=${owner}&limit=1`).catch(() => null);
    return answer?.pagination?.total === 0;
  };
  for (const owner of owners.filter((o) => byOwner.get(o).length === 1)) {
    if (tried.shapes >= MAX_SHAPES || (found.one && found.pair)) break;
    tried.shapes++;
    const wallet = await held(owner);
    for (const [shape, fits] of Object.entries(shapes))
      if (!found[shape] && fits(wallet) && (await noDeposit(owner))) found[shape] = owner;
  }
  return { found, tried };
}
