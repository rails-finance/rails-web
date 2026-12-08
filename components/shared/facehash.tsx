/**
 * Facehash — deterministic face avatar from an Ethereum address.
 * Rounded square with colored background + eyes only (no mouth, no letter).
 * Eyes blink occasionally.
 *
 * `mono` draws the same face in one colour (the profile control, H20): in
 * dark the square filled with the current text colour and the eyes cut in the
 * page's background; in light the square outlined and the eyes in the text
 * colour (ui-jobs 509; `--facehash-fill`, `--facehash-eye`, globals.css). The
 * eyes are the round pair (ui-jobs 727).
 */
"use client";

import { useState, useEffect } from "react";
import { facehashNibbles as hashAddress } from "@/lib/shared/facehash-colour";

interface FacehashProps {
  address: string;
  size?: number;
  isBot?: boolean;
  /** The square in `currentColor`, the eyes in `--background`. */
  mono?: boolean;
}

export function Facehash({ address, size = 20, isBot, mono = false }: FacehashProps) {
  const a = (address || "0x0000000000000000000000000000000000000000").toLowerCase();
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    function scheduleBlink() {
      const delay = 2000 + Math.random() * 4000;
      timeout = setTimeout(() => {
        setBlinking(true);
        setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 150);
      }, delay);
    }
    scheduleBlink();
    return () => clearTimeout(timeout);
  }, []);

  const n = hashAddress(a);
  const hue = (n[0] * 16 + n[1]) * 1.41;
  const sat = 45 + n[2] * 2.5;
  const lum = 35 + n[3] * 1.5;
  const bg = mono ? "currentColor" : `hsl(${hue}, ${sat}%, ${lum}%)`;

  const eyeVariant = mono ? 0 : n[4] % 6;
  const eyeY = mono ? 9 : 9 + (n[5] % 3);

  const leftX = 6.5;
  const rightX = 13.5;

  const eyeColor = mono ? "var(--facehash-eye)" : lum > 45 ? "#1e293b" : "#e2e8f0";

  const square = mono ? (
    <rect
      x={0.75}
      y={0.75}
      width={18.5}
      height={18.5}
      rx="3.8"
      ry="3.8"
      style={{ fill: "var(--facehash-fill)", stroke: "currentColor", strokeWidth: 1.5 }}
    />
  ) : (
    <rect
      x={isBot ? 0.5 : 0}
      y={isBot ? 0.5 : 0}
      width={isBot ? 19 : 20}
      height={isBot ? 19 : 20}
      rx="4.4"
      ry="4.4"
      fill={bg}
      stroke={isBot ? "currentColor" : "none"}
      strokeWidth={isBot ? 1 : 0}
      className={isBot ? "text-foreground" : ""}
    />
  );

  if (blinking) {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="shrink-0 block">
        {square}
        <line
          x1={leftX - 1.6}
          y1={eyeY}
          x2={leftX + 1.6}
          y2={eyeY}
          stroke={eyeColor}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <line
          x1={rightX - 1.6}
          y1={eyeY}
          x2={rightX + 1.6}
          y2={eyeY}
          stroke={eyeColor}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  function renderEyes() {
    switch (eyeVariant) {
      case 0:
        return (
          <>
            <circle cx={leftX} cy={eyeY} r="1.8" fill={eyeColor} />
            <circle cx={rightX} cy={eyeY} r="1.8" fill={eyeColor} />
          </>
        );
      case 1:
        return (
          <>
            <circle cx={leftX} cy={eyeY} r="1.2" fill={eyeColor} />
            <circle cx={rightX} cy={eyeY} r="1.2" fill={eyeColor} />
          </>
        );
      case 2:
        return (
          <>
            <line
              x1={leftX - 1.8}
              y1={eyeY}
              x2={leftX + 1.8}
              y2={eyeY}
              stroke={eyeColor}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <line
              x1={rightX - 1.8}
              y1={eyeY}
              x2={rightX + 1.8}
              y2={eyeY}
              stroke={eyeColor}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        );
      case 3:
        return (
          <>
            <circle cx={leftX} cy={eyeY} r="2.2" fill={eyeColor} />
            <circle cx={leftX} cy={eyeY} r="0.9" fill={bg} />
            <circle cx={rightX} cy={eyeY} r="2.2" fill={eyeColor} />
            <circle cx={rightX} cy={eyeY} r="0.9" fill={bg} />
          </>
        );
      case 4:
        return (
          <>
            <path d={`M${leftX - 1.8} ${eyeY} Q${leftX} ${eyeY - 2.5} ${leftX + 1.8} ${eyeY}`} fill={eyeColor} />
            <path d={`M${rightX - 1.8} ${eyeY} Q${rightX} ${eyeY - 2.5} ${rightX + 1.8} ${eyeY}`} fill={eyeColor} />
          </>
        );
      case 5:
        return (
          <>
            <ellipse cx={leftX} cy={eyeY} rx="1.2" ry="2" fill={eyeColor} />
            <ellipse cx={rightX} cy={eyeY} rx="1.2" ry="2" fill={eyeColor} />
          </>
        );
      default:
        return null;
    }
  }

  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="shrink-0 block">
      {square}
      {renderEyes()}
    </svg>
  );
}
