"use client";

// CoW Protocol's front door on the shared front door
// (components/shared/protocol-front-door.tsx, ui-jobs 988): the mark, the name,
// the chain and the shared search (H15) landing on a wallet's trades, with
// `?find=1` putting the cursor in the search. No pills while CoW has no position
// listing and no /info page.

import { ProtocolFrontDoor } from "@/components/shared/protocol-front-door";

export function CowFrontDoor() {
  return <ProtocolFrontDoor session="cow" />;
}
