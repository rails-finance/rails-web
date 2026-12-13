// Mounts the settle-waterfall shell probe (lib/perf/settle-marks.ts) around
// every render state of the map routes, the protocol map and an address's,
// as the Liquity V2 map's layout does.
import { SettleShellMark } from "@/components/shared/settle-shell-mark";

export default function MapLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SettleShellMark />
    </>
  );
}
