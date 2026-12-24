import { useMemo } from 'react';
import * as CM from '@radix-ui/react-context-menu';
import { Check, CornerUpLeft, Download, Eye, FolderOpen, Info } from 'lucide-react';
import { clsx } from 'clsx';
import type { NodeItem } from '../lib/types';
import { useUi } from '../stores/ui';
import { useNav } from '../stores/nav';
import { downloadNode } from '../lib/actions';
import { previewKind } from '../lib/filetypes';
import { formatBytes, formatDate, formatCount } from '../lib/format';
import { NodeIcon } from './FileIcon';
import { menuContentCls, menuItemCls, menuSeparatorCls } from './ui';

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < text.length) {
    const idx = lower.indexOf(needle, i);
    if (idx < 0) {
      parts.push(text.slice(i));
      break;
    }
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(
      <mark key={k++} className="rounded-[2px] bg-[color-mix(in_srgb,var(--accent,#f59e0b)_0%,transparent)] px-0 text-inherit" style={{ background: 'color-mix(in srgb, var(--c-accent) 20%, transparent)' }}>
        {text.slice(idx, idx + needle.length)}
      </mark>
    );
    i = idx + needle.length;
  }
  return <>{parts}</>;
}

export function revealNode(node: NodeItem) {
  const nav = useNav.getState();
  if (node.kind === 'folder') {
    nav.navigate(node.id);
  } else {
    nav.navigate(node.parentId);
    useUi.getState().selectClick(node.id, { toggle: false, range: false }, [node.id]);
  }
}

export function SearchView({ items, query, loading }: { items: NodeItem[]; query: string; loading: boolean }) {
  const selected = useUi((s) => s.selected);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const orderedIds = useMemo(() => items.map((i) => i.id), [items]);

  if (loading && !items.length) {
    return (
      <div className="px-3 pt-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex h-8 items-center gap-2">
            <span className="w-[15px]" />
            <span className="h-[18px] w-[15px] animate-pulse rounded-[3px] bg-line" />
            <span className="h-2.5 w-1/4 animate-pulse rounded-full bg-line" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="pb-24">
      <div className="sticky top-0 z-10 flex h-8 items-center gap-2 border-b border-line bg-canvas px-3 text-[11.5px] font-medium text-muted select-none">
        <span className="w-[15px] shrink-0" />
        <span className="flex-1">Nama</span>
        <span className="hidden w-[200px] shrink-0 lg:block">Lokasi</span>
        <span className="hidden w-[130px] shrink-0 md:block">Diubah</span>
        <span className="flex w-[76px] shrink-0 justify-end">Ukuran</span>
      </div>

      {items.map((node) => {
        const isSel = selectedSet.has(node.id);
        const canPreview = node.kind === 'file' && !!previewKind(node);
        return (
          <CM.Root key={node.id}>
            <CM.Trigger asChild>
              <div
                data-node-id={node.id}
                data-marquee-ignore
                role="option"
                aria-selected={isSel}
                onClick={(e) => {
                  if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault();
                  useUi.getState().selectClick(node.id, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey }, orderedIds);
                }}
                onDoubleClick={() => revealNode(node)}
                onContextMenuCapture={() => {
                  if (!useUi.getState().selected.includes(node.id)) {
                    useUi.getState().selectClick(node.id, { toggle: false, range: false }, orderedIds);
                  }
                }}
                className={clsx('group flex h-8 items-center gap-2 px-3 text-[13px] select-none', isSel ? 'bg-selected' : 'hover:bg-hover')}
              >
                <span className="flex w-[15px] shrink-0 justify-center">
                  {isSel && <Check size={13} className="text-accent" strokeWidth={3} />}
                </span>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <NodeIcon item={node} size={18} />
                  <span className="truncate" title={node.name}>
                    <Highlight text={node.name} q={query} />
                  </span>
                </div>
                <span className="hidden w-[200px] shrink-0 truncate text-[12px] text-muted lg:block" title={node.path || '/'}>
                  {node.path || '/'}
                </span>
                <span className="tnum hidden w-[130px] shrink-0 truncate text-[12px] text-muted md:block">
                  {formatDate(node.modifiedAt)}
                </span>
                <span className="tnum w-[76px] shrink-0 truncate text-right text-[12px] text-muted">
                  {node.kind === 'folder' ? '—' : formatBytes(node.size)}
                </span>
              </div>
            </CM.Trigger>
            <CM.Portal>
              <CM.Content className={menuContentCls} collisionPadding={10}>
                {node.kind === 'folder' ? (
                  <CM.Item className={menuItemCls} onSelect={() => revealNode(node)}>
                    <FolderOpen size={15} className="text-muted" /> Buka folder
                  </CM.Item>
                ) : canPreview ? (
                  <CM.Item className={menuItemCls} onSelect={() => useUi.getState().setPreview(node.id)}>
                    <Eye size={15} className="text-muted" /> Pratinjau
                  </CM.Item>
                ) : null}
                {node.kind === 'file' && (
                  <CM.Item className={menuItemCls} onSelect={() => downloadNode(node)}>
                    <Download size={15} className="text-muted" /> Unduh
                  </CM.Item>
                )}
                <CM.Item className={menuItemCls} onSelect={() => revealNode(node)}>
                  <CornerUpLeft size={15} className="text-muted" /> Buka lokasi folder
                </CM.Item>
                <CM.Separator className={menuSeparatorCls} />
                <CM.Item className={menuItemCls} onSelect={() => useUi.getState().setProps(node)}>
                  <Info size={15} className="text-muted" /> Properti
                </CM.Item>
              </CM.Content>
            </CM.Portal>
          </CM.Root>
        );
      })}

      {!items.length && !loading && (
        <div className="px-6 py-20 text-center">
          <div className="text-[13px] font-medium">Tidak ada hasil untuk “{query}”</div>
          <div className="mt-1 text-[12px] text-muted">Coba kata kunci lain, atau periksa ejaan.</div>
          <div className="mt-2 text-[11.5px] text-faint">{formatCount(items.length)} hasil</div>
        </div>
      )}
    </div>
  );
}
