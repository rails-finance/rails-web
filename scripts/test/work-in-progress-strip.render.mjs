// Run by scripts/test/work-in-progress-strip.test.mjs through tsx. Prints JSON.
const { unlaunchedSubject } = await import("../../components/shared/work-in-progress-strip.tsx");
const { PROTOCOLS } = await import("../../lib/shared/protocols.ts");
const { PAUSED_PREFIX, pausedChainOfPath } = await import("../../lib/shared/chain-pause.ts");
const said = (path) => unlaunchedSubject(path)?.subject ?? null;
const paused = [...PROTOCOLS.map((p) => p.href), "/coverage/base", "/coverage/arbitrum"].filter(pausedChainOfPath);
console.log(
  JSON.stringify({
    paused: paused.map((path) => [path, said(path), said(`${PAUSED_PREFIX}${path}`)]),
    unlaunched: PROTOCOLS.filter((p) => p.unlaunched && !p.lifecycle && !pausedChainOfPath(p.href)).map((p) => [
      p.href,
      said(p.href),
    ]),
  }),
);
