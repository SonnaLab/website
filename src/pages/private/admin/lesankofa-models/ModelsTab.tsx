import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { apiService } from '@/services/api';
import { Modal } from '@/components/common/Modal';
import { useConfirm } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  PaginationBar, DataTable, DataTableAction, DataTableBody, DataTableEmpty, DataTableHead, DataTableRow,
  DataTableSearch, DataTableSelectionBar, DataTableSelectTd, DataTableSelectTh, DataTableTd, DataTableTh,
  DataTableToolbar, exportRowsCsv, filterRows, useRowSelection,
} from '@/components/common/DataTable';
import {
  AlertTriangleIcon, BrainIcon, CheckCircle2Icon, EyeIcon, MegaphoneIcon, MegaphoneOffIcon, PenLineIcon,
  PlusIcon, RefreshCwIcon, Trash2Icon, XCircleIcon,
} from '@icons';

import { ModelFormModal } from './ModelFormModal';
import { dateFormatter, proxyError, type AIModelRow, type ProviderInfo, type ProvidersResponse } from './types';

const PER_PAGE = 10;

type StatusKey = 'available' | 'quotaExhausted' | 'inactive';

function statusOf(m: AIModelRow): StatusKey {
  if (m.is_available) return 'available';
  return m.is_active ? 'quotaExhausted' : 'inactive';
}

const STATUS_VARIANT = { available: 'success', quotaExhausted: 'warning', inactive: 'danger' } as const;
const STATUS_ICON = { available: CheckCircle2Icon, quotaExhausted: AlertTriangleIcon, inactive: XCircleIcon } as const;

/** Lesankofa models: add, edit, (de)activate, delete — read live by the router and the capacity monitor. */
export function ModelsTab() {
  const { t, i18n } = useTranslation('admin');
  const { t: tc } = useTranslation('common');
  const confirm = useConfirm();
  const number = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);
  const fmtDate = useMemo(() => dateFormatter(i18n.language), [i18n.language]);

  const [q, setQ] = useState('');
  const [models, setModels] = useState<AIModelRow[] | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AIModelRow | null>(null);
  const [editing, setEditing] = useState<AIModelRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      apiService.adminLesankofaModels(),
      apiService.adminLesankofaModelProviders().catch(() => null),
    ])
      .then(([rows, p]: [AIModelRow[], ProvidersResponse | null]) => {
        setModels(rows);
        if (p) setProviders(p.providers);
      })
      .catch((e) => setError(proxyError(e, t('common.error'))))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const providerLabel = (id: string) => providers.find((p) => p.id === id)?.label ?? id;
  const filtered = useMemo(
    () => (models ? filterRows(models, q, (m) => [m.name, m.model_identifier, m.provider, m.tier, m.role]) : null),
    [models, q],
  );
  const paged = useMemo(() => filtered?.slice((page - 1) * PER_PAGE, page * PER_PAGE) ?? [], [filtered, page]);
  const pageCount = filtered ? Math.max(1, Math.ceil(filtered.length / PER_PAGE)) : 1;
  const selection = useRowSelection(paged, (m) => m.id);

  async function toggle(m: AIModelRow) {
    setBusyId(m.id);
    try {
      await apiService.adminLesankofaModelToggle(m.id);
      toast.success(t(m.is_active ? 'lesankofa.models.toast.deactivated' : 'lesankofa.models.toast.activated', { name: m.name }));
      load();
    } catch (e) {
      toast.error(proxyError(e, t('common.error')));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(m: AIModelRow) {
    const ok = await confirm({
      title: t('lesankofa.models.confirmDelete.title', { name: m.name }),
      message: t('lesankofa.models.confirmDelete.message'),
    });
    if (!ok) return;
    setBusyId(m.id);
    try {
      await apiService.adminLesankofaModelDelete(m.id);
      toast.success(t('lesankofa.models.toast.deleted', { name: m.name }));
      load();
    } catch (e) {
      toast.error(proxyError(e, t('common.error')));
    } finally {
      setBusyId(null);
    }
  }

  // Bulk (de)activation: the endpoint toggles, so only rows not yet in the target state are sent.
  async function bulkSetActive(active: boolean) {
    const targets = selection.selectedRows.filter((m) => m.is_active !== active);
    const results = await Promise.allSettled(targets.map((m) => apiService.adminLesankofaModelToggle(m.id)));
    if (results.some((r) => r.status === 'rejected')) toast.error(tc('table.bulkFailed'));
    else toast.success(tc('table.bulkDone', { count: selection.count }));
    selection.clear();
    load();
  }

  function exportSelection() {
    exportRowsCsv('lesankofa-models', [
      [t('lesankofa.models.columns.model'), (m) => m.name],
      [t('lesankofa.models.fields.identifier'), (m) => m.model_identifier],
      [t('lesankofa.models.columns.provider'), (m) => providerLabel(m.provider)],
      [t('lesankofa.models.columns.role'), (m) => t(`lesankofa.models.roles.${m.role}`)],
      [t('lesankofa.models.columns.priority'), (m) => m.priority],
      [t('lesankofa.models.columns.status'), (m) => t(`lesankofa.models.status.${statusOf(m)}`)],
      [t('lesankofa.models.columns.requestsToday'), (m) => m.requests_today],
      [t('lesankofa.models.columns.tokens'), (m) => m.tokens_today],
      [t('lesankofa.models.columns.quotaRemaining'), (m) => m.quota_remaining ?? ''],
    ], selection.selectedRows);
  }

  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (m: AIModelRow) => { setEditing(m); setFormOpen(true); };
  const limit = (value: number | null) => (value == null ? '∞' : number.format(value));

  return (
    <div className="space-y-4">
      <DataTableToolbar right={(
        <>
          <span className="text-xs text-muted-foreground">{models ? t('lesankofa.models.count', { count: models.length }) : ''}</span>
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={load} disabled={loading}>
            <RefreshCwIcon size={13} className={loading ? 'animate-spin' : ''} /> {t('lesankofa.models.refresh')}
          </button>
          <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" onClick={openCreate} disabled={!providers.length}>
            <PlusIcon size={13} /> {t('lesankofa.models.add')}
          </button>
        </>
      )}>
        <DataTableSearch value={q} onChange={(value) => { setQ(value); setPage(1); }} />
      </DataTableToolbar>

      {error && <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-4 py-3">{error}</p>}

      <DataTableSelectionBar count={selection.count} onClear={selection.clear} onExport={exportSelection}>
        <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={() => bulkSetActive(true)}>
          <MegaphoneIcon size={13} /> {t('lesankofa.models.bulkActivate')}
        </button>
        <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={() => bulkSetActive(false)}>
          <MegaphoneOffIcon size={13} /> {t('lesankofa.models.bulkDeactivate')}
        </button>
      </DataTableSelectionBar>

      <DataTable>
        <DataTableHead>
          <DataTableRow>
            <DataTableSelectTh checked={selection.allChecked} indeterminate={selection.someChecked} onChange={selection.toggleAll} ariaLabel={tc('table.selectAll')} />
            <DataTableTh>{t('lesankofa.models.columns.model')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.provider')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.role')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.priority')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.status')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.requestsToday')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.tokens')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.quotaRemaining')}</DataTableTh>
            <DataTableTh>{t('lesankofa.models.columns.actions')}</DataTableTh>
          </DataTableRow>
        </DataTableHead>
        <DataTableBody>
          {!models && !error && <DataTableEmpty label={t('common.loading')} />}
          {filtered && filtered.length === 0 && (
            <DataTableEmpty icon={<BrainIcon size={28} />} label={q ? tc('table.noResults', { query: q }) : t('lesankofa.models.empty')} />
          )}
          {paged.map((m) => {
            const status = statusOf(m);
            return (
              <DataTableRow key={m.id}>
                <DataTableSelectTd checked={selection.isSelected(m.id)} onChange={(checked) => selection.toggle(m.id, checked)} ariaLabel={tc('table.selectRow')} />
                <DataTableTd>
                  <div className="font-medium text-foreground">{m.name}</div>
                  <div className="text-xs text-muted-foreground font-mono">{m.model_identifier}</div>
                </DataTableTd>
                <DataTableTd>{providerLabel(m.provider)}</DataTableTd>
                <DataTableTd>
                  <StatusBadge label={t(`lesankofa.models.roles.${m.role}`)} variant={m.role === 'fallback' ? 'muted' : 'info'} />
                </DataTableTd>
                <DataTableTd>{m.priority}</DataTableTd>
                <DataTableTd>
                  <div className="flex flex-wrap items-center gap-1">
                    <StatusBadge label={t(`lesankofa.models.status.${status}`)} variant={STATUS_VARIANT[status]} />
                    {!m.has_key && <StatusBadge label={t('lesankofa.models.status.noKey')} variant="danger" />}
                  </div>
                </DataTableTd>
                <DataTableTd>{m.requests_today}</DataTableTd>
                <DataTableTd>{number.format(m.tokens_today)}</DataTableTd>
                <DataTableTd>{limit(m.quota_remaining)}</DataTableTd>
                <DataTableTd>
                  <div className="adm-table__actions">
                    <DataTableAction icon={EyeIcon} label={t('lesankofa.models.actions.details')} onClick={() => setDetail(m)} />
                    <DataTableAction icon={PenLineIcon} label={t('lesankofa.models.actions.edit')} onClick={() => openEdit(m)} />
                    {m.is_active
                      ? <DataTableAction icon={MegaphoneIcon} label={t('lesankofa.models.actions.deactivate')} disabled={busyId === m.id} onClick={() => toggle(m)} />
                      : <DataTableAction icon={MegaphoneOffIcon} label={t('lesankofa.models.actions.activate')} variant="success" disabled={busyId === m.id} onClick={() => toggle(m)} />}
                    <DataTableAction icon={Trash2Icon} variant="danger" disabled={m.is_active || busyId === m.id}
                                     label={t(m.is_active ? 'lesankofa.models.actions.deleteDisabled' : 'lesankofa.models.actions.delete')}
                                     onClick={() => remove(m)} />
                  </div>
                </DataTableTd>
              </DataTableRow>
            );
          })}
        </DataTableBody>
      </DataTable>

      <PaginationBar
        page={page}
        pageCount={pageCount}
        from={filtered?.length ? (page - 1) * PER_PAGE + 1 : undefined}
        to={filtered ? Math.min(page * PER_PAGE, filtered.length) : undefined}
        total={filtered?.length}
        onChange={setPage}
      />

      <ModelFormModal open={formOpen} model={editing} providers={providers} onClose={() => setFormOpen(false)} onSaved={load} />

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        size="sm"
        title={detail?.name ?? ''}
        subtitle={detail ? <code className="text-xs">{detail.model_identifier}</code> : undefined}
        badge={detail ? (() => {
          const status = statusOf(detail);
          const Icon = STATUS_ICON[status];
          return <span className="flex items-center gap-1"><Icon size={10} /> {t(`lesankofa.models.status.${status}`)}</span>;
        })() : undefined}
      >
        {detail && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <Field label={t('lesankofa.models.columns.provider')} value={providerLabel(detail.provider)} />
            <Field label={t('lesankofa.models.columns.role')} value={t(`lesankofa.models.roles.${detail.role}`)} />
            <Field label={t('lesankofa.models.fields.tier')} value={t(`lesankofa.models.tiers.${detail.tier}`, { defaultValue: detail.tier })} />
            <Field label={t('lesankofa.models.columns.priority')} value={String(detail.priority)} />
            <Field label={t('lesankofa.models.columns.requestsToday')} value={String(detail.requests_today)} />
            <Field label={t('lesankofa.models.columns.tokens')} value={number.format(detail.tokens_today)} />
            <Field label={t('lesankofa.models.fields.max_requests_per_minute')} value={limit(detail.max_requests_per_minute)} />
            <Field label={t('lesankofa.models.fields.max_requests_per_day')} value={limit(detail.max_requests_per_day)} />
            <Field label={t('lesankofa.models.fields.max_tokens_per_request')} value={limit(detail.max_tokens_per_request)} />
            <Field label={t('lesankofa.models.fields.tpm_limit')} value={limit(detail.tpm_limit)} />
            <Field label={t('lesankofa.models.fields.tpd_limit')} value={limit(detail.tpd_limit)} />
            <Field label={t('lesankofa.models.detail.lastRequest')} value={fmtDate(detail.last_request_at)} />
            {detail.refused_status != null && (
              <Field label={t('lesankofa.models.detail.refused')} value={`${detail.refused_status} · ${fmtDate(detail.refused_at)}`} />
            )}
            <Field label={t('lesankofa.models.detail.key')} value={t(detail.has_key ? 'lesankofa.models.detail.keyPresent' : 'lesankofa.models.status.noKey')} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value}</span>
    </div>
  );
}
