import { useState } from 'react';
import { ApiError, cancelDepositRequest, type DepositRequest } from '@/lib/api';
import { useAction } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { Button, Dialog, Notice } from '@/ui';
import { kidRequestsMessages } from './messages';

/** What happened to the request, so the list can reload and say so. */
export type CancelOutcome = 'cancelled' | 'answered';

type Props = { request: DepositRequest; onDone(outcome: CancelOutcome): void };

/** A "Cancel request" button that asks before it cancels. */
export function CancelRequest({ request, onDone }: Props) {
  const t = useT(kidRequestsMessages);
  const tErrors = useT(errors);
  const format = useFormat();
  const [open, setOpen] = useState(false);

  const cancel = useAction(async () => {
    try {
      await cancelDepositRequest(request.id);
    } catch (caught) {
      // A parent got there first: nothing to cancel, the list shows what happened.
      if (caught instanceof ApiError && caught.code === 'request_not_pending') {
        setOpen(false);
        onDone('answered');
        return;
      }
      throw caught;
    }
    setOpen(false);
    onDone('cancelled');
  });

  const close = () => {
    cancel.reset();
    setOpen(false);
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('cancel_request')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('cancel_title')}
        closeLabel={t('cancel_close')}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={cancel.pending}>
              {t('cancel_keep')}
            </Button>
            <Button variant="danger" pending={cancel.pending} onClick={() => void cancel.run()}>
              {t('cancel_confirm')}
            </Button>
          </>
        }
      >
        <p>{t('cancel_body', { amount: format.money(request.amount_agorot) })}</p>
        {cancel.error ? <Notice tone="error">{errorMessage(tErrors, cancel.error)}</Notice> : null}
      </Dialog>
    </>
  );
}
