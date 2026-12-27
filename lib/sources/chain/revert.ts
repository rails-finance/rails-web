// Whether a failed call is the contract's own answer.

import { BaseError, ContractFunctionRevertedError } from "viem";

/** The contract reverted. A timeout or an HTTP error is no answer, nor is an
 *  endpoint's internal error (-32603), which viem names a revert too: a revert
 *  carries its return data, or the endpoint's text says so. */
export function answeredRevert(err: unknown): boolean {
  if (!(err instanceof BaseError)) return false;
  const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
  if (reverted) return reverted.raw != null || /revert/i.test(reverted.reason ?? "");
  return err.walk((e) => /execution reverted/i.test((e as BaseError).details ?? "")) != null;
}
