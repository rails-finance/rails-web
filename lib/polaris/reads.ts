// The addresses of every Polaris read, and the check on what comes back. Each
// takes the deployment: rails-server answers a call that names none with the
// August testnet's data and a 200, so no other file spells a Polaris api path
// (`npm run check:polaris-reads`).

import { polarisDeploymentById, type PolarisDeployment } from "@/lib/polaris/deployments";

type Query = URLSearchParams | Record<string, string>;

function address(root: string, d: PolarisDeployment, route: string, query: Query): string {
  const qs = new URLSearchParams(query);
  qs.set("deployment", d.apiId);
  return `${root}/${route}?${qs}`;
}

/** A read of the index: this site's proxy with no `baseUrl`, rails-server with
 *  its own. Both take the same path and query. */
export const polarisApiUrl = (d: PolarisDeployment, route: string, query: Query = {}, baseUrl = ""): string =>
  address(`${baseUrl}/api/polaris`, d, route, query);

/** A live read of the contracts, through this site's own route. */
export const polarisChainUrl = (d: PolarisDeployment, route: string, query: Query = {}, baseUrl = ""): string =>
  address(`${baseUrl}/api/chain/polaris`, d, route, query);

/** The deployment a request to this site's own routes names, or null: the
 *  route answers 400 (`NO_POLARIS_DEPLOYMENT`). */
export const requestedPolarisDeployment = (params: URLSearchParams): PolarisDeployment | null =>
  polarisDeploymentById(params.get("deployment"));

/** The pETH page states this reason to the reader, and a page open since before
 *  the calls named a deployment meets it, so it says what to do. */
export const NO_POLARIS_DEPLOYMENT = { error: "this page is out of date. Reload it." };

/** An answer that names another deployment than the one asked for. */
export class PolarisDeploymentMismatch extends Error {
  constructor(asked: string, answered: string) {
    super(`Polaris read: asked for ${asked}, answered for ${answered}`);
    this.name = "PolarisDeploymentMismatch";
  }
}

/** The answer, once the deployment it names (`deployment.id` on the markets,
 *  `deployment_id` on the deposits and loans) is the one asked for. An answer
 *  that names none passes. */
export function ofPolarisDeployment<T>(d: PolarisDeployment, answer: T): T {
  const a = answer as { deployment?: { id?: unknown } | null; deployment_id?: unknown } | null;
  const named = a?.deployment?.id ?? a?.deployment_id;
  if (typeof named === "string" && named !== d.apiId) throw new PolarisDeploymentMismatch(d.apiId, named);
  return answer;
}
