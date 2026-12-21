"use client";

import { createContext } from "react";

/** The protocol's hue for the first view's events spine.
 *  FirstView provides it from the position's identity, read outside its
 *  `PlainSectionsContext`, which nulls `usePositionCardIdentity` inside. */
export const FirstViewHueContext = createContext<number | null>(null);

/** The protocol whose mark stands in the disc at the foot of the events
 *  spine: the position's protocol where it has a brand hue and a mark, as the
 *  timeline's end disc (event-card.tsx). */
export const FirstViewDiscContext = createContext<string | null>(null);
