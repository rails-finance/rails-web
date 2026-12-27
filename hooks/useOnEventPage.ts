"use client";

import { useParams, usePathname } from "next/navigation";
import { eventLands } from "@/lib/shared/event-landing";
import { decodeEventId } from "@/lib/shared/page-metadata";

function useRouteEvent(): string | null {
  const id = useParams<{ eventId?: string | string[] }>()?.eventId;
  const one = Array.isArray(id) ? id[0] : id;
  return one == null ? null : decodeEventId(one);
}

/** The page is one event's (`…/event/<eventId>`): its card, with no chart and
 *  no exports, so a read that feeds those alone is not made. False where the
 *  address opens the position's page (lib/shared/event-landing.ts). */
export function useOnEventPage(): boolean {
  const lands = eventLands(usePathname());
  return useRouteEvent() != null && !lands;
}

/** The event this position page was opened on by its address. */
export function useLandingEvent(): string | null {
  const lands = eventLands(usePathname());
  const id = useRouteEvent();
  return lands ? id : null;
}
