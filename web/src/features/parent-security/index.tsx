import { listPolicies, type Role } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { ErrorState, LoadingState, Notice, Page } from '@/ui';
import { securityMessages } from './messages';
import { PolicyForm } from './PolicyForm';
import styles from './parent-security.module.css';

export default function ParentSecurity() {
  const t = useT(securityMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const policies = useLoad((signal) => listPolicies(signal), []);

  const formRoles: Array<{ role: Role; title: string }> = [
    { role: 'parent', title: t('parents') },
    { role: 'kid', title: t('kids') },
  ];

  return (
    <Page title={t('title')} band={<p className={styles.subtitle}>{t('subtitle')}</p>}>
      <Notice tone="warning" title={t('tighten_title')} className={styles.notice}>
        {t('tighten_body')}
      </Notice>
      {policies.status === 'loading' ? <LoadingState label={tCommon('loading')} /> : null}
      {policies.status === 'error' && policies.error ? (
        <ErrorState
          title={errorMessage(tErrors, policies.error)}
          onRetry={policies.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {policies.status === 'ready' && policies.data ? (
        <div className={styles.forms}>
          {formRoles.map(({ role, title }) => {
            const policy = policies.data?.find((candidate) => candidate.role === role);
            if (!policy) return <ErrorState key={role} title={t('policy_missing')} />;
            return <PolicyForm key={role} role={role} title={title} policy={policy} />;
          })}
        </div>
      ) : null}
    </Page>
  );
}
