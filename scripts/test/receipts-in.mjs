// Every receipt in a drawn tree, for a test run through tsx: the elements a
// component or a slots builder returns, walked prop by prop, with the operands
// each formula names and no row lists (lib/shared/prov-untraced.ts).
import { untracedInputs } from "@/lib/shared/prov-untraced";

const isReceipt = (x) => typeof x.summary === "string" && typeof x.kind === "string";

export function receiptsIn(tree) {
  const seen = new Set();
  const found = [];
  const walk = (x) => {
    if (!x || typeof x !== "object" || seen.has(x)) return;
    seen.add(x);
    if (isReceipt(x)) found.push(x);
    else for (const [k, v] of Object.entries(x)) if (!k.startsWith("_")) walk(v);
  };
  walk(tree);
  return found.map((info) => ({
    summary: info.summary,
    formula: info.formula ?? null,
    untraced: untracedInputs(info.formula, info.inputs ?? []),
  }));
}
