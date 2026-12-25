"use client";

import { useParams } from "next/navigation";

/** The page is one event's (`…/event/<eventId>`): its card, with no chart and
 *  no exports, so a read that feeds those alone is not made. */
export function useOnEventPage(): boolean {
  return useParams<{ eventId?: string }>()?.eventId != null;
}
