import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { clsx } from 'clsx';
import type { NodeItem, SortBy } from '../lib/types';
import { useUi } from '../stores/ui';
import { useUploads } from '../stores/uploads';
import { createFolder, isConflict, moveIds, openNode, renameNode, showError } from '../lib/actions';
import { toast } from '../stores/toasts';
import { formatBytes, formatCount, formatDate } from '../lib/format';
import { typeLabel } from '../lib/filetypes';
import { collectDroppedFiles, getActiveDragIds, getInternalIds, hasFiles, isInternalDrag, setActiveDragIds, setInternalDrag } from '../lib/dnd';
import { FolderIcon, NodeIcon } from './FileIcon';
import { NodeContextMenu } from './NodeContextMenu';
import { NameEditor } from './InlineEditors';

const HEAD: { id: SortBy; label: string; className: string }[] = [
  { id: 'name', label: 'Nama', className: 'flex flex-1 min-w-0' },
  { id: 'modified', label: 'Diubah', className: 'hidden w-[150px] shrink-0 md:flex' },
  { id: 'type', label: 'Tipe', className: 'hidden w-[150px] shrink-0 lg:flex' },
  { id: 'size', label: 'Ukuran', className: 'flex w-[76px] shrink-0 justify-end' },
];

export function SortHeader() {
  const sortBy = useUi((s) => s.sortBy);
  const sortDir = useUi((s) => s.sortDir);
  const setSort = useUi((s) => s.setSort);
  return (
    <div className="sticky top-0 z-10 flex h-8 shrink-0 items-center gap-2 border-b border-line bg-canvas px-3 text-[11.5px] font-medium text-muted select-none">
      <span className="w-[15px] shrink-0" />
      {HEAD.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => setSort(c.id)}
          title={`Urutkan menurut ${c.label.toLowerCase()}`}
          className={clsx('group/head items-center gap-1 hover:text-ink', c.className, sortBy === c.id && 'text-ink')}
        >
          {c.label}
          {sortBy === c.id &&
            (sortDir === 'asc' ? <ArrowUp size={12} className="text-accent" /> : <ArrowDown size={12} className="text-accent" />)}
        </button>
      ))}
    </div>
  );
}

export function NewFolderRow() {
  return (
    <div className="flex h-8 items-center gap-2 border-b border-transparent bg-selected/70 px-3 text-[13px]">
      <span className="w-[15px] shrink-0" />
      <span className="inline-flex w-5 shrink-0 items-center justify-center">
        <FolderIcon size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <NameEditor
          initial="Folder baru"
          kind="folder"
          className="w-full max-w-[320px]"
          onCancel={() => useUi.getState().setCreatingFolder(false)}
          onCommit={async (name) => {
            try {
              const node = await createFolder(name);
              const ui = useUi.getState();
              ui.setCreatingFolder(false);
              ui.setSelected([node.id]);
              return true;
            } catch (e) {
              if (isConflict(e)) {
                const sug = (e.data as { suggestion?: string } | null)?.suggestion;
                toast('error', 'Folder sudah ada', sug ? `Coba: ${sug}` : 'Pilih nama lain.');
              } else showError(e);
              return false;
            }
          }}
        />
      </div>
    </div>
  );
}

const role = (node: NodeItem, selected: boolean, dragging: boolean, dropTarget: boolean, cut: boolean) =>
  clsx(
    'group flex h-8 items-center gap-2 px-3 text-[13px] select-none outline-none',
    selected ? 'bg-selected' : 'hover:bg-hover',
    cut && 'opacity-55',
    dragging && 'opacity-40',
    dropTarget && 'bg-selected ring-1 ring-inset ring-accent/70'
  );

export function FileList({ items, loading }: { items: NodeItem[]; loading: boolean }) {
  const selected = useUi((s) => s.selected);
  const clipboard = useUi((s) => s.clipboard);
  const renamingId = useUi((s) => s.renamingId);
  const creatingFolder = useUi((s) => s.creatingFolder);
  const [dragging, setDragging] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const cutSet = useMemo(() => new Set(clipboard?.mode === 'cut' ? clipboard.ids : []), [clipboard]);
  const orderedIds = useMemo(() => items.map((i) => i.id), [items]);

  if (loading && !items.length) {
    return (
      <>
        <SortHeader />
        <div className="px-3 pt-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex h-8 items-center gap-2">
              <span className="w-[15px]" />
              <span className="h-[18px] w-[15px] animate-pulse rounded-[3px] bg-line" />
              <span className="h-2.5 animate-pulse rounded-full bg-line" style={{ width: `${18 + ((i * 13) % 32)}%` }} />
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <SortHeader />
      <div role="listbox" aria-multiselectable="true" aria-label="Daftar berkas" className="pb-24">
        {creatingFolder && <NewFolderRow />}
        {items.map((node) => {
          const isSel = selectedSet.has(node.id);
          const isRenaming = renamingId === node.id;
          const isFolder = node.kind === 'folder';
          const isDrop = dropTarget === node.id;
          const isCut = cutSet.has(node.id);

          return (
            <NodeContextMenu
              key={node.id}
              node={node}
              items={items}
              selectedIds={selected}
              onRename={(id) => useUi.getState().startRename(id)}
            >
              <div
                data-node-id={node.id}
                data-marquee-ignore
                role="option"
                aria-selected={isSel}
                draggable={!isRenaming}
                onDragStart={(e) => {
                  if (isRenaming) {
                    e.preventDefault();
                    return;
                  }
                  const ui = useUi.getState();
                  if (!ui.selected.includes(node.id)) ui.selectClick(node.id, {}, orderedIds);
                  const ids = useUi.getState().selected;
                  setInternalDrag(e, ids);
                  setActiveDragIds(ids);
                  setDragging(ids);
                }}
                onDragEnd={() => {
                  setDragging([]);
                  setActiveDragIds([]);
                  setDropTarget(null);
                }}
                onContextMenuCapture={() => {
                  if (!useUi.getState().selected.includes(node.id)) {
                    useUi.getState().selectClick(node.id, { toggle: false, range: false }, orderedIds);
                  }
                }}
                onClick={(e) => {
                  if (isRenaming) return;
                  if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault();
                  useUi
                    .getState()
                    .selectClick(node.id, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey }, orderedIds);
                }}
                onDoubleClick={() => {
                  if (!isRenaming) openNode(node);
                }}
                onDragOver={(e) => {
                  if (!isFolder) return;
                  if (isInternalDrag(e)) {
                    if (getActiveDragIds().includes(node.id)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    setDropTarget(node.id);
                  } else if (hasFiles(e)) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'copy';
                    setDropTarget(node.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (!isFolder) return;
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDropTarget((t) => (t === node.id ? null : t));
                  }
                }}
                onDrop={async (e) => {
                  if (!isFolder) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDropTarget(null);
                  if (isInternalDrag(e)) {
                    const ids = getInternalIds(e);
                    setDragging([]);
                    setActiveDragIds([]);
                    if (ids.length && !ids.includes(node.id)) await moveIds(ids, node.id);
                  } else if (hasFiles(e)) {
                    const files = await collectDroppedFiles(e.dataTransfer);
                    if (files.length) useUploads.getState().addFiles(files, node.id);
                  }
                }}
                className={role(node, isSel, dragging.includes(node.id), isDrop, isCut)}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={isSel ? 'Batalkan pilihan' : 'Pilih'}
                  onClick={(e) => {
                    e.stopPropagation();
                    useUi.getState().selectClick(node.id, { toggle: true }, orderedIds);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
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
                  {isRenaming ? (
                    <NameEditor
                      initial={node.name}
                      kind={node.kind}
                      className="w-full max-w-[420px]"
                      onCancel={() => useUi.getState().stopRename()}
                      onCommit={async (name) => {
                        try {
                          await renameNode(node.id, name);
                          useUi.getState().stopRename();
                          return true;
                        } catch (e) {
                          if (isConflict(e)) toast('error', 'Nama sudah dipakai', 'Gunakan nama lain.');
                          else showError(e);
                          return false;
                        }
                      }}
                    />
                  ) : (
                    <span className="truncate" title={node.name}>
                      {node.name}
                    </span>
                  )}
                </div>

                <span className="tnum hidden w-[150px] shrink-0 truncate text-[12px] text-muted md:block">
                  {formatDate(node.modifiedAt)}
                </span>
                <span className="hidden w-[150px] shrink-0 truncate text-[12px] text-muted lg:block">{typeLabel(node)}</span>
                <span className="tnum w-[76px] shrink-0 truncate text-right text-[12px] text-muted">
                  {isFolder ? '' : formatBytes(node.size)}
                </span>
              </div>
            </NodeContextMenu>
          );
        })}
      </div>
    </>
  );
}

export function selectionSummary(items: NodeItem[], selectedIds: string[]) {
  if (!selectedIds.length) return null;
  const sel = new Set(selectedIds);
  const picked = items.filter((i) => sel.has(i.id));
  const bytes = picked.reduce((a, i) => a + (i.kind === 'file' ? i.size : 0), 0);
  return `${formatCount(picked.length)} dipilih${bytes ? ` (${formatBytes(bytes)})` : ''}`;
}
