// A run's count where the run is not a group frame (the market-note,
// protocol-change and liquidation runs between rows, and the first view's
// mini timeline): a small chip after the word, the count in bold on the
// marker fill, a step smaller than the word. A group frame's count is its
// pill (group-frame.tsx). The row's name carries the count in words, so the
// chip is hidden from assistive technology. `data-group-count` carries the number for the verifiers;
// `data-prov-exempt`: a row count, the "event numbers" class.

export function CountChip({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      data-prov-exempt=""
      data-group-count={count}
      className="ml-1.5 inline-flex items-center self-center rounded bg-marker px-1.5 py-0.5 align-middle text-[0.86em] font-bold leading-none text-foreground"
    >
      {count.toLocaleString("en-US")}
    </span>
  );
}
