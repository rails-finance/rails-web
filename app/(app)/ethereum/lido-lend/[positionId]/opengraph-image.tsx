// This position's live share card: the position page's own server read
// (`loadLidoLendPosition`, cached per request), mapped by
// lib/lido-lend/share-card.ts. No new read path.

import { LIDO_LEND_POSITION_ID } from "@/lib/lido-lend/deployment";
import { loadLidoLendPosition } from "@/lib/lido-lend/page-data";
import { lidoLendShareCardModel } from "@/lib/lido-lend/share-card";
import { positionImage } from "@/lib/share/position-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This position's live Lido Lend position card";

interface Props {
  params: Promise<{ positionId: string }>;
}

export default async function Image({ params }: Props) {
  const id = decodeURIComponent((await params).positionId).toLowerCase();
  return positionImage({
    session: "lido-lend",
    load: async () => {
      if (!LIDO_LEND_POSITION_ID.test(id)) return null;
      const data = await loadLidoLendPosition(id);
      return data && !data.loading ? lidoLendShareCardModel(data.position, data.market) : null;
    },
  });
}
