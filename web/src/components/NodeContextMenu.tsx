import * as CM from '@radix-ui/react-context-menu';
import { ClipboardPaste, Copy, Download, Eye, FolderOpen, Info, PencilLine, Scissors, Trash, Trash2 } from 'lucide-react';
import type { NodeItem } from '../lib/types';
import { useUi } from '../stores/ui';
import {
  confirmPermanentDelete, copySelection, downloadSelection, openNode, pasteTo, trashIds,
} from '../lib/actions';
import { previewKind } from '../lib/filetypes';
import { menuContentCls, menuDangerCls, menuItemCls, menuSeparatorCls } from './ui';

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="ml-auto pl-6 text-[11px] font-normal text-faint">{children}</span>;
}

/**
 * Right-click menu for a file/folder row. `child` must be the row element;
 * the row is responsible for selecting itself on contextmenu when needed.
 */
export function NodeContextMenu({
  node,
  items,
  selectedIds,
  children,
  onRename,
}: {
  node: NodeItem;
  items: NodeItem[];
  selectedIds: string[];
  children: React.ReactElement;
  onRename: (id: string) => void;
}) {
  const clipboard = useUi((s) => s.clipboard);
  const ids = selectedIds.includes(node.id) ? selectedIds : [node.id];
  const selNodes = items.filter((i) => ids.includes(i.id));
  const multi = selNodes.length > 1;
  const canPreview = node.kind === 'file' && !!previewKind(node);

  const doDownload = () => downloadSelection(selNodes.length ? selNodes : [node]);
  const doDelete = () => trashIds(ids);
  const doDeleteForever = () =>
    confirmPermanentDelete(ids, selNodes.length ? selNodes.map((n) => n.name) : [node.name]);

  return (
    <CM.Root>
      <CM.Trigger asChild>{children}</CM.Trigger>
      <CM.Portal>
        <CM.Content className={menuContentCls} collisionPadding={10}>
          {node.kind === 'folder' ? (
            <CM.Item className={menuItemCls} onSelect={() => openNode(node)}>
              <FolderOpen size={15} className="text-muted" /> Buka
              <Hint>Enter</Hint>
            </CM.Item>
          ) : canPreview ? (
            <CM.Item className={menuItemCls} onSelect={() => openNode(node)}>
              <Eye size={15} className="text-muted" /> Pratinjau
              <Hint>Enter</Hint>
            </CM.Item>
          ) : (
            <CM.Item className={menuItemCls} onSelect={() => openNode(node)}>
              <Download size={15} className="text-muted" /> Buka
            </CM.Item>
          )}

          {node.kind === 'file' && previewKind(node) && (
            <CM.Item className={menuItemCls} onSelect={() => openNode(node)}>
              <FolderOpen size={15} className="text-muted" /> Buka
            </CM.Item>
          )}

          <CM.Item className={menuItemCls} onSelect={doDownload}>
            <Download size={15} className="text-muted" />
            {node.kind === 'folder' ? (multi ? 'Unduh semua (ZIP)' : 'Unduh sebagai ZIP') : multi ? 'Unduh semua (ZIP)' : 'Unduh'}
          </CM.Item>

          <CM.Separator className={menuSeparatorCls} />

          <CM.Item className={menuItemCls} onSelect={() => copySelection('copy', ids)}>
            <Copy size={15} className="text-muted" /> Salin
            <Hint>Ctrl C</Hint>
          </CM.Item>
          <CM.Item className={menuItemCls} onSelect={() => copySelection('cut', ids)}>
            <Scissors size={15} className="text-muted" /> Potong
            <Hint>Ctrl X</Hint>
          </CM.Item>
          {node.kind === 'folder' && (
            <CM.Item
              className={menuItemCls}
              disabled={!clipboard}
              onSelect={() => {
                if (clipboard) void pasteTo(node.id);
              }}
            >
              <ClipboardPaste size={15} className="text-muted" /> Tempel ke folder ini
              <Hint>Ctrl V</Hint>
            </CM.Item>
          )}

          <CM.Separator className={menuSeparatorCls} />

          <CM.Item className={menuItemCls} onSelect={() => onRename(node.id)}>
            <PencilLine size={15} className="text-muted" /> Ganti nama
            <Hint>F2</Hint>
          </CM.Item>
          <CM.Item
            className={menuItemCls}
            onSelect={() => {
              useUi.getState().setSelected(ids);
              useUi.getState().setProps(node);
            }}
          >
            <Info size={15} className="text-muted" /> Properti
          </CM.Item>

          <CM.Separator className={menuSeparatorCls} />

          <CM.Item className={menuItemCls} onSelect={doDelete}>
            <Trash2 size={15} className="text-muted" /> Hapus
            <Hint>Del</Hint>
          </CM.Item>
          <CM.Item className={`${menuItemCls} ${menuDangerCls}`} onSelect={doDeleteForever}>
            <Trash size={15} /> Hapus permanen
            <Hint>Shift Del</Hint>
          </CM.Item>
        </CM.Content>
      </CM.Portal>
    </CM.Root>
  );
}
