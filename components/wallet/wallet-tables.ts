// The kinds of position the wallet page lists in the protocol's own table
// (components/shared/positions-table.tsx): the listing's parts over a wallet
// row, with what the wallet read adds. That is dollars, the figure the rows are
// sorted by, a branch shut down, a position at risk and one the wallet passed
// on. A kind with no entry here draws its cards, as its listing does.

import { AAVE_V3_WALLET_TABLE } from "@/components/wallet/tables/aave-v3";
import { AAVE_V4_WALLET_TABLE } from "@/components/wallet/tables/aave-v4";
import { COMPOUND_V2_WALLET_TABLE } from "@/components/wallet/tables/compound-v2";
import { COMPOUND_V3_WALLET_TABLE } from "@/components/wallet/tables/compound-v3";
import { DOLOMITE_WALLET_TABLE } from "@/components/wallet/tables/dolomite";
import { FLUID_WALLET_TABLE } from "@/components/wallet/tables/fluid";
import { ASYMMETRY_WALLET_TABLES, EBISU_WALLET_TABLES } from "@/components/wallet/tables/forks";
import { FRANKENCOIN_WALLET_TABLE } from "@/components/wallet/tables/frankencoin";
import { FX_WALLET_TABLE } from "@/components/wallet/tables/fx";
import { LIQUITY_V1_WALLET_TABLES } from "@/components/wallet/tables/liquity-v1";
import { LIQUITY_V2_WALLET_TABLES } from "@/components/wallet/tables/liquity-v2";
import { LLAMALEND_WALLET_TABLE } from "@/components/wallet/tables/llamalend";
import { MAKERDAO_WALLET_TABLE } from "@/components/wallet/tables/makerdao";
import { MOONWELL_WALLET_TABLE } from "@/components/wallet/tables/moonwell";
import { MORPHO_WALLET_TABLE } from "@/components/wallet/tables/morpho";
import { SPARK_WALLET_TABLE } from "@/components/wallet/tables/spark";
import type { WalletTable } from "@/components/wallet/tables/parts";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { WalletPosition } from "@/lib/wallet/types";

export const WALLET_TABLES: readonly WalletTable[] = [
  ...LIQUITY_V2_WALLET_TABLES,
  AAVE_V3_WALLET_TABLE,
  MORPHO_WALLET_TABLE,
  AAVE_V4_WALLET_TABLE,
  COMPOUND_V3_WALLET_TABLE,
  COMPOUND_V2_WALLET_TABLE,
  SPARK_WALLET_TABLE,
  FLUID_WALLET_TABLE,
  MAKERDAO_WALLET_TABLE,
  DOLOMITE_WALLET_TABLE,
  MOONWELL_WALLET_TABLE,
  ...LIQUITY_V1_WALLET_TABLES,
  ...EBISU_WALLET_TABLES,
  ...ASYMMETRY_WALLET_TABLES,
  LLAMALEND_WALLET_TABLE,
  FX_WALLET_TABLE,
  FRANKENCOIN_WALLET_TABLE,
];

/** The table a position lists in: Ethereum's alone, since a kind can hold
 *  another chain's rows, whose listings differ. */
export const walletTableOf = (p: WalletPosition): WalletTable | undefined =>
  p.chain === MAINNET_CHAIN_ID
    ? WALLET_TABLES.find((t) => t.kind === p.card.kind && (!t.fork || t.fork === p.family))
    : undefined;
