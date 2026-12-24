import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'error' | 'job';

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
  progress?: { done: number; total: number; bytesDone?: number; bytesTotal?: number } | null;
  sticky?: boolean;
  action?: { label: string; onClick: () => void } | null;
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id'>) => string;
  update: (id: string, patch: Partial<Toast>) => void;
  dismiss: (id: string) => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function schedule(id: string, ms: number) {
  const old = timers.get(id);
  if (old) clearTimeout(old);
  timers.set(
    id,
    setTimeout(() => {
      useToasts.getState().dismiss(id);
    }, ms)
  );
}

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = Math.random().toString(36).slice(2, 10);
    const toast: Toast = { ...t, id };
    set((s) => ({ toasts: [...s.toasts.slice(-4), toast] }));
    if (!t.sticky && !t.progress) schedule(id, t.kind === 'error' ? 7000 : 4200);
    return id;
  },
  update: (id, patch) => {
    set((s) => ({ toasts: s.toasts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
    const cur = get().toasts.find((t) => t.id === id);
    if (cur && !cur.sticky && !cur.progress && !timers.has(id)) {
      schedule(id, cur.kind === 'error' ? 7000 : 4200);
    }
  },
  dismiss: (id) => {
    const tm = timers.get(id);
    if (tm) clearTimeout(tm);
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

export function toast(kind: ToastKind, title: string, detail?: string) {
  return useToasts.getState().push({ kind, title, detail });
}
