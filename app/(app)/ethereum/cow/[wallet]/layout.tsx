// The address check for every CoW wallet route (ui-jobs 988). It sits above the
// `(views)` group's loading.tsx, whose Suspense shell would otherwise flush
// first and pin a page's notFound() at 200; a layout's notFound() runs before
// any boundary under it, so a URL whose segment is no address answers 404.
import { notFound } from "next/navigation";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export default async function CowWalletLayout({
  params,
  children,
}: {
  params: Promise<{ wallet: string }>;
  children: React.ReactNode;
}) {
  const { wallet } = await params;
  if (!ADDRESS.test(wallet)) notFound();
  return <>{children}</>;
}
