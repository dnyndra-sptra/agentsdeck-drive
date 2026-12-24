import { api, ApiError, errorMessage } from './api';
import { invalidateFs } from './query';
import { useUi } from '../stores/ui';
import { useNav } from '../stores/nav';
import { useToasts, toast } from '../stores/toasts';
import { formatBytes, formatCount } from './format';
import { previewKind } from './filetypes';
import type { Job, NodeItem } from './types';

export function showError(e: unknown) {
  toast('error', 'Gagal', errorMessage(e));
}

/* ----------------------------- opening ----------------------------- */

export function triggerDownload(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadNode(node: NodeItem) {
  if (node.kind === 'folder') triggerDownload(`/api/fs/zip?folder=${encodeURIComponent(node.id)}`);
  else triggerDownload(`/api/fs/download/${encodeURIComponent(node.id)}`);
}

export function downloadSelection(nodes: NodeItem[]) {
  if (!nodes.length) return;
  if (nodes.length === 1) return downloadNode(nodes[0]);
  triggerDownload(`/api/fs/zip?ids=${nodes.map((n) => encodeURIComponent(n.id)).join(',')}`);
}

export function openNode(node: NodeItem) {
  if (node.kind === 'folder') {
    useNav.getState().navigate(node.id);
    return;
  }
  if (previewKind(node)) {
    useUi.getState().setPreview(node.id);
    return;
  }
  downloadNode(node);
}

/* ----------------------------- clipboard ----------------------------- */

export function copySelection(mode: 'copy' | 'cut', ids?: string[]) {
  const sel = ids ?? useUi.getState().selected;
  if (!sel.length) return;
  useUi.getState().setClipboard({ mode, ids: sel });
  toast('info', mode === 'copy' ? `${formatCount(sel.length)} item disalin` : `${formatCount(sel.length)} item dipotong`);
}

export function clearClipboard() {
  useUi.getState().setClipboard(null);
}

async function pollCopyJob(job: Job, label: string) {
  const toastId = useToasts.getState().push({
    kind: 'job',
    title: `${label}…`,
    progress: { done: job.done, total: job.total, bytesDone: job.bytesDone, bytesTotal: job.bytesTotal },
    sticky: true,
  });
  const tick = async () => {
    try {
      const j = await api<Job>(`/api/jobs/${job.id}`);
      if (j.status === 'done') {
        useToasts.getState().update(toastId, {
          kind: 'success',
          sticky: false,
          title: 'Penyalinan selesai',
          detail: `${formatCount(j.done)} item · ${formatBytes(j.bytesDone)}`,
          progress: null,
        });
        invalidateFs();
        return;
      }
      if (j.status === 'error' || j.status === 'canceled') {
        useToasts.getState().update(toastId, {
          kind: 'error',
          sticky: false,
          title: 'Penyalinan gagal',
          detail: j.error || 'Terjadi kesalahan',
          progress: null,
        });
        invalidateFs();
        return;
      }
      const pct = j.bytesTotal > 0 ? j.bytesDone / j.bytesTotal : 0;
      useToasts.getState().update(toastId, {
        title: `${label}…`,
        progress: { done: j.done, total: j.total, bytesDone: j.bytesDone, bytesTotal: j.bytesTotal },
      });
      void pct;
      setTimeout(tick, 600);
    } catch (e) {
      useToasts.getState().update(toastId, {
        kind: 'error',
        sticky: false,
        title: 'Penyalinan gagal',
        detail: errorMessage(e),
        progress: null,
      });
    }
  };
  setTimeout(tick, 500);
}

export async function pasteTo(destId: string) {
  const clip = useUi.getState().clipboard;
  if (!clip || !clip.ids.length) return;
  const label = clip.mode === 'copy' ? `Menyalin ${formatCount(clip.ids.length)} item` : `Memindahkan ${formatCount(clip.ids.length)} item`;
  try {
    if (clip.mode === 'cut') {
      await api('/api/fs/move', { method: 'POST', body: { ids: clip.ids, destId } });
      useUi.getState().setClipboard(null);
      invalidateFs();
      toast('success', `${formatCount(clip.ids.length)} item dipindahkan`);
    } else {
      const job = await api<Job>('/api/fs/copy', { method: 'POST', body: { ids: clip.ids, destId } });
      void pollCopyJob(job, label);
    }
  } catch (e) {
    showError(e);
  }
}

/* ----------------------------- mutations ----------------------------- */

export async function createFolder(name: string): Promise<NodeItem> {
  const node = await api<NodeItem>('/api/fs/folder', {
    method: 'POST',
    body: { parentId: useNav.getState().folderId || '', name },
  });
  invalidateFs();
  return node;
}

export async function renameNode(id: string, name: string): Promise<NodeItem> {
  const node = await api<NodeItem>(`/api/fs/node/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name } });
  invalidateFs();
  return node;
}

export async function moveIds(ids: string[], destId: string) {
  try {
    await api('/api/fs/move', { method: 'POST', body: { ids, destId } });
    invalidateFs();
    if (useUi.getState().clipboard?.mode === 'cut') useUi.getState().setClipboard(null);
  } catch (e) {
    showError(e);
  }
}

export async function copyIds(ids: string[], destId: string) {
  try {
    const job = await api<Job>('/api/fs/copy', { method: 'POST', body: { ids, destId } });
    void pollCopyJob(job, `Menyalin ${formatCount(ids.length)} item`);
  } catch (e) {
    showError(e);
  }
}

export async function trashIds(ids: string[]) {
  if (!ids.length) return;
  try {
    await api('/api/fs/trash', { method: 'POST', body: { ids } });
    useUi.getState().setSelected([]);
    invalidateFs();
    const t = useToasts.getState().push({
      kind: 'info',
      title: `${formatCount(ids.length)} item dipindahkan ke Sampah`,
      action: {
        label: 'Urungkan',
        onClick: () => {
          void restoreIds(ids);
        },
      },
    });
    void t;
  } catch (e) {
    showError(e);
  }
}

export async function restoreIds(ids: string[]) {
  if (!ids.length) return;
  try {
    const res = await api<{ restored: { id: string }[] }>('/api/fs/restore', { method: 'POST', body: { ids } });
    useUi.getState().setSelected([]);
    invalidateFs();
    toast('success', `${formatCount(res.restored.length)} item dipulihkan`);
  } catch (e) {
    showError(e);
  }
}

export function confirmPermanentDelete(ids: string[], names: string[], after?: () => void) {
  const what = ids.length === 1 ? `"${names[0]}"` : `${formatCount(ids.length)} item`;
  useUi.getState().setConfirm({
    title: 'Hapus permanen?',
    body: `${what} akan dihapus selamanya dan tidak bisa dikembalikan.`,
    confirmLabel: 'Hapus permanen',
    danger: true,
    onConfirm: async () => {
      try {
        await api('/api/fs/delete', { method: 'POST', body: { ids } });
        useUi.getState().setSelected([]);
        invalidateFs();
        toast('success', `${what} dihapus permanen`);
        after?.();
      } catch (e) {
        showError(e);
      }
    },
  });
}

export function confirmEmptyTrash(items: NodeItem[]) {
  useUi.getState().setConfirm({
    title: 'Kosongkan Sampah?',
    body: `${formatCount(items.length)} item di Sampah akan dihapus selamanya dan tidak bisa dikembalikan.`,
    confirmLabel: 'Kosongkan Sampah',
    danger: true,
    onConfirm: async () => {
      try {
        const res = await api<{ count: number; freed: number }>('/api/fs/trash/empty', { method: 'POST', body: {} });
        useUi.getState().setSelected([]);
        invalidateFs();
        toast('success', `Sampah dikosongkan`, `${formatCount(res.count)} item · ${formatBytes(res.freed)} dibebaskan`);
      } catch (e) {
        showError(e);
      }
    },
  });
}

export function copyText(text: string, label = 'Disalin') {
  const done = () => toast('success', label);
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}

function fallbackCopy(text: string, done: () => void) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    done();
  } catch {
    toast('error', 'Tidak bisa menyalin');
  }
  ta.remove();
}

export function isConflict(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 409;
}

export function startNewFolder() {
  const nav = useNav.getState();
  if (nav.view === 'trash') nav.navigate('');
  else if (nav.search) nav.setSearch('');
  useUi.getState().setCreatingFolder(true);
}

export function refreshView() {
  invalidateFs();
}

export function selectAllVisible(orderedIds: string[]) {
  useUi.getState().selectAll(orderedIds);
}
