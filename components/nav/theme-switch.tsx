"use client";

// The theme, a row in the profile control's menu (H20, ui-jobs 1140): the
// word "Theme" and three choices, Light, Dark and Auto (the system's), each a
// sun, a moon and a sun-moon, the one in force filled. It has one place at
// every width since the brand rail went (Miles, 24 Dec 2026); it stood at the
// rail's foot from md and at the wallet panel's foot below.
//
// The choices are menu radios, so the menu's arrow keys step through them
// with its other items, and a choice leaves the menu open, so the reader sees
// the page change under it.
//
// Until the stored theme is read on the client no choice is marked, so the
// server's render and the first client render agree.

import { useEffect, useState } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { useTheme } from "next-themes";

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "Auto", Icon: SunMoon },
] as const;

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const [read, setRead] = useState(false);
  useEffect(() => setRead(true), []);
  const now = read ? (theme ?? "system") : null;

  return (
    <div
      role="group"
      aria-label="Theme"
      className="flex min-h-11 w-full items-center gap-3 px-3 text-[15px] text-foreground"
      data-theme-switch=""
      data-theme-current={now ?? undefined}
      data-anatomy="H20.3"
    >
      <span aria-hidden="true">Theme</span>
      <span className="ml-auto flex items-center gap-0.5 rounded-lg bg-rb-100 p-0.5 dark:bg-rb-800">
        {THEMES.map(({ value, label, Icon }) => {
          const on = now === value;
          return (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={on}
              aria-label={`Theme: ${label}`}
              title={label}
              onClick={() => setTheme(value)}
              className={`flex size-8 cursor-pointer items-center justify-center rounded-md outline-none transition-colors focus-visible:ring-[1.5px] focus-visible:ring-blue-500 ${
                on ? "bg-background text-foreground shadow-sm dark:bg-rb-600" : "text-rb-500 hover:text-foreground"
              }`}
              data-theme-choice={value}
            >
              <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>
          );
        })}
      </span>
    </div>
  );
}
