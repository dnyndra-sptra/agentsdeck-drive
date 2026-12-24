import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { clsx } from 'clsx';
import type { NodeItem } from '../lib/types';
import { useUi } from '../stores/ui';
import { useUploads } from '../stores/uploads';
import { createFolder, isConflict, moveIds, openNode, renameNode, showError } from '../lib/actions';
import { toast } from '../stores/toasts';
import { isThumbable } from '../lib/filetypes';
import { collectDroppedFiles, getActiveDragIds, getInternalIds, hasFiles, isInternalDrag, setActiveDragIds, setInternalDrag } from '../lib/dnd';
import { FileIcon, FolderIcon } from './FileIcon';
import { NodeContextMenu } from './NodeContextMenu';
import { NameEditor } from './InlineEditors';

function Thumb({ node }: { node: NodeItem }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const thumbable = isThumbable(node);

  // Cached images can finish loading before React's onLoad is attached.
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) setLoaded(true);
  }, [node.id]);

  if (thumbable && !failed) {
    return (
      <>
        {!loaded && (
          <span className="absolute inset-0 flex items-center justify-center opacity-70">
            <FileIcon item={node} size={40} />
          </span>
        )}
        <img
          ref={imgRef}
          src={`/api/fs/thumb/${encodeURIComponent(node.id)}`}
          alt=""
          loading="lazy"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={clsx('h-full w-full object-cover transition-opacity duration-200', loaded ? 'opacity-100' : 'opacity-0')}
        />
      </>
    );
  }
  return node.kind === 'folder' ? <FolderIcon size={56} /> : <FileIcon item={node} size={42} />;
}

export function FileGrid({ items, loading }: { items: NodeItem[]; loading: boolean }) {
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
      <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-2 gap-y-3 p-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2 p-1.5">
            <div className="aspect-[4/3] w-full animate-pulse rounded-[6px] bg-line/80" />
            <div className="mx-auto h-2.5 w-2/3 animate-pulse rounded-full bg-line" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      role="listbox"
      aria-multiselectable="true"
      aria-label="Kisi berkas"
      className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] content-start gap-x-2 gap-y-2.5 p-4 pb-28"
    >
      {creatingFolder && (
        <div className="flex select-none flex-col rounded-[8px] bg-selected p-1.5 text-center">
          <div className="flex aspect-[4/3] w-full items-center justify-center rounded-[6px] border border-accent/80 bg-panel">
            <FolderIcon size={56} />
          </div>
          <div className="mt-1.5 px-0.5">
            <NameEditor
              initial="Folder baru"
              kind="folder"
              className="w-[calc(100%+24px)] -mx-3 text-center"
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
      )}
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
                useUi.getState().selectClick(node.id, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey }, orderedIds);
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
              className={clsx(
                'group relative flex select-none flex-col rounded-[8px] p-1.5 text-center outline-none',
                isSel ? 'bg-selected' : 'hover:bg-hover',
                isCut && 'opacity-55',
                dragging.includes(node.id) && 'opacity-40',
                isDrop && 'bg-selected ring-2 ring-accent/70'
              )}
            >
              <div
                className={clsx(
                  'relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[6px] border bg-panel',
                  isSel ? 'border-accent/80' : 'border-line',
                  isDrop && 'border-accent'
                )}
              >
                <Thumb node={node} />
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
                    'absolute left-1.5 top-1.5 flex h-[16px] w-[16px] items-center justify-center rounded-[4px] border transition-opacity',
                    isSel
                      ? 'border-accent bg-accent text-white opacity-100'
                      : 'border-white/70 bg-black/25 text-white opacity-0 backdrop-blur-[2px] group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100'
                  )}
                >
                  {isSel && <Check size={11} strokeWidth={3.2} />}
                </button>
              </div>

              {isRenaming ? (
                <div className="mt-1.5 px-0.5">
                  <NameEditor
                    initial={node.name}
                    kind={node.kind}
                    className="w-[calc(100%+28px)] -mx-[14px] text-center"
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
                </div>
              ) : (
                <div
                  className="mt-1.5 line-clamp-2 min-h-[2.6em] break-words px-0.5 text-[12px] leading-[1.35]"
                  title={node.name}
                >
                  {node.name}
                </div>
              )}
            </div>
          </NodeContextMenu>
        );
      })}
    </div>
  );
}
