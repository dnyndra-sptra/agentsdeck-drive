import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useUi } from '../stores/ui';
import type { FolderPayload, NodeItem, Stats, TreeNode } from './types';

export function useFolderQuery(folderId: string, enabled = true) {
  const sortBy = useUi((s) => s.sortBy);
  const sortDir = useUi((s) => s.sortDir);
  return useQuery({
    queryKey: ['list', folderId, sortBy, sortDir],
    queryFn: ({ signal }) =>
      api<FolderPayload>(
        `/api/fs/list?parent=${encodeURIComponent(folderId)}&sort=${encodeURIComponent(sortBy)}&dir=${encodeURIComponent(sortDir)}`,
        { signal }
      ),
    enabled,
  });
}

export function useSearchQuery(q: string, enabled = true) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: ({ signal }) => api<{ items: NodeItem[] }>(`/api/fs/search?q=${encodeURIComponent(q)}`, { signal }),
    placeholderData: keepPreviousData,
    enabled: enabled && !!q.trim(),
  });
}

export function useTrashQuery(enabled = true) {
  return useQuery({
    queryKey: ['trash'],
    queryFn: ({ signal }) => api<{ items: NodeItem[] }>('/api/fs/trash', { signal }),
    enabled,
  });
}

export function useTreeQuery(parentId: string, enabled = true) {
  return useQuery({
    queryKey: ['tree', parentId],
    queryFn: ({ signal }) => api<{ folders: TreeNode[] }>(`/api/fs/tree?parent=${encodeURIComponent(parentId)}`, { signal }),
    enabled,
    staleTime: 10_000,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ['stats'],
    queryFn: ({ signal }) => api<Stats>('/api/stats', { signal }),
  });
}
