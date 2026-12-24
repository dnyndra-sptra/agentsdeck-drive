export const DRAG_MIME = 'application/x-drive-ids';

// dataTransfer.getData() is unreadable during dragover, so the active drag's
// ids are mirrored here for drop-target highlighting.
let activeDragIds: string[] = [];
export function setActiveDragIds(ids: string[]) {
  activeDragIds = ids;
}
export function getActiveDragIds(): string[] {
  return activeDragIds;
}

export interface DroppedFile {
  file: File;
  relpath?: string;
}

export function isInternalDrag(e: DragEvent | React.DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  for (const t of Array.from(types)) if (t === DRAG_MIME) return true;
  return false;
}

export function hasFiles(e: DragEvent | React.DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  for (const t of Array.from(types)) if (t === 'Files') return true;
  return false;
}

export function getInternalIds(e: DragEvent | React.DragEvent): string[] {
  try {
    const raw = e.dataTransfer?.getData(DRAG_MIME);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setInternalDrag(e: React.DragEvent, ids: string[]) {
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(ids));
  e.dataTransfer.effectAllowed = 'move';
  // A plain-text fallback keeps some browsers from cancelling the drag.
  e.dataTransfer.setData('text/plain', `${ids.length} item`);
}

async function readEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])));
    if (!batch.length) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

async function walkEntry(entry: FileSystemEntry, prefix: string, out: DroppedFile[]) {
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) => (entry as FileSystemFileEntry).file(resolve, () => resolve(null)));
    if (file) out.push({ file, relpath: prefix ? `${prefix}${file.name}` : undefined });
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const children = await readEntries(reader);
    const nextPrefix = `${prefix}${entry.name}/`;
    for (const child of children) await walkEntry(child, nextPrefix, out);
  }
}

/** Reads files (and folders, recursively) out of a drop event. */
export async function collectDroppedFiles(dt: DataTransfer): Promise<DroppedFile[]> {
  const out: DroppedFile[] = [];
  const items = dt.items ? Array.from(dt.items) : [];
  const useEntries = items.length > 0 && typeof items[0].webkitGetAsEntry === 'function';
  if (useEntries) {
    const roots: FileSystemEntry[] = [];
    for (const it of items) {
      if (it.kind !== 'file') continue;
      const entry = it.webkitGetAsEntry();
      if (entry) roots.push(entry);
    }
    if (roots.length) {
      for (const entry of roots) await walkEntry(entry, '', out);
      if (out.length) return out;
    }
  }
  for (const f of Array.from(dt.files || [])) out.push({ file: f });
  return out;
}

export function filesFromInput(input: HTMLInputElement): DroppedFile[] {
  const out: DroppedFile[] = [];
  for (const f of Array.from(input.files || [])) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
    out.push({ file: f, relpath: rel && rel.includes('/') ? rel : undefined });
  }
  return out;
}
