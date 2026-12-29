// Run by scripts/test/heading-sorts.test.mjs through tsx: for each listing with
// a positions table, the sorts its headings set and the sorts it offers.
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";
import { AAVE_V4_POSITIONS_TABLE } from "@/components/protocol/aave-v4/positions-table";
import { ASYMMETRY_POSITIONS_TABLE } from "@/components/protocol/asymmetry/positions-table";
import { COMPOUND_V2_POSITIONS_TABLE } from "@/components/protocol/compound-v2/positions-table";
import { COMPOUND_POSITIONS_TABLE } from "@/components/protocol/compound/positions-table";
import { DOLOMITE_POSITIONS_TABLE } from "@/components/protocol/dolomite/positions-table";
import { EBISU_POSITIONS_TABLE } from "@/components/protocol/ebisu/positions-table";
import { FLUID_POSITIONS_TABLE } from "@/components/protocol/fluid/positions-table";
import { FRANKENCOIN_POSITIONS_TABLE } from "@/components/protocol/frankencoin/positions-table";
import { FX_POSITIONS_TABLE } from "@/components/protocol/fx/positions-table";
import { LIQUITY_V1_POSITIONS_TABLE } from "@/components/protocol/liquity-v1/positions-table";
import { LIQUITY_V2_POSITIONS_TABLE } from "@/components/protocol/liquity/positions-table";
import { LLAMALEND_POSITIONS_TABLE } from "@/components/protocol/llamalend/positions-table";
import { MAKER_POSITIONS_TABLE } from "@/components/protocol/makerdao/positions-table";
import { MOONWELL_POSITIONS_TABLE } from "@/components/protocol/moonwell/positions-table";
import { MORPHO_POSITIONS_TABLE } from "@/components/protocol/morpho/positions-table";
import { polarisPositionsTable } from "@/components/protocol/polaris/positions-table";
import { SPARK_POSITIONS_TABLE } from "@/components/protocol/spark/positions-table";
import { AAVE_V3_SORT_OPTIONS } from "@/lib/aave-v3/list-filter-dimensions";
import { AAVE_V4_SORT_OPTIONS } from "@/lib/aave-v4/list-filter-dimensions";
import { ASYMMETRY_SORT_OPTIONS } from "@/lib/asymmetry/list-filter-dimensions";
import { COMPOUND_V2_SORT_OPTIONS } from "@/lib/compound-v2/list-filter-dimensions";
import { COMPOUND_SORT_OPTIONS } from "@/lib/compound/list-filter-dimensions";
import { DOLOMITE_SORT_OPTIONS } from "@/lib/dolomite/list-filter-dimensions";
import { EBISU_SORT_OPTIONS } from "@/lib/ebisu/list-filter-dimensions";
import { FLUID_LIST_DEFAULTS, fluidSortOptions } from "@/lib/fluid/list-filter-dimensions";
import { FRANKENCOIN_SORT_OPTIONS } from "@/lib/frankencoin/list-filter-dimensions";
import { FX_SORT_OPTIONS } from "@/lib/fx/list-filter-dimensions";
import { LIQUITY_V1_SORT_OPTIONS } from "@/lib/liquity-v1/list-filter-dimensions";
import { LIQUITY_V2_SORT_OPTIONS } from "@/lib/liquity-v2/list-filter-dimensions";
import { LLAMALEND_SORT_OPTIONS } from "@/lib/llamalend/list-filter-dimensions";
import { MAKER_SORT_OPTIONS } from "@/lib/makerdao/list-filter-dimensions";
import { MOONWELL_SORT_OPTIONS } from "@/lib/moonwell/list-filter-dimensions";
import { MORPHO_LIST_DEFAULTS, morphoSortOptions } from "@/lib/morpho/list-filter-dimensions";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { polarisSortOptions } from "@/lib/polaris/list-filter-dimensions";
import { SPARK_SORT_OPTIONS } from "@/lib/spark/list-filter-dimensions";

const of = (parts, options) => ({ headings: Object.values(parts.sorts ?? {}), offered: options.map((o) => o.value) });
process.stdout.write(
  JSON.stringify({
    "aave-v3": of(AAVE_V3_POSITIONS_TABLE, AAVE_V3_SORT_OPTIONS),
    "aave-v4": of(AAVE_V4_POSITIONS_TABLE, AAVE_V4_SORT_OPTIONS),
    asymmetry: of(ASYMMETRY_POSITIONS_TABLE, ASYMMETRY_SORT_OPTIONS),
    "compound-v2": of(COMPOUND_V2_POSITIONS_TABLE, COMPOUND_V2_SORT_OPTIONS),
    compound: of(COMPOUND_POSITIONS_TABLE, COMPOUND_SORT_OPTIONS),
    dolomite: of(DOLOMITE_POSITIONS_TABLE, DOLOMITE_SORT_OPTIONS),
    ebisu: of(EBISU_POSITIONS_TABLE, EBISU_SORT_OPTIONS),
    fluid: of(
      FLUID_POSITIONS_TABLE,
      // With one token on each side, which its amounts wait for.
      fluidSortOptions({ ...FLUID_LIST_DEFAULTS, supplying: ["ETH"], borrowing: ["USDC"] }),
    ),
    frankencoin: of(FRANKENCOIN_POSITIONS_TABLE, FRANKENCOIN_SORT_OPTIONS),
    fx: of(FX_POSITIONS_TABLE, FX_SORT_OPTIONS),
    "liquity-v1": of(LIQUITY_V1_POSITIONS_TABLE, LIQUITY_V1_SORT_OPTIONS),
    "liquity-v2": of(LIQUITY_V2_POSITIONS_TABLE, LIQUITY_V2_SORT_OPTIONS),
    llamalend: of(LLAMALEND_POSITIONS_TABLE, LLAMALEND_SORT_OPTIONS),
    makerdao: of(MAKER_POSITIONS_TABLE, MAKER_SORT_OPTIONS),
    moonwell: of(MOONWELL_POSITIONS_TABLE, MOONWELL_SORT_OPTIONS),
    morpho: of(
      MORPHO_POSITIONS_TABLE,
      morphoSortOptions({ ...MORPHO_LIST_DEFAULTS, loanAssets: ["USDC"], collateralAssets: ["WETH"] }),
    ),
    // Its size sorts are in dollars until a market is chosen, then in tokens.
    polaris: of(polarisPositionsTable(POLARIS_2026_08), [
      ...new Map(
        [[], ["goldp"]].flatMap((market) => polarisSortOptions({ q: "", market }).map((o) => [o.value, o])),
      ).values(),
    ]),
    spark: of(SPARK_POSITIONS_TABLE, SPARK_SORT_OPTIONS),
  }),
);
