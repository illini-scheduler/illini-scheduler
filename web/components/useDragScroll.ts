"use client";
import { useCallback, useRef } from "react";

/**
 * Drag with the mouse to scroll a wide area sideways, for areas that hide their scrollbar (the gen-ed finder's table).
 * Touch and trackpads already scroll it, and the keyboard does once it's focused. A press on a control (a button, a
 * checkbox, a select) is left alone, and a drag that moved the content doesn't also follow a link. While the content is
 * wider than the area it carries `data-pans`, which gives it the pan cursor (app/globals.css); inside another such area,
 * the inner one takes the drag. Returns a callback
 * ref, so it works on elements that appear later. `fromButtons`: a row made of buttons (the finder's terms) also scrolls
 * when the drag starts on one; a press that doesn't move is still a click.
 */
export function useDragScroll<T extends HTMLElement>({ fromButtons = false } = {}): (el: T | null) => void {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((el: T | null) => {
    cleanup.current?.();
    cleanup.current = null;
    if (!el) return;
    let down = false;
    let moved = false;
    let startX = 0;
    let startLeft = 0;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const inner = (e.target as HTMLElement).closest("[data-pans]");
      if (inner && inner !== el && el.contains(inner)) return;
      if ((e.target as HTMLElement).closest(fromButtons ? "input, select, textarea" : "input, select, textarea, button, label, summary")) return;
      down = true;
      moved = false;
      startX = e.clientX;
      startLeft = el.scrollLeft;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 5) return; // a click wobbles a pixel or two
      if (!moved) {
        moved = true;
        el.setPointerCapture(e.pointerId);
        el.dataset.dragging = "true";
      }
      el.scrollLeft = startLeft - dx;
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      down = false;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      delete el.dataset.dragging;
    };
    // the click that ends a drag isn't a click on whatever is under the pointer
    const onClick = (e: MouseEvent) => {
      if (!moved) return;
      moved = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const noNativeDrag = (e: DragEvent) => e.preventDefault(); // links and text would start the browser's own drag
    const sizes = new ResizeObserver(() => el.toggleAttribute("data-pans", el.scrollWidth > el.clientWidth));
    for (const node of [el, ...el.children]) sizes.observe(node);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("dragstart", noNativeDrag);
    cleanup.current = () => {
      sizes.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("dragstart", noNativeDrag);
    };
  }, [fromButtons]);
}
