// The read of one address's pETH account, for the page and its server render.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { ofPolarisDeployment, polarisApiUrl } from "@/lib/polaris/reads";
import {
  pethErrorBody,
  PolarisPethHttpError,
  polarisPethQuery,
  type PolarisPethResponse,
} from "@/lib/sources/api/polaris-peth";

/** One read of the route: through the proxy from the browser (`baseUrl`
 *  absent), or the box from a server render. */
export async function readPolarisPeth(
  d: PolarisDeployment,
  address: string,
  params: Record<string, string | undefined>,
  opts: { baseUrl?: string; headers?: HeadersInit; signal?: AbortSignal } = {},
): Promise<PolarisPethResponse> {
  const url = polarisApiUrl(d, `peth/${address}`, polarisPethQuery(params), opts.baseUrl);
  const res = await fetch(url, { cache: "no-store", headers: opts.headers, signal: opts.signal });
  if (!res.ok) {
    const { reason, code } = pethErrorBody(await res.json().catch(() => null));
    throw new PolarisPethHttpError(res.status, res.statusText, reason, code);
  }
  return ofPolarisDeployment(d, (await res.json()) as PolarisPethResponse);
}
