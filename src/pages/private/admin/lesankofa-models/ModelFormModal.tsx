import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { apiService } from '@/services/api';
import { Modal } from '@/components/common/Modal';
import { BrainIcon } from '@icons';

import { proxyError, type AIModelRow, type ProviderInfo } from './types';

const LIMIT_FIELDS = ['max_requests_per_minute', 'max_requests_per_day', 'max_tokens_per_request', 'tpm_limit', 'tpd_limit'] as const;
type LimitField = typeof LIMIT_FIELDS[number];

interface FormState {
  provider: string;
  model_identifier: string;
  name: string;
  role: 'primary' | 'fallback';
  priority: string;
  tier: string;
  is_active: boolean;
  limits: Record<LimitField, string>;
}

function initialState(model: AIModelRow | null, providers: ProviderInfo[]): FormState {
  const provider = model?.provider ?? providers.find((p) => p.id === 'anthropic')?.id ?? providers[0]?.id ?? '';
  const defaults = providers.find((p) => p.id === provider);
  const limits = Object.fromEntries(LIMIT_FIELDS.map((f) => {
    const value = model ? model[f] : f === 'max_tokens_per_request' ? 8192 : null;
    return [f, value == null ? '' : String(value)];
  })) as Record<LimitField, string>;
  return {
    provider,
    model_identifier: model?.model_identifier ?? defaults?.default_model ?? '',
    name: model?.name ?? '',
    role: model?.role ?? 'primary',
    priority: String(model?.priority ?? 100),
    tier: model?.tier ?? 'paid',
    is_active: model?.is_active ?? true,
    limits,
  };
}

/** Add or edit a Lesankofa model: the router uses it at the next call, no redeploy. */
export function ModelFormModal({ open, model, providers, onClose, onSaved }: {
  open: boolean;
  model: AIModelRow | null;
  providers: ProviderInfo[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation('admin');
  const routable = providers.filter((p) => p.routable);
  const [form, setForm] = useState<FormState>(() => initialState(model, routable));
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setForm(initialState(model, routable)); }, [open, model]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggestions = routable.find((p) => p.id === form.provider)?.models ?? [];
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setLimit = (key: LimitField, value: string) => setForm((f) => ({ ...f, limits: { ...f.limits, [key]: value.replace(/\D/g, '') } }));

  function changeProvider(provider: string) {
    const defaults = routable.find((p) => p.id === provider);
    setForm((f) => ({ ...f, provider, model_identifier: defaults?.default_model ?? '' }));
  }

  const valid = form.provider && form.model_identifier.trim() && form.name.trim() && form.priority !== '';

  async function submit() {
    if (!valid) return;
    setSaving(true);
    const limits = Object.fromEntries(LIMIT_FIELDS.map((f) => [f, form.limits[f] === '' ? null : Number(form.limits[f])]));
    const body: Record<string, unknown> = {
      name: form.name.trim(),
      model_identifier: form.model_identifier.trim(),
      role: form.role,
      priority: Number(form.priority),
      tier: form.tier,
      ...limits,
    };
    try {
      if (model) {
        await apiService.adminLesankofaModelUpdate(model.id, body);
        toast.success(t('lesankofa.models.form.updated'));
      } else {
        await apiService.adminLesankofaModelCreate({ ...body, provider: form.provider, is_active: form.is_active });
        toast.success(t('lesankofa.models.form.created'));
      }
      onSaved();
      onClose();
    } catch (e) {
      toast.error(proxyError(e, t('common.error')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      badge={<span className="flex items-center gap-1"><BrainIcon size={10} /> {t(model ? 'lesankofa.models.form.editEyebrow' : 'lesankofa.models.form.createEyebrow')}</span>}
      title={model ? model.name : t('lesankofa.models.form.createTitle')}
      subtitle={model ? <code className="text-xs">{model.model_identifier}</code> : t('lesankofa.models.form.createSubtitle')}
      footer={(
        <>
          <button type="button" className="adm-btn adm-btn--ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="adm-btn adm-btn--primary" onClick={submit} disabled={!valid || saving}>
            {saving ? t('common.loading') : model ? t('common.save') : t('lesankofa.models.form.submitCreate')}
          </button>
        </>
      )}
    >
      <div className="adm-form">
        <div className="adm-form__row">
          <div className="adm-form__field">
            <label className="adm-form__label" htmlFor="lsk-model-provider">{t('lesankofa.models.fields.provider')}</label>
            <select id="lsk-model-provider" className="adm-select" value={form.provider} disabled={!!model}
                    onChange={(e) => changeProvider(e.target.value)}>
              {routable.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label" htmlFor="lsk-model-identifier">{t('lesankofa.models.fields.identifier')}</label>
            <input id="lsk-model-identifier" className="adm-input font-mono" list="lsk-model-suggestions" maxLength={100}
                   value={form.model_identifier} onChange={(e) => set('model_identifier', e.target.value)} />
            <datalist id="lsk-model-suggestions">
              {suggestions.map((m) => <option key={m} value={m} />)}
            </datalist>
          </div>
        </div>
        <div className="adm-form__field">
          <label className="adm-form__label" htmlFor="lsk-model-name">{t('lesankofa.models.fields.name')}</label>
          <input id="lsk-model-name" className="adm-input" maxLength={100} value={form.name}
                 placeholder={t('lesankofa.models.form.namePlaceholder')} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="adm-form__row">
          <div className="adm-form__field">
            <label className="adm-form__label" htmlFor="lsk-model-role">{t('lesankofa.models.fields.role')}</label>
            <select id="lsk-model-role" className="adm-select" value={form.role} onChange={(e) => set('role', e.target.value as FormState['role'])}>
              <option value="primary">{t('lesankofa.models.roles.primary')}</option>
              <option value="fallback">{t('lesankofa.models.roles.fallback')}</option>
            </select>
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label" htmlFor="lsk-model-priority">{t('lesankofa.models.fields.priority')}</label>
            <input id="lsk-model-priority" className="adm-input" inputMode="numeric" value={form.priority}
                   onChange={(e) => set('priority', e.target.value.replace(/\D/g, ''))} />
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label" htmlFor="lsk-model-tier">{t('lesankofa.models.fields.tier')}</label>
            <select id="lsk-model-tier" className="adm-select" value={form.tier} onChange={(e) => set('tier', e.target.value)}>
              {['free', 'paid', 'trial'].map((tier) => <option key={tier} value={tier}>{t(`lesankofa.models.tiers.${tier}`)}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t('lesankofa.models.form.roleHint')}</p>
        <div className="adm-form__row">
          {LIMIT_FIELDS.slice(0, 3).map((f) => (
            <div key={f} className="adm-form__field">
              <label className="adm-form__label" htmlFor={`lsk-model-${f}`}>{t(`lesankofa.models.fields.${f}`)}</label>
              <input id={`lsk-model-${f}`} className="adm-input" inputMode="numeric" value={form.limits[f]}
                     placeholder={t('lesankofa.models.form.noLimit')} onChange={(e) => setLimit(f, e.target.value)} />
            </div>
          ))}
        </div>
        <div className="adm-form__row">
          {LIMIT_FIELDS.slice(3).map((f) => (
            <div key={f} className="adm-form__field">
              <label className="adm-form__label" htmlFor={`lsk-model-${f}`}>{t(`lesankofa.models.fields.${f}`)}</label>
              <input id={`lsk-model-${f}`} className="adm-input" inputMode="numeric" value={form.limits[f]}
                     placeholder={t('lesankofa.models.form.noLimit')} onChange={(e) => setLimit(f, e.target.value)} />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t('lesankofa.models.form.limitsHint')}</p>
        {!model && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} />
            <span>{t('lesankofa.models.form.activateNow')}</span>
          </label>
        )}
      </div>
    </Modal>
  );
}
