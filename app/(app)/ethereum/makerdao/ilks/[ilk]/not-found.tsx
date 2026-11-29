// The 404 body for an ilk name the MakerDAO index holds no vaults under. No
// loading boundary sits above this route, so the status is a real 404; see
// components/shared/route-not-found.tsx.
import { RouteNotFound } from "@/components/shared/route-not-found";

export default function MakerIlkNotFound() {
  return (
    <RouteNotFound
      session="makerdao"
      heading="No such collateral type"
      backHref="/ethereum/makerdao/system"
      backLabel="Browse MakerDAO collateral types"
    >
      The name in the URL is not a collateral type the MakerDAO index holds vaults in.
    </RouteNotFound>
  );
}
