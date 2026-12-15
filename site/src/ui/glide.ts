import { useLayoutEffect, useState, type RefObject } from 'react';

export interface GlidePos {
  /** distance from the inline-start edge of the container (right edge in RTL), in px */
  start: number;
  size: number;
}

/**
 * Measures the selected child (matched by `selector`) so an ink line or sliding pill can glide to it.
 * Offsets are logical (from the inline-start edge), so the same code works in RTL and LTR.
 */
export function useGlide(container: RefObject<HTMLElement | null>, selector: string, dep: unknown): GlidePos | null {
  const [pos, setPos] = useState<GlidePos | null>(null);
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>(selector);
      if (!el) return setPos(null);
      const rtl = getComputedStyle(root).direction === 'rtl';
      const start = rtl ? root.clientWidth - (el.offsetLeft + el.offsetWidth) : el.offsetLeft;
      setPos((prev) => (prev && prev.start === start && prev.size === el.offsetWidth ? prev : { start, size: el.offsetWidth }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [container, selector, dep]);
  return pos;
}
