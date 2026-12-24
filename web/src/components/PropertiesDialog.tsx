import { useQuery } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, FolderOpen } from 'lucide-react';
import { useUi } from '../stores/ui';
import { api } from '../lib/api';
import { copyText } from '../lib/actions';
import { formatBytes, formatCount, formatDate, formatExactBytes } from '../lib/format';
import { typeLabel } from '../lib/filetypes';
import type { NodeInfo } from '../lib/types';
import { FileIcon } from './FileIcon';
import { Btn, dialogContentCls, dialogOverlayCls, Spinner } from './ui';
import { useState } from 'react';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

export function PropertiesDialog() {
  const node = useUi((s) => s.propsNode);
  const setProps = useUi((s) => s.setProps);
  const [copied, setCopied] = useState(false);

  const q = useQuery({
    queryKey: ['node', node?.id, node?.modifiedAt],
    enabled: !!node,
    queryFn: () => api<NodeInfo>(`/api/fs/node/${encodeURIComponent(node!.id)}`),
  });
  const info = q.data;

  const close = () => {
    setCopied(false);
    setProps(null);
  };

  return (
    <Dialog.Root open={!!node} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayCls} />
        <Dialog.Content className={`${dialogContentCls} max-w-[440px]`}>
          {node && (
            <>
              <div className="flex items-start gap-3.5 border-b border-line p-5 pb-4">
                <FileIcon item={node} size={34} />
                <div className="min-w-0 flex-1">
                  <Dialog.Title className="break-words text-[14px] font-semibold leading-snug tracking-[-0.01em]">
                    {node.name}
                  </Dialog.Title>
                  <Dialog.Description className="mt-0.5 text-[12px] text-muted">
                    {typeLabel(node)}
                    {info?.trashed ? ' · di Sampah' : ''}
                  </Dialog.Description>
                </div>
              </div>

              <div className="px-5 py-4">
                {q.isLoading ? (
                  <div className="flex items-center gap-2 py-4 text-[12.5px] text-muted">
                    <Spinner /> Memuat properti…
                  </div>
                ) : (
                  <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2.5 text-[12.5px] leading-relaxed">
                    <Row label="Tipe">{typeLabel(node)}</Row>
                    {info?.kind === 'folder' ? (
                      <>
                        <Row label="Ukuran">
                          <span className="tnum">{formatBytes(info.totalSize ?? 0)}</span>
                        </Row>
                        <Row label="Isi">
                          <span className="tnum">{formatCount(info.childCount ?? 0)} item</span>
                        </Row>
                      </>
                    ) : (
                      <Row label="Ukuran">
                        <span className="tnum">{formatBytes(node.size)}</span>
                        <span className="ml-1.5 text-[11.5px] text-faint tnum">({formatExactBytes(node.size)})</span>
                      </Row>
                    )}
                    <Row label="Lokasi">
                      <span className="inline-flex max-w-full items-center gap-1.5">
                        <FolderOpen size={13} className="shrink-0 text-muted" />
                        <span className="truncate font-medium" title={info?.path || '/'}>
                          {info?.path || '/'}
                        </span>
                      </span>
                    </Row>
                    <Row label="Diubah">
                      <span className="tnum">{formatDate(node.modifiedAt, 'long')}</span>
                    </Row>
                    <Row label="Dibuat">
                      <span className="tnum">{formatDate(node.createdAt, 'long')}</span>
                    </Row>
                    {info?.deletedAt && typeof info.deletedAt === 'number' ? (
                      <Row label="Dihapus">
                        <span className="tnum">{formatDate(info.deletedAt, 'long')}</span>
                      </Row>
                    ) : null}
                  </dl>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line bg-panel/60 px-5 py-3">
                <Btn
                  icon={copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                  onClick={() => {
                    copyText(`${info?.path === '/' ? '' : info?.path || ''}/${node.name}`.replace('//', '/'), 'Lokasi disalin');
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                >
                  Salin lokasi
                </Btn>
                <Dialog.Close asChild>
                  <Btn tone="primary">Tutup</Btn>
                </Dialog.Close>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
