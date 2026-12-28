// The browser entry position-exports.test.mjs bundles: the shared exports
// builder over an overview drawn by hand and events made here.
import { positionExports, type PositionExportsInput } from "@/lib/shared/position-exports";
import { exactText, overviewMarkdown } from "@/lib/shared/overview-markdown";
import { recordFigure } from "@/lib/shared/drawn-figures";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const event = (i: number): BaseActivityEvent =>
  ({
    id: `e${i}`,
    timestamp: 1_780_000_000 + i * 86_400,
    blockNumber: 25_000_000 + i,
    txHash: `0x${String(i).padStart(64, "0")}`,
    etherscanUrl: `https://etherscan.io/tx/0x${String(i).padStart(64, "0")}`,
    wallet: `0x${"ab".repeat(20)}`,
    action: "deposit",
    actionLabel: "Deposit",
    flows: [
      { tokenSymbol: "USDC", tokenDecimals: 6, amount: "1234567890", direction: "in" },
      { tokenSymbol: "ODD", tokenDecimals: 18, amount: "5", direction: "out", decimalsUnread: true },
    ],
  }) as unknown as BaseActivityEvent;

(window as unknown as { probe: unknown }).probe = {
  exactText,
  overview(html: string, figures: Record<string, { exact: string; symbol: string | null }>) {
    const root = document.getElementById("root")!;
    root.innerHTML = html;
    for (const [id, figure] of Object.entries(figures)) recordFigure(document.getElementById(id)!, figure);
    return overviewMarkdown(root);
  },
  files(count: number, older: number, floor: boolean, more: Partial<PositionExportsInput> = {}) {
    const sortedEvents = Array.from({ length: count }, (_, i) => event(i + 1));
    const made = positionExports({
      title: "Test · Position 1",
      status: "Open",
      wallet: null,
      tl: {
        sortedEvents,
        eventNumberOf: (e) => older + sortedEvents.indexOf(e) + 1,
        olderCount: older,
        olderCountIsFloor: floor,
      },
      csvFilename: "test.csv",
      ...more,
    });
    return { md: made.buildMarkdown(), csv: made.buildCsv(), note: made.scopeNote ?? null };
  },
};
