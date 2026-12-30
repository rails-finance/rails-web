// What a page calls the position it is about, inside a sentence ("Trove",
// "vault", "account"), for a card every family shares. A receipt written in a
// family's file takes its noun from EVENT_NOUNS (./event-notes.ts).

import { positionNounOne, protocolForPathname } from "./protocols";
import type { SessionProtocol } from "./sessions";

/** The explorers whose sentences say another word than their list's tab. */
const SAID: Partial<Record<SessionProtocol, string>> = {
  "compound-v2": "account",
  moonwell: "account",
  "moonwell-base": "account",
  cow: "trade",
};

/** The pages of an explorer that are about something else than its positions. */
const PARTS: readonly (readonly [part: string, noun: string])[] = [
  ["stability-pool", "deposit"],
  ["staking", "stake"],
  ["reserve-loans", "loan"],
];

export function pageNoun(pathname: string | null): string {
  const entry = protocolForPathname(pathname);
  if (!entry || !pathname) return "position";
  const part = PARTS.find(([p]) => pathname.startsWith(`${entry.href}/${p}/`));
  if (part) return part[1];
  const session = entry.session as SessionProtocol;
  const noun = SAID[session] ?? positionNounOne(session);
  // A Trove is a name; the rest are plain words.
  return noun === "Trove" ? noun : noun.toLowerCase();
}
