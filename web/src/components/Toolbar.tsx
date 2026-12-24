import * as DM from '@radix-ui/react-dropdown-menu';
import {
  ArrowDownUp, Check, ChevronDown, ClipboardPaste, Copy, Download, FolderPlus, LayoutGrid, List as ListIcon,
  MoreHorizontal, PencilLine, Plus, RotateCcw, Scissors, Trash, Trash2, Upload, UploadCloud,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useUi } from '../stores/ui';
import { useNav } from '../stores/nav';
import { useFolderQuery, useSearchQuery, useTrashQuery } from '../lib/queries';
import {
  confirmEmptyTrash, confirmPermanentDelete, copySelection, downloadSelection, pasteTo, restoreIds, startNewFolder, trashIds,
} from '../lib/actions';
import { useDebounced } from '../hooks';
import { pickFiles, pickFolder } from '../lib/uploadTriggers';
import type { SortBy } from '../lib/types';
import { Btn, IconButton, menuContentCls, menuDangerCls, menuItemCls, menuSeparatorCls } from './ui';

const SORTS: { id: SortBy; label: string }[] = [
  { id: 'name', label: 'Nama' },
  { id: 'modified', label: 'Tanggal diubah' },
  { id: 'size', label: 'Ukuran' },
  { id: 'type', label: 'Tipe' },
];

const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden="true" />;

export function Toolbar() {
  const view = useNav((s) => s.view);
  const folderId = useNav((s) => s.folderId);
  const search = useNav((s) => s.search);
  const debounced = useDebounced(search, 180);
  const selected = useUi((s) => s.selected);
  const clipboard = useUi((s) => s.clipboard);
  const sortBy = useUi((s) => s.sortBy);
  const sortDir = useUi((s) => s.sortDir);
  const setSort = useUi((s) => s.setSort);
  const setSortDir = useUi((s) => s.setSortDir);
  const uiView = useUi((s) => s.view);
  const setView = useUi((s) => s.setView);

  const folderQ = useFolderQuery(folderId, view === 'folder' && !search);
  const searchQ = useSearchQuery(debounced, view === 'folder' && !!search);
  const trashQ = useTrashQuery(view === 'trash');

  const isTrash = view === 'trash';
  const isSearch = view === 'folder' && !!search.trim();
  const items = isTrash ? trashQ.data?.items ?? [] : isSearch ? searchQ.data?.items ?? [] : folderQ.data?.items ?? [];
  const selNodes = items.filter((i) => selected.includes(i.id));
  const one = selected.length === 1;
  const canModify = !isTrash && !isSearch;

  return (
    <div className="no-scrollbar flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line bg-canvas px-1.5 sm:gap-1 sm:px-3">
      {isTrash ? (
        <>
          <Btn icon={<RotateCcw size={14} />} disabled={!selected.length} onClick={() => void restoreIds(selected)}>
            Pulihkan
          </Btn>
          <IconButton
            label="Hapus permanen (Shift+Del)"
            tone="danger"
            disabled={!selected.length}
            onClick={() => confirmPermanentDelete(selected, selNodes.map((n) => n.name))}
          >
            <Trash size={17} />
          </IconButton>
          <Sep />
          <Btn tone="ghost" className="text-danger hover:bg-danger-soft hover:text-danger" icon={<Trash2 size={14} />} disabled={!items.length} onClick={() => confirmEmptyTrash(items)}>
            <span className="hidden sm:inline">Kosongkan Sampah</span>
            <span className="sm:hidden">Kosongkan</span>
          </Btn>
        </>
      ) : (
        <>
          <DM.Root>
            <DM.Trigger asChild>
              <Btn tone="primary" icon={<Plus size={15} />} disabled={!canModify}>
                Baru
                <ChevronDown size={12} className="opacity-80" />
              </Btn>
            </DM.Trigger>
            <DM.Portal>
              <DM.Content align="start" sideOffset={4} className={menuContentCls}>
                <DM.Item className={menuItemCls} onSelect={startNewFolder}>
                  <FolderPlus size={15} className="text-muted" /> Folder baru
                  <span className="ml-auto pl-6 text-[11px] text-faint">Ctrl Shift N</span>
                </DM.Item>
              </DM.Content>
            </DM.Portal>
          </DM.Root>

          <div className="ml-0.5 flex items-center">
            <Btn
              icon={<Upload size={15} className="text-muted" />}
              onClick={() => pickFiles()}
              className="rounded-r-none pr-1.5"
            >
              <span className="hidden sm:inline">Unggah</span>
            </Btn>
            <DM.Root>
              <DM.Trigger asChild>
                <button
                  type="button"
                  aria-label="Opsi unggah"
                  className="inline-flex h-7 w-5 items-center justify-center rounded-l-none rounded-r-[6px] text-muted hover:bg-hover hover:text-ink"
                >
                  <ChevronDown size={13} />
                </button>
              </DM.Trigger>
              <DM.Portal>
                <DM.Content align="start" sideOffset={4} className={menuContentCls}>
                  <DM.Item className={menuItemCls} onSelect={() => pickFiles()}>
                    <Upload size={15} className="text-muted" /> Unggah berkas
                  </DM.Item>
                  <DM.Item className={menuItemCls} onSelect={() => pickFolder()}>
                    <UploadCloud size={15} className="text-muted" /> Unggah folder
                  </DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          </div>

          <Sep />

          {/* Aksi berkas: deretan ikon di layar >= sm, diringkas ke menu "Lainnya" di ponsel */}
          <div className="hidden items-center gap-0.5 sm:flex">
            <IconButton label="Potong (Ctrl+X)" disabled={!selected.length || !canModify} onClick={() => copySelection('cut')}>
              <Scissors size={16} />
            </IconButton>
            <IconButton label="Salin (Ctrl+C)" disabled={!selected.length} onClick={() => copySelection('copy')}>
              <Copy size={16} />
            </IconButton>
            <IconButton
              label="Tempel (Ctrl+V)"
              disabled={!clipboard || !canModify}
              onClick={() => {
                if (clipboard) void pasteTo(folderId);
              }}
            >
              <ClipboardPaste size={16} />
            </IconButton>

            <Sep />

            <IconButton label="Ganti nama (F2)" disabled={!one || !canModify} onClick={() => one && useUi.getState().startRename(selected[0])}>
              <PencilLine size={16} />
            </IconButton>
            <IconButton label="Unduh" disabled={!selected.length} onClick={() => downloadSelection(selNodes.length ? selNodes : items.filter((i) => selected.includes(i.id)))}>
              <Download size={16} />
            </IconButton>
            <IconButton label="Hapus (Del)" disabled={!selected.length} onClick={() => void trashIds(selected)}>
              <Trash2 size={16} />
            </IconButton>
          </div>

          <DM.Root>
            <DM.Trigger asChild>
              <button
                type="button"
                aria-label="Aksi lainnya"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink sm:hidden"
              >
                <MoreHorizontal size={18} />
              </button>
            </DM.Trigger>
            <DM.Portal>
              <DM.Content align="start" sideOffset={4} className={menuContentCls}>
                <DM.Item className={menuItemCls} disabled={!selected.length || !canModify} onSelect={() => copySelection('cut')}>
                  <Scissors size={15} className="text-muted" /> Potong
                </DM.Item>
                <DM.Item className={menuItemCls} disabled={!selected.length} onSelect={() => copySelection('copy')}>
                  <Copy size={15} className="text-muted" /> Salin
                </DM.Item>
                <DM.Item
                  className={menuItemCls}
                  disabled={!clipboard || !canModify}
                  onSelect={() => {
                    if (clipboard) void pasteTo(folderId);
                  }}
                >
                  <ClipboardPaste size={15} className="text-muted" /> Tempel
                </DM.Item>
                <DM.Separator className={menuSeparatorCls} />
                <DM.Item className={menuItemCls} disabled={!one || !canModify} onSelect={() => one && useUi.getState().startRename(selected[0])}>
                  <PencilLine size={15} className="text-muted" /> Ganti nama
                </DM.Item>
                <DM.Item className={menuItemCls} disabled={!selected.length} onSelect={() => downloadSelection(selNodes.length ? selNodes : items.filter((i) => selected.includes(i.id)))}>
                  <Download size={15} className="text-muted" /> Unduh
                </DM.Item>
                <DM.Separator className={menuSeparatorCls} />
                <DM.Item className={`${menuItemCls} ${menuDangerCls}`} disabled={!selected.length} onSelect={() => void trashIds(selected)}>
                  <Trash2 size={15} /> Hapus
                </DM.Item>
              </DM.Content>
            </DM.Portal>
          </DM.Root>
        </>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
        <DM.Root>
          <DM.Trigger asChild>
            <Btn icon={<ArrowDownUp size={14} className="text-muted" />} className="px-1.5 sm:px-2.5">
              <span className="hidden lg:inline">Urutkan</span>
              <ChevronDown size={12} className="text-faint" />
            </Btn>
          </DM.Trigger>
          <DM.Portal>
            <DM.Content align="end" sideOffset={4} className={menuContentCls}>
              {SORTS.map((s) => (
                <DM.Item
                  key={s.id}
                  className={menuItemCls}
                  onSelect={() => {
                    if (sortBy === s.id) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
                    else setSort(s.id);
                  }}
                >
                  <span className="w-4">{sortBy === s.id ? <Check size={14} className="text-accent" /> : null}</span>
                  {s.label}
                </DM.Item>
              ))}
              <DM.Separator className={menuSeparatorCls} />
              <DM.Item className={menuItemCls} onSelect={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}>
                <span className="w-4" />
                Urutkan {sortDir === 'asc' ? 'menurun' : 'menaik'}
              </DM.Item>
            </DM.Content>
          </DM.Portal>
        </DM.Root>

        {!isTrash && (
        <div className="hidden items-center rounded-[6px] border border-line p-0.5 sm:flex" role="group" aria-label="Mode tampilan">
          <button
            type="button"
            aria-label="Tampilan daftar"
            title="Tampilan daftar"
            onClick={() => setView('list')}
            className={clsx('inline-flex h-6 w-7 items-center justify-center rounded-[4px]', uiView === 'list' ? 'bg-hover text-ink' : 'text-muted hover:text-ink')}
          >
            <ListIcon size={15} />
          </button>
          <button
            type="button"
            aria-label="Tampilan grid"
            title="Tampilan grid"
            onClick={() => setView('grid')}
            className={clsx('inline-flex h-6 w-7 items-center justify-center rounded-[4px]', uiView === 'grid' ? 'bg-hover text-ink' : 'text-muted hover:text-ink')}
          >
            <LayoutGrid size={15} />
          </button>
        </div>
        )}
      </div>
    </div>
  );
}
