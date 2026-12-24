import { useEffect, useRef, useState, type RefObject } from 'react';
import { useUi } from './stores/ui';

export function useDebounced<T>(value: T, delay = 220): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

/**
 * Windows-Explorer style rubber-band selection inside a scroll container.
 * Items must carry `data-node-id`; interactive children should be marked with
 * `data-marquee-ignore` (rows themselves are ignored, blank space starts the band).
 */
export function useMarquee(
  ref: RefObject<HTMLElement | null>,
  orderedIds: string[],
  enabled: boolean,
  onEmptyClick?: () => void
) {
  const orderedRef = useRef(orderedIds);
  orderedRef.current = orderedIds;
  const emptyRef = useRef(onEmptyClick);
  emptyRef.current = onEmptyClick;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let startX = 0;
    let startY = 0;
    let base: string[] = [];
    let active = false;
    let moved = false;
    let box: HTMLDivElement | null = null;

    const cleanup = () => {
      active = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      box?.remove();
      box = null;
      document.body.style.userSelect = '';
    };

    const onMove = (ev: PointerEvent) => {
      if (!active) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) {
        moved = true;
        document.body.style.userSelect = 'none';
      }
      ev.preventDefault();
      const rect = el.getBoundingClientRect();
      const left = Math.min(startX, ev.clientX);
      const top = Math.min(startY, ev.clientY);
      const right = Math.max(startX, ev.clientX);
      const bottom = Math.max(startY, ev.clientY);
      if (!box) {
        box = document.createElement('div');
        box.className = 'marquee';
        el.appendChild(box);
      }
      box.style.left = `${left - rect.left + el.scrollLeft}px`;
      box.style.top = `${top - rect.top + el.scrollTop}px`;
      box.style.width = `${right - left}px`;
      box.style.height = `${bottom - top}px`;

      const hit: string[] = [];
      el.querySelectorAll<HTMLElement>('[data-node-id]').forEach((nodeEl) => {
        const r = nodeEl.getBoundingClientRect();
        if (r.left < right && r.right > left && r.top < bottom && r.bottom > top) {
          const id = nodeEl.dataset.nodeId;
          if (id) hit.push(id);
        }
      });
      const set = new Set(base);
      for (const id of hit) set.add(id);
      const ordered = orderedRef.current;
      useUi.getState().setSelected(ordered.filter((id) => set.has(id)));
    };

    const onUp = () => {
      const wasMoved = moved;
      cleanup();
      if (!wasMoved) emptyRef.current?.();
    };

    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0 || !ev.isPrimary || ev.pointerType === 'touch') return;
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-marquee-ignore]')) return;
      if (target.closest('button, a, input')) return;
      startX = ev.clientX;
      startY = ev.clientY;
      moved = false;
      base = ev.ctrlKey || ev.metaKey ? [...useUi.getState().selected] : [];
      active = true;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    el.addEventListener('pointerdown', onDown);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      cleanup();
    };
  }, [ref, enabled]);
}
