/** The Facehash's colour for an address, and an ink from it that reads on
 *  a canvas: the face's hue and saturation, its lightness stepped away
 *  from the canvas until it reaches the ratio (ui-jobs 1000). */

// Hash the full address so every character contributes to the visual.
// Uses FNV-1a to produce a 32-bit hash, then extracts pseudo-nibbles.
export function facehashNibbles(addr: string): number[] {
  let h = 0x811c9dc5; // FNV offset basis
  for (let i = 2; i < addr.length; i++) {
    h ^= addr.charCodeAt(i);
    h = Math.imul(h, 0x01000193); // FNV prime
  }
  h = h >>> 0; // unsigned
  // Run a second round with reversed input for more bits
  let h2 = 0x811c9dc5;
  for (let i = addr.length - 1; i >= 2; i--) {
    h2 ^= addr.charCodeAt(i);
    h2 = Math.imul(h2, 0x01000193);
  }
  h2 = h2 >>> 0;
  // Extract 8 nibbles (4 from each hash)
  return [
    (h >>> 28) & 0xf,
    (h >>> 24) & 0xf,
    (h >>> 20) & 0xf,
    (h >>> 16) & 0xf,
    (h2 >>> 28) & 0xf,
    (h2 >>> 24) & 0xf,
    (h2 >>> 20) & 0xf,
    (h2 >>> 16) & 0xf,
  ];
}

/** The face's square colour as HSL (hue in degrees, the rest in %). */
export function facehashHsl(address: string): { hue: number; sat: number; lum: number } {
  const n = facehashNibbles((address || "0x0000000000000000000000000000000000000000").toLowerCase());
  return { hue: (n[0] * 16 + n[1]) * 1.41, sat: 45 + n[2] * 2.5, lum: 35 + n[3] * 1.5 };
}

const hslRgb = (h: number, s: number, l: number): [number, number, number] => {
  const S = s / 100;
  const L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((x) => Math.round(x * 255)) as [number, number, number];
};
const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: readonly number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** WCAG contrast between two sRGB colours. */
export function contrastRatio(a: readonly number[], b: readonly number[]): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const hex = (c: readonly number[]) =>
  `#${c
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;

/** The face's colour as a hex ink reaching `ratio` on `canvas` (sRGB):
 *  unchanged where it does, else its lightness stepped by half a point,
 *  darker on a light canvas and lighter on a dark one. */
export function facehashInk(address: string, canvas: readonly number[], ratio = 3): string {
  const { hue, sat, lum: l0 } = facehashHsl(address);
  const down = lum(canvas) > 0.18;
  for (let l = l0; l >= 0 && l <= 100; l += down ? -0.5 : 0.5) {
    const c = hslRgb(hue, sat, l);
    if (contrastRatio(c, canvas) >= ratio) return hex(c);
  }
  return down ? "#000000" : "#FFFFFF";
}
