import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { apiService } from '@/services/api';
import { Modal } from '@/components/common/Modal';
import { useConfirm } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  DataTable, DataTableAction, DataTableBody, DataTableEmpty, DataTableHead, DataTableRow, DataTableTd, DataTableTh,
  DataTableToolbar,
} from '@/components/common/DataTable';
import { Card } from '@/components/ui/card';
import { AlertTriangleIcon, BanIcon, KeyIcon, PlusIcon, RefreshCwIcon, Trash2Icon, ZapIcon } from '@icons';

import {
  dateFormatter, proxyError, type KeysResponse, type KeyTestResult, type ProviderInfo, type ProviderKeyRow,
  type ProvidersResponse,
} from './types';

/** Provider API keys: added here (encrypted by Lesankofa, never shown again), tested, revoked, deleted. */
export function KeysTab() {
  const { t, i18n } = useTranslation('admin');
  const confirm = useConfirm();
  const fmtDate = useMemo(() => dateFormatter(i18n.language), [i18n.language]);

  const [keys, setKeys] = useState<ProviderKeyRow[] | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [vaultReady, setVaultReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formProvider, setFormProvider] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([apiService.adminLesankofaKeys(), apiService.adminLesankofaModelProviders()])
      .then(([k, p]: [KeysResponse, ProvidersResponse]) => {
        setKeys(k.keys);
        setProviders(p.providers);
        setVaultReady(k.vault_ready);
      })
      .catch((e) => setError(proxyError(e, t('common.error'))))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(row: ProviderKeyRow, action: () => Promise<unknown>, success: string) {
    setBusyId(row.id);
    try {
      await action();
      toast.success(success);
      load();
    } catch (e) {
      toast.error(proxyError(e, t('common.error')));
    } finally {
      setBusyId(null);
    }
  }

  async function test(row: ProviderKeyRow) {
    setBusyId(row.id);
    try {
      const result: KeyTestResult = await apiService.adminLesankofaKeyTest(row.id);
      if (result.ok) toast.success(t(result.reinstated ? 'lesankofa.keys.toast.reinstated' : 'lesankofa.keys.toast.testOk', { target: result.checked_with }));
      else toast.error(t('lesankofa.keys.toast.testFailed', { status: result.status ?? '—', error: result.error ?? '' }));
      load();
    } catch (e) {
      toast.error(proxyError(e, t('common.error')));
    } finally {
      setBusyId(null);
    }
  }

  async function revoke(row: ProviderKeyRow) {
    const ok = await confirm({
      title: t('lesankofa.keys.confirmRevoke.title', { label: row.label }),
      message: t('lesankofa.keys.confirmRevoke.message'),
      confirmLabel: t('lesankofa.keys.actions.revoke'),
    });
    if (ok) await run(row, () => apiService.adminLesankofaKeyRevoke(row.id), t('lesankofa.keys.toast.revoked'));
  }

  async function remove(row: ProviderKeyRow) {
    const ok = await confirm({
      title: t('lesankofa.keys.confirmDelete.title', { label: row.label }),
      message: t('lesankofa.keys.confirmDelete.message'),
    });
    if (ok) await run(row, () => apiService.adminLesankofaKeyDelete(row.id), t('lesankofa.keys.toast.deleted'));
  }

  const grouped = providers.map((p) => ({ provider: p, rows: (keys ?? []).filter((k) => k.provider === p.id) }));

  return (
    <div className="space-y-4">
      <DataTableToolbar right={(
        <>
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={load} disabled={loading}>
            <RefreshCwIcon size={13} className={loading ? 'animate-spin' : ''} /> {t('lesankofa.models.refresh')}
          </button>
          <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" onClick={() => setFormProvider(providers[0]?.id ?? '')}
                  disabled={!vaultReady || !providers.length}>
            <PlusIcon size={13} /> {t('lesankofa.keys.add')}
          </button>
        </>
      )}>
        <p className="text-xs text-muted-foreground max-w-xl">{t('lesankofa.keys.intro')}</p>
      </DataTableToolbar>

      {!vaultReady && (
        <p className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-lg px-4 py-3">
          <AlertTriangleIcon size={14} /> {t('lesankofa.keys.vaultMissing')}
        </p>
      )}
      {error && <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-4 py-3">{error}</p>}
      {!keys && !error && <p className="text-sm text-muted-foreground">{t('common.loading')}</p>}

      {keys && grouped.map(({ provider, rows }) => (
        <Card key={provider.id} className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
            <div className="flex items-center gap-2">
              <KeyIcon size={15} className="text-primary" />
              <h3 className="text-sm font-semibold text-foreground">{provider.label}</h3>
              <span className="text-[11px] font-medium text-muted-foreground bg-muted rounded-full px-2 py-0.5">
                {t('lesankofa.keys.activeCount', { count: rows.filter((r) => r.status === 'active' && !r.retired).length })}
              </span>
            </div>
            <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" disabled={!vaultReady} onClick={() => setFormProvider(provider.id)}>
              <PlusIcon size={13} /> {t('lesankofa.keys.addFor', { provider: provider.label })}
            </button>
          </div>
          <DataTable>
            <DataTableHead>
              <DataTableRow>
                <DataTableTh>{t('lesankofa.keys.columns.label')}</DataTableTh>
                <DataTableTh>{t('lesankofa.keys.columns.key')}</DataTableTh>
                <DataTableTh>{t('lesankofa.keys.columns.status')}</DataTableTh>
                <DataTableTh>{t('lesankofa.keys.columns.lastUsed')}</DataTableTh>
                <DataTableTh>{t('lesankofa.keys.columns.lastTest')}</DataTableTh>
                <DataTableTh>{t('lesankofa.keys.columns.lastError')}</DataTableTh>
                <DataTableTh>{t('lesankofa.keys.columns.actions')}</DataTableTh>
              </DataTableRow>
            </DataTableHead>
            <DataTableBody>
              {rows.length === 0 && <DataTableEmpty icon={<KeyIcon size={24} />} label={t('lesankofa.keys.empty')} />}
              {rows.map((row) => (
                <DataTableRow key={row.id}>
                  <DataTableTd>
                    {row.source === 'env' ? (
                      <>
                        <div className="font-medium text-foreground">{t('lesankofa.keys.envLabel')}</div>
                        <code className="text-xs text-muted-foreground">{row.env_var}</code>
                      </>
                    ) : (
                      <>
                        <div className="font-medium text-foreground">{row.label}</div>
                        <div className="text-xs text-muted-foreground">
                          {t('lesankofa.keys.addedOn', { date: fmtDate(row.created_at), by: row.created_by ?? '—' })}
                        </div>
                      </>
                    )}
                  </DataTableTd>
                  <DataTableTd><code className="text-xs">{row.masked}</code></DataTableTd>
                  <DataTableTd>
                    {row.status === 'revoked'
                      ? <StatusBadge label={t('lesankofa.keys.status.revokedOn', { date: fmtDate(row.revoked_at) })} variant="muted" />
                      : row.retired
                      ? <span title={t('lesankofa.keys.status.retiredHint')}><StatusBadge label={t('lesankofa.keys.status.retired')} variant="danger" /></span>
                      : <StatusBadge label={t(row.read_only ? 'lesankofa.keys.status.readOnly' : 'lesankofa.keys.status.active')} variant={row.read_only ? 'info' : 'success'} />}
                  </DataTableTd>
                  <DataTableTd>{row.source === 'env' ? '—' : fmtDate(row.last_used_at)}</DataTableTd>
                  <DataTableTd>
                    {row.last_tested_at
                      ? <StatusBadge label={`${t(row.last_test_ok ? 'lesankofa.keys.status.testOk' : 'lesankofa.keys.status.testFailed')} · ${fmtDate(row.last_tested_at)}`}
                                     variant={row.last_test_ok ? 'success' : 'danger'} />
                      : '—'}
                  </DataTableTd>
                  <DataTableTd>
                    {row.last_error
                      ? <span className="text-xs text-destructive line-clamp-2 max-w-xs" title={row.last_error}>{fmtDate(row.last_error_at)} · {row.last_error}</span>
                      : '—'}
                  </DataTableTd>
                  <DataTableTd>
                    <div className="adm-table__actions">
                      <DataTableAction icon={ZapIcon} label={t('lesankofa.keys.actions.test')} disabled={row.status !== 'active' || busyId === row.id} onClick={() => test(row)} />
                      {!row.read_only && row.status === 'active' && (
                        <DataTableAction icon={BanIcon} variant="danger" label={t('lesankofa.keys.actions.revoke')} disabled={busyId === row.id} onClick={() => revoke(row)} />
                      )}
                      {!row.read_only && row.status === 'revoked' && (
                        <DataTableAction icon={Trash2Icon} variant="danger" label={t('lesankofa.keys.actions.delete')} disabled={busyId === row.id} onClick={() => remove(row)} />
                      )}
                    </div>
                  </DataTableTd>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        </Card>
      ))}

      <KeyFormModal provider={formProvider} providers={providers} onClose={() => setFormProvider(null)} onSaved={load} />
    </div>
  );
}

/** The key field is a password input, cleared on close and never filled back in. */
function KeyFormModal({ provider, providers, onClose, onSaved }: {
  provider: string | null;
  providers: ProviderInfo[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation('admin');
  const [form, setForm] = useState({ provider: '', label: '', apiKey: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({ provider: provider ?? '', label: '', apiKey: '' });
  }, [provider]);

  const close = () => { setForm({ provider: '', label: '', apiKey: '' }); onClose(); };
  const valid = form.provider && form.label.trim() && form.apiKey.trim().length >= 8;

  async function submit() {
    if (!valid) return;
    setSaving(true);
    try {
      await apiService.adminLesankofaKeyCreate({ provider: form.provider, label: form.label.trim(), api_key: form.apiKey.trim() });
      toast.success(t('lesankofa.keys.toast.created'));
      onSaved();
      close();
    } catch (e) {
      setForm((f) => ({ ...f, apiKey: '' }));
      toast.error(proxyError(e, t('common.error')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={provider !== null}
      onClose={close}
      size="sm"
      badge={<span className="flex items-center gap-1"><KeyIcon size={10} /> {t('lesankofa.keys.form.eyebrow')}</span>}
      title={t('lesankofa.keys.form.title')}
      subtitle={t('lesankofa.keys.form.subtitle')}
      footer={(
        <>
          <button type="button" className="adm-btn adm-btn--ghost" onClick={close}>{t('common.cancel')}</button>
          <button type="button" className="adm-btn adm-btn--primary" onClick={submit} disabled={!valid || saving}>
            {saving ? t('common.loading') : t('lesankofa.keys.form.submit')}
          </button>
        </>
      )}
    >
      <form className="adm-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="adm-form__field">
          <label className="adm-form__label" htmlFor="lsk-key-provider">{t('lesankofa.models.fields.provider')}</label>
          <select id="lsk-key-provider" className="adm-select" value={form.provider} onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value }))}>
            {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
        <div className="adm-form__field">
          <label className="adm-form__label" htmlFor="lsk-key-label">{t('lesankofa.keys.form.label')}</label>
          <input id="lsk-key-label" className="adm-input" maxLength={100} value={form.label}
                 placeholder={t('lesankofa.keys.form.labelPlaceholder')} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} />
        </div>
        <div className="adm-form__field">
          <label className="adm-form__label" htmlFor="lsk-key-secret">{t('lesankofa.keys.form.key')}</label>
          <input id="lsk-key-secret" type="password" className="adm-input font-mono" autoComplete="new-password" spellCheck={false}
                 value={form.apiKey} onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))} />
          <p className="text-xs text-muted-foreground">{t('lesankofa.keys.form.keyHint')}</p>
        </div>
      </form>
    </Modal>
  );
}
