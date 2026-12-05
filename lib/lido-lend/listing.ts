// The Lido Lend listing (SERVER-DRIVEN): the filter registry and the fetch the
// SSR half and the client driver share. The index sorts and pages; the
// dimensions carry a URL param and no in-memory predicate.
//
// Facet: Status (Open / Closed / All, lib/shared/status-choice.ts), Closed
// taking liquidated and settled positions too. Each row is one side of an
// owner's position (borrow, lend or vault). Sorts: recent activity, events, created.
// Search: an address, or an ENS name resolved through this deployment's
// resolver; other text lists nothing.

import { resolveEnsQuery } from "@/lib/shared/ens-owner-search";
import type { SortOption } from "@/components/shared/filter-bar/sort-control";
import { RECENT_ACTIVITY_LABEL } from "@/components/shared/filter-bar/sort-control";
import type { BaseListFilters, SerializableDimension } from "@/lib/shared/list-filter";
import { parseListingSearch } from "@/lib/shared/listing-search";
import {
  readStatusParam,
  setStatusChoice,
  statusBuckets,
  statusNoun,
  STATUS_CHOICE_OPTIONS,
  type StatusChoice,
} from "@/lib/shared/status-choice";
import type { LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import { isIncompleteAnswer, LidoLendHistoryLoading } from "@/lib/lido-lend/loading";

export const LIDO_LEND_ITEMS_PER_PAGE = 20;

export interface LidoLendListFilters extends BaseListFilters {
  /** One of open / closed / all, or [] for the resting choice. */
  status: string[];
}

export const LIDO_LEND_LIST_DEFAULTS: LidoLendListFilters = {
  q: "",
  sortBy: "lastActivity",
  sortOrder: "desc",
  status: [],
};

export const lidoLendSortOptions: SortOption[] = [
  { value: "lastActivity", label: RECENT_ACTIVITY_LABEL },
  { value: "events", label: "Events" },
  { value: "created", label: "Created" },
];

/** An address or an ENS name in the search box; other text names no account. */
export function parseLidoLendSearch(q: string): { address?: string; ens?: string; unread?: true } {
  const s = parseListingSearch(q, false);
  if (s.kind === "address") return { address: s.address };
  if (s.kind === "ens") return { ens: s.name };
  return s.kind === "unread" ? { unread: true } : {};
}

/** Open while browsing; every status once the search names an account. */
function restingStatus(f: { q?: string }): StatusChoice {
  const s = parseLidoLendSearch(f.q ?? "");
  return s.address || s.ens ? "all" : "open";
}

function statusChoice(f: { status?: string[]; q?: string }): StatusChoice {
  return readStatusParam(f.status ?? []).choice ?? restingStatus(f);
}

/** The count line's noun: "open positions", "closed positions", "positions". */
export function lidoLendCountLine(f: LidoLendListFilters): { noun: string } {
  return { noun: statusNoun(statusChoice(f), "positions") };
}

export function lidoLendListDimensions(): SerializableDimension<LidoLendListFilters>[] {
  return [
    {
      id: "status",
      label: "Status",
      group: "Status",
      cardinality: "single",
      param: "status",
      options: STATUS_CHOICE_OPTIONS,
      segmented: true,
      get: (f) => [statusChoice(f)],
      defaultValues: (f) => [restingStatus(f)],
      set: (f, v) => ({ ...f, status: setStatusChoice(v, restingStatus(f), []).status }),
    },
  ];
}

/** One page and the index's total for the selection. `market` fixes the
 *  listing to one market (the market page's). */
export async function fetchLidoLendListingPage(
  filters: LidoLendListFilters,
  page: number,
  opts: { baseUrl?: string; signal?: AbortSignal; headers?: HeadersInit; market?: string; limit?: number } = {},
): Promise<{ data: LidoLendPositionSummary[]; total: number }> {
  const limit = opts.limit ?? LIDO_LEND_ITEMS_PER_PAGE;
  const qs = new URLSearchParams();
  // Closed takes every ending: closed, liquidated and settled.
  const choice = statusChoice(filters);
  const buckets = choice === "closed" ? ["closed", "liquidated", "settled"] : statusBuckets(choice, false);
  if (buckets) qs.set("status", buckets.join(","));
  qs.set("sortBy", lidoLendSortOptions.some((o) => o.value === filters.sortBy) ? filters.sortBy : "lastActivity");
  qs.set("sortOrder", filters.sortOrder);
  qs.set("limit", String(limit));
  qs.set("offset", String((page - 1) * limit));
  if (opts.market) qs.set("market", opts.market);
  const resolved = await resolveEnsQuery(filters, opts.baseUrl, opts.signal, opts.headers);
  if (!resolved) return { data: [], total: 0 };
  const search = parseLidoLendSearch(resolved.q);
  if (search.unread) return { data: [], total: 0 };
  if (search.address) qs.set("user", search.address);
  const res = await fetch(`${opts.baseUrl ?? ""}/api/lido-lend/positions?${qs.toString()}`, {
    cache: "no-store",
    signal: opts.signal,
    headers: opts.headers,
  });
  if (await isIncompleteAnswer(res)) throw new LidoLendHistoryLoading();
  if (!res.ok) throw new Error(`Lido Lend listing: ${res.status} ${res.statusText}`);
  const json = (await res.json()) as { data?: LidoLendPositionSummary[]; total?: number };
  return { data: json.data ?? [], total: json.total ?? 0 };
}
