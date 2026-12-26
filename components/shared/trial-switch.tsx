"use client";

// The heading trial's switch (ui-jobs 1193): a small round button at the
// page's bottom left that opens a panel with three pairs, the look (today's or
// the new one), the theme (light or dark) and the dark page's ground (today's
// blue-grey or black). Each choice is kept from page to page. Its buttons are
// 44px tall for a thumb; the panel closes from its button, Escape or a tap
// outside it.

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { setTrial, useTrialGround, useTrialLook } from "@/lib/shared/trial-look";

function Pair({
  label,
  options,
  value,
  pick,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value: string | null;
  pick: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span className="w-14 text-xs font-semibold text-rb-500">{label}</span>
      <span className="flex flex-1 gap-1 rounded-xl bg-rb-200/70 p-1 dark:bg-white/10">
        {options.map(([v, words]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => pick(v)}
            className={`h-11 flex-1 cursor-pointer rounded-lg px-3 text-sm transition-colors focus-ring ${
              value === v
                ? "bg-background font-semibold text-foreground shadow-sm dark:bg-white/15"
                : "text-rb-500 hover:text-foreground"
            }`}
          >
            {words}
          </button>
        ))}
      </span>
    </div>
  );
}

export function TrialSwitch() {
  const look = useTrialLook();
  const ground = useTrialGround();
  const { resolvedTheme, setTheme } = useTheme();
  const [read, setRead] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setRead(true), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (!read) return null;
  return (
    <div
      ref={box}
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-50 flex flex-col items-start gap-2 print:hidden"
      data-trial-switch=""
    >
      {open && (
        <div
          id="trial-switch-panel"
          className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-2 rounded-2xl border border-black/10 bg-background/95 p-3 shadow-lg backdrop-blur dark:border-white/15"
        >
          <Pair
            label="Look"
            options={[
              ["today", "Today"],
              ["new", "New"],
            ]}
            value={look}
            pick={(v) => setTrial("look", v)}
          />
          <Pair
            label="Theme"
            options={[
              ["light", "Light"],
              ["dark", "Dark"],
            ]}
            value={resolvedTheme ?? null}
            pick={setTheme}
          />
          <Pair
            label="Dark"
            options={[
              ["blue", "Blue-grey"],
              ["black", "Black"],
            ]}
            value={ground}
            pick={(v) => setTrial("ground", v)}
          />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="trial-switch-panel"
        className="flex h-11 cursor-pointer items-center gap-2 rounded-full border border-black/10 bg-background/90 px-4 text-sm font-semibold text-foreground shadow-lg backdrop-blur focus-ring dark:border-white/15"
      >
        <span
          aria-hidden="true"
          className="size-4 rounded-full border border-current bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)]"
        />
        {open ? "Close" : "Trial"}
      </button>
    </div>
  );
}
