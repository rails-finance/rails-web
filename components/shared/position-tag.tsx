import type { HTMLAttributes, ReactNode } from "react";
import { DATA_TABLE_PILL } from "@/components/shared/data-table/data-table";

/** One of a position's tags, its market or its ID: beside the holder in a listing's
 *  table (positions-table.tsx) and on the third row of a position's heading
 *  (position-heading.tsx). The caller sets how it gives way; the heading, its size. */
export function PositionTag({
  className = "",
  size = "text-[11px]",
  children,
  ...rest
}: { size?: string; children: ReactNode } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={`${DATA_TABLE_PILL} ${className} px-1.5 py-0.5 ${size}`}
      data-position-tag=""
      data-prov-exempt=""
      {...rest}
    >
      {children}
    </span>
  );
}
