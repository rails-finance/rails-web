import { AppFooter } from "@/components/AppFooter";
import { PageShell } from "@/components/nav/page-shell";
import { TodayPricesProvider } from "@/components/shared/price-basis";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";
import { SkeletonSizeRecorder } from "@/components/shared/skeleton-size-recorder";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <TodayPricesProvider>
      <PositionCardStripProvider>
        {/* The app column, its brand corner and H20 (components/nav/page-shell.tsx). */}
        <PageShell column="app" footer={<AppFooter />}>
          {children}
        </PageShell>
        {/* Invisible: measures the tagged real sections and feeds the skeleton
          memory layer, so the next visit's loading blocks are the right size. */}
        <SkeletonSizeRecorder />
      </PositionCardStripProvider>
    </TodayPricesProvider>
  );
}
