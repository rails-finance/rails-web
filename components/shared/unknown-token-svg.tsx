"use client";

// Minimal placeholder for tokens with no resolvable icon.
//
// Just enough for the universal event-card flow: a neutral circle with the
// symbol's first character. Token coverage here (Liquity V2 only) means this
// is rarely if ever rendered.

import type { MouseEvent } from "react";

export interface UnknownTokenSvgProps {
  size?: number;
  symbol?: string;
  clickProps?: {
    onClick?: (e: MouseEvent) => void;
    role?: "button";
    title?: string;
  };
  clickClass?: string;
  /** No native title (a RevealTip around the glyph names the token). */
  untitled?: boolean;
}

export function UnknownTokenSvg({ size = 16, symbol, clickProps, clickClass, untitled }: UnknownTokenSvgProps) {
  // A principal token's symbol always begins "PT-", so its first letter says
  // nothing; it draws "PT". A pool share named "<pair> LP" (Polaris's
  // "pETH/WETH LP") draws "LP", where its first letter would be the pair's.
  // Everything else draws its first character.
  const s = symbol ?? "";
  const initial = /^PT-/i.test(s) ? "PT" : /\sLP$/.test(s) ? "LP" : (symbol ?? "?").slice(0, 1).toUpperCase();
  const label = symbol ?? "Unknown token";
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 rounded-full bg-marker text-rb-500 font-semibold leading-none ${clickClass ?? ""}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(initial.length > 1 ? 7 : 8, size * (initial.length > 1 ? 0.42 : 0.55)),
      }}
      role="img"
      aria-label={label}
      title={untitled ? undefined : label}
      {...(clickProps ?? {})}
      // Pressable, the letter's role is a button's, so it is marked as decoration beside a figure.
      data-prov-hidden={clickProps?.role ? "" : undefined}
    >
      {initial}
    </span>
  );
}
