// An amount off the Alchemix routes as a number. The routes round `formatted`
// to six decimals, so a balance under half a millionth arrives as 0 beside a
// raw that is not; that one is read from its raw.

export function amountOf(a: { raw: string; formatted: number; decimals?: number }): number {
  return a.formatted !== 0 ? a.formatted : Number(a.raw) / 10 ** (a.decimals ?? 18) || 0;
}
