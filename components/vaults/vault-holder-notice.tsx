"use client";

// Why a vault holding's events are not drawn, under its overview. The rows are
// drawn only where the replay of the holder's transfers equals the vault's
// `balanceOf` to the wei (lib/shared/vault-holder-timeline.ts), so each state
// that draws none says which it is: not read, too many to draw, not
// reconciled, or still being stored.

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { shareText } from "@/lib/shared/vault-amount-text";
import { withheldBasisOf, type VaultTimelineCoords } from "@/lib/shared/vault-holder-timeline";
import { refetchWords, withheldCountWords, withheldPaneWords } from "@/lib/shared/vault-withheld-words";
import type { VaultHolderData } from "@/lib/vaults/holder-data";

const n = (v: number) => v.toLocaleString("en-US");

export function vaultHolderNotice(d: VaultHolderData, coords: VaultTimelineCoords, terms: VaultHolderTerms): ReactNode {
  const { reconcile: r, coverage, history } = d.timeline;
  const said = (figure: string, body: ReactNode) => (
    <p className="max-w-3xl text-sm leading-relaxed text-rb-500" data-figure={figure}>
      {body}
    </p>
  );
  const above = <>The figures above were read at block {n(d.block)}.</>;
  if (d.timeline.unread)
    return said(
      "timeline-unread",
      <>This address&rsquo;s history in the vault could not be read just now, so no event is drawn. {above}</>,
    );
  const withheld = coverage.withheldAbove;
  if (withheld != null) {
    const basis = withheldBasisOf(coverage);
    return said(
      "timeline-horizon",
      <>
        <Prov info={terms.horizon(coords, withheld, terms.maxRows, basis)}>
          This address has {withheldCountWords(basis, withheld)} share transfers on this vault
        </Prov>
        {withheldPaneWords(basis, withheld, terms.maxRows)}
      </>,
    );
  }
  if (!r) return null;
  if (!r.reconciled) {
    const shares = (raw: string) => shareText({ raw, value: Number(raw) / 10 ** d.shareDecimals }, d.shareDecimals);
    return said(
      "timeline-unreconciled",
      <>
        <Prov info={terms.gate(coords, r)}>
          This address&rsquo;s share transfers add up to {shares(r.replayed)} {d.vault.symbol}, and the vault&rsquo;s
          balance at block {n(r.toBlock)} is {shares(r.onChain)}
        </Prov>
        . The two differ, so no event is drawn.{r.refetched && ` ${refetchWords(r.refetchDiffered)}`} {above}
      </>,
    );
  }
  const building = terms.building && history?.building;
  if (building)
    return said(
      "timeline-building",
      <>
        <Prov info={terms.building!(coords, building)}>
          This history is still loading: {n(building.keptRows)} of {n(building.totalRows)} events stored, up to block{" "}
          {n(building.keptCut)}
        </Prov>
        . They are drawn once all of them are stored, on a later visit. {above}
      </>,
    );
  return null;
}
