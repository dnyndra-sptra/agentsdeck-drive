import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useUi } from '../stores/ui';
import { Btn, dialogContentCls, dialogOverlayCls, Spinner } from './ui';

export function ConfirmDialog() {
  const confirm = useUi((s) => s.confirm);
  const setConfirm = useUi((s) => s.setConfirm);
  const [busy, setBusy] = useState(false);

  const open = !!confirm;
  const close = () => {
    if (busy) return;
    setConfirm(null);
  };

  async function run() {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      await confirm.onConfirm();
      setBusy(false);
      setConfirm(null);
    } catch {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayCls} />
        <Dialog.Content className={`${dialogContentCls} max-w-[400px] p-5`}>
          <Dialog.Title className="text-[14.5px] font-semibold tracking-[-0.01em]">{confirm?.title}</Dialog.Title>
          {confirm?.body && <Dialog.Description className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{confirm.body}</Dialog.Description>}
          <div className="mt-5 flex items-center justify-end gap-2">
            <Dialog.Close asChild>
              <Btn tone="ghost" disabled={busy}>
                {confirm?.cancelLabel || 'Batal'}
              </Btn>
            </Dialog.Close>
            <Btn tone={confirm?.danger ? 'danger' : 'primary'} onClick={run} disabled={busy}>
              {busy && <Spinner size={13} />}
              {confirm?.confirmLabel || 'Lanjutkan'}
            </Btn>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
