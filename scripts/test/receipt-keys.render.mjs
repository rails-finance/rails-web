// Run by scripts/test/receipt-keys.test.mjs through tsx (chain-truth-event.tsx imports through `@/`): an
// 18-decimal change with more than 15 significant digits, as the head registers it (chainTruthDeltaValue,
// from the float and from the decimal string) and as a transition cell states it (reconstructTransition),
// printed as JSON.
import { chainTruthDeltaValue, reconstructTransition } from "@/components/shared/chain-truth-event";

const prov = { kind: "chain", summary: "Amount — a test figure." };
const RAW = "1234.567890123456789012";
const n = (s) => Number(s);
const out = {};
for (const [name, change] of [
  ["in", RAW],
  ["out", `-${RAW}`],
]) {
  const t = reconstructTransition({ after: "5000", change, changeProv: prov, beforeProv: prov });
  out[name] = {
    signed: chainTruthDeltaValue(n(change), false, change),
    labeled: chainTruthDeltaValue(n(change), true, change),
    float: chainTruthDeltaValue(n(change), false),
    changeExact: t.changeExact,
  };
}
process.stdout.write(JSON.stringify(out));
