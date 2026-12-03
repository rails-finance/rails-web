// An amount on a map pop-up and its receipt: what the Polaris rail map's
// model (lib/polaris/rail-map.ts) hands its pop-ups' flow lines
// (components/shared/protocol-map/protocol-map.tsx, `FlowLine`). Pure, and
// imports only types: scripts/test loads it directly.

import type { Provenance } from "../../../components/shared/provenance";

/** An amount of one asset. `address` is the icon's key. */
export interface MapAmount {
  asset: string;
  /** This amount's receipt, where it differs from its line's. */
  receipt?: MapReceipt;
  address?: string;
  raw: string;
  decimals: number;
  /** The figure as the family's event panel and timeline write it (the
   *  family's own formatter, ui-jobs 954), so the map and the event read
   *  the same digits. */
  text: string;
}

/** A figure's provenance receipt, as the shared Prov renders it, with the
 *  rows a sum covers. */
export type MapReceipt = Provenance & { rows?: number };

/** An amount as an exact decimal string. */
export function mapExact(a: MapAmount): string {
  const v = BigInt(a.raw);
  const neg = v < BigInt(0);
  const abs = neg ? -v : v;
  const base = BigInt(10) ** BigInt(a.decimals);
  const frac = (abs % base).toString().padStart(a.decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${(abs / base).toString()}${frac ? `.${frac}` : ""}`;
}
