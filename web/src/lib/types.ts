export type Kind = 'file' | 'folder';

export interface NodeItem {
  id: string;
  parentId: string;
  name: string;
  kind: Kind;
  size: number;
  ext: string;
  mime: string;
  createdAt: number;
  modifiedAt: number;
  path?: string | null;
  deletedAt?: number | null;
  deletedFrom?: string;
  deletedFromPath?: string;
}

export interface Crumb {
  id: string;
  name: string;
  kind?: 'folder';
}

export interface FolderPayload {
  folder: {
    id: string;
    name: string;
    parentId: string | null;
    ancestors: Crumb[];
  };
  items: NodeItem[];
}

export interface TreeNode {
  id: string;
  name: string;
  parentId: string;
  hasChildren: boolean;
}

export interface NodeInfo extends NodeItem {
  path: string;
  ancestors: Crumb[];
  trashed: boolean;
  deletedAt: number | null;
  childCount?: number;
  totalSize?: number;
}

export interface Stats {
  items: number;
  folders: number;
  usedBytes: number;
  trashItems: number;
  trashBytes: number;
  disk: { total: number; free: number; used: number } | null;
}

export interface Job {
  id: string;
  type: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'canceled';
  total: number;
  done: number;
  bytesTotal: number;
  bytesDone: number;
  error: string | null;
  result: { destId: string; items: number; bytes: number } | null;
}

export interface AuthStatus {
  authenticated: boolean;
  hasPassword: boolean;
  totpEnabled: boolean;
}

export type SortBy = 'name' | 'modified' | 'size' | 'type';

export interface SessionInfo {
  id: string;
  current: boolean;
  created_at: number;
  last_seen: number;
  expires_at: number;
  ua: string;
  ip: string;
}
