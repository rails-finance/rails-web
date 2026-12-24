import { PageShell } from "@/components/nav/page-shell";
import { SiteFooter } from "@/components/site/SiteFooter";

/** Site routes (home, about, blog, coverage, pulse, privacy, terms, export):
 *  the Rails glyph (H15.1) and H20 at the top corners from md, as the app
 *  pages have them (ui-jobs 498, 1140),
 *  in the site column, with the marketing footer. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <PageShell column="site" footer={<SiteFooter />}>
      {children}
    </PageShell>
  );
}
