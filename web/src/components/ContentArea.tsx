import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderPlus, Upload, UploadCloud } from 'lucide-react';
import type { NodeItem } from '../lib/types';
import { useNav } from '../stores/nav';
import { useUi } from '../stores/ui';
import { useUploads } from '../stores/uploads';
import { useDebounced, useMarquee } from '../hooks';
import { useFolderQuery, useSearchQuery, useTrashQuery } from '../lib/queries';
import { FileList, selectionSummary } from './FileList';
import { FileGrid } from './FileGrid';
import { TrashView } from './TrashView';
import { SearchView, revealNode } from './SearchView';
import { EmptyAreaMenu } from './EmptyAreaMenu';
import { FolderIcon } from './FileIcon';
import { Btn } from './ui';
import { collectDroppedFiles, filesFromInput, hasFiles } from '../lib/dnd';
import { registerPickers, pickFiles } from '../lib/uploadTriggers';
import {
  confirmPermanentDelete, copySelection, openNode, pasteTo, refreshView, startNewFolder, trashIds,
} from '../lib/actions';
import { formatBytes, formatCount } from '../lib/format';

function useShortcuts(items: NodeItem[], view: 'folder' | 'trash', isSearch: boolean, parentId: string | null | undefined) {
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const metaRef = useRef({ view, isSearch, parentId });
  metaRef.current = { view, isSearch, parentId };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      const nav = useNav.getState();
      if (ui.previewId || ui.settingsOpen || ui.confirm || ui.propsNode) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.defaultPrevented) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;
      const lower = key.toLowerCase();
      const cur = itemsRef.current;
      const ordered = cur.map((i) => i.id);
      const sel = ui.selected;
      const selNodes = cur.filter((i) => sel.includes(i.id));
      const trash = metaRef.current.view === 'trash';
      const searching = metaRef.current.isSearch;

      if (mod && lower === 'c') {
        if (sel.length) {
          e.preventDefault();
          copySelection('copy', sel);
        }
      } else if (mod && lower === 'x') {
        if (sel.length && !trash && !searching) {
          e.preventDefault();
          copySelection('cut', sel);
        }
      } else if (mod && lower === 'v') {
        if (ui.clipboard && !trash && !searching) {
          e.preventDefault();
          void pasteTo(nav.folderId);
        }
      } else if (mod && lower === 'a') {
        if (cur.length) {
          e.preventDefault();
          ui.selectAll(ordered);
        }
      } else if (key === 'F2') {
        if (sel.length === 1 && !trash && !searching) {
          e.preventDefault();
          ui.startRename(sel[0]);
        }
      } else if (key === 'Delete') {
        if (sel.length) {
          e.preventDefault();
          if (e.shiftKey || trash) confirmPermanentDelete(sel, selNodes.map((n) => n.name));
          else void trashIds(sel);
        }
      } else if (key === 'Enter') {
        if (sel.length === 1 && !ui.renamingId) {
          const node = cur.find((i) => i.id === sel[0]);
          if (!node) return;
          e.preventDefault();
          if (trash) ui.setProps(node);
          else if (searching) revealNode(node);
          else openNode(node);
        }
      } else if (key === 'Backspace') {
        if (nav.view === 'trash') {
          e.preventDefault();
          nav.navigate('');
        } else if (nav.folderId) {
          const parent = metaRef.current.parentId;
          if (parent !== null && parent !== undefined) {
            e.preventDefault();
            nav.navigate(parent);
          }
        }
      } else if (key === 'Escape') {
        if (!ui.renamingId && !ui.creatingFolder) {
          if (sel.length) ui.clearSelection();
          else if (nav.search) nav.setSearch('');
        }
      } else if (mod && (lower === 'k' || lower === 'f')) {
        e.preventDefault();
        ui.focusSearch();
      } else if (mod && e.shiftKey && lower === 'n') {
        e.preventDefault();
        startNewFolder();
      } else if (key === 'F5') {
        e.preventDefault();
        refreshView();
      } else if ((key === 'ArrowDown' || key === 'ArrowUp') && cur.length && !mod) {
        e.preventDefault();
        const curIdx = sel.length === 1 ? ordered.indexOf(sel[0]) : -1;
        let nextIdx: number;
        if (curIdx < 0) nextIdx = key === 'ArrowDown' ? 0 : cur.length - 1;
        else nextIdx = key === 'ArrowDown' ? Math.min(cur.length - 1, curIdx + 1) : Math.max(0, curIdx - 1);
        const id = ordered[nextIdx];
        if (e.shiftKey && ui.anchorId && ordered.includes(ui.anchorId)) {
          ui.selectClick(id, { range: true }, ordered);
        } else {
          ui.selectClick(id, {}, ordered);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function EmptyFolder() {
  return (
    <div className="flex flex-col items-center justify-center px-6 pb-24 pt-16 text-center">
      <FolderIcon size={72} className="mb-3 opacity-90" />
      <div className="text-[13.5px] font-medium">Folder ini kosong</div>
      <p className="mt-1 max-w-[330px] text-[12px] leading-relaxed text-muted">
        Tarik berkas atau folder ke sini untuk mengunggah, atau klik kanan di area kosong untuk membuat folder baru.
      </p>
      <div className="mt-4 flex items-center gap-2">
        <Btn icon={<Upload size={14} />} onClick={() => pickFiles()}>
          Unggah berkas
        </Btn>
        <Btn icon={<FolderPlus size={14} />} onClick={startNewFolder}>
          Folder baru
        </Btn>
      </div>
    </div>
  );
}

export function ContentArea() {
  const folderId = useNav((s) => s.folderId);
  const view = useNav((s) => s.view);
  const search = useNav((s) => s.search);
  const debounced = useDebounced(search, 180);
  const uiView = useUi((s) => s.view);
  const selected = useUi((s) => s.selected);
  const creatingFolder = useUi((s) => s.creatingFolder);
  const clipboard = useUi((s) => s.clipboard);

  const folderQ = useFolderQuery(folderId, view === 'folder');
  const searchQ = useSearchQuery(debounced, view === 'folder');
  const trashQ = useTrashQuery(view === 'trash');

  useEffect(() => {
    const data = folderQ.data;
    if (data) {
      const ids = data.folder.ancestors.map((a) => a.id);
      if (data.folder.id) ids.push(data.folder.id);
      if (ids.length) useUi.getState().expandMany(ids);
    }
  }, [folderQ.data]);

  const isSearch = view === 'folder' && !!search.trim();
  const items = view === 'trash' ? trashQ.data?.items ?? [] : isSearch ? searchQ.data?.items ?? [] : folderQ.data?.items ?? [];
  const loading = view === 'trash' ? trashQ.isLoading : isSearch ? searchQ.isLoading : folderQ.isLoading;
  const orderedIds = useMemo(() => items.map((i) => i.id), [items]);
  const parentId = folderQ.data?.folder.parentId;

  const scrollRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useShortcuts(items, view, isSearch, parentId);

  useEffect(() => {
    registerPickers(
      () => fileInputRef.current?.click(),
      () => folderInputRef.current?.click()
    );
    return () => registerPickers(null, null);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [folderId, view, isSearch ? debounced : '']);

  const marqueeEnabled = view === 'trash' || (view === 'folder' && !isSearch && !creatingFolder);
  useMarquee(scrollRef, orderedIds, marqueeEnabled, () => {
    const ui = useUi.getState();
    if (!ui.renamingId) ui.clearSelection();
  });

  const uploadTarget = () => {
    const nav = useNav.getState();
    return nav.view === 'trash' ? '' : nav.folderId;
  };

  const onDrop = async (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDragOver(false);
    const files = await collectDroppedFiles(e.dataTransfer);
    if (files.length) useUploads.getState().addFiles(files, uploadTarget());
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        className="relative min-h-0 flex-1 overflow-y-auto bg-canvas"
        onContextMenu={(e) => {
          if (view !== 'folder' || isSearch) return;
          const t = e.target as HTMLElement;
          if (t.closest('[data-node-id]') || t.closest('input, textarea')) return;
          e.preventDefault();
          useUi.getState().clearSelection();
          setMenuPos({ x: e.clientX, y: e.clientY });
        }}
        onDragEnter={(e) => {
          if (hasFiles(e)) {
            e.preventDefault();
            dragDepth.current += 1;
            setDragOver(true);
            setMenuPos(null);
          }
        }}
        onDragOver={(e) => {
          if (hasFiles(e)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDragLeave={(e) => {
          if (hasFiles(e)) {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDragOver(false);
          }
        }}
        onDrop={onDrop}
      >
        {view === 'trash' ? (
          <TrashView items={items} loading={loading} />
        ) : isSearch ? (
          <SearchView items={items} query={search.trim()} loading={loading} />
        ) : (
          <>
            {uiView === 'grid' ? <FileGrid items={items} loading={loading} /> : <FileList items={items} loading={loading} />}
            {!loading && !items.length && !creatingFolder && <EmptyFolder />}
          </>
        )}
      </div>

      {dragOver && (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-[12px] border-2 border-dashed border-accent/70 bg-[color-mix(in_srgb,var(--c-accent)_6%,var(--c-canvas))] text-center">
          <UploadCloud size={30} className="text-accent" />
          <div className="text-[13.5px] font-semibold">Lepaskan untuk mengunggah</div>
          <div className="text-[12px] text-muted">Berkas disimpan di {view === 'trash' ? 'Beranda' : 'folder ini'} · ukuran tanpa batas</div>
        </div>
      )}

      {/* status bar */}
      <div className="flex h-7 shrink-0 items-center gap-2 border-t border-line bg-panel px-3 text-[11.5px] text-muted">
        {view === 'trash' ? (
          <>
            <span className="tnum">{formatCount(items.length)} item di Sampah</span>
            {selected.length > 0 && (
              <>
                <span className="text-faint">·</span>
                <span className="tnum">{selectionSummary(items, selected)}</span>
              </>
            )}
          </>
        ) : isSearch ? (
          <span className="tnum">
            {formatCount(items.length)} hasil untuk “{search.trim()}”
          </span>
        ) : (
          <>
            <span className="tnum">{formatCount(items.length)} item</span>
            {selected.length > 0 && (
              <>
                <span className="text-faint">·</span>
                <span className="tnum">{selectionSummary(items, selected)}</span>
              </>
            )}
          </>
        )}
        <span className="ml-auto hidden items-center gap-1.5 text-faint sm:flex">
          {clipboard ? (
            <span className="tnum">
              Papan klip: {formatCount(clipboard.ids.length)} item {clipboard.mode === 'cut' ? '(pindah)' : '(salin)'}
            </span>
          ) : null}
        </span>
      </div>

      <EmptyAreaMenu pos={menuPos} onClose={() => setMenuPos(null)} orderedIds={orderedIds} folderId={folderId} />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = filesFromInput(e.currentTarget);
          e.currentTarget.value = '';
          if (files.length) useUploads.getState().addFiles(files, uploadTarget());
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          const files = filesFromInput(e.currentTarget);
          e.currentTarget.value = '';
          if (files.length) useUploads.getState().addFiles(files, uploadTarget());
        }}
      />
    </div>
  );
}
