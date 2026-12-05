import { useEffect, useState } from 'react';
import { ApiError, type DepositRequest, declineDepositRequest } from '@/lib/api';
import { unexpected } from '@/lib/async/unexpected';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, Dialog, Field, Notice, TextArea } from '@/ui';
import { parentRequestsMessages } from './messages';

export const REASON_MAX = 200;

type Props = {
  /** The request to decline; null while the dialog is closed. */
  request: DepositRequest | null;
  onClose: () => void;
  /** Called after a decline, and when the request turned out to be handled already, so the list reloads. */
  onChanged: (outcome: 'declined' | 'already_handled') => void;
};

/** Declines a waiting request with an optional reason the kid will see. */
export function DeclineDialog({ request, onClose, onChanged }: Props) {
  const t = useT(parentRequestsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const requestId = request?.id;

  // Each opening starts clean.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when a different request opens
  useEffect(() => {
    setReason('');
    setError(null);
    setSending(false);
  }, [requestId]);

  const decline = async () => {
    if (!request || sending) return;
    setSending(true);
    setError(null);
    try {
      await declineDepositRequest(request.id, reason.trim());
      onClose();
      onChanged('declined');
    } catch (caught) {
      const failure = caught instanceof ApiError ? caught : unexpected(caught);
      if (failure.code === 'request_not_pending') {
        onClose();
        onChanged('already_handled');
      } else {
        setError(failure);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={request !== null}
      onClose={onClose}
      title={t('decline_title')}
      closeLabel={t('decline_close')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={sending}>
            {tCommon('cancel')}
          </Button>
          <Button variant="danger" onClick={() => void decline()} pending={sending}>
            {sending ? t('decline_sending') : t('decline_confirm')}
          </Button>
        </>
      }
    >
      {request ? (
        <>
          <p>
            {t('decline_summary', {
              kid: isolate(request.kid_name),
              amount: isolate(format.money(request.amount_agorot)),
              plan: isolate(request.plan_name),
            })}
          </p>
          <Field label={t('decline_reason')} hint={t('decline_reason_hint')}>
            <TextArea
              value={reason}
              maxLength={REASON_MAX}
              disabled={sending}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {error ? <Notice tone="error">{errorMessage(tErrors, error)}</Notice> : null}
        </>
      ) : null}
    </Dialog>
  );
}
