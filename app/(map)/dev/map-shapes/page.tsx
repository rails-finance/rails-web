// The rail map shape page: /dev/map-shapes (rails-ops
// standards/rail-map-shapes.md section 7, step 4; ui-jobs 1072). Every shape
// drawn on made-up wallets by its shape layout, for a look once per shape and
// as the preview for every later amendment; `?shape=<key>` opens one as the
// one map, its position windows drawn unless `&windows=0`. Only on a Vercel
// preview or under `next dev`, as the rail maps' `?fixture=` pages are
// (lib/shared/rail-map/fixture.ts); elsewhere a 404. It makes no request: no
// route, no chain read, no server read.

// focus: a local preview of the map shapes on made-up wallets, no asset or chain it reads.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import { MapShapesView } from "@/components/shared/rail-map/map-shapes-view";

export const metadata: Metadata = { title: "Rail map shapes", robots: { index: false, follow: false } };

export const dynamic = "force-dynamic";

export default async function MapShapesPage({
  searchParams,
}: {
  searchParams?: Promise<{ shape?: string | string[]; windows?: string | string[] }>;
}) {
  if (!railFixturesAllowed(process.env)) notFound();
  const q = await searchParams;
  const shape = typeof q?.shape === "string" ? q.shape : null;
  return <MapShapesView shape={shape} windows={q?.windows !== "0"} />;
}
