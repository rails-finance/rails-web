// The browser entry header-notice.test.mjs bundles: the fixed heading on a page
// whose strip docks, with a notice over it (`?notice`) or none.
import { createRoot } from "react-dom/client";
import { HeaderBand } from "@/components/shared/header-band";
import { HEADER_SCROLL } from "@/lib/shared/ui-grammar";

/** Where the page puts the heading, less any notice. */
const FIRST_ROW = HEADER_SCROLL.stuckTop + HEADER_SCROLL.travel;
const { notice } = (window as unknown as { how: { notice: boolean } }).how;
Object.assign(window, { stuckTop: HEADER_SCROLL.stuckTop });
document.documentElement.setAttribute("data-pane-page", "");

function Page() {
  return (
    <>
      {notice && (
        <div data-work-in-progress="" className="h-10">
          <a href="#x">The notice</a>
        </div>
      )}
      <main className="relative px-4" style={{ paddingTop: FIRST_ROW }}>
        <div data-position-wallet-row="">
          <HeaderBand stage="scroll">
            <div data-header-stage="scroll" className="h-[52px]">
              Wallet
            </div>
            <div data-position-heading="" className="mt-[var(--header-title-gap,48px)] h-8">
              Position
            </div>
          </HeaderBand>
        </div>
        <div className="h-[600px]" />
        <div data-pane-dock="" />
        <div className="h-[3000px]">The strip</div>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
