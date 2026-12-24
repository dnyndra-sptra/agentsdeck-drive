import { useState } from 'react';
import { ChevronRight, FolderPlus, Home, Trash2 } from 'lucide-react';
import { clsx } from 'clsx';
import { useNav } from '../stores/nav';
import { useUi } from '../stores/ui';
import { useUploads } from '../stores/uploads';
import { useStats, useTreeQuery } from '../lib/queries';
import { formatBytes, formatCount } from '../lib/format';
import { collectDroppedFiles, getActiveDragIds, getInternalIds, hasFiles, isInternalDrag } from '../lib/dnd';
import { moveIds, startNewFolder } from '../lib/actions';
import { FolderIcon } from './FileIcon';
import { Spinner, Tip } from './ui';

function TreeFolder({
  id,
  name,
  depth,
  hasChildren,
  onNavigate,
}: {
  id: string;
  name: string;
  depth: number;
  hasChildren: boolean;
  onNavigate?: () => void;
}) {
  const folderId = useNav((s) => s.folderId);
  const view = useNav((s) => s.view);
  const navigate = useNav((s) => s.navigate);
  const expanded = useUi((s) => s.expanded.includes(id));
  const toggleExpanded = useUi((s) => s.toggleExpanded);
  const [over, setOver] = useState(false);
  const childrenQ = useTreeQuery(id, expanded);
  const active = view === 'folder' && folderId === id;

  return (
    <>
      <div
        role="treeitem"
        aria-expanded={hasChildren ? expanded : undefined}
        aria-selected={active}
        onDragOver={(e) => {
          if (isInternalDrag(e)) {
            if (getActiveDragIds().includes(id)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            setOver(true);
          } else if (hasFiles(e)) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
            setOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          if (isInternalDrag(e)) {
            const ids = getInternalIds(e);
            if (ids.length && !ids.includes(id)) await moveIds(ids, id);
          } else if (hasFiles(e)) {
            const files = await collectDroppedFiles(e.dataTransfer);
            if (files.length) useUploads.getState().addFiles(files, id);
          }
        }}
        className={clsx(
          'group flex h-7 items-center gap-0.5 rounded-[6px] pr-1.5 text-[12.5px]',
          active ? 'bg-selected font-medium text-ink' : 'text-ink/85 hover:bg-hover',
          over && 'bg-selected ring-1 ring-inset ring-accent/70'
        )}
        style={{ paddingLeft: 4 + depth * 13 }}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={expanded ? 'Tutup folder' : 'Buka folder'}
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) toggleExpanded(id);
          }}
          className={clsx(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] text-faint hover:bg-line/60 hover:text-ink',
            !hasChildren && 'invisible'
          )}
        >
          <ChevronRight size={13} className={clsx('transition-transform duration-100', expanded && 'rotate-90')} />
        </button>
        <button
          type="button"
          onClick={() => {
            navigate(id);
            onNavigate?.();
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left"
          title={name}
        >
          <FolderIcon size={15} />
          <span className="truncate">{name}</span>
        </button>
      </div>
      {expanded && hasChildren && (
        <div role="group">
          {childrenQ.data?.folders.map((f) => (
            <TreeFolder key={f.id} id={f.id} name={f.name} depth={depth + 1} hasChildren={f.hasChildren} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </>
  );
}

function NavItem({
  active,
  icon,
  label,
  badge,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'flex h-8 w-full items-center gap-2.5 rounded-[6px] px-2 text-left text-[12.5px]',
        active ? 'bg-selected font-medium text-ink' : 'text-ink/85 hover:bg-hover'
      )}
    >
      <span className={clsx('shrink-0', active ? 'text-accent' : 'text-muted')}>{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {badge ? (
        <span className="tnum rounded-full bg-line px-1.5 py-px text-[10.5px] font-medium text-muted">{formatCount(badge)}</span>
      ) : null}
    </button>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const view = useNav((s) => s.view);
  const folderId = useNav((s) => s.folderId);
  const search = useNav((s) => s.search);
  const openTrash = useNav((s) => s.openTrash);
  const openHome = useNav((s) => s.openHome);
  const stats = useStats();
  const rootQ = useTreeQuery('');
  const expanded = useUi((s) => s.expanded);

  const rootFolders = rootQ.data?.folders ?? [];
  const s = stats.data;
  const diskRatio = s?.disk ? Math.min(1, s.disk.used / s.disk.total) : 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-2 pt-2">
        <NavItem
          active={view === 'folder' && folderId === '' && !search}
          icon={<Home size={15} />}
          label="Beranda"
          onClick={() => {
            openHome();
            onNavigate?.();
          }}
        />
        <NavItem
          active={view === 'trash'}
          icon={<Trash2 size={15} />}
          label="Sampah"
          badge={s?.trashItems || undefined}
          onClick={() => {
            openTrash();
            onNavigate?.();
          }}
        />
      </div>

      <div className="mt-3 flex items-center justify-between px-3 pb-1">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-faint">Folder</span>
        <Tip label="Folder baru">
          <button
            type="button"
            aria-label="Folder baru"
            onClick={() => {
              onNavigate?.();
              startNewFolder();
            }}
            className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] text-muted hover:bg-hover hover:text-ink"
          >
            <FolderPlus size={13} />
          </button>
        </Tip>
      </div>

      <div role="tree" aria-label="Pohon folder" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {rootQ.isLoading && (
          <div className="flex items-center gap-2 px-2 py-2 text-[12px] text-muted">
            <Spinner size={12} /> Memuat…
          </div>
        )}
        {!rootQ.isLoading && rootFolders.length === 0 && (
          <p className="px-2 py-1.5 text-[11.5px] leading-relaxed text-faint">
            Belum ada folder. Buat folder untuk merapikan berkas.
          </p>
        )}
        {rootFolders.map((f) => (
          <TreeFolder key={f.id} id={f.id} name={f.name} depth={0} hasChildren={f.hasChildren} onNavigate={onNavigate} />
        ))}
      </div>

      <div className="border-t border-line px-3 py-3">
        <div className="flex items-baseline justify-between">
          <span className="text-[11.5px] font-medium text-ink">Penyimpanan</span>
          <span className="tnum text-[10.5px] text-muted">{s?.disk ? `${Math.round(diskRatio * 100)}% disk` : ''}</span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-accent/85 transition-[width] duration-500" style={{ width: `${Math.max(2, diskRatio * 100)}%` }} />
        </div>
        <div className="mt-1.5 flex items-baseline justify-between text-[10.5px] text-muted">
          <span className="tnum">{s ? `${formatBytes(s.usedBytes)} di Drive` : '—'}</span>
          <span className="tnum">{s?.disk ? `${formatBytes(s.disk.free)} tersisa` : ''}</span>
        </div>
        {s && s.trashItems > 0 && (
          <div className="tnum mt-1 text-[10.5px] text-faint">
            Sampah: {formatCount(s.trashItems)} item · {formatBytes(s.trashBytes)}
          </div>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const sidebarOpen = useUi((s) => s.sidebarOpen);
  const mobileOpen = useUi((s) => s.mobileSidebarOpen);
  const setMobile = useUi((s) => s.setMobileSidebar);

  return (
    <>
      {sidebarOpen && (
        <aside className="hidden w-[236px] shrink-0 border-r border-line bg-panel md:block">
          <SidebarContent />
        </aside>
      )}

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="anim-fade absolute inset-0 bg-[var(--c-scrim)]" onClick={() => setMobile(false)} />
          <aside className="anim-slide-up absolute inset-y-0 left-0 flex w-[280px] max-w-[82vw] flex-col border-r border-line bg-panel shadow-[24px_0_60px_-24px_rgba(0,0,0,0.5)]">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-3">
              <span className="text-[13px] font-semibold tracking-[-0.01em]">AgentsDeck Drive</span>
            </div>
            <div className="min-h-0 flex-1">
              <SidebarContent onNavigate={() => setMobile(false)} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
