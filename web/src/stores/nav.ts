import { create } from 'zustand';
import { useUi } from './ui';

export type NavView = 'folder' | 'trash';

interface NavState {
  folderId: string;
  view: NavView;
  search: string;
  index: number;
  maxIndex: number;
  ready: boolean;

  init: () => void;
  navigate: (folderId: string, opts?: { replace?: boolean; keepSelection?: boolean }) => void;
  openTrash: () => void;
  openHome: () => void;
  setSearch: (q: string) => void;
  goBack: () => void;
  goForward: () => void;
  goUp: (parentId: string | null | undefined) => void;
}

function parseLocation(): { folderId: string; view: NavView; search: string } {
  const p = new URLSearchParams(window.location.search);
  return {
    folderId: p.get('folder') || '',
    view: p.get('view') === 'trash' ? 'trash' : 'folder',
    search: p.get('q') || '',
  };
}

function buildUrl(folderId: string, view: NavView, search: string): string {
  const p = new URLSearchParams();
  if (view === 'trash') p.set('view', 'trash');
  else if (folderId) p.set('folder', folderId);
  if (search) p.set('q', search);
  const qs = p.toString();
  return qs ? `/?${qs}` : '/';
}

function clearTransient() {
  const ui = useUi.getState();
  ui.stopRename();
  ui.setCreatingFolder(false);
  ui.setPreview(null);
  ui.setProps(null);
  ui.setSelected([]);
  ui.setMobileSidebar(false);
}

export const useNav = create<NavState>((set, get) => ({
  folderId: '',
  view: 'folder',
  search: '',
  index: 0,
  maxIndex: 0,
  ready: false,

  init: () => {
    if (get().ready) return;
    const parsed = parseLocation();
    window.history.replaceState({ idx: 0 }, '', window.location.href);
    set({ ...parsed, index: 0, maxIndex: 0, ready: true });
    window.addEventListener('popstate', (ev) => {
      const state = parseLocation();
      const idx = typeof ev.state?.idx === 'number' ? ev.state.idx : 0;
      clearTransient();
      set((s) => ({ ...state, index: idx, maxIndex: Math.max(s.maxIndex, idx) }));
    });
  },

  navigate: (folderId, opts = {}) => {
    const { view, search } = get();
    const next = { folderId, view: 'folder' as NavView, search: opts.keepSelection ? search : '' };
    const url = buildUrl(next.folderId, next.view, next.search);
    if (opts.replace) {
      window.history.replaceState({ idx: get().index }, '', url);
    } else {
      const idx = get().index + 1;
      window.history.pushState({ idx }, '', url);
      set({ index: idx, maxIndex: Math.max(get().maxIndex, idx) });
    }
    clearTransient();
    useUi.getState().resetTransient();
    set(next);
  },

  openTrash: () => {
    const url = buildUrl('', 'trash', '');
    const idx = get().index + 1;
    window.history.pushState({ idx }, '', url);
    clearTransient();
    useUi.getState().resetTransient();
    set({ folderId: '', view: 'trash', search: '', index: idx, maxIndex: Math.max(get().maxIndex, idx) });
  },

  openHome: () => {
    get().navigate('');
  },

  setSearch: (q) => {
    const { folderId, view } = get();
    set({ search: q });
    window.history.replaceState({ idx: get().index }, '', buildUrl(folderId, view, q));
  },

  goBack: () => window.history.back(),
  goForward: () => window.history.forward(),
  goUp: (parentId) => {
    if (get().view === 'trash') {
      get().navigate('');
      return;
    }
    if (parentId !== null && parentId !== undefined) get().navigate(parentId);
  },
}));
