import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { useToasts } from '../stores/toasts';
import { formatBytes, formatCount } from '../lib/format';

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);

  if (!toasts.length) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-[260] flex w-[min(372px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((t) => {
        const p = t.progress;
        const ratio = p ? (p.bytesTotal && p.bytesTotal > 0 ? Math.min(1, (p.bytesDone || 0) / p.bytesTotal) : p.total > 0 ? Math.min(1, p.done / p.total) : 0) : 0;
        const showBar = !!p && (p.total > 0 || (p.bytesTotal || 0) > 0);
        return (
          <div
            key={t.id}
            role="status"
            className="anim-toast pointer-events-auto relative overflow-hidden rounded-[8px] border border-line bg-elevated text-ink shadow-[0_14px_40px_-12px_rgba(0,0,0,0.35),0_2px_6px_rgba(0,0,0,0.06)]"
          >
            <div className="flex items-start gap-2.5 px-3 py-2.5">
              <span className="mt-[1px] shrink-0">
                {t.kind === 'success' && <CheckCircle2 size={15} className="text-success" />}
                {t.kind === 'error' && <AlertCircle size={15} className="text-danger" />}
                {t.kind === 'info' && <Info size={15} className="text-muted" />}
                {t.kind === 'job' && <Loader2 size={15} className="animate-spin text-accent" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium leading-snug">{t.title}</div>
                {t.detail && <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{t.detail}</div>}
                {showBar && p && (
                  <div className="mt-1.5 text-[11px] text-muted tnum">
                    {formatCount(p.done)}/{formatCount(p.total)} item
                    {p.bytesTotal ? ` · ${formatBytes(p.bytesDone || 0)} dari ${formatBytes(p.bytesTotal)}` : ''}
                  </div>
                )}
                {t.action && (
                  <button
                    type="button"
                    className="mt-1.5 text-[12px] font-semibold text-accent hover:underline"
                    onClick={() => {
                      t.action?.onClick();
                      dismiss(t.id);
                    }}
                  >
                    {t.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => dismiss(t.id)}
                className="-mr-1 -mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-faint hover:bg-hover hover:text-ink"
              >
                <X size={13} />
              </button>
            </div>
            {showBar && (
              <div className="h-[3px] w-full bg-line">
                <div
                  className="h-full bg-accent transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(4, ratio * 100)}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
