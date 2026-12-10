import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';

import { apiService } from '@/services/api';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/common/Tabs';
import { PageHeader } from '@/components/private/common/PageHeader';
import { StatCard, StatRow } from '@/components/private/common/StatRow';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

import {
  DSV_TABS, DsvClientSelect, DsvStatRow, DsvTabPanel, isDsvTab, useDsvState,
} from './lesankofa-dsv/LesankofaDsv';
import { SchemaTab } from './lesankofa-dsv/SchemaTab';
import { ModelsTab } from './lesankofa-models/ModelsTab';
import { KeysTab } from './lesankofa-models/KeysTab';

import {
  BrainIcon,
  PenLineIcon,
  RefreshCwIcon,
  ZapIcon,
  LayersIcon,
  UsersIcon,
  TrendingUpIcon,
  CheckCircle2Icon,
  AlertTriangleIcon,
  XCircleIcon,
  ChevronDownIcon,
  TargetIcon,
  ClipboardListIcon,
  SearchIcon,
  KeyIcon,
} from '@icons';

// ─────────────────────────────────────────────
// Additional types
// ─────────────────────────────────────────────

interface LesankofaEvent {
  id: string;
  event_type: string;   // 'task_run' | 'article_generated' | 'push_success' | 'push_failed'
  client_id: string | null;
  entity_type: string | null;
  entity_name: string | null;
  status: string | null;
  meta: Record<string, unknown> | null;
  created_at: string | null;
}

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

interface AIStatsRow {
  total_models: number;
  active_models: number;
  available_models: number;
  total_requests_today: number;
  total_tokens_today: number;
}

/** A row of GET /admin/lesankofa/clients (the DSV client list); only the flag is read here. */
interface AIClientRow {
  is_active: boolean;
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

function fmtDateShort(iso?: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso));
}

// ─────────────────────────────────────────────
// Overview Tab
// ─────────────────────────────────────────────

// ─────────────────────────────────────────────
// Overview Tab (KPIs only)
// ─────────────────────────────────────────────

/** The page's stat row figures (models, today's requests and tokens, active clients). */
function useLesankofaOverview() {
  const [stats,       setStats]       = useState<AIStatsRow | null>(null);
  const [clientCount, setClientCount] = useState<number | null>(null);
  const [error,       setError]       = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiService.adminLesankofaModelStats(),
      apiService.adminLesankofaClients().catch(() => null),
    ])
      .then(([s, c]) => {
        setStats(s);
        const clients: AIClientRow[] = c?.clients ?? c ?? [];
        setClientCount(clients.filter((cl: AIClientRow) => cl.is_active).length);
      })
      .catch(e => setError(e.message));
  }, []);

  return { stats, clientCount, error };
}

function OverviewTab({ error }: { error: string | null }) {
  return (
    <div className="space-y-6">
      {error && (
        <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-4 py-3">
          Erreur API AI : {error}
        </p>
      )}

      <RecentActivityCard />
    </div>
  );
}

// ─────────────────────────────────────────────
// Recent Activity Card
// ─────────────────────────────────────────────

// Humanize technical Celery task names into readable French labels.
const TASK_LABELS: Record<string, string> = {
  generate_due_articles_task: 'Génération d’articles',
  retry_failed_pushes_task:   'Relance des pushs échoués',
  refresh_search_trends_task: 'Rafraîchissement des tendances',
  cleanup_old_data_task:      'Nettoyage des données',
};

function humanizeTask(name?: string | null): string {
  if (!name) return 'Tâche';
  if (TASK_LABELS[name]) return TASK_LABELS[name];
  // Fallback: strip _task suffix, replace underscores, capitalize.
  const cleaned = name.replace(/_task$/, '').replace(/_/g, ' ').trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

// Primary label for an event (no client — that's shown as a separate pill).
function eventLabel(e: LesankofaEvent): string {
  switch (e.event_type) {
    case 'task_run':          return humanizeTask(e.entity_name);
    case 'article_generated': return e.entity_name ? `Article — ${e.entity_name}` : 'Article généré';
    case 'push_success':      return e.entity_name ? `Push — ${e.entity_name}`    : 'Push réussi';
    case 'push_failed':       return e.entity_name ? `Push — ${e.entity_name}`    : 'Push échoué';
    default:                  return e.entity_name ?? e.event_type;
  }
}

// Short status verb shown as the row subtitle.
function eventKind(e: LesankofaEvent): string {
  switch (e.event_type) {
    case 'task_run':          return 'Tâche planifiée';
    case 'article_generated': return 'Génération';
    case 'push_success':      return 'Publication réussie';
    case 'push_failed':       return 'Publication échouée';
    default:                  return e.event_type;
  }
}

// Relative time ("il y a 5 min", "il y a 2 h", "hier"…) for compact display.
function fmtRelative(iso?: string | null): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const min  = Math.round(diff / 60000);
  if (min < 1)   return 'à l’instant';
  if (min < 60)  return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24)    return `il y a ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1)   return 'hier';
  if (d < 7)     return `il y a ${d} j`;
  return fmtDateShort(iso);
}

// Status tone → tinted icon badge (no left bars / shadows, brand-color variants only).
function eventTone(e: LesankofaEvent) {
  if (e.status === 'error' || e.event_type === 'push_failed')
    return { icon: <XCircleIcon size={14} />,      ring: 'text-destructive bg-destructive/10 ring-destructive/20' };
  if (e.status === 'success' || e.event_type === 'push_success')
    return { icon: <CheckCircle2Icon size={14} />, ring: 'text-green-600 bg-green-500/10 ring-green-500/20' };
  if (e.event_type === 'article_generated')
    return { icon: <PenLineIcon size={14} />,      ring: 'text-primary bg-primary/10 ring-primary/20' };
  return { icon: <ZapIcon size={14} />,            ring: 'text-muted-foreground bg-muted ring-border' };
}

function ActivityRow({ e, last }: { e: LesankofaEvent; last?: boolean }) {
  const tone = eventTone(e);
  return (
    <div className="group relative flex gap-3 px-4">
      {/* Timeline rail */}
      <div className="relative flex flex-col items-center">
        <span className={`relative z-10 mt-2.5 flex items-center justify-center size-7 rounded-full ring-1 ${tone.ring} flex-shrink-0 transition-transform group-hover:scale-110`}>
          {tone.icon}
        </span>
        {!last && <span className="w-px flex-1 bg-border" />}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 flex items-start justify-between gap-3 py-2.5 group-hover:bg-muted/30 -mx-1 px-1 rounded-md transition-colors">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-foreground truncate">{eventLabel(e)}</p>
            {e.client_id && (
              <span className="text-[11px] font-semibold uppercase tracking-wide text-white bg-black rounded px-1.5 py-0.5 flex-shrink-0">
                {e.client_id}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">{eventKind(e)}</p>
        </div>
        <span
          className="text-xs text-muted-foreground flex-shrink-0 tabular-nums whitespace-nowrap pt-0.5"
          title={fmtDate(e.created_at)}
        >
          {fmtRelative(e.created_at)}
        </span>
      </div>
    </div>
  );
}

function RecentActivityCard() {
  const [events,  setEvents]  = useState<LesankofaEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    apiService.adminLesankofaHistory(15)
      .then((d: { events: LesankofaEvent[] }) => setEvents(d.events ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  // Ensure newest → oldest, then split into the 10 visible + the older collapsed rest.
  const sorted  = [...events].sort(
    (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
  );
  const visible = sorted.slice(0, 10);
  const older   = sorted.slice(10);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <ZapIcon size={15} className="text-primary" />
          <h3 className="text-sm font-semibold text-foreground">Activité récente</h3>
          {events.length > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground bg-muted rounded-full px-2 py-0.5">
              {events.length}
            </span>
          )}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
        >
          <RefreshCwIcon size={12} className={loading ? 'animate-spin' : ''} /> Actualiser
        </button>
      </div>

      {error && (
        <p className="text-xs text-destructive px-4 py-3">{error}</p>
      )}

      {!error && events.length === 0 && loading && (
        <div className="px-4 py-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 py-2.5">
              <div className="size-7 rounded-full bg-muted animate-pulse flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-1/3 rounded bg-muted animate-pulse" />
                <div className="h-2.5 w-1/4 rounded bg-muted/60 animate-pulse" />
              </div>
              <div className="h-2.5 w-16 rounded bg-muted animate-pulse" />
            </div>
          ))}
        </div>
      )}

      {!error && events.length === 0 && !loading && (
        <p className="text-xs text-muted-foreground px-4 py-6 text-center">Aucune activité enregistrée.</p>
      )}

      {events.length > 0 && (
        <>
          <div className="py-1">
            {visible.map((e, i) => (
              <ActivityRow key={e.id} e={e} last={i === visible.length - 1 && older.length === 0} />
            ))}
          </div>

          {older.length > 0 && (
            <>
              <motion.div
                initial={false}
                animate={{ height: showAll ? 'auto' : 0, opacity: showAll ? 1 : 0 }}
                transition={{ duration: 0.3, ease: 'easeInOut' }}
                className="overflow-hidden"
              >
                <div className="py-1 bg-muted/20">
                  {older.map((e, i) => (
                    <ActivityRow key={e.id} e={e} last={i === older.length - 1} />
                  ))}
                </div>
              </motion.div>

              <button
                onClick={() => setShowAll(v => !v)}
                className="flex items-center justify-center gap-1.5 w-full px-4 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 border-t border-border transition-colors"
              >
                <ChevronDownIcon
                  size={14}
                  className={`transition-transform duration-300 ${showAll ? 'rotate-180' : ''}`}
                />
                {showAll ? 'Réduire' : `Voir ${older.length} plus anciennes`}
              </button>
            </>
          )}
        </>
      )}
    </Card>
  );
}

// ─────────────────────────────────────────────
// KPI card helper
// ─────────────────────────────────────────────

function fmtNum(n: number) {
  return new Intl.NumberFormat('fr').format(n);
}

// ─────────────────────────────────────────────
// Generation control (kill switch — incident 2026-07-29, 1000+ emails NoCapacity)
// ─────────────────────────────────────────────

interface GenerationControlState {
  is_paused: boolean;
  paused_at: string | null;
  paused_reason: string | null;
  resumed_at: string | null;
  updated_by: string | null;
  updated_at: string | null;
}

function GenerationControlToggle() {
  const [state,   setState]   = useState<GenerationControlState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiService.adminLesankofaGenerationControl()
      .then(setState)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const toggle = async () => {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      if (state.is_paused) {
        await apiService.adminLesankofaGenerationResume();
      } else {
        const reason = window.prompt('Raison de la pause manuelle (optionnel) :', 'Pause manuelle (admin)') ?? undefined;
        await apiService.adminLesankofaGenerationPause(reason);
      }
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const isPaused = state?.is_paused ?? false;

  return (
    <div className="admin-news__header-toggle">
      <Button
        variant={isPaused ? 'default' : 'outline'}
        size="sm"
        onClick={toggle}
        disabled={loading || busy || !state}
        title={isPaused ? (state?.paused_reason ?? 'Génération en pause') : 'Génération active'}
      >
        {isPaused
          ? <AlertTriangleIcon size={14} />
          : <ZapIcon size={14} />}
        {busy ? 'Mise à jour…' : isPaused ? 'Génération en pause — reprendre' : 'Génération active — mettre en pause'}
      </Button>
      {error && <p className="admin-news__header-toggle-error">Erreur : {error}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────
// Page root
// ─────────────────────────────────────────────

const VALID_TABS = ['overview', 'models', 'keys', 'model', ...DSV_TABS] as const;
type TabValue = typeof VALID_TABS[number];

function readHashTab(): TabValue {
  const hash = window.location.hash.replace('#tab-', '');
  return (VALID_TABS as readonly string[]).includes(hash) ? (hash as TabValue) : 'overview';
}

export default function AdminLesankofa() {
  const { t } = useTranslation('admin');
  const [tab, setTab] = useState<TabValue>(readHashTab);
  const { stats, clientCount, error } = useLesankofaOverview();
  const dsvState = useDsvState();
  const onDsvTab = isDsvTab(tab);

  useEffect(() => {
    const onPop = () => setTab(readHashTab());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleTabChange = (v: string) => {
    setTab(v as TabValue);
    history.replaceState(null, '', `#tab-${v}`);
  };

  return (
    <div className="dash-page">
      <PageHeader
        title={t('lesankofa.heading')}
        description={t('lesankofa.subtitle')}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {onDsvTab && <DsvClientSelect state={dsvState} />}
            <GenerationControlToggle />
          </div>
        )}
      />

      {onDsvTab ? <DsvStatRow state={dsvState} /> : (
      <StatRow>
        <StatCard icon={<BrainIcon size={18} />} label={t('lesankofa.stats.models')} value={stats ? stats.active_models : '—'} />
        <StatCard icon={<ZapIcon size={18} />} label={t('lesankofa.stats.requests')} value={stats ? stats.total_requests_today : '—'} />
        <StatCard icon={<LayersIcon size={18} />} label={t('lesankofa.stats.tokens')} value={stats ? fmtNum(stats.total_tokens_today) : '—'} />
        <StatCard icon={<UsersIcon size={18} />} label={t('lesankofa.stats.clients')} value={clientCount ?? '—'} />
      </StatRow>
      )}

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList className="lsk-tabs">
          <TabsTrigger value="overview"       icon={<TrendingUpIcon   size={14} />}>Overview</TabsTrigger>
          <TabsTrigger value="models"         icon={<BrainIcon        size={14} />}>{t('lesankofa.tabs.models')}</TabsTrigger>
          <TabsTrigger value="keys"           icon={<KeyIcon          size={14} />}>{t('lesankofa.tabs.keys')}</TabsTrigger>
          <TabsTrigger value="model"          icon={<LayersIcon       size={14} />}>Schéma</TabsTrigger>
          <TabsTrigger value="validation"     icon={<ClipboardListIcon size={14} />} count={dsvState.figures.inReview ?? undefined}>Validation</TabsTrigger>
          <TabsTrigger value="decisions"      icon={<TargetIcon       size={14} />}>Décisions</TabsTrigger>
          <TabsTrigger value="questions"      icon={<SearchIcon       size={14} />}>Questions</TabsTrigger>
          <TabsTrigger value="configuration"  icon={<LayersIcon       size={14} />}>Configuration</TabsTrigger>
          <TabsTrigger value="resultats"      icon={<TrendingUpIcon   size={14} />}>Résultats et liens</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <OverviewTab error={error} />
        </TabsContent>
        <TabsContent value="models">
          <ModelsTab />
        </TabsContent>
        <TabsContent value="keys">
          <KeysTab />
        </TabsContent>
        <TabsContent value="model">
          <SchemaTab />
        </TabsContent>
        {DSV_TABS.map((v) => (
          <TabsContent key={v} value={v}>
            <DsvTabPanel tab={v} state={dsvState} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
