// Which explorers a source file serves, for check:standard's reading of the
// `{ off, standard }` opt-outs (rails-ops ui-jobs 1006). Kept free of the
// repo's modules so the unit tests can run it on fixtures.
//
// A file resolves by its longest matching prefix in PLACES; a file under a
// roster entry's route (`app/(app)/<chain>/<slug>/`) resolves to that entry.
// An empty list marks a file that serves every family by kind (a shared
// card, the home page's embed): the check reads its opt-outs' rows and
// reasons and ties them to no explorer.

const AAVE_V3 = ["aave-v3", "aave-v3-base", "aave-v3-arbitrum", "seamless"];
const UNISWAP = [
  "uniswap-v3",
  "uniswap-v4",
  "uniswap-v3-base",
  "uniswap-v3-arbitrum",
  "uniswap-v4-arbitrum",
  "uniswap-v3-optimism",
  "uniswap-v4-optimism",
  "uniswap-v3-arc",
  "uniswap-v4-arc",
  "pancakeswap-v3-base",
  "pancakeswap-v3-arbitrum",
];
const LIQUITY_FORKS = ["ebisu", "asymmetry", "basedollar"];
const VAULTS = ["yearn", "aave-v3", "morpho", "morpho-base"];

export const PLACES = {
  "components/shared/": [],
  "components/home/": [],
  "components/wallet/": [],
  "components/trove/": ["liquity"],

  "components/protocol/aave-v3/": AAVE_V3,
  "components/protocol/aave-v3/aave-family-": [...AAVE_V3, "spark"],
  "components/protocol/aave-v3-optimism/": ["aave-v3-optimism"],
  "components/protocol/aave-v4/": ["aave-v4", "aave-v4-base", "aave-v4-arc"],
  "components/protocol/aave-v4-arc/": ["aave-v4-arc"],
  "components/protocol/aerodrome/": ["aerodrome", "velodrome"],
  "components/protocol/alchemix/": ["alchemix", "alchemix-base"],
  "components/protocol/asymmetry/": ["asymmetry"],
  "components/protocol/balancer/": ["balancer-v3", "balancer-v3-arbitrum"],
  "components/protocol/basedollar/": ["basedollar"],
  "components/protocol/compound/": ["compound", "compound-base", "compound-v3-arbitrum"],
  "components/protocol/compound-v2/": ["compound-v2"],
  "components/protocol/compound-v3/": ["compound", "compound-base", "compound-v3-arbitrum", "compound-v3-optimism"],
  "components/protocol/compound-v3-optimism/": ["compound-v3-optimism"],
  "components/protocol/cow/": ["cow"],
  "components/protocol/dolomite/": ["dolomite"],
  "components/protocol/ebisu/": ["ebisu"],
  "components/protocol/euler/": ["euler-v2-arbitrum", "euler-v2-base"],
  "components/protocol/fluid/": ["fluid"],
  "components/protocol/fluid-base/": ["fluid-base"],
  "components/protocol/frankencoin/": ["frankencoin"],
  "components/protocol/fx/": ["fx"],
  "components/protocol/lido/": ["lido"],
  "components/protocol/lido-lend/": ["lido-lend"],
  // Liquity V2's own cards, and Liquity V1's Stability Pool and staking cards
  // (`v1-`) beside them; the deposit page serves both.
  "components/protocol/liquity/": ["liquity"],
  "components/protocol/liquity/v1-": ["liquity-v1"],
  "components/protocol/liquity/sp-deposit-page": ["liquity", "liquity-v1"],
  "components/protocol/liquity-family/": ["liquity", ...LIQUITY_FORKS],
  "components/protocol/liquity-fork/": LIQUITY_FORKS,
  "components/protocol/liquity-v1/": ["liquity-v1"],
  "components/protocol/llamalend/": ["llamalend"],
  "components/protocol/makerdao/": ["makerdao"],
  "components/protocol/maple/": ["maple"],
  "components/protocol/moonwell/": ["moonwell", "moonwell-base"],
  "components/protocol/morpho/": ["morpho", "morpho-base", "morpho-arbitrum", "morpho-arc", "morpho-optimism"],
  "components/protocol/morpho-at-block/": ["morpho-arc", "morpho-optimism"],
  "components/protocol/morpho-base/": ["morpho-base"],
  "components/protocol/pendle/": ["pendle"],
  "components/protocol/polaris/": ["polaris"],
  "components/protocol/pwn/": ["pwn"],
  "components/protocol/sky-savings/": ["sky-savings"],
  "components/protocol/spark/": ["spark"],
  "components/protocol/uniswap/": UNISWAP,

  "components/vaults/": VAULTS,
  "components/vaults/aave-": ["aave-v3"],
  "components/vaults/ipor-fusion-": ["ipor-fusion", "ipor-fusion-arbitrum", "ipor-fusion-base"],
  "components/vaults/maple-": ["maple"],
  "components/vaults/metamorpho-": ["morpho", "morpho-base"],
  "components/vaults/morpho-base-": ["morpho-base"],
  // sBOLD's pages belong to no explorer (ui-jobs 765).
  "components/vaults/sbold-": [],
  "components/vaults/yearn-": ["yearn"],
};

/** The explorers `file` serves, or null where nothing names them.
 *  `routes` maps a roster entry's route directory (`app/(app)/ethereum/
 *  liquity-v2/`) to its id. */
export function idsForFile(file, places, routes = {}) {
  let best = null;
  for (const table of [places, Object.fromEntries(Object.entries(routes).map(([k, id]) => [k, [id]]))]) {
    for (const [prefix, ids] of Object.entries(table)) {
      if (file.startsWith(prefix) && (!best || prefix.length > best.prefix.length)) best = { prefix, ids };
    }
  }
  return best ? best.ids : null;
}
