import { useMemo } from 'react';
import * as CM from '@radix-ui/react-context-menu';
import { Check, Info, RotateCcw, Trash, Trash2 } from 'lucide-react';
import { clsx } from 'clsx';
import type { NodeItem } from '../lib/types';
import { useUi } from '../stores/ui';
import { confirmPermanentDelete, restoreIds } from '../lib/actions';
import { formatBytes, formatDate } from '../lib/format';
import { NodeIcon } from './FileIcon';
import { useUi as useUiStore } from '../stores/ui';
import { menuContentCls, menuDangerCls, menuItemCls, menuSeparatorCls } from './ui';

export function TrashView({ items, loading }: { items: NodeItem[]; loading: boolean }) {
  const selected = useUi((s) => s.selected);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const sortBy = useUiStore((s) => s.sortBy);
  const sortDir = useUiStore((s) => s.sortDir);
  const orderedIds = useMemo(() => items.map((i) => i.id), [items]);
  const sorted = useMemo(() => {
    const dir = sortDir === 'desc' ? -1 : 1;
    const list = [...items];
    list.sort((a, b) => {
      let r = 0;
      if (sortBy === 'name') r = a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
      else if (sortBy === 'modified') r = (a.deletedAt || 0) - (b.deletedAt || 0);
      else if (sortBy === 'size') r = a.size - b.size;
      else r = (a.kind === b.kind ? (a.ext || '').localeCompare(b.ext || '') : a.kind === 'folder' ? -1 : 1);
      return r * dir || a.name.localeCompare(b.name, 'id');
    });
    return list;
  }, [items, sortBy, sortDir]);
  const shown = sorted;

  if (loading && !items.length) {
    return (
      <div className="px-3 pt-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex h-8 items-center gap-2">
            <span className="w-[15px]" />
            <span className="h-[18px] w-[15px] animate-pulse rounded-[3px] bg-line" />
            <span className="h-2.5 w-1/3 animate-pulse rounded-full bg-line" />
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
        <span className="hidden w-[180px] shrink-0 md:block">Lokasi asal</span>
        <span className="hidden w-[130px] shrink-0 lg:block">Dihapus</span>
        <span className="flex w-[76px] shrink-0 justify-end">Ukuran</span>
      </div>

      {shown.map((node) => {
        const isSel = selectedSet.has(node.id);
        const isFolder = node.kind === 'folder';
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
                onDoubleClick={() => useUi.getState().setProps(node)}
                onContextMenuCapture={() => {
                  if (!useUi.getState().selected.includes(node.id)) {
                    useUi.getState().selectClick(node.id, { toggle: false, range: false }, orderedIds);
                  }
                }}
                className={clsx(
                  'group flex h-8 items-center gap-2 px-3 text-[13px] select-none',
                  isSel ? 'bg-selected' : 'hover:bg-hover'
                )}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={isSel ? 'Batalkan pilihan' : 'Pilih'}
                  onClick={(e) => {
                    e.stopPropagation();
                    useUi.getState().selectClick(node.id, { toggle: true }, orderedIds);
                  }}
                  className={clsx(
                    'flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[4px] border transition-colors',
                    isSel
                      ? 'border-accent bg-accent text-white'
                      : 'border-line-strong bg-canvas opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100'
                  )}
                >
                  {isSel && <Check size={11} strokeWidth={3.2} />}
                </button>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <NodeIcon item={node} size={18} />
                  <span className="truncate text-muted" title={node.name}>
                    {node.name}
                  </span>
                </div>
                <span className="hidden w-[180px] shrink-0 truncate text-[12px] text-muted md:block" title={node.deletedFromPath || '/'}>
                  {node.deletedFromPath || '/'}
                </span>
                <span className="tnum hidden w-[130px] shrink-0 truncate text-[12px] text-muted lg:block">
                  {node.deletedAt ? formatDate(node.deletedAt) : '—'}
                </span>
                <span className="tnum w-[76px] shrink-0 truncate text-right text-[12px] text-muted">
                  {isFolder ? '' : formatBytes(node.size)}
                </span>
              </div>
            </CM.Trigger>
            <CM.Portal>
              <CM.Content className={menuContentCls} collisionPadding={10}>
                <CM.Item className={menuItemCls} onSelect={() => void restoreIds(selected.includes(node.id) ? selected : [node.id])}>
                  <RotateCcw size={15} className="text-muted" /> Pulihkan
                </CM.Item>
                <CM.Item
                  className={menuItemCls}
                  onSelect={() => {
                    useUi.getState().setProps(node);
                  }}
                >
                  <Info size={15} className="text-muted" /> Properti
                </CM.Item>
                <CM.Separator className={menuSeparatorCls} />
                <CM.Item
                  className={`${menuItemCls} ${menuDangerCls}`}
                  onSelect={() => {
                    const ids = selected.includes(node.id) && selected.length > 0 ? selected : [node.id];
                    const names = items.filter((i) => ids.includes(i.id)).map((i) => i.name);
                    confirmPermanentDelete(ids, names.length ? names : [node.name]);
                  }}
                >
                  <Trash size={15} /> Hapus permanen
                </CM.Item>
              </CM.Content>
            </CM.Portal>
          </CM.Root>
        );
      })}
      {!items.length && !loading && (
        <div className="px-6 py-20 text-center text-[12.5px] text-muted">
          <Trash2 size={22} className="mx-auto mb-2 text-faint" />
          Sampah kosong.
        </div>
      )}
    </div>
  );
}
