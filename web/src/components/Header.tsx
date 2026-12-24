import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUp, ChevronRight, Copy, Home, Moon, PanelLeft, Search, Settings, Sun, Trash2, X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useNav } from '../stores/nav';
import { useUi } from '../stores/ui';
import { useUploads } from '../stores/uploads';
import { useFolderQuery } from '../lib/queries';
import type { Crumb } from '../lib/types';
import { copyText, moveIds, refreshView } from '../lib/actions';
import { collectDroppedFiles, getActiveDragIds, getInternalIds, hasFiles, isInternalDrag } from '../lib/dnd';
import { LogoMark } from './FileIcon';
import { IconButton, Kbd } from './ui';

function Crumbs({ ancestors, currentName, folderId }: { ancestors: Crumb[]; currentName: string; folderId: string }) {
  const navigate = useNav((s) => s.navigate);
  const [over, setOver] = useState<string | null>(null);

  let shown = ancestors;
  if (ancestors.length > 4) {
    shown = [...ancestors.slice(0, 1), { id: '__ellipsis__', name: '…' }, ...ancestors.slice(-2)];
  }

  const dropProps = (id: string) => {
    if (id === '__ellipsis__') return {};
    return {
      onDragOver: (e: React.DragEvent) => {
        if (isInternalDrag(e)) {
          if (getActiveDragIds().includes(id)) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          setOver(id);
        } else if (hasFiles(e)) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'copy';
          setOver(id);
        }
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === id ? null : o));
      },
      onDrop: async (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(null);
        if (isInternalDrag(e)) {
          const ids = getInternalIds(e);
          if (ids.length && !ids.includes(id)) await moveIds(ids, id);
        } else if (hasFiles(e)) {
          const files = await collectDroppedFiles(e.dataTransfer);
          if (files.length) useUploads.getState().addFiles(files, id);
        }
      },
    };
  };

  const btnCls = 'inline-flex h-6 shrink-0 items-center gap-1 rounded-[4px] px-1.5 text-[12.5px] text-muted hover:bg-hover hover:text-ink';

  return (
    <nav aria-label="Lokasi folder" className="no-scrollbar flex min-w-0 items-center overflow-x-auto">
      <span className="hidden min-w-0 items-center sm:flex">
      <button type="button" className={btnCls} onClick={() => navigate('')} title="Beranda">
        <Home size={13} />
        <span className={clsx(folderId && 'hidden lg:inline')}>Beranda</span>
      </button>
      {shown.map((c) => (
        <span key={c.id} className="flex shrink-0 items-center">
          <ChevronRight size={12} className="mx-0.5 shrink-0 text-faint" />
          {c.id === '__ellipsis__' ? (
            <span className="px-1 text-[12px] text-faint">…</span>
          ) : (
            <button
              type="button"
              {...dropProps(c.id)}
              onClick={() => navigate(c.id)}
              className={clsx(btnCls, over === c.id && 'bg-selected text-ink ring-1 ring-accent/60')}
              title={c.name}
            >
              {c.name}
            </button>
          )}
        </span>
      ))}
      </span>
      {folderId && (
        <span className="flex min-w-0 items-center">
          <ChevronRight size={12} className="mx-0.5 hidden shrink-0 text-faint sm:block" />
          <span className="min-w-0 truncate rounded-[4px] px-1.5 py-0.5 text-[12.5px] font-medium text-ink" title={currentName}>
            {currentName}
          </span>
        </span>
      )}
    </nav>
  );
}

export function Header() {
  const view = useNav((s) => s.view);
  const search = useNav((s) => s.search);
  const setSearch = useNav((s) => s.setSearch);
  const folderId = useNav((s) => s.folderId);
  const index = useNav((s) => s.index);
  const maxIndex = useNav((s) => s.maxIndex);
  const goBack = useNav((s) => s.goBack);
  const goForward = useNav((s) => s.goForward);
  const goUp = useNav((s) => s.goUp);
  const theme = useUi((s) => s.theme);
  const toggleTheme = useUi((s) => s.toggleTheme);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const focusTick = useUi((s) => s.searchFocusTick);

  const folderQ = useFolderQuery(folderId, view === 'folder');
  const ancestors = folderQ.data?.folder.ancestors ?? [];
  const currentName = folderQ.data?.folder.name ?? '';
  const parentId = folderQ.data?.folder.parentId ?? null;

  const searchRef = useRef<HTMLInputElement>(null);
  const [mobileSearch, setMobileSearch] = useState(false);

  useEffect(() => {
    if (!focusTick) return;
    if (window.innerWidth < 768) setMobileSearch(true);
    else {
      searchRef.current?.focus();
      searchRef.current?.select();
    }
  }, [focusTick]);

  const fullPath = '/' + [...ancestors.map((a) => a.name), ...(folderId ? [currentName] : [])].join('/');

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-1 border-b border-line bg-panel px-2 sm:gap-1.5 sm:px-3">
      <IconButton label="Sidebar" onClick={toggleSidebar} className="md:hidden">
        <PanelLeft size={18} />
      </IconButton>
      <IconButton label="Tampilkan / sembunyikan sidebar" onClick={toggleSidebar} className="hidden md:inline-flex">
        <PanelLeft size={17} />
      </IconButton>

      <div className="mr-1 hidden items-center gap-2 pl-0.5 sm:flex">
        <LogoMark size={22} />
        <span className="hidden text-[13px] font-semibold tracking-[-0.015em] lg:inline">
          AgentsDeck <span className="font-medium text-muted">Drive</span>
        </span>
      </div>

      <div className="flex items-center gap-0.5">
        <IconButton label="Kembali" onClick={goBack} disabled={index <= 0} className="hidden sm:inline-flex">
          <ArrowLeft size={17} />
        </IconButton>
        <IconButton label="Maju" onClick={goForward} disabled={index >= maxIndex} className="hidden sm:inline-flex">
          <ArrowRight size={17} />
        </IconButton>
        <IconButton label="Naik satu tingkat (Backspace)" onClick={() => goUp(parentId)} disabled={view === 'trash' || (folderId === '' && !search)}>
          <ArrowUp size={17} />
        </IconButton>
      </div>

      <div className="mx-0.5 flex h-8 min-w-0 flex-1 items-center gap-1 rounded-[6px] border border-line bg-canvas px-1.5 sm:mx-1">
        {view === 'trash' ? (
          <span className="flex items-center gap-1.5 px-1 text-[12.5px] font-medium">
            <Trash2 size={14} className="text-muted" /> Sampah
          </span>
        ) : search ? (
          <span className="flex items-center gap-1.5 px-1 text-[12.5px] font-medium">
            <Search size={13} className="text-muted" /> Hasil pencarian
          </span>
        ) : (
          <Crumbs ancestors={ancestors} currentName={currentName} folderId={folderId} />
        )}
        <div className="ml-auto flex shrink-0 items-center">
          <IconButton
            label="Salin lokasi"
            className="hidden h-6 w-6 sm:inline-flex"
            onClick={() => copyText(fullPath, 'Lokasi disalin')}
          >
            <Copy size={13} />
          </IconButton>
        </div>
      </div>

      <div className="relative hidden w-[200px] shrink-0 md:block xl:w-[280px]">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
        <input
          ref={searchRef}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari berkas…"
          aria-label="Cari berkas"
          spellCheck={false}
          className="h-8 w-full rounded-[6px] border border-line bg-canvas pl-8 pr-12 text-[12.5px] text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--c-accent)_16%,transparent)]"
        />
        {search ? (
          <button
            type="button"
            aria-label="Hapus pencarian"
            onClick={() => {
              setSearch('');
              searchRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-[4px] text-muted hover:bg-hover hover:text-ink"
          >
            <X size={13} />
          </button>
        ) : (
          <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 xl:flex">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        )}
      </div>

      <IconButton label="Cari" className="md:hidden" onClick={() => setMobileSearch(true)}>
        <Search size={18} />
      </IconButton>
      <IconButton label={theme === 'dark' ? 'Mode terang' : 'Mode gelap'} onClick={toggleTheme}>
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </IconButton>
      <IconButton label="Pengaturan" onClick={() => setSettingsOpen(true)}>
        <Settings size={17} />
      </IconButton>

      {mobileSearch && (
        <div className="anim-fade absolute inset-x-0 top-0 z-40 flex h-12 items-center gap-2 border-b border-line bg-panel px-2 md:hidden">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari berkas…"
              className="h-8 w-full rounded-[6px] border border-line bg-canvas pl-8 pr-2 text-[13px] focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="button"
            className="h-8 rounded-[6px] px-2.5 text-[12.5px] font-medium text-accent"
            onClick={() => {
              setSearch('');
              setMobileSearch(false);
              refreshView();
            }}
          >
            Batal
          </button>
        </div>
      )}
    </header>
  );
}
