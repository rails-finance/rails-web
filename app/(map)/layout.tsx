// A map that takes the whole page (ui-jobs 1000): no brand rail, header
// column, Focus strip or footer from app/(app)'s RailShell; the map draws its
// own floating controls. The providers a map's sheet and receipts read stay.
import { TodayPricesProvider } from "@/components/shared/price-basis";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";

export default function MapGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <TodayPricesProvider>
      <PositionCardStripProvider>
        <main className="relative flex-1">{children}</main>
      </PositionCardStripProvider>
    </TodayPricesProvider>
  );
}
