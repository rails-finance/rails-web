// The 404 for a URL no route matches, and for a /start path the guided way in
// does not hold. A detail route's 404 is components/shared/route-not-found.tsx.

import { PageShell } from "@/components/nav/page-shell";
import { PageNotFound } from "@/components/site/page-not-found";
import { SiteFooter } from "@/components/site/SiteFooter";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function NotFound() {
  return (
    // In neither route group, so it draws the site shell itself (ui-jobs 498).
    <PageShell column="site" footer={<SiteFooter />}>
      <PageNotFound />
    </PageShell>
  );
}
