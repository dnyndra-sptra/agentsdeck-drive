import { useCallback, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download, ExternalLink, X } from 'lucide-react';
import { useUi } from '../stores/ui';
import { previewKind, typeLabel } from '../lib/filetypes';
import { formatBytes, formatDate } from '../lib/format';
import { downloadNode } from '../lib/actions';
import type { NodeItem } from '../lib/types';
import { FileIcon } from './FileIcon';
import { Spinner } from './ui';

function TextPreview({ node }: { node: NodeItem }) {
  const tooBig = node.size > 2 * 1024 * 1024;
  const q = useQuery({
    queryKey: ['text', node.id],
    enabled: !tooBig,
    queryFn: async () => {
      const res = await fetch(`/api/fs/preview/${encodeURIComponent(node.id)}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Gagal memuat pratinjau');
      return res.text();
    },
    staleTime: 60_000,
  });

  if (tooBig) {
    return (
      <div className="flex max-w-[420px] flex-col items-center gap-2 rounded-[10px] bg-elevated px-6 py-7 text-center">
        <FileIcon item={node} size={34} />
        <div className="text-[13px] font-medium">Berkas terlalu besar untuk dipratinjau</div>
        <div className="text-[12px] text-muted">Batas pratinjau teks 2 MB. Unduh berkas untuk membukanya.</div>
      </div>
    );
  }
  if (q.isLoading) return <Spinner className="text-white/80" size={22} />;
  if (q.isError) return <div className="text-[12.5px] text-white/70">Gagal memuat pratinjau.</div>;
  const text = q.data || '';
  const lines = text.split('\n');
  return (
    <div className="flex h-full max-h-full w-[min(980px,94vw)] flex-col overflow-hidden rounded-[8px] border border-white/10 bg-[#15171a]">
      <div className="flex max-h-full overflow-auto">
        <div className="select-none border-r border-white/[0.07] bg-white/[0.02] px-2.5 py-3 text-right font-mono text-[11.5px] leading-[1.65] text-white/25">
          {lines.slice(0, 4000).map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <pre className="min-w-0 flex-1 overflow-auto whitespace-pre px-3.5 py-3 font-mono text-[12px] leading-[1.65] text-[#dfe3e8]">
          {lines.slice(0, 4000).join('\n')}
          {lines.length > 4000 ? '\n… (pratinjau dipotong)' : ''}
        </pre>
      </div>
    </div>
  );
}

export function PreviewModal({ items }: { items: NodeItem[] }) {
  const previewId = useUi((s) => s.previewId);
  const setPreview = useUi((s) => s.setPreview);

  const siblings = useMemo(() => items.filter((i) => i.kind === 'file' && previewKind(i)), [items]);
  const index = siblings.findIndex((i) => i.id === previewId);
  const node = index >= 0 ? siblings[index] : null;

  const step = useCallback(
    (dir: 1 | -1) => {
      if (index < 0 || siblings.length < 2) return;
      const next = siblings[(index + dir + siblings.length) % siblings.length];
      setPreview(next.id);
    },
    [index, siblings, setPreview]
  );

  useEffect(() => {
    if (!previewId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPreview(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [previewId, setPreview, step]);

  if (!previewId) return null;
  if (!node) {
    return (
      <div className="anim-fade fixed inset-0 z-[90] flex flex-col bg-[rgba(9,10,12,0.95)]">
        <div className="flex h-12 items-center justify-between px-4 text-white/90">
          <span className="text-[12.5px]">Berkas tidak ditemukan</span>
          <button type="button" onClick={() => setPreview(null)} aria-label="Tutup" className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] hover:bg-white/10">
            <X size={17} />
          </button>
        </div>
      </div>
    );
  }

  const kind = previewKind(node)!;
  const src = `/api/fs/preview/${encodeURIComponent(node.id)}`;

  return (
    <div className="anim-fade fixed inset-0 z-[90] flex flex-col bg-[rgba(9,10,12,0.95)]" role="dialog" aria-modal="true" aria-label={`Pratinjau ${node.name}`}>
      {/* top bar */}
      <div className="flex h-12 shrink-0 items-center gap-2.5 px-3 text-white">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileIcon item={node} size={17} />
          <span className="truncate text-[13px] font-medium">{node.name}</span>
          <span className="hidden shrink-0 text-[11.5px] text-white/45 sm:inline">
            {typeLabel(node)} · {formatBytes(node.size)} · {formatDate(node.modifiedAt)}
          </span>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {siblings.length > 1 && (
            <span className="tnum mr-1 hidden text-[11.5px] text-white/45 sm:inline">
              {index + 1} / {siblings.length}
            </span>
          )}
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            title="Buka di tab baru"
            aria-label="Buka di tab baru"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-white/75 hover:bg-white/10 hover:text-white"
          >
            <ExternalLink size={15} />
          </a>
          <button
            type="button"
            title="Unduh"
            aria-label="Unduh"
            onClick={() => downloadNode(node)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Download size={15} />
          </button>
          <button
            type="button"
            title="Tutup (Esc)"
            aria-label="Tutup"
            onClick={() => setPreview(null)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-white/75 hover:bg-white/10 hover:text-white"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* body */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-3 sm:px-12">
        {siblings.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Sebelumnya"
              onClick={() => step(-1)}
              className="absolute left-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/[0.08] text-white/85 backdrop-blur-sm hover:bg-white/[0.16] hover:text-white"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              aria-label="Berikutnya"
              onClick={() => step(1)}
              className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/[0.08] text-white/85 backdrop-blur-sm hover:bg-white/[0.16] hover:text-white"
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}

        {kind === 'image' && (
          <img
            src={src}
            alt={node.name}
            className="max-h-full max-w-full rounded-[4px] object-contain shadow-[0_24px_80px_-20px_rgba(0,0,0,0.8)]"
            draggable={false}
          />
        )}
        {kind === 'video' && (
          <video key={node.id} src={src} controls autoPlay className="max-h-full max-w-full rounded-[4px] bg-black" />
        )}
        {kind === 'audio' && (
          <div className="flex w-[min(400px,92vw)] flex-col items-center rounded-[12px] border border-white/10 bg-[#1a1c20] px-6 pb-6 pt-7 text-center">
            <FileIcon item={node} size={44} />
            <div className="mt-3 max-w-full truncate text-[13.5px] font-medium text-white">{node.name}</div>
            <div className="mt-0.5 text-[12px] text-white/45">
              {typeLabel(node)} · {formatBytes(node.size)}
            </div>
            <audio key={node.id} src={src} controls autoPlay className="mt-5 w-full" />
          </div>
        )}
        {kind === 'pdf' && (
          <iframe
            title={node.name}
            src={src}
            className="h-full max-h-full w-full max-w-[1080px] rounded-[6px] border-0 bg-white shadow-[0_24px_80px_-20px_rgba(0,0,0,0.8)]"
          />
        )}
        {kind === 'text' && <TextPreview node={node} />}
      </div>
    </div>
  );
}
