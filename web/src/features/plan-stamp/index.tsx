import { useState } from 'react';
import { EMBLEMS, type Emblem, emblemFor, Stamp } from '@/art';
import { useAction } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { Button, Dialog, Notice, PictureChoice } from '@/ui';
import { planStampMessages } from './messages';

export type ChangeStampProps = {
  plan: { name: string; goal_name?: string | null; is_goal: boolean; emblem: Emblem | null };
  /** Saves the chosen stamp; null means Automatic. A rejected promise keeps the dialog open. */
  onSave(emblem: Emblem | null): Promise<void>;
};

const AUTOMATIC = 'auto';

/** A "Change stamp" button that opens a dialog to choose the plan's stamp. */
export function ChangeStamp({ plan, onSave }: ChangeStampProps) {
  const t = useT(planStampMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<string>(AUTOMATIC);

  const save = useAction(async () => {
    await onSave(choice === AUTOMATIC ? null : (choice as Emblem));
    setOpen(false);
  });

  const openDialog = () => {
    setChoice(plan.emblem ?? AUTOMATIC);
    setOpen(true);
  };
  const close = () => {
    // Escape and the X stay live while saving; closing then would hide a refusal.
    if (save.pending) return;
    save.reset();
    setOpen(false);
  };

  const options = [
    {
      value: AUTOMATIC,
      label: t('stamp_auto'),
      picture: <Stamp emblem={emblemFor({ ...plan, emblem: null })} size={40} />,
    },
    ...EMBLEMS.map((emblem) => ({
      value: emblem,
      label: t(`stamp_${emblem}`),
      picture: <Stamp emblem={emblem} size={40} />,
    })),
  ];

  return (
    <>
      <Button variant="quiet" onClick={openDialog}>
        {t('change')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('title')}
        closeLabel={t('close')}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={save.pending}>
              {tCommon('cancel')}
            </Button>
            <Button pending={save.pending} onClick={() => void save.run()}>
              {tCommon('save')}
            </Button>
          </>
        }
      >
        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        <p>{t('hint')}</p>
        {/* form="" keeps a stamp's Enter key from submitting a form the dialog sits in. */}
        <PictureChoice form="" legend={t('legend')} options={options} value={choice} onChange={setChoice} />
      </Dialog>
    </>
  );
}
