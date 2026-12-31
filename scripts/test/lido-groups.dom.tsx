// The browser entry lido-groups.test.mjs bundles: a Lido wallet's page over a
// saved read (export-page-mount.tsx).
import { createElement as h } from "react";
import LidoPositionView from "@/app/(app)/ethereum/lido/[wallet]/position-view";
import type { LidoHistoryFixture } from "@/lib/lido/history-fixture";
import { probeCopy } from "./export-page-mount";

probeCopy(({ address, stake, history }: LidoHistoryFixture) => ({
  path: `/ethereum/lido/${address}`,
  params: { wallet: address },
  element: h(LidoPositionView, { r: stake, history: { kind: "ok", data: history }, fixture: "position", older: null }),
}));
