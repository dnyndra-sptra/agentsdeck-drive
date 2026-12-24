import { useEffect, useRef, useState } from 'react';
import * as CM from '@radix-ui/react-context-menu';
import {
  ArrowDownUp, Check, ClipboardPaste, FolderPlus, LayoutGrid, List as ListIcon, RefreshCw, SquareCheckBig, Upload, UploadCloud,
} from 'lucide-react';
import { useUi } from '../stores/ui';
import type { SortBy } from '../lib/types';
import { pasteTo, refreshView, selectAllVisible, startNewFolder } from '../lib/actions';
import { pickFiles, pickFolder } from '../lib/uploadTriggers';
import { menuContentCls, menuItemCls, menuSeparatorCls } from './ui';

const SORTS: { id: SortBy; label: string }[] = [
  { id: 'name', label: 'Nama' },
  { id: 'modified', label: 'Tanggal diubah' },
  { id: 'size', label: 'Ukuran' },
  { id: 'type', label: 'Tipe' },
];

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="ml-auto pl-6 text-[11px] font-normal text-faint">{children}</span>;
}

/**
 * Context menu for the blank area of the file pane. A 1x1 trigger is placed at
 * the cursor and a synthetic contextmenu event opens it, so "Paste" etc. work
 * with normal menu semantics.
 */
export function EmptyAreaMenu({
  pos,
  onClose,
  orderedIds,
  folderId,
}: {
  pos: { x: number; y: number } | null;
  onClose: () => void;
  orderedIds: string[];
  folderId: string;
}) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const clipboard = useUi((s) => s.clipboard);
  const sortBy = useUi((s) => s.sortBy);
  const sortDir = useUi((s) => s.sortDir);
  const view = useUi((s) => s.view);
  const setSort = useUi((s) => s.setSort);
  const setSortDir = useUi((s) => s.setSortDir);
  const setView = useUi((s) => s.setView);

  useEffect(() => {
    if (!pos) return;
    const el = triggerRef.current;
    if (!el) return;
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, clientX: pos.x, clientY: pos.y });
    el.dispatchEvent(ev);
  }, [pos]);

  if (!pos) return null;

  return (
    <CM.Root onOpenChange={(o) => { if (!o) onClose(); }}>
      <CM.Trigger asChild>
        <div ref={triggerRef} style={{ position: 'fixed', left: pos.x, top: pos.y, width: 1, height: 1, pointerEvents: 'none' }} />
      </CM.Trigger>
      <CM.Portal>
        <CM.Content className={menuContentCls} collisionPadding={10}>
          <CM.Item className={menuItemCls} onSelect={startNewFolder}>
            <FolderPlus size={15} className="text-muted" /> Folder baru
            <Hint>Ctrl Shift N</Hint>
          </CM.Item>
          <CM.Item className={menuItemCls} onSelect={() => pickFiles()}>
            <Upload size={15} className="text-muted" /> Unggah berkas
          </CM.Item>
          <CM.Item className={menuItemCls} onSelect={() => pickFolder()}>
            <UploadCloud size={15} className="text-muted" /> Unggah folder
          </CM.Item>
          <CM.Separator className={menuSeparatorCls} />
          <CM.Item
            className={menuItemCls}
            disabled={!clipboard}
            onSelect={() => {
              if (clipboard) void pasteTo(folderId);
            }}
          >
            <ClipboardPaste size={15} className="text-muted" /> Tempel
            <Hint>Ctrl V</Hint>
          </CM.Item>

          <CM.Separator className={menuSeparatorCls} />

          <CM.Sub>
            <CM.SubTrigger className={menuItemCls}>
              <ArrowDownUp size={15} className="text-muted" /> Urutkan berdasarkan
            </CM.SubTrigger>
            <CM.Portal>
              <CM.SubContent className={menuContentCls} sideOffset={4} alignOffset={-4} collisionPadding={10}>
                {SORTS.map((s) => (
                  <CM.Item
                    key={s.id}
                    className={menuItemCls}
                    onSelect={() => {
                      if (sortBy === s.id) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
                      else setSort(s.id);
                    }}
                  >
                    <span className="w-4">{sortBy === s.id ? <Check size={14} /> : null}</span>
                    {s.label}
                    {sortBy === s.id && <Hint>{sortDir === 'asc' ? 'Naik' : 'Turun'}</Hint>}
                  </CM.Item>
                ))}
              </CM.SubContent>
            </CM.Portal>
          </CM.Sub>

          <CM.Sub>
            <CM.SubTrigger className={menuItemCls}>
              {view === 'list' ? <ListIcon size={15} className="text-muted" /> : <LayoutGrid size={15} className="text-muted" />} Tampilan
            </CM.SubTrigger>
            <CM.Portal>
              <CM.SubContent className={menuContentCls} sideOffset={4} alignOffset={-4} collisionPadding={10}>
                <CM.Item className={menuItemCls} onSelect={() => setView('list')}>
                  <span className="w-4">{view === 'list' ? <Check size={14} /> : null}</span> Daftar
                </CM.Item>
                <CM.Item className={menuItemCls} onSelect={() => setView('grid')}>
                  <span className="w-4">{view === 'grid' ? <Check size={14} /> : null}</span> Grid
                </CM.Item>
              </CM.SubContent>
            </CM.Portal>
          </CM.Sub>

          <CM.Separator className={menuSeparatorCls} />

          <CM.Item className={menuItemCls} onSelect={() => refreshView()}>
            <RefreshCw size={15} className="text-muted" /> Segarkan
            <Hint>F5</Hint>
          </CM.Item>
          <CM.Item className={menuItemCls} disabled={!orderedIds.length} onSelect={() => selectAllVisible(orderedIds)}>
            <SquareCheckBig size={15} className="text-muted" /> Pilih semua
            <Hint>Ctrl A</Hint>
          </CM.Item>
        </CM.Content>
      </CM.Portal>
    </CM.Root>
  );
}
