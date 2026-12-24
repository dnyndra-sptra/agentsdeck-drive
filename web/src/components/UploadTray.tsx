import { CheckCircle2, ChevronDown, ChevronUp, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useUploads, type UploadItem } from '../stores/uploads';
import { formatBytes, formatEta, formatSpeed } from '../lib/format';
import { FileIcon } from './FileIcon';
import { Spinner } from './ui';

function statusText(it: UploadItem): string {
  const pct = it.size > 0 ? Math.floor((it.loaded / it.size) * 100) : 100;
  switch (it.status) {
    case 'uploading':
      return `${pct}% · ${formatSpeed(it.speed)}${it.eta != null ? ` · sisa ${formatEta(it.eta)}` : ''}`;
    case 'queued':
      return 'Menunggu giliran';
    case 'paused':
      return `${pct}% · Dijeda`;
    case 'done':
      return `Selesai · ${formatBytes(it.size)}`;
    case 'error':
      return it.error || 'Unggahan gagal';
    case 'canceled':
      return 'Dibatalkan';
  }
}

export function UploadTray() {
  const items = useUploads((s) => s.items);
  const collapsed = useUploads((s) => s.collapsed);
  const setCollapsed = useUploads((s) => s.setCollapsed);
  const pause = useUploads((s) => s.pause);
  const resume = useUploads((s) => s.resume);
  const cancel = useUploads((s) => s.cancel);
  const retry = useUploads((s) => s.retry);
  const dismiss = useUploads((s) => s.dismiss);
  const clearFinished = useUploads((s) => s.clearFinished);

  if (!items.length) return null;

  const active = items.filter((i) => i.status === 'uploading' || i.status === 'queued' || i.status === 'paused');
  const totalBytes = items.reduce((a, i) => a + i.size, 0);
  const loadedBytes = items.reduce((a, i) => a + (i.status === 'done' ? i.size : i.loaded), 0);
  const overall = totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
  const uploadingNow = items.some((i) => i.status === 'uploading');
  const hasPaused = !uploadingNow && active.length > 0;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="anim-slide-up fixed bottom-4 right-4 z-[240] inline-flex h-10 items-center gap-2 rounded-full border border-line bg-elevated px-3.5 text-[12.5px] font-medium text-ink shadow-[0_14px_40px_-12px_rgba(0,0,0,0.35)] hover:bg-hover"
      >
        {uploadingNow ? <Spinner size={14} /> : <CheckCircle2 size={14} className="text-success" />}
        {active.length ? `Mengunggah ${active.length} · ${overall}%` : 'Unggahan selesai'}
        <ChevronUp size={14} className="text-muted" />
      </button>
    );
  }

  return (
    <div className="anim-slide-up fixed bottom-4 right-4 z-[240] w-[min(364px,calc(100vw-2rem))] overflow-hidden rounded-[10px] border border-line bg-elevated shadow-[0_20px_60px_-16px_rgba(0,0,0,0.45),0_2px_8px_rgba(0,0,0,0.08)]">
      <div className="flex h-10 items-center gap-2 border-b border-line bg-panel px-3">
        {uploadingNow ? <Spinner size={14} className="text-accent" /> : hasPaused ? <Pause size={14} className="text-muted" /> : <CheckCircle2 size={14} className="text-success" />}
        <div className="min-w-0 flex-1 truncate text-[12.5px] font-semibold tracking-[-0.005em]">
          {active.length ? `Mengunggah ${active.length} berkas` : 'Unggahan selesai'}
        </div>
        <span className="tnum text-[11.5px] text-muted">{overall}%</span>
        {active.length === 0 && (
          <button
            type="button"
            onClick={clearFinished}
            className="rounded-[5px] px-1.5 py-0.5 text-[11.5px] text-muted hover:bg-hover hover:text-ink"
          >
            Bersihkan
          </button>
        )}
        <button
          type="button"
          aria-label="Kecilkan panel unggahan"
          onClick={() => setCollapsed(true)}
          className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-ink"
        >
          <ChevronDown size={14} />
        </button>
      </div>

      <div className="max-h-[min(300px,50dvh)] overflow-y-auto">
        {items.map((it) => {
          const pct = it.size > 0 ? Math.min(100, (it.loaded / it.size) * 100) : it.status === 'done' ? 100 : 0;
          const dir = it.relpath ? it.relpath.slice(0, Math.max(0, it.relpath.lastIndexOf('/') + 1)) : '';
          return (
            <div key={it.key} className="flex gap-2.5 border-b border-line px-3 py-2.5 last:border-b-0">
              <div className="mt-0.5 flex w-5 shrink-0 justify-center">
                <FileIcon item={{ kind: 'file', ext: it.name.includes('.') ? it.name.split('.').pop()!.toLowerCase() : '', name: it.name }} size={17} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium leading-snug" title={it.relpath || it.name}>
                  {it.name}
                </div>
                {dir && <div className="truncate text-[11px] leading-snug text-faint">{dir}</div>}
                <div className={`tnum mt-0.5 truncate text-[11.5px] leading-snug ${it.status === 'error' ? 'whitespace-normal text-danger' : it.status === 'done' ? 'text-success' : 'text-muted'}`}>
                  {statusText(it)}
                </div>
                {it.status !== 'done' && it.status !== 'canceled' && (
                  <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-line">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ease-out ${it.status === 'error' ? 'bg-danger' : it.status === 'paused' ? 'bg-faint' : 'bg-accent'}`}
                      style={{ width: `${Math.max(it.status === 'queued' ? 0 : 3, pct)}%` }}
                    />
                  </div>
                )}
              </div>
              <div className="-mr-1 flex shrink-0 items-start gap-0.5">
                {it.status === 'uploading' && (
                  <button type="button" aria-label="Jeda" title="Jeda" onClick={() => pause(it.key)} className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-ink">
                    <Pause size={13} />
                  </button>
                )}
                {it.status === 'paused' && (
                  <button type="button" aria-label="Lanjutkan" title="Lanjutkan" onClick={() => resume(it.key)} className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-ink hover:bg-hover">
                    <Play size={13} />
                  </button>
                )}
                {it.status === 'error' && (
                  <button type="button" aria-label="Coba lagi" title="Coba lagi" onClick={() => retry(it.key)} className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-ink hover:bg-hover">
                    <RotateCcw size={13} />
                  </button>
                )}
                {it.status === 'uploading' || it.status === 'paused' || it.status === 'queued' ? (
                  <button type="button" aria-label="Batalkan" title="Batalkan" onClick={() => cancel(it.key)} className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-muted hover:bg-danger-soft hover:text-danger">
                    <X size={13} />
                  </button>
                ) : (
                  <button type="button" aria-label="Tutup" title="Tutup" onClick={() => dismiss(it.key)} className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-ink">
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
