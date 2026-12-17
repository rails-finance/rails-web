"use client";

import { createContext } from "react";

/** The protocol's hue for the first view's events spine (ui-jobs 1061).
 *  FirstView provides it from the position's identity, read outside its
 *  `PlainSectionsContext`, which nulls `usePositionCardIdentity` inside. */
export const FirstViewHueContext = createContext<number | null>(null);
