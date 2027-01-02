import type { Recap } from '@/lib/api';
import { formatMonthName } from '@/lib/format';
import { useLanguage, useT } from '@/lib/i18n';
import { RecapView } from '@/rewards';
import { Button, Dialog } from '@/ui';
import { kidHomeStripMessages } from './messages';
import styles from './RecapDialog.module.css';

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
  const month = recap ? formatMonthName(recap.month, lang, true) : '';
  return (
    <Dialog
      className={styles.recap}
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
