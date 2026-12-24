import type { NodeItem } from './types';

export type FileCategory =
  | 'folder'
  | 'word'
  | 'excel'
  | 'ppt'
  | 'pdf'
  | 'archive'
  | 'image'
  | 'video'
  | 'audio'
  | 'code'
  | 'text'
  | 'design'
  | 'font'
  | 'executable'
  | 'data'
  | 'other';

const sets: Record<string, Set<string>> = {
  word: new Set(['doc', 'docx', 'rtf', 'odt', 'pages', 'wps']),
  excel: new Set(['xls', 'xlsx', 'xlsm', 'csv', 'tsv', 'ods', 'numbers']),
  ppt: new Set(['ppt', 'pptx', 'odp', 'key', 'pps', 'ppsx']),
  pdf: new Set(['pdf']),
  archive: new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'dmg', 'cab', 'jar', 'war']),
  image: new Set([
    'jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'avif', 'bmp', 'ico', 'tif', 'tiff', 'heic', 'heif',
    'svg', 'raw', 'cr2', 'nef', 'arw',
  ]),
  video: new Set(['mp4', 'm4v', 'mkv', 'mov', 'avi', 'webm', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'ogv']),
  audio: new Set(['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'wma', 'aiff', 'aif', 'mid', 'midi']),
  design: new Set(['psd', 'ai', 'eps', 'sketch', 'fig', 'xd', 'indd', 'blend']),
  font: new Set(['ttf', 'otf', 'woff', 'woff2', 'eot']),
  executable: new Set(['exe', 'msi', 'deb', 'rpm', 'appimage', 'apk', 'bin', 'so', 'dll', 'wasm', 'bat', 'cmd', 'sh', 'ps1', 'app']),
  data: new Set(['db', 'sqlite', 'sqlite3', 'mdb', 'accdb']),
  code: new Set([
    'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'json', 'jsonc', 'ndjson', 'vue', 'svelte', 'php', 'py', 'rb', 'go', 'rs',
    'java', 'c', 'h', 'cpp', 'cc', 'hpp', 'cs', 'kt', 'kts', 'swift', 'sql', 'graphql', 'gql', 'lua', 'pl', 'r',
    'scala', 'dart', 'ex', 'exs', 'erl', 'hs', 'clj', 'zig', 'html', 'htm', 'xhtml', 'css', 'scss', 'sass', 'less',
    'xml', 'yaml', 'yml', 'toml', 'ipynb', 'dockerfile', 'makefile', 'env', 'diff', 'patch',
  ]),
  text: new Set(['txt', 'text', 'log', 'md', 'markdown', 'rst', 'nfo', 'ini', 'cfg', 'conf', 'properties', 'lock', 'tex', 'srt', 'vtt']),
};

export const IMAGE_EXT = new Set(['jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'avif', 'bmp', 'ico']);
export const VIDEO_EXT = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv']);
export const AUDIO_EXT = new Set(['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac']);

export function categoryOf(item: Pick<NodeItem, 'kind' | 'ext'>): FileCategory {
  if (item.kind === 'folder') return 'folder';
  const ext = (item.ext || '').toLowerCase();
  if (!ext) return 'other';
  for (const [cat, s] of Object.entries(sets)) {
    if (s.has(ext)) return cat as FileCategory;
  }
  return 'other';
}

export function typeLabel(item: Pick<NodeItem, 'kind' | 'ext' | 'name' | 'mime'>): string {
  if (item.kind === 'folder') return 'Folder';
  const ext = (item.ext || '').toLowerCase().toUpperCase();
  const cat = categoryOf(item);
  switch (cat) {
    case 'word':
      return 'Dokumen Word';
    case 'excel':
      return 'Spreadsheet Excel';
    case 'ppt':
      return 'Presentasi PowerPoint';
    case 'pdf':
      return 'Dokumen PDF';
    case 'archive':
      return `Arsip ${ext}`;
    case 'image':
      return `Gambar ${ext}`;
    case 'video':
      return `Video ${ext}`;
    case 'audio':
      return `Audio ${ext}`;
    case 'code':
      return `Kode ${ext}`;
    case 'text':
      return `Teks ${ext}`;
    case 'design':
      return `Desain ${ext}`;
    case 'font':
      return `Font ${ext}`;
    case 'executable':
      return `Aplikasi ${ext}`;
    case 'data':
      return `Basis Data ${ext}`;
    default:
      return ext ? `Berkas ${ext}` : 'Berkas';
  }
}

export type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'text';

export function previewKind(item: Pick<NodeItem, 'kind' | 'ext'>): PreviewKind | null {
  if (item.kind !== 'file') return null;
  const ext = (item.ext || '').toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (ext === 'svg') return 'text';
  const cat = categoryOf(item);
  if (cat === 'code' || cat === 'text') return 'text';
  return null;
}

export function isThumbable(item: Pick<NodeItem, 'kind' | 'ext'>): boolean {
  if (item.kind !== 'file') return false;
  const ext = (item.ext || '').toLowerCase();
  return IMAGE_EXT.has(ext) || ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'flv', '3gp', 'mpg', 'mpeg'].includes(ext);
}

export function extBadge(name: string): string {
  const i = name.lastIndexOf('.');
  if (i <= 0 || i === name.length - 1) return '';
  const ext = name.slice(i + 1).toUpperCase();
  return ext.length > 4 ? ext.slice(0, 4) : ext;
}
