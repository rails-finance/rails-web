"use client";

import { createContext } from "react";

/** The live read finds a debt that the account's events do not show
 *  (lib/shared/unlisted-debt.ts): a past event's sheet does not say the account
 *  owed nothing. */
export const UnlistedDebtContext = createContext(false);
