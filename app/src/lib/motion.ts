// Shared motion helpers. Only transform and opacity move; people who ask their system for less motion
// get the end state at once.
import { useLayoutEffect, useRef, type RefObject } from 'react';

export const EASE = 'cubic-bezier(0.22, 0.8, 0.3, 1)';
export const SPRING = 'cubic-bezier(0.3, 1.3, 0.5, 1)';

export const calm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function animate(el: Element | null, frames: Keyframe[], ms: number, easing = EASE): Animation | null {
  if (!el || calm()) return null;
  return el.animate(frames, { duration: ms, easing, fill: 'none' });
}

/** Where an element stands inside a positioned box, whatever is moving or scaled at the moment. */
function placeIn(box: HTMLElement, target: HTMLElement): { x: number; y: number; w: number; h: number; seen: boolean } {
  let x = 0;
  let y = 0;
  for (let el: HTMLElement | null = target; el && el !== box; el = el.offsetParent as HTMLElement | null) {
    x += el.offsetLeft;
    y += el.offsetTop;
  }
  let seen = true;
  for (let el = target.parentElement; el && el !== box; el = el.parentElement) {
    x -= el.scrollLeft;
    y -= el.scrollTop;
    // Scrolled out of its list: a pill there would lie over what surrounds the list.
    if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') {
      const list = el.getBoundingClientRect();
      const own = target.getBoundingClientRect();
      seen &&= own.top >= list.top - 1 && own.bottom <= list.bottom + 1;
    }
  }
  return { x, y, w: target.offsetWidth, h: target.offsetHeight, seen };
}

/** The active pill travels from the old choice to the new one. Mark the choice with data-on="true". */
export function useGlide(container: RefObject<HTMLElement | null>, active: string): RefObject<HTMLSpanElement | null> {
  const pill = useRef<HTMLSpanElement>(null);
  const last = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const box = container.current;
    const el = pill.current;
    if (!box || !el) return;
    const place = (move: boolean) => {
      const target = box.querySelector<HTMLElement>('[data-on="true"]');
      if (!target) {
        el.style.opacity = '0';
        last.current = null;
        return;
      }
      const at = placeIn(box, target);
      Object.assign(el.style, { opacity: at.seen ? '1' : '0', left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
      const from = last.current;
      if (move && from && at.w && at.h && (from.x !== at.x || from.y !== at.y)) {
        animate(
          el,
          [
            { transform: `translate(${from.x - at.x}px, ${from.y - at.y}px) scale(${from.w / at.w}, ${from.h / at.h})`, transformOrigin: '0 0' },
            { transform: 'none', transformOrigin: '0 0' }
          ],
          300
        );
      }
      last.current = at;
    };
    place(true);
    const watch = new ResizeObserver(() => place(false));
    watch.observe(box);
    const scrolled = () => place(false);
    box.addEventListener('scroll', scrolled, { capture: true, passive: true });
    return () => {
      watch.disconnect();
      box.removeEventListener('scroll', scrolled, { capture: true });
    };
  }, [container, active]);
  return pill;
}

/** A primary button leans a few pixels toward a near pointer. Mouse only. */
export function useMagnet<T extends HTMLElement>(reach = 70, pull = 0.18): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || calm()) return;
    let near = false;
    const move = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const inside = Math.abs(dx) < r.width / 2 + reach && Math.abs(dy) < r.height / 2 + reach / 2;
      if (!inside && !near) return;
      near = inside;
      const limit = (v: number) => Math.max(-6, Math.min(6, v * pull));
      el.style.translate = inside ? `${limit(dx)}px ${limit(dy)}px` : '';
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [reach, pull]);
  return ref;
}
