// The rail map's counted scroll lock (ui-jobs 965): the panel and a modal
// over it share it, and the page scrolls again only once both have let go,
// in either order.
import test from "node:test";
import assert from "node:assert/strict";

const { railScrollLock } = await import("../../lib/shared/rail-map/scroll-lock.ts");

test("the scroll lock: nested holders, unlocked in either order, restore the body's overflow once", () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const body = { style: { overflow: "auto" } };
    const unlocks = [railScrollLock(body), railScrollLock(body)];
    assert.equal(body.style.overflow, "hidden");
    unlocks[order[0]]();
    assert.equal(body.style.overflow, "hidden", "one holder left");
    unlocks[order[0]]();
    assert.equal(body.style.overflow, "hidden", "a second unlock from the same holder counts once");
    unlocks[order[1]]();
    assert.equal(body.style.overflow, "auto");
  }
});
