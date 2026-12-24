import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import type { Kind } from '../lib/types';

/**
 * Inline filename editor. For files, the basename is pre-selected so the
 * extension is not accidentally wiped (Explorer behaviour).
 */
export function NameEditor({
  initial,
  kind,
  onCommit,
  onCancel,
  className,
}: {
  initial: string;
  kind: Kind;
  onCommit: (name: string) => Promise<boolean>;
  onCancel: () => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const busy = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const dot = kind === 'file' ? initial.lastIndexOf('.') : -1;
    const end = dot > 0 ? dot : initial.length;
    try {
      el.setSelectionRange(0, end);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function commit() {
    if (finished.current || busy.current) return;
    const v = value.trim().replace(/[. ]+$/g, '');
    if (!v || v === initial) {
      finished.current = true;
      onCancel();
      return;
    }
    busy.current = true;
    const ok = await onCommit(v);
    busy.current = false;
    if (ok) {
      finished.current = true;
    } else {
      setError(true);
      setTimeout(() => setError(false), 450);
      ref.current?.focus();
      ref.current?.select();
    }
  }

  return (
    <input
      ref={ref}
      value={value}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => {
        void commit();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          void commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finished.current = true;
          onCancel();
        }
      }}
      className={clsx(
        'h-[24px] min-w-0 rounded-[4px] border bg-canvas px-1.5 text-[13px] text-ink outline-none',
        error ? 'anim-shake border-danger ring-2 ring-danger/20' : 'border-accent ring-2 ring-[color-mix(in_srgb,var(--c-accent)_18%,transparent)]',
        className
      )}
    />
  );
}
