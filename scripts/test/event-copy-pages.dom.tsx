// The browser entry event-copy-pages.test.mjs bundles: the pages of the
// families whose cards' own words an event's copy reads, over their fixtures
// (export-page-mount.tsx).
import { createElement as h, type ComponentProps, type ReactElement } from "react";
import LidoPositionView from "@/app/(app)/ethereum/lido/[wallet]/position-view";
import DepositView from "@/app/(app)/ethereum/liquity-v1/stability-pool/[wallet]/deposit-view";
import StakeView from "@/app/(app)/ethereum/liquity-v1/staking/[wallet]/stake-view";
import PethView from "@/app/(app)/sepolia/polaris/peth/[address]/peth-view";
import LoanView from "@/app/(app)/sepolia/polaris/reserve-loans/[id]/loan-view";
import PolarisDepositView from "@/app/(app)/sepolia/polaris/stability-pool/[market]/[id]/deposit-view";
import { AlchemixV2PositionView } from "@/components/protocol/alchemix/v2-position-view";
import { TransmuterPositionView } from "@/components/protocol/alchemix/transmuter-position-view";
import { BalancerPosition } from "@/components/protocol/balancer/position-page";
import { SpDepositView } from "@/components/protocol/liquity/pages/sp-deposit-view";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { UniswapPosition } from "@/components/protocol/uniswap/position-page";
import { VaultHolderPositionPage } from "@/components/vaults/vault-holder-position-page";
import { ALCHEMIX_ETHEREUM } from "@/lib/alchemix/lines";
import { LIQUITY_V2_SP } from "@/lib/liquity-v2/sp-deployment";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { probeCopy } from "./export-page-mount";

type Page = { path: string; params?: Record<string, string>; element: ReactElement };
const polaris = (path: string, params: Record<string, string>, view: ReactElement): Page => ({
  path: `/sepolia/polaris/${path}`,
  params,
  element: h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId, children: view }),
});

const PAGES: Record<string, (saved: never) => Page> = {
  uniswap: (r: ComponentProps<typeof UniswapPosition>["r"]) => ({
    path: `/ethereum/uniswap-${r.version}/position/${r.id}`,
    element: h(UniswapPosition, { r }),
  }),
  balancer: ({ position, values }: { position: ComponentProps<typeof BalancerPosition>["r"]; values: never }) => ({
    path: `/ethereum/balancer-v3/position/${position.pool}/${position.wallet}`,
    element: h(BalancerPosition, { r: position, sample: values }),
  }),
  lido: ({ address, stake, history }: { address: string; stake: never; history: never }) => ({
    path: `/ethereum/lido/${address}`,
    element: h(LidoPositionView, {
      ...{ r: stake, fixture: "sample", older: null },
      history: { kind: "ok", data: history },
    }),
  }),
  vault: (data: ComponentProps<typeof VaultHolderPositionPage>["data"]) => ({
    path: `/ethereum/yearn/vaults/${data.vault.address}/${data.holder}`,
    element: h(VaultHolderPositionPage, { data }),
  }),
  deposit: (f: { wallet: string; capturedAt: number; timeline: never }) => ({
    path: `/ethereum/liquity-v1/stability-pool/${f.wallet}`,
    element: h(DepositView, {
      ...{ depositor: f.wallet, initial: f.timeline, nowSec: f.capturedAt },
      fixture: f as never,
    }),
  }),
  stake: (f: { wallet: string; capturedAt: number; timeline: never }) => ({
    path: `/ethereum/liquity-v1/staking/${f.wallet}`,
    element: h(StakeView, { ...{ staker: f.wallet, initial: f.timeline, nowSec: f.capturedAt }, fixture: f as never }),
  }),
  "v2-deposit": (f: { collateralType: string; wallet: string; capturedAt: number; timeline: never }) => ({
    path: `/ethereum/liquity-v2/stability-pool/${f.collateralType}/${f.wallet}`,
    element: h(SpDepositView, {
      ...{ dep: LIQUITY_V2_SP, branch: f.collateralType, depositor: f.wallet },
      ...{ initial: f.timeline, nowSec: f.capturedAt, fixture: f as never },
    }),
  }),
  "alchemix-v2": (position: { lineKey: string; account: string }) => ({
    path: `/ethereum/alchemix/v2/${position.lineKey}/${position.account}`,
    element: h(AlchemixV2PositionView, { deployment: ALCHEMIX_ETHEREUM, position: position as never }),
  }),
  transmuter: (f: { lineKey: string; nftId: string; position: never; claimValue: never; readAt: number }) => ({
    path: `/ethereum/alchemix/transmuter/${f.lineKey}/${f.nftId}`,
    element: h(TransmuterPositionView, {
      ...{ deployment: ALCHEMIX_ETHEREUM, position: f.position, claimValue: f.claimValue, readAt: f.readAt },
    }),
  }),
  "polaris-deposit": (initial: never) =>
    polaris(
      "stability-pool/usdp/40",
      { market: "usdp", id: "40" },
      h(PolarisDepositView, { market: "usdp", tokenId: "40", initial }),
    ),
  "polaris-loan": (initial: never) => polaris("reserve-loans/63", { id: "63" }, h(LoanView, { loanId: "63", initial })),
  "polaris-peth": (initial: { address: string }) =>
    polaris(
      `peth/${initial.address}`,
      { address: initial.address },
      h(PethView, { address: initial.address, initial: initial as never, eventMap: null }),
    ),
};

/** With `eventId`, the event's page. */
probeCopy(({ kind, saved, eventId }: { kind: string; saved: never; eventId?: string }) => {
  const { path, params, element } = PAGES[kind](saved);
  return eventId
    ? {
        element,
        path: `${path}/event/${encodeURIComponent(eventId)}`,
        params: { ...params, eventId: encodeURIComponent(eventId) },
      }
    : { element, path, params: { ...params } };
});
