import { create } from 'zustand';
import * as tus from 'tus-js-client';
import { invalidateFs } from '../lib/query';

export type UploadStatus = 'queued' | 'uploading' | 'paused' | 'done' | 'error' | 'canceled';

export interface UploadItem {
  key: string;
  name: string;
  relpath?: string;
  size: number;
  parentId: string;
  status: UploadStatus;
  loaded: number;
  speed: number;
  eta: number | null;
  error?: string;
  startedAt?: number;
  lastTick?: number;
  lastBytes?: number;
}

interface UploadState {
  items: UploadItem[];
  collapsed: boolean;
  addFiles: (files: { file: File; relpath?: string }[], parentId: string) => number;
  pause: (key: string) => void;
  resume: (key: string) => void;
  cancel: (key: string) => void;
  retry: (key: string) => void;
  clearFinished: () => void;
  dismiss: (key: string) => void;
  setCollapsed: (v: boolean) => void;
}

const uploads = new Map<string, tus.Upload>();
const files = new Map<string, File>();
let seq = 0;
const MAX_PARALLEL = 2;

function patch(key: string, p: Partial<UploadItem>) {
  useUploads.setState((s) => ({ items: s.items.map((i) => (i.key === key ? { ...i, ...p } : i)) }));
}

function guessError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/401|unauthor/i.test(msg)) return 'Sesi berakhir — muat ulang lalu masuk lagi';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'Koneksi terputus — unggahan bisa dilanjutkan';
  if (/413/.test(msg)) return 'Berkas ditolak server (terlalu besar)';
  return msg.replace(/^tus:\s*/i, '').slice(0, 200) || 'Unggahan gagal';
}

function startUpload(key: string, fresh: boolean) {
  const st = useUploads.getState().items.find((i) => i.key === key);
  const file = files.get(key);
  if (!st || !file) return;

  if (!fresh) {
    const existing = uploads.get(key);
    if (existing) {
      // Resume via tus: HEAD + PATCH from the last confirmed offset.
      patch(key, { status: 'uploading', error: undefined, lastTick: performance.now(), lastBytes: st.loaded });
      existing.start();
      return;
    }
  }

  const now = performance.now();
  patch(key, { status: 'uploading', error: undefined, loaded: 0, speed: 0, eta: null, startedAt: now, lastTick: now, lastBytes: 0 });

  const upload = new tus.Upload(file, {
    endpoint: '/api/tus',
    chunkSize: 8 * 1024 * 1024,
    retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
    uploadDataDuringCreation: false,
    storeFingerprintForResuming: false,
    removeFingerprintOnSuccess: true,
    metadata: {
      filename: file.name,
      filetype: file.type || 'application/octet-stream',
      parentId: st.parentId || '',
      ...(st.relpath ? { relpath: st.relpath } : {}),
    },
    onProgress: (sent) => {
      const cur = useUploads.getState().items.find((i) => i.key === key);
      if (!cur || cur.status === 'canceled' || cur.status === 'paused') return;
      const t = performance.now();
      const dt = Math.max(0.25, (t - (cur.lastTick || t)) / 1000);
      const delta = Math.max(0, sent - (cur.lastBytes || 0));
      const inst = delta / dt;
      const speed = cur.speed > 0 ? cur.speed * 0.55 + inst * 0.45 : inst;
      const eta = speed > 0 ? Math.max(0, (cur.size - sent) / speed) : null;
      patch(key, { loaded: Math.min(sent, cur.size), speed, eta, lastTick: t, lastBytes: sent });
    },
    onSuccess: () => {
      const cur = useUploads.getState().items.find((i) => i.key === key);
      if (cur?.status === 'canceled') return;
      patch(key, { status: 'done', loaded: cur?.size ?? cur?.loaded ?? 0, speed: 0, eta: 0, error: undefined });
      uploads.delete(key);
      invalidateFs();
      pump();
    },
    onError: (err) => {
      const cur = useUploads.getState().items.find((i) => i.key === key);
      if (cur?.status === 'canceled' || cur?.status === 'paused') return;
      patch(key, { status: 'error', error: guessError(err), speed: 0, eta: null });
      pump();
    },
  });
  uploads.set(key, upload);
  upload.start();
}

function pump() {
  const items = useUploads.getState().items;
  let running = items.filter((i) => i.status === 'uploading').length;
  for (const it of items) {
    if (running >= MAX_PARALLEL) break;
    if (it.status === 'queued') {
      startUpload(it.key, true);
      running++;
    }
  }
}

export const useUploads = create<UploadState>((set, get) => ({
  items: [],
  collapsed: false,

  addFiles: (list, parentId) => {
    const added: UploadItem[] = [];
    for (const { file, relpath } of list) {
      const key = `${Date.now().toString(36)}-${seq++}`;
      files.set(key, file);
      added.push({
        key,
        name: file.name,
        relpath,
        size: file.size,
        parentId,
        status: 'queued',
        loaded: 0,
        speed: 0,
        eta: null,
      });
    }
    if (!added.length) return 0;
    set((s) => ({ items: [...s.items, ...added], collapsed: false }));
    pump();
    return added.length;
  },

  pause: (key) => {
    const up = uploads.get(key);
    patch(key, { status: 'paused', speed: 0, eta: null });
    up?.abort(false);
  },

  resume: (key) => {
    const it = get().items.find((i) => i.key === key);
    if (!it) return;
    patch(key, { status: 'uploading', lastTick: performance.now() });
    const up = uploads.get(key);
    if (up) up.start();
    else startUpload(key, true);
    pump();
  },

  cancel: (key) => {
    const up = uploads.get(key);
    patch(key, { status: 'canceled', speed: 0, eta: null });
    uploads.delete(key);
    files.delete(key);
    up?.abort(true);
    pump();
  },

  retry: (key) => {
    if (!files.has(key)) return;
    startUpload(key, false);
    pump();
  },

  clearFinished: () => {
    set((s) => ({
      items: s.items.filter((i) => i.status === 'uploading' || i.status === 'queued' || i.status === 'paused'),
    }));
  },

  dismiss: (key) => {
    const up = uploads.get(key);
    if (up) {
      up.abort(true);
      uploads.delete(key);
    }
    files.delete(key);
    set((s) => ({ items: s.items.filter((i) => i.key !== key) }));
    pump();
  },

  setCollapsed: (collapsed) => set({ collapsed }),
}));
