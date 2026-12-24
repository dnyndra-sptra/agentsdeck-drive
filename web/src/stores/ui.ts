import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { NodeItem, SortBy } from '../lib/types';

export interface ConfirmState {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface PrefsState {
  view: 'list' | 'grid';
  sortBy: SortBy;
  sortDir: 'asc' | 'desc';
  theme: 'light' | 'dark';
  sidebarOpen: boolean;
}

interface UiState extends PrefsState {
  selected: string[];
  anchorId: string | null;
  renamingId: string | null;
  creatingFolder: boolean;
  clipboard: { mode: 'copy' | 'cut'; ids: string[] } | null;
  previewId: string | null;
  propsNode: NodeItem | null;
  settingsOpen: boolean;
  confirm: ConfirmState | null;
  expanded: string[];
  mobileSidebarOpen: boolean;
  searchFocusTick: number;

  setView: (v: 'list' | 'grid') => void;
  setSort: (by: SortBy) => void;
  setSortDir: (dir: 'asc' | 'desc') => void;
  toggleTheme: () => void;
  setTheme: (t: 'light' | 'dark') => void;
  toggleSidebar: () => void;
  setMobileSidebar: (open: boolean) => void;

  setSelected: (ids: string[]) => void;
  selectClick: (id: string, mods: { toggle?: boolean; range?: boolean }, orderedIds: string[]) => void;
  selectAll: (orderedIds: string[]) => void;
  clearSelection: () => void;

  startRename: (id: string) => void;
  stopRename: () => void;
  setCreatingFolder: (v: boolean) => void;
  setClipboard: (v: { mode: 'copy' | 'cut'; ids: string[] } | null) => void;
  setPreview: (id: string | null) => void;
  setProps: (node: NodeItem | null) => void;
  setSettingsOpen: (v: boolean) => void;
  setConfirm: (c: ConfirmState | null) => void;
  toggleExpanded: (id: string) => void;
  expandMany: (ids: string[]) => void;
  focusSearch: () => void;
  resetTransient: () => void;
}

export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      view: 'list',
      sortBy: 'name',
      sortDir: 'asc',
      theme: 'light',
      sidebarOpen: true,

      selected: [],
      anchorId: null,
      renamingId: null,
      creatingFolder: false,
      clipboard: null,
      previewId: null,
      propsNode: null,
      settingsOpen: false,
      confirm: null,
      expanded: [],
      mobileSidebarOpen: false,
      searchFocusTick: 0,

      setView: (view) => set({ view }),
      setSort: (by) => {
        const { sortBy, sortDir } = get();
        if (sortBy === by) {
          set({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' });
        } else {
          set({ sortBy: by, sortDir: by === 'modified' ? 'desc' : 'asc' });
        }
      },
      setSortDir: (sortDir) => set({ sortDir }),
      toggleTheme: () => set({ theme: get().theme === 'dark' ? 'light' : 'dark' }),
      setTheme: (theme) => set({ theme }),
      toggleSidebar: () => {
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
          set({ mobileSidebarOpen: !get().mobileSidebarOpen });
        } else {
          set({ sidebarOpen: !get().sidebarOpen });
        }
      },
      setMobileSidebar: (mobileSidebarOpen) => set({ mobileSidebarOpen }),

      setSelected: (selected) => set({ selected, anchorId: selected.length ? get().anchorId : null }),
      selectClick: (id, mods, orderedIds) => {
        const { selected, anchorId } = get();
        if (mods.range && anchorId) {
          const a = orderedIds.indexOf(anchorId);
          const b = orderedIds.indexOf(id);
          if (a >= 0 && b >= 0) {
            const [lo, hi] = a < b ? [a, b] : [b, a];
            const range = orderedIds.slice(lo, hi + 1);
            if (mods.toggle) {
              const union = new Set([...selected, ...range]);
              set({ selected: orderedIds.filter((x) => union.has(x)) });
            } else {
              set({ selected: range });
            }
            return;
          }
        }
        if (mods.toggle) {
          const has = selected.includes(id);
          const next = has ? selected.filter((x) => x !== id) : [...selected, id];
          set({ selected: orderedIds.filter((x) => next.includes(x)), anchorId: id });
        } else {
          set({ selected: [id], anchorId: id });
        }
      },
      selectAll: (orderedIds) => set({ selected: orderedIds, anchorId: orderedIds[0] ?? null }),
      clearSelection: () => set({ selected: [], anchorId: null }),

      startRename: (id) => set({ renamingId: id, creatingFolder: false, selected: [id] }),
      stopRename: () => set({ renamingId: null }),
      setCreatingFolder: (creatingFolder) => set({ creatingFolder, renamingId: null }),
      setClipboard: (clipboard) => set({ clipboard }),
      setPreview: (previewId) => set({ previewId }),
      setProps: (propsNode) => set({ propsNode }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setConfirm: (confirm) => set({ confirm }),
      toggleExpanded: (id) => {
        const cur = get().expanded;
        set({ expanded: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
      },
      expandMany: (ids) => {
        const cur = new Set(get().expanded);
        let changed = false;
        for (const id of ids) {
          if (!cur.has(id)) {
            cur.add(id);
            changed = true;
          }
        }
        if (changed) set({ expanded: [...cur] });
      },
      focusSearch: () => set({ searchFocusTick: get().searchFocusTick + 1 }),
      resetTransient: () =>
        set({
          selected: [],
          anchorId: null,
          renamingId: null,
          creatingFolder: false,
          previewId: null,
          propsNode: null,
          confirm: null,
          mobileSidebarOpen: false,
        }),
    }),
    {
      name: 'drive-prefs',
      partialize: (s) => ({ view: s.view, sortBy: s.sortBy, sortDir: s.sortDir, theme: s.theme, sidebarOpen: s.sidebarOpen }),
    }
  )
);
