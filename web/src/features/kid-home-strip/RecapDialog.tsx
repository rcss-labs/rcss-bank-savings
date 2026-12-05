import type { Recap } from '@/lib/api';
import { useLanguage, useT } from '@/lib/i18n';
import { LOCALE } from '@/lib/i18n/messages';
import { Button, Dialog } from '@/ui';
import { kidHomeStripMessages } from './messages';
import { RecapView } from './RecapView';

export type RecapDialogProps = {
  recap: Recap | undefined;
  open: boolean;
  /** Called for "Got it", the close control and Escape alike. */
  onDismiss: () => void;
};

/** The monthly recap as a dialog (a sheet on phones). It stays mounted so focus returns to the page. */
export function RecapDialog({ recap, open, onDismiss }: RecapDialogProps) {
  const t = useT(kidHomeStripMessages);
  const { lang } = useLanguage();
  const month = recap
    ? new Intl.DateTimeFormat(LOCALE[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        Date.parse(recap.month),
      )
    : '';
  return (
    <Dialog
      open={open}
      onClose={onDismiss}
      title={t('recap_title', { month })}
      closeLabel={t('recap_close')}
      footer={
        <Button variant="primary" onClick={onDismiss}>
          {t('recap_got_it')}
        </Button>
      }
    >
      {recap ? <RecapView recap={recap} /> : null}
    </Dialog>
  );
}
