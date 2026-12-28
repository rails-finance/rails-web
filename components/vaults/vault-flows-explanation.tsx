"use client";

// The Lifetime flows Explanation of a vault holding: what was summed, from the
// feeder's exact sums over the holder's whole life
// (lib/aave-vaults/position-economics.ts). Facts only.

import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { VaultPositionEconomics } from "@/lib/aave-vaults/position-economics";
import { formatCompact } from "@/lib/shared/format-compact";

function Fig({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-foreground tabular-nums">{children}</span>;
}

const amountText = (v: number, symbol: string) => `${formatCompact(v)} ${symbol}`;

/** What was summed: a lead, then bullets built from the feeder's exact sums.
 *  `more`: the family's own bullet, last. `unread`: which events' share price was
 *  not read (`unreadPriceWords`), where nothing else on the page says it.
 *  `checked`: the check of the events against the vault's balance, with its receipt. */
export function vaultFlowsExplanation(
  computed: VaultPositionEconomics,
  input: { assetSymbol: string; shareSymbol: string; blockNumber: number },
  more?: ReactNode,
  unread?: string,
  checked?: { block: number; info: Provenance } | null,
): ReactNode {
  const { flows, data } = computed;
  const total = flows.counts.mints + flows.counts.burns + flows.counts.transfersIn + flows.counts.transfersOut;
  const assetSym = input.assetSymbol;
  const shareSym = input.shareSymbol;
  const blockNumber = input.blockNumber;
  const deposited = data.collateral.lifetimeInflow;
  const withdrawn = data.collateral.exited.reduce((s, l) => s + l.amount, 0);
  const claim = data.collateral.current.reduce((s, l) => s + l.amount, 0);
  const minted = data.debt.lifetimeInflow;
  const inShares = (data.debt.received ?? []).reduce((s, l) => s + l.amount, 0);
  const outShares = data.debt.exited.filter((l) => l.key === "shares-out").reduce((s, l) => s + l.amount, 0);
  const sharesNow = data.debt.current.reduce((s, l) => s + l.amount, 0);

  const items: ReactNode[] = [];

  items.push(
    <span key="assets">
      The vault&rsquo;s events record <Fig>{amountText(deposited, assetSym)}</Fig> deposited across{" "}
      <AmountText value={flows.counts.mints} /> mint{flows.counts.mints === 1 ? "" : "s"}
      {withdrawn > 0 && (
        <>
          {" "}
          and <Fig>{amountText(withdrawn, assetSym)}</Fig> withdrawn across <AmountText value={flows.counts.burns} />{" "}
          burn
          {flows.counts.burns === 1 ? "" : "s"}
        </>
      )}
      , the <code>assets</code> word of the ERC-4626 events.
    </span>,
  );

  items.push(
    <span key="claim">
      {claim > 0 ? (
        <>
          The shares held now convert to <Fig>{amountText(claim, assetSym)}</Fig>, the vault&rsquo;s{" "}
          <code>convertToAssets</code> of this balance at block {blockNumber.toLocaleString("en-US")}.
        </>
      ) : sharesNow > 0 ? (
        <>
          The vault did not answer what the shares held now convert to at block {blockNumber.toLocaleString("en-US")}.
        </>
      ) : (
        <>This address holds no shares at block {blockNumber.toLocaleString("en-US")}, so no claim is stated.</>
      )}
    </span>,
  );

  items.push(
    <span key="shares" data-figure={checked ? "timeline-reconciled" : undefined}>
      {checked ? (
        <>
          The events add up to the vault&rsquo;s balance at block{" "}
          <Prov info={checked.info}>{checked.block.toLocaleString("en-US")}</Prov>, to the wei:{" "}
        </>
      ) : (
        <>The share ledger adds up to the wei: </>
      )}
      <Fig>{amountText(minted, shareSym)}</Fig> minted
      {inShares > 0 && (
        <>
          {" "}
          plus <Fig>{amountText(inShares, shareSym)}</Fig> transferred in
        </>
      )}
      , less what was burned
      {outShares > 0 && <> and the {amountText(outShares, shareSym)} transferred out</>}, is the{" "}
      <Fig>{amountText(sharesNow, shareSym)}</Fig> the vault&rsquo;s <code>balanceOf</code> reports at that block.
    </span>,
  );

  if (flows.counts.assetlessTransfers > 0)
    items.push(
      <span key="assetless">
        <AmountText value={flows.counts.assetlessTransfers} /> row
        {flows.counts.assetlessTransfers === 1 ? " moved" : "s moved"} shares only; the bar values{" "}
        {flows.counts.assetlessTransfers === 1 ? "its" : "their"} shares at the vault&rsquo;s share price at{" "}
        {flows.counts.assetlessTransfers === 1 ? "its" : "each"} block.
      </span>,
    );

  if (flows.counts.legless > 0)
    items.push(
      <span key="legless">
        <AmountText value={flows.counts.legless} /> mint or burn carried no ERC-4626 event naming this address: it is in
        the share totals and in no asset total above, and the bar values its shares at the share price at its block.
      </span>,
    );

  if (unread) items.push(<span key="unread">{unread}</span>);

  if (more) items.push(<span key="more">{more}</span>);

  return (
    <div className="space-y-2 text-sm text-rb-500">
      <p className="leading-relaxed">
        These totals are summed over all <AmountText value={total} /> share movement{total === 1 ? "" : "s"} in this
        address&rsquo;s history in the vault.
      </p>
      {items.map((item, i) => (
        <div key={i} className="flex items-start gap-2 leading-relaxed">
          <span className="select-none text-rb-500">&bull;</span>
          <span>{item}</span>
        </div>
      ))}
    </div>
  );
}
