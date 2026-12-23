// The open LlamaLend loans verify-llamalend-frontend.mjs reads live lines on,
// found from the listing at run time: which loan is soft-liquidating, or has
// health below 0, changes with the price.
//
//   const { found, tried } = await findSubjects({ read, pinned });
//
//   read(path)  answers the JSON of a GET on the site, or null where it failed.
//   found       { soft, liquidatable, above }: each { controller, user, chain },
//               or null.
//   tried       the same kinds: { reads, failed }, the chain reads made.
//
// Each listing row carries the health and converted amount its page read for it,
// so the likeliest rows are tried first. A subject counts only where the
// per-position chain route, a separate read, agrees with its row.
// Tested by scripts/test/llamalend-subjects.test.mjs.

/** The most listing pages one run reads, and the open rows on each. */
export const MAX_PAGES = 2;
export const PER_PAGE = 100;
/** The most per-position chain reads one run makes, by kind: 20 in all. */
export const MAX_READS = { soft: 8, liquidatable: 6, above: 6 };

/** A soft-liquidating loan's place in the order: lowest health first, with one
 *  a small price move could take below 0 last. */
const softOrder = (r) => (r.healthFull >= 0.005 ? r.healthFull : 1e6 - r.healthFull);

const KINDS = {
  // In the bands with a converted balance, and not liquidatable.
  soft: {
    rows: (rows) =>
      rows.filter((r) => r.inSoftLiq === true && r.liquidatable === false).sort((a, b) => softOrder(a) - softOrder(b)),
    agrees: (c) => c.inSoftLiq === true && c.converted > 0 && c.bands > 0 && c.healthFull >= 0,
  },
  // Controller.health(user, true) below 0.
  liquidatable: {
    rows: (rows) => rows.filter((r) => r.liquidatable === true).sort((a, b) => a.healthFull - b.healthFull),
    agrees: (c) => c.healthFull != null && c.healthFull < 0,
  },
  // The oracle price above the first band, and nothing converted.
  above: {
    rows: (rows) => rows.filter((r) => r.inSoftLiq === false && r.liquidatable === false),
    agrees: (c) => c.healthFull > 0 && c.health >= 1,
  },
};

/** One pass over the listing for every kind. `pinned` names loans to try after
 *  the first page's rows, by kind. Stops as soon as each kind has its loan. */
export async function findSubjects({ read, pinned = {} }) {
  const found = {};
  const tried = {};
  for (const kind of Object.keys(KINDS)) {
    found[kind] = null;
    tried[kind] = { reads: 0, failed: 0 };
  }
  let listingFailed = 0;
  let unread = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    if (Object.values(found).every(Boolean)) break;
    const listing = await read(
      `/api/llamalend/positions?status=open&limit=${PER_PAGE}&offset=${page * PER_PAGE}`,
      "listing",
    );
    if (!Array.isArray(listing?.data)) listingFailed++;
    const rows = listing?.data ?? [];
    unread += rows.filter((r) => r.inSoftLiq == null || r.liquidatable == null).length;
    for (const [kind, { rows: pick, agrees }] of Object.entries(KINDS)) {
      const extra = page === 0 ? (pinned[kind] ?? []) : [];
      // A pinned loan keeps its reads when the page alone could use them all.
      const listed = pick(rows).slice(0, MAX_READS[kind] - extra.length);
      for (const { controller, user } of [...listed, ...extra]) {
        if (found[kind] || tried[kind].reads >= MAX_READS[kind]) break;
        tried[kind].reads++;
        const chain = await read(`/api/chain/llamalend/position?controller=${controller}&user=${user}`, "chain");
        if (!chain || chain.chainStale !== false) tried[kind].failed++;
        else if (chain.hasLoan === true && agrees(chain)) found[kind] = { controller, user, chain };
      }
    }
    if (rows.length < PER_PAGE) break;
  }
  return { found, tried, listingFailed, unread };
}

/** Why a kind has no loan, for the INCOMPLETE line. */
export const whyNone = ({ tried, listingFailed, unread }, kind) =>
  `${tried[kind].reads} candidate(s) read, ${tried[kind].failed} of those reads failed` +
  `${unread ? `, ${unread} listed loan(s) with no live state` : ""}${listingFailed ? `, ${listingFailed} listing read(s) failed` : ""}`;
