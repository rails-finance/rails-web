// A line that shows one reading at a time, a press stepping to the next: the
// readings in their order, the first where nothing is stored. The choice holds
// across pages for the browser.

export interface SteppedReading<R extends string> {
  first: R;
  stored: () => R;
  store: (r: R) => void;
  /** The reading after `r`, skipping any the line cannot show. */
  next: (r: R, can: (r: R) => boolean) => R;
}

export function steppedReading<R extends string>(key: string, order: readonly R[]): SteppedReading<R> {
  return {
    first: order[0],
    stored() {
      try {
        return order.find((r) => r === localStorage.getItem(key)) ?? order[0];
      } catch {
        return order[0];
      }
    },
    store(r) {
      try {
        localStorage.setItem(key, r);
      } catch {}
    },
    next(r, can) {
      for (let i = 1; i <= order.length; i++) {
        const n = order[(order.indexOf(r) + i) % order.length];
        if (can(n)) return n;
      }
      return r;
    },
  };
}
