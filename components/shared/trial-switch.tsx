"use client";

// The heading trial's switch (ui-jobs 1193): a small panel at the page's
// bottom left with three pairs, the look (today's or the new one), the dark
// page's ground (today's blue-grey or black) and the theme (light or dark).

import { useEffect, useState } from "react";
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
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="w-12 text-[11px] font-semibold uppercase tracking-wide text-rb-500">{label}</span>
      <span className="flex gap-0.5 rounded-lg bg-rb-200/70 p-0.5 dark:bg-white/10">
        {options.map(([v, words]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => pick(v)}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors focus-ring ${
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
  useEffect(() => setRead(true), []);
  if (!read) return null;
  return (
    <div
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 flex flex-col gap-1.5 rounded-xl border border-black/10 bg-background/90 p-2.5 shadow-lg backdrop-blur dark:border-white/10"
      data-trial-switch=""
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
  );
}
