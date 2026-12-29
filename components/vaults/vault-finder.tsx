"use client";

// Find an address in this vault (V4, rails-ops ui-jobs 407, 1309; survey
// 2026-10-20 §6): on every vault page, in the vault's heading row before the ⋮,
// where a listing keeps its search (N1.1): an icon until pressed, then the
// field. A native GET form: it submits `?holder=` to the vault's path, which
// sends the reader on (307) to the holder's page under the vault, `/<chain>/
// <protocol>/vaults/<vault>/<holder>` (decision 0028 point 2), where every
// outcome of the input is stated.

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search } from "lucide-react";
import { SearchBox } from "@/components/shared/front-door-search";
import { PILL_ICON_BUTTON } from "@/components/shared/filter-bar/filter-pill";

/** `noun`: what the page is, "vault" unless the protocol says "pool". */
export function VaultFinder({ noun = "vault" }: { noun?: "vault" | "pool" }) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const icon = useRef<HTMLButtonElement>(null);
  // The focus moves inside the press: a phone raises its keyboard for no other.
  const show = () => {
    flushSync(() => setOpen(true));
    field.current?.focus();
  };
  const close = () => {
    flushSync(() => {
      setTyped("");
      setOpen(false);
    });
    icon.current?.focus();
  };
  const label = `Find an address in this ${noun}`;
  return (
    <div className="flex min-w-0 sm:-my-1" data-anatomy="V4" data-skel-section="vault-lookup">
      {open ? (
        <form method="get" role="search" aria-label={label} className="w-[min(300px,calc(100vw-8rem))]">
          <input type="hidden" name="holder" value={typed.trim()} />
          <SearchBox
            value={typed}
            onChange={setTyped}
            placeholder="Address or ENS name"
            size="pill"
            inputRef={field}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "Enter" && !typed.trim()) e.preventDefault();
            }}
            onBlur={() => typed === "" && setOpen(false)}
            onClear={close}
          />
        </form>
      ) : (
        <button
          type="button"
          ref={icon}
          onClick={show}
          className={PILL_ICON_BUTTON}
          aria-label={label}
          title={label}
          data-search-open=""
        >
          <Search className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      )}
      {/* With no script the icon opens nothing: the form stands in its place. */}
      <noscript>
        <style>{"[data-search-open]{display:none}"}</style>
        <form method="get" role="search" aria-label={label} className="w-[min(300px,calc(100vw-8rem))]">
          <input
            type="search"
            name="holder"
            required
            aria-label={label}
            placeholder="Address or ENS name"
            className="h-11 w-full rounded-full bg-raised px-4 text-base text-foreground placeholder:text-rb-500 focus-ring sm:h-10 sm:text-sm"
          />
        </form>
      </noscript>
    </div>
  );
}
