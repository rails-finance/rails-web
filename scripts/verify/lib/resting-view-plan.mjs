// Which sections of verify-listing-resting-view.mjs run on which day, so that a
// day's sample takes about the same number of API reads. Every section comes
// round once in `PLAN.length` days (scripts/test/resting-view-plan.test.mjs).

/** The API reads one sample may spend, retries included. */
export const READS_MAX = 50;

/** Run every day: Liquity V2, the reference, and Ebisu, whose listing check 3c
 *  stands (overnight-session, 24 Dec 2026). */
export const EVERY_DAY = ["Liquity V2", "Ebisu"];

/** The rest, by day. A section on a paused chain takes no read while it is paused. */
export const PLAN = [
  ["Dolomite", "Fluid", "Maple", "Morpho Base"],
  ["Morpho Blue", "Aave V3", "Compound V2", "Seamless"],
  ["Polaris", "Aave V4", "LlamaLend", "Compound V3 Base"],
  ["f(x)", "MakerDAO", "SparkLend", "Aave V3 Base"],
  ["Compound V3", "Frankencoin", "Moonwell", "PWN", "Asymmetry", "Moonwell Base"],
];

/** A roster section's API reads: ten, one more where its search takes a
 *  position's id, and four more where one names a market. */
export const rosterReads = ({ id, notIdentity }) => 10 + (id ? 1 : 0) + (notIdentity ? 4 : 0);

/** The reads of the sections written out longhand. */
export const LONGHAND_READS = { "Liquity V2": 9, Polaris: 12, PWN: 3, Asymmetry: 0, Ebisu: 0 };

/** The sections a day's sample runs. `day` counts days from 1970 in UTC. */
export const sectionsOn = (day) => [...EVERY_DAY, ...PLAN[day % PLAN.length]];
