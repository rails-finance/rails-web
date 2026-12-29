// The browser entry position-exports.test.mjs bundles: the shared exports
// builder over an overview drawn by hand and events made here.
import { positionExports, type PositionExportsInput } from "@/lib/shared/position-exports";
import { exactText, overviewMarkdown } from "@/lib/shared/overview-markdown";
import { underOverview } from "@/lib/shared/page-text";
import { thenNowMarkdown } from "@/components/shared/then-now-table";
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
  more: (html: string) => {
    const at = document.createElement("div");
    at.innerHTML = html;
    document.body.append(at);
    const said = [underOverview(at).join("\n"), overviewMarkdown(at)!.join("\n")];
    at.remove();
    return said;
  },
  thenNow: () =>
    thenNowMarkdown(
      {
        then: "1 Nov",
        now: "Now",
        groups: [
          {
            title: "T",
            rows: [
              { id: "a", label: "A", then: null, now: "1", unread: true, info: null },
              { id: "b", label: "B", then: null, now: "—", info: null },
              { id: "c", label: "C", then: null, now: "—", single: true, unread: true, info: null },
            ],
          },
        ],
      },
      "no figure",
    ),
  odd: () => {
    const symbols = ['=HYPERLINK("x")', "+A", "-A", "@A", "", 'A,"B"\nC|D'];
    const sortedEvents = symbols.map((_, i) => event(i + 1));
    const made = positionExports({
      title: "T",
      status: "Open",
      wallet: null,
      tl: { sortedEvents, eventNumberOf: (e) => sortedEvents.indexOf(e) + 1, olderCount: 0, olderCountIsFloor: false },
      csvFilename: "t.csv",
      moved: (e) => [{ symbol: symbols[sortedEvents.indexOf(e)], exact: "5", sign: "-" }],
    });
    return { md: made.buildMarkdown(), csv: made.buildCsv() };
  },
  sides: () => {
    const sortedEvents = [1, 2, 3].map(event);
    const made = positionExports({
      title: "T",
      status: "Open",
      wallet: null,
      tl: { sortedEvents, eventNumberOf: (e) => sortedEvents.indexOf(e) + 1, olderCount: 0, olderCountIsFloor: false },
      csvFilename: "t.csv",
      moved: () => [
        { symbol: "WETH", exact: "5", sign: "-" },
        { symbol: "BPT", exact: "2", sign: "+" },
        { symbol: "WETH", exact: "1", as: "of fees" },
      ],
      adds: (e) => [true, false, null][sortedEvents.indexOf(e)],
    });
    return { md: made.buildMarkdown(), csv: made.buildCsv() };
  },
  overview(html: string, figures: Record<string, { exact: string; symbol: string | null }>) {
    const root = document.getElementById("root")!;
    root.innerHTML = html;
    for (const [id, figure] of Object.entries(figures)) recordFigure(document.getElementById(id)!, figure);
    return overviewMarkdown(root);
  },
  files(count: number, older: number, floor: boolean, more: Partial<PositionExportsInput> = {}, unsigned = false) {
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
      ...(unsigned ? { moved: () => [{ symbol: "A", exact: "1" }] } : {}),
      ...more,
    });
    return { md: made.buildMarkdown(), csv: made.buildCsv(), note: made.scopeNote ?? null };
  },
};
