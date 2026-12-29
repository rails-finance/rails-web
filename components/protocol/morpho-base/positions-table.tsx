// What Morpho on Base hands the shared positions table: Morpho Blue's parts,
// with the name of a holder that is a catalogued MetaMorpho vault. Base only,
// since the vault catalogue (505 rows) must not reach the Ethereum listing.

import type { MorphoPositionSummary } from "@/lib/sources/api/morpho-positions";
import type { PositionsTableParts } from "@/components/shared/positions-table";
import { MORPHO_POSITIONS_TABLE, morphoPositionTags } from "@/components/protocol/morpho/positions-table";
import { morphoBaseVaultOwnerNote } from "@/lib/morpho-base/vault-owner-note";

export const MORPHO_BASE_POSITIONS_TABLE: PositionsTableParts<MorphoPositionSummary> = {
  ...MORPHO_POSITIONS_TABLE,
  phone: undefined,
  tags: (r) => [...morphoPositionTags(r), morphoBaseVaultOwnerNote(r.owner)?.name],
};
