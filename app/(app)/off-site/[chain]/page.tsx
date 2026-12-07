import { notFound } from "next/navigation";

// focus: a 404 page for a chain off the site, with no figures to narrow.

// Always 404: layout.tsx beside this page draws the off-site words and says why.
export default function OffSitePage(): never {
  notFound();
}
