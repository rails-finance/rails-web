"use client";

// The beta notes for the client chrome (rails-ops TO-DO-ui-jobs 1036): the root
// layout works out each explorer's note on the server (coverage.ts
// `betaNotes`) and hands the map down, so the chooser and the home directory
// read a few short strings and DEPTH stays out of every page's bundle.

import { createContext, useContext, type ReactNode } from "react";

const BetaNotes = createContext<Record<string, string>>({});

export function BetaProvider({ notes, children }: { notes: Record<string, string>; children: ReactNode }) {
  return <BetaNotes.Provider value={notes}>{children}</BetaNotes.Provider>;
}

/** The explorer's beta note, or undefined when it reads stable. */
export function useBetaNote(id: string): string | undefined {
  return useContext(BetaNotes)[id];
}
