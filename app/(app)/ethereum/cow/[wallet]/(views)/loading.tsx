// The CoW wallet page's placeholder while the server reads the wallet's tokens
// and first page of trades (ui-jobs 988): the back button, then the shared
// detail body skeleton, as Liquity V2's Trove page draws it on a cold load.

import { DetailBackButton } from "@/components/shared/detail-back-row";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";

export default function Loading() {
  return (
    <div className="py-8 space-y-6">
      <DetailBackButton session="cow" />
      <DetailBodySkeleton />
    </div>
  );
}
