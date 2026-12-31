// The chart engine keeps its crosshair on through a drag, wherever the mouse
// goes, and takes it off when the mouse leaves the chart. A drag let go with
// the mouse already off the chart gives it no such leave, whether the mouse
// went or the page scrolled the chart from under it, so the crosshair and its
// date stay until the mouse next comes over (ui-jobs 1380).

/** Tells the chart in `el` that the mouse has left, where a press on it is let
 *  go off it. Returns its undoing. */
export function leaveWhenLetGo(el: HTMLElement): () => void {
  let pressed: Element | null = null;
  let frame = 0;
  const onDown = (e: MouseEvent) => {
    pressed = e.button === 0 && e.target instanceof HTMLCanvasElement ? e.target : null;
  };
  const onUp = (e: MouseEvent) => {
    const from = pressed;
    pressed = null;
    if (!from) return;
    const at = { clientX: e.clientX, clientY: e.clientY, view: window };
    // Two frames on, once the page has scrolled to the day let go at.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const under = document.elementFromPoint(at.clientX, at.clientY);
        if (under === from) return;
        from.dispatchEvent(new MouseEvent("mouseleave", at));
        // Let go on another part of the chart: the crosshair is that part's.
        if (under instanceof HTMLCanvasElement && el.contains(under))
          under.dispatchEvent(new MouseEvent("mouseenter", at));
      });
    });
  };
  el.addEventListener("mousedown", onDown, true);
  window.addEventListener("mouseup", onUp, true);
  return () => {
    cancelAnimationFrame(frame);
    el.removeEventListener("mousedown", onDown, true);
    window.removeEventListener("mouseup", onUp, true);
  };
}
