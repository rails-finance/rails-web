"use client";

// A position token's transfer out to a registry router or settlement contract,
// read as a sale where the receipt shows a leg back to the wallet in another
// token (rails-ops TO-DO-ui-jobs 438; the rulings in lib/shared/tx-legs.ts).
// Any other row makes no read. Until the answer lands, and when it reads no
// sale, `sale` is undefined and the row reads "Transferred".
//
// `to` is the contract the transaction entered (the receipt's `to`), known
// once the read answers, sale or not; the card hands it to the timeline's
// side bar (`useTimelineEntry`, rails-ops TO-DO-ui-jobs 439).

import { useEffect, useState } from "react";
import type { ChainId } from "@/lib/shared/chains";
import { fetchTxLegs, heldTxLegs } from "@/lib/api/fetch-tx-legs";
import { saleVenue } from "@/lib/shared/sale-venue";
import { saleReading, type RouterSale, type TxLegs } from "@/lib/shared/tx-legs";

export interface RouterSaleRead {
  sale?: RouterSale;
  to?: string;
}

/** What a transfer out's receipt says of it. */
function readingOf(legs: TxLegs, counterparty: string): RouterSaleRead {
  const r = saleReading(legs, counterparty);
  return {
    ...(r.sold
      ? {
          sale: {
            via: counterparty.toLowerCase(),
            leg: r.leg,
            legsBack: r.legsBack,
            feeLegs: r.feeLegs,
            ...(r.partial ? { partial: r.partial } : {}),
          },
        }
      : {}),
    ...(legs.to ? { to: legs.to } : {}),
  };
}

/** The same where the page has read it, asking for nothing: null for a row that
 *  makes no read, undefined where its answer is not in. */
export function heldRouterSale(args: {
  chainId: ChainId;
  txHash: string;
  wallet: string;
  counterparty?: string | null;
}): RouterSaleRead | null | undefined {
  const { chainId, txHash, wallet, counterparty } = args;
  if (!counterparty || !saleVenue(counterparty, chainId)) return null;
  const legs = heldTxLegs(chainId, txHash, wallet);
  return legs && readingOf(legs, counterparty);
}

export function useRouterSale(args: {
  /** False for every row that is not a plain transfer out. */
  enabled: boolean;
  chainId: ChainId;
  txHash?: string;
  wallet?: string;
  counterparty?: string | null;
}): RouterSaleRead {
  const { enabled, chainId, txHash, wallet, counterparty } = args;
  const venue = enabled ? saleVenue(counterparty, chainId) : undefined;
  const asks = !!venue && !!txHash && !!wallet && !!counterparty;
  const [read, setRead] = useState<{ key: string; read: RouterSaleRead } | null>(null);
  const key = `${chainId}:${txHash}:${wallet}`;
  useEffect(() => {
    if (!asks || !txHash || !wallet || !counterparty) return;
    let live = true;
    fetchTxLegs(chainId, txHash, wallet, counterparty).then((legs) => {
      if (!live || !legs) return;
      setRead({ key, read: readingOf(legs, counterparty) });
    });
    return () => {
      live = false;
    };
  }, [asks, chainId, txHash, wallet, counterparty, key]);
  return asks && read?.key === key ? read.read : NONE;
}

const NONE: RouterSaleRead = {};
