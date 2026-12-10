/** Rows of the Lesankofa model and provider-key admin (LesankofaModelsController). */

export type ModelRole = 'primary' | 'fallback';

export interface AIModelRow {
  id: string;
  name: string;
  provider: string;
  model_identifier: string;
  tier: string;
  priority: number;
  role: ModelRole;
  is_active: boolean;
  is_available: boolean;
  requests_today: number;
  tokens_today: number;
  quota_remaining: number | null;
  max_tokens_per_request: number | null;
  max_requests_per_minute: number | null;
  max_requests_per_day: number | null;
  tpm_limit: number | null;
  tpd_limit: number | null;
  has_key: boolean;
  refused_status: number | null;
  refused_at: string | null;
  last_error_at: string | null;
  last_request_at: string | null;
}

export interface ProviderInfo {
  id: string;
  label: string;
  models: string[];
  default_model: string | null;
  routable: boolean;
}

export interface ProvidersResponse {
  vault_ready: boolean;
  providers: ProviderInfo[];
}

export interface ProviderKeyRow {
  id: string;
  provider: string;
  label: string | null;
  source: 'database' | 'env';
  env_var?: string;
  read_only: boolean;
  masked: string;
  status: 'active' | 'revoked';
  /** Refused for good by the provider (402, 401): skipped until a successful test. */
  retired?: boolean;
  created_by?: string | null;
  created_at?: string | null;
  revoked_at?: string | null;
  last_used_at?: string | null;
  last_error?: string | null;
  last_error_at?: string | null;
  last_tested_at?: string | null;
  last_test_ok?: boolean | null;
}

export interface KeysResponse {
  vault_ready: boolean;
  keys: ProviderKeyRow[];
}

export interface KeyTestResult {
  id: string;
  provider: string;
  ok: boolean;
  status: number | null;
  error: string | null;
  checked_with: string;
  reinstated?: boolean;
}

/** API error text (`{ error }` from the Rails proxy), else the fallback label. */
export function proxyError(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { error?: string } } })?.response?.data;
  return data?.error || fallback;
}

export function dateFormatter(language: string) {
  const dateTime = new Intl.DateTimeFormat(language, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (iso?: string | null) => (iso ? dateTime.format(new Date(iso)) : '—');
}
