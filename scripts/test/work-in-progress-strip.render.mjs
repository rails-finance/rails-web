// Run by scripts/test/work-in-progress-strip.test.mjs through tsx. Prints JSON.
const { unlaunchedSubject } = await import("../../components/shared/work-in-progress-strip.tsx");
const { PROTOCOLS } = await import("../../lib/shared/protocols.ts");
const { PAUSED_PREFIX, pausedChainOfPath } = await import("../../lib/shared/chain-pause.ts");
const { createElement: h } = await import("react");
const { renderToString } = await import("react-dom/server");
const { PathnameContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime.js");
const { FocusChainGate } = await import("../../components/shared/aim-gate.tsx");
/** What the shell's gate draws round a page at a path. */
const gate = (path) => renderToString(h(PathnameContext.Provider, { value: path }, h(FocusChainGate, null, "page")));
const said = (path) => unlaunchedSubject(path)?.subject ?? null;
const paused = [...PROTOCOLS.map((p) => p.href), "/coverage/base", "/coverage/arbitrum"].filter(pausedChainOfPath);
console.log(
  JSON.stringify({
    paused: paused.map((path) => [path, said(path), said(`${PAUSED_PREFIX}${path}`)]),
    gates: paused.map((path) => [path, gate(path), gate(`${PAUSED_PREFIX}${path}`)]),
    shown: gate("/ethereum/aave-v4"),
    unlaunched: PROTOCOLS.filter((p) => p.unlaunched && !p.lifecycle && !pausedChainOfPath(p.href)).map((p) => [
      p.href,
      said(p.href),
    ]),
  }),
);
