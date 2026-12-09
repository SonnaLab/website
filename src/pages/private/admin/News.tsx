import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { apiService } from '@/services/api';
import type { Article, ArticleStatus, CalendarEntry } from '@/services/api';

// Fire-and-forget: régénère sitemap.xml sur le serveur après publication/dépublication
async function triggerSitemapRefresh(): Promise<void> {
  const token = import.meta.env.VITE_SITEMAP_REFRESH_TOKEN;
  if (!token) return;
  try {
    await fetch('/sitemap/refresh', {
      method: 'POST',
      headers: { 'X-Sitemap-Token': token },
    });
  } catch {
    // silencieux — le cron horaire prend le relai
  }
}

import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/common/Tabs';
import { PageHeader } from '@/components/private/common/PageHeader';
import { StatCard, StatRow } from '@/components/private/common/StatRow';
import { PaginationBar,
  DataTable, DataTableAction, DataTableBody, DataTableEmpty, DataTableHead, DataTableRow, DataTableSearch, DataTableSelectionBar,
  DataTableSelectTd, DataTableSelectTh, DataTableTd, DataTableTh, DataTableToolbar, exportRowsCsv,
} from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MarkdownRenderer } from '@/components/public/blog/MarkdownRenderer';

import { NewsIcon, EyeIcon, PenLineIcon, CalendarDaysIcon, Trash2Icon, CheckCircle2Icon, RefreshCwIcon, GlobeIcon, ArrowUpRightIcon, CameraIcon, MegaphoneIcon, MegaphoneOffIcon, LinkedinIcon } from '@icons';

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function articleStatusVariant(status: ArticleStatus) {
  switch (status) {
    case 'published': return 'success' as const;
    case 'draft':     return 'warning' as const;
    case 'scheduled': return 'info' as const;
    default:          return 'default' as const;
  }
}

function formatOptional(value?: string | number | null) {
  return value === undefined || value === null || value === '' ? '—' : String(value);
}

// Articles' dates read dd/mm/yyyy (« 29/10/2026 »), whatever the interface language.
function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
}

interface NewsStatsSummary {
  published?: number;
  drafts?: number;
  this_week?: number;
  total?: number;
}

function normalizeNewsStats(payload: any): NewsStatsSummary {
  const stats = payload?.stats ?? payload ?? {};

  return {
    published: stats.published ?? stats.published_articles,
    drafts: stats.drafts ?? stats.draft_articles,
    this_week: stats.this_week,
    total: stats.total ?? stats.total_articles,
  };
}

// ─────────────────────────────────────────────
// Page root
// ─────────────────────────────────────────────

const NEWS_VALID_TABS = ['overview', 'articles', 'calendar'] as const;
type NewsTabValue = typeof NEWS_VALID_TABS[number];

function readNewsHashTab(): NewsTabValue {
  const hash = window.location.hash.replace('#tab-', '');
  return (NEWS_VALID_TABS as readonly string[]).includes(hash) ? (hash as NewsTabValue) : 'overview';
}

export default function AdminNews() {
  const { t } = useTranslation('admin');
  const [tab, setTab] = useState<NewsTabValue>(readNewsHashTab);
  const [kpiKey, setKpiKey] = useState(0);
  const refreshKpis = () => setKpiKey(k => k + 1);

  useEffect(() => {
    const onPop = () => setTab(readNewsHashTab());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleTabChange = (v: string) => {
    setTab(v as NewsTabValue);
    history.replaceState(null, '', `#tab-${v}`);
  };

  return (
    <div className="dash-page">
      <PageHeader title={t('news.heading')} description={t('news.subtitle')} />

      <AdminNewsKpis refreshKey={kpiKey} />

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="overview" icon={<EyeIcon size={14} />}>{t('news.tabs.overview')}</TabsTrigger>
          <TabsTrigger value="articles" icon={<PenLineIcon size={14} />}>{t('news.tabs.articles')}</TabsTrigger>
          <TabsTrigger value="calendar" icon={<CalendarDaysIcon size={14} />}>{t('news.tabs.calendar')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview"><OverviewTab /></TabsContent>
        <TabsContent value="articles"><ArticlesTab onStatsChange={refreshKpis} /></TabsContent>
        <TabsContent value="calendar"><CalendarTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function AdminNewsKpis({ refreshKey }: { refreshKey: number }) {
  const { t } = useTranslation('admin');
  const [stats, setStats] = useState<NewsStatsSummary | null>(null);

  useEffect(() => {
    let mounted = true;

    apiService.adminNewsStats()
      .then(response => {
        if (mounted) setStats(normalizeNewsStats(response));
      })
      .catch(() => {
        if (mounted) setStats(null);
      });

    return () => { mounted = false; };
  }, [refreshKey]);

  return (
    <StatRow>
      <StatCard icon={<CheckCircle2Icon size={18} />} label={t('news.overview.stats.published')} value={stats?.published ?? '—'} />
      <StatCard icon={<PenLineIcon size={18} />} label={t('news.overview.stats.drafts')} value={stats?.drafts ?? '—'} />
      <StatCard icon={<CalendarDaysIcon size={18} />} label={t('news.overview.stats.thisWeek')} value={stats?.this_week ?? '—'} />
      <StatCard icon={<NewsIcon size={18} />} label={t('news.overview.stats.total')} value={stats?.total ?? '—'} />
    </StatRow>
  );
}

// ─────────────────────────────────────────────
// Tab: Overview
// ─────────────────────────────────────────────

function OverviewTab() {
  const { t } = useTranslation('admin');
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    apiService.adminNewsArticles({ per_page: 5 })
      .then(d => setArticles(d.articles ?? []))
      .catch(() => setArticles([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="adm-loading">{t('common.loading')}</p>;

  return (
    <div className="admin-news-overview">
      <div className="admin-news-overview__block">
        <div className="admin-news-overview__block-head">
          <h3>{t('news.overview.recentArticles')}</h3>
        </div>

        {articles.length === 0 ? (
          <p className="admin-news-overview__objectives-empty">{t('news.overview.noRecent')}</p>
        ) : (
          <ul className="admin-news-overview__recent">
            {articles.map(a => (
              <li key={a.id} className="admin-news-overview__recent-item">
                <span className="admin-news-overview__recent-title">{a.title}</span>
                <StatusBadge
                  label={t(`news.articles.statuses.${a.status}`)}
                  variant={articleStatusVariant(a.status)}
                />
                <span className="admin-news-overview__recent-date">{fmtDate(a.published_at ?? a.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Tab: Articles
// ─────────────────────────────────────────────

const ARTICLE_FORM_DEFAULTS: Partial<Article> = {
  title: '', excerpt: '', locale: 'fr', status: 'draft', category: '', tags: [],
};

const ARTICLE_LOCALES = ['fr', 'en', 'es', 'de', 'it'];

type ArticleModalMode = 'preview' | 'edit';

function articleMetadataValue(article: Partial<Article>, key: string) {
  const metadata = article.lesankofa_metadata ?? {};
  const nested = metadata.metadata && typeof metadata.metadata === 'object' ? metadata.metadata as Record<string, unknown> : {};
  const value = metadata[key] ?? nested[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
}

function articlePublicUrl(article: Partial<Article>) {
  return article.published_url || (article.slug ? `/blog/${article.slug}` : '');
}

function ArticlesTab({ onStatsChange }: { onStatsChange?: () => void }) {
  const { t } = useTranslation('admin');
  const { t: tc } = useTranslation('common');
  const [articles, setArticles]   = useState<Article[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ArticleModalMode>('preview');
  const [editing, setEditing]     = useState<Partial<Article>>(ARTICLE_FORM_DEFAULTS);
  const [saving, setSaving]       = useState(false);
  const [actionId, setActionId]   = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage]           = useState(1);
  const [total, setTotal]         = useState(0);
  const PER_PAGE = 10;
  const [previewTab, setPreviewTab] = useState<'web' | 'linkedin' | 'facebook'>('web');
  const [fbConnecting, setFbConnecting] = useState(false);
  const [fbConnected, setFbConnected] = useState(false);
  const [expandedPosts, setExpandedPosts] = useState<{ linkedin: boolean; facebook: boolean }>({ linkedin: false, facebook: false });
  const [editSocialPlatform, setEditSocialPlatform] = useState<'linkedin' | 'facebook' | null>(null);
  const [cameFromPreview, setCameFromPreview] = useState(false);
  const [socialStatus, setSocialStatus] = useState<{
    linkedin: { status: string; posted_at?: string; platform_post_id?: string; error?: string } | null;
    facebook: { status: string; posted_at?: string; platform_post_id?: string; error?: string } | null;
  } | null>(null);
  const [socialPublishing, setSocialPublishing] = useState(false);
  // 2026-08-13 : selection multiple + actions groupees, meme pattern que
  // BaseTable.vue sur lecolt.com. La selection ne survit pas a un
  // changement de page/recherche/filtre -- eviter d'agir "a l'aveugle" sur
  // des lignes qu'on ne voit plus a l'ecran (voir les 4 endroits qui vident
  // selectedIds ci-dessous : recherche, filtre statut, page precedente/suivante).
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkActionRunning, setBulkActionRunning] = useState(false);
  const [bulkConfirmAction, setBulkConfirmAction] = useState<'publish' | 'delete' | null>(null);

  const reload = (q = search, status = statusFilter, pg = page) => {
    setLoading(true);
    return apiService.adminNewsArticles({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: pg, per_page: PER_PAGE })
      .then(d => { setArticles(d.articles ?? []); setTotal(d.total ?? 0); })
      .catch(() => toast.error(t('common.error')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { reload(); }, []);

  useEffect(() => {
    apiService.adminFacebookStatus()
      .then(s => setFbConnected(!!s.connected && !s.expired))
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    if (params.has('facebook')) {
      toast.success('Facebook connecté avec succès');
      setFbConnected(true);
      params.delete('facebook');
      window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
    } else if (params.has('facebook_error')) {
      toast.error(`Connexion Facebook échouée : ${params.get('facebook_error')}`);
      params.delete('facebook_error');
      window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
    }
  }, []);

  const openArticle = async (article: Article, mode: ArticleModalMode) => {
    setModalMode(mode);
    setEditing(article);
    setModalOpen(true);
    setSocialStatus(null);
    setExpandedPosts({ linkedin: false, facebook: false });
    setEditSocialPlatform(null);
    setCameFromPreview(false);
    apiService.adminSocialArticleStatus(article.id).then(setSocialStatus).catch(() => {});
    try {
      const data = await apiService.adminNewsArticle(article.id);
      setEditing(data.article ?? article);
    } catch {
      toast.error(t('common.error'));
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(ARTICLE_FORM_DEFAULTS);
  };

  const save = async () => {
    if (!editing.id || !editing.title?.trim()) return;
    setSaving(true);
    try {
      await apiService.adminNewsUpdateArticle(editing.id, editing);
      toast.success(t('common.save'));
      closeModal();
      reload();
    } catch { toast.error(t('common.error')); }
    finally { setSaving(false); }
  };

  const togglePublish = async (article: Article | Partial<Article>) => {
    if (!article.id) return;
    setActionId(`publish-${article.id}`);
    try {
      const data = article.status === 'published'
        ? await apiService.adminNewsUnpublishArticle(article.id)
        : await apiService.adminNewsPublishArticle(article.id);
      if (editing.id === article.id) setEditing(current => ({ ...current, ...(data.article ?? {}) }));
      await reload();
      onStatsChange?.();
      triggerSitemapRefresh();
    } catch { toast.error(t('common.error')); }
    finally { setActionId(null); }
  };

  const gotoArticle = (article: Article | Partial<Article>) => {
    if (article.status !== 'published') return;
    const url = articlePublicUrl(article);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  const deleteArticle = async (article: Article) => {
    if (!confirm(t('news.articles.confirmDelete'))) return;
    try {
      await apiService.adminNewsDeleteArticle(article.id);
      toast.success(t('news.articles.deleted'));
      reload(search, statusFilter, page);
    } catch {
      toast.error(t('common.error'));
    }
  };

  async function confirmBulkAction() {
    const action = bulkConfirmAction;
    if (!action || !selectedIds.size || bulkActionRunning) return;
    setBulkConfirmAction(null);
    if (action === 'publish') await bulkPublishSelected();
    else await bulkDeleteSelected();
  }

  async function bulkPublishSelected() {
    if (!selectedIds.size || bulkActionRunning) return;
    setBulkActionRunning(true);
    const ids = Array.from(selectedIds);
    let succeeded = 0;
    for (const id of ids) {
      const article = articles.find(a => a.id === id);
      if (!article || article.status === 'published') continue;
      try {
        await apiService.adminNewsPublishArticle(id);
        succeeded++;
      } catch { /* on continue le lot */ }
    }
    setBulkActionRunning(false);
    setSelectedIds(new Set());
    if (succeeded > 0) { onStatsChange?.(); triggerSitemapRefresh(); }
    reload(search, statusFilter, page);
    if (succeeded > 0) toast.success(`${succeeded} article(s) publié(s) ✓`);
    else toast.error("Aucun article n'a pu être publié");
  }

  async function bulkDeleteSelected() {
    if (!selectedIds.size || bulkActionRunning) return;
    setBulkActionRunning(true);
    const ids = Array.from(selectedIds);
    let succeeded = 0;
    for (const id of ids) {
      const article = articles.find(a => a.id === id);
      if (!article) continue;
      try {
        await apiService.adminNewsDeleteArticle(id);
        succeeded++;
      } catch { /* on continue le lot */ }
    }
    setBulkActionRunning(false);
    setSelectedIds(new Set());
    reload(search, statusFilter, page);
    if (succeeded > 0) toast.success(`${succeeded} article(s) supprimé(s)`);
    else toast.error("Aucun article n'a pu être supprimé");
  }

  // Le publish social est asynchrone cote Rails (ActiveJob via Sidekiq) --
  // la reponse HTTP initiale ne dit que "queued", pas le resultat reel. On
  // poll le statut toutes les 2s (jusqu'a 30s) pour refleter dynamiquement
  // "posted"/"failed" des que le job termine, au lieu de figer l'UI sur un
  // etat "pending" perime.
  const pollSocialStatus = async (platform: 'linkedin' | 'facebook'): Promise<string | undefined> => {
    if (!editing.id) return undefined;
    const articleId = editing.id;
    const maxAttempts = 15;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      let data;
      try {
        data = await apiService.adminSocialArticleStatus(articleId);
      } catch {
        continue;
      }
      setSocialStatus(data);
      const status = data?.[platform]?.status;
      if (status === 'posted' || status === 'failed') return status;
    }
    return undefined;
  };

  const publishToLinkedin = async () => {
    if (!editing.id) return;
    setSocialPublishing(true);
    try {
      await apiService.adminSocialPublishLinkedin(editing.id);
      const data = await apiService.adminSocialArticleStatus(editing.id);
      setSocialStatus(data);
      const finalStatus = await pollSocialStatus('linkedin');
      if (finalStatus === 'posted') toast.success('Post LinkedIn publié');
      else if (finalStatus === 'failed') toast.error('Échec de la publication LinkedIn');
      else toast.info('Publication LinkedIn toujours en cours, ça peut prendre un moment');
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Erreur publication LinkedIn');
    } finally {
      setSocialPublishing(false);
    }
  };

  const publishToFacebook = async () => {
    if (!editing.id) return;
    setSocialPublishing(true);
    try {
      await apiService.adminSocialPublishFacebook(editing.id);
      const data = await apiService.adminSocialArticleStatus(editing.id);
      setSocialStatus(data);
      const finalStatus = await pollSocialStatus('facebook');
      if (finalStatus === 'posted') toast.success('Post Facebook publié');
      else if (finalStatus === 'failed') toast.error('Échec de la publication Facebook');
      else toast.info('Publication Facebook toujours en cours, ça peut prendre un moment');
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Erreur publication Facebook');
    } finally {
      setSocialPublishing(false);
    }
  };

  const socialPostUrl = (platform: 'linkedin' | 'facebook', postId?: string | null) => {
    if (!postId) return '#';
    return platform === 'facebook'
      ? `https://www.facebook.com/${postId}`
      : `https://www.linkedin.com/feed/update/${postId}/`;
  };

  const unpublishFromSocial = async (platform: 'linkedin' | 'facebook') => {
    if (!editing.id) return;
    setSocialPublishing(true);
    try {
      await (platform === 'linkedin' ? apiService.adminSocialUnpublishLinkedin(editing.id) : apiService.adminSocialUnpublishFacebook(editing.id));
      toast.success(platform === 'linkedin' ? 'Post LinkedIn supprimé' : 'Post Facebook supprimé');
      const data = await apiService.adminSocialArticleStatus(editing.id);
      setSocialStatus(data);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Erreur lors de la dépublication');
    } finally {
      setSocialPublishing(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const paginated = articles;
  const localeOptions = Array.from(new Set([...ARTICLE_LOCALES, editing.locale].filter(Boolean) as string[]));

  function exportSelectedArticles() {
    exportRowsCsv('articles', [
      ['N°', (a) => a.lesankofa_transaction_id ?? ''],
      [t('news.articles.title'), (a) => a.title],
      [t('news.articles.status'), (a) => t(`news.articles.statuses.${a.status}`)],
      [t('news.articles.locale'), (a) => a.locale?.toUpperCase() ?? ''],
      [t('news.articles.format'), (a) => articleMetadataValue(a, 'article_format') || ''],
      [t('news.articles.date'), (a) => a.published_at ?? a.created_at ?? ''],
      ['URL', (a) => (a.status === 'published' ? articlePublicUrl(a) ?? '' : '')],
    ], articles.filter(a => selectedIds.has(a.id)));
  }

  return (
    <div className="admin-news-articles">
      <DataTableToolbar right={
        <>
          <select
            className="adm-select adm-select--sm"
            value={statusFilter}
            onChange={e => { const v = e.target.value; setStatusFilter(v); setPage(1); setSelectedIds(new Set()); reload(search, v, 1); }}
            aria-label={t('news.articles.allStatuses')}
          >
            <option value="">{t('news.articles.allStatuses')}</option>
            <option value="draft">{t('news.articles.statuses.draft')}</option>
            <option value="scheduled">{t('news.articles.statuses.scheduled')}</option>
            <option value="published">{t('news.articles.statuses.published')}</option>
          </select>
        </>
      }>
        {/* Server-side search, the selection is dropped on each change. */}
        <DataTableSearch
          value={search}
          placeholder={t('news.articles.searchPlaceholder')}
          onChange={value => { setSearch(value); setPage(1); setSelectedIds(new Set()); reload(value, statusFilter, 1); }}
        />
      </DataTableToolbar>

      <DataTableSelectionBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())} onExport={exportSelectedArticles}>
          <button
            type="button"
            className="adm-btn adm-btn--primary adm-btn--sm"
            disabled={bulkActionRunning}
            onClick={() => setBulkConfirmAction('publish')}
          >
            {bulkActionRunning ? <RefreshCwIcon size={13} className="adm-spin" /> : <MegaphoneIcon size={13} />}
            {t('news.articles.publish')}
          </button>
          <button
            type="button"
            className="adm-btn adm-btn--danger adm-btn--sm"
            disabled={bulkActionRunning}
            onClick={() => setBulkConfirmAction('delete')}
          >
            {bulkActionRunning ? <RefreshCwIcon size={13} className="adm-spin" /> : <Trash2Icon size={13} />}
            {t('news.articles.delete')}
          </button>
      </DataTableSelectionBar>

      <DataTable>
        <DataTableHead>
          <DataTableRow>
            <DataTableSelectTh
              checked={paginated.length > 0 && paginated.every(a => selectedIds.has(a.id))}
              indeterminate={selectedIds.size > 0 && !paginated.every(a => selectedIds.has(a.id))}
              ariaLabel={t('news.articles.selectAll')}
              onChange={(checked) => {
                setSelectedIds(checked ? new Set(paginated.map(a => a.id)) : new Set());
              }}
            />
            <DataTableTh>N°</DataTableTh>
            <DataTableTh>{t('news.articles.cover')}</DataTableTh>
            <DataTableTh>{t('news.articles.title')}</DataTableTh>
            <DataTableTh>{t('news.articles.status')}</DataTableTh>
            <DataTableTh>{t('news.articles.locale')}</DataTableTh>
            <DataTableTh>{t('news.articles.format')}</DataTableTh>
            <DataTableTh>{t('news.articles.date')}</DataTableTh>
            <DataTableTh>{t('news.articles.actions')}</DataTableTh>
          </DataTableRow>
        </DataTableHead>
        <DataTableBody>
          {loading ? (
            <DataTableRow>
              <DataTableTd className="adm-table__loading">{t('common.loading')}</DataTableTd>
            </DataTableRow>
          ) : articles.length === 0 ? (
            <DataTableEmpty icon={<NewsIcon size={28} />} label={search ? tc('table.noResults', { query: search }) : t('news.articles.empty')} />
          ) : paginated.map(a => (
            <DataTableRow key={a.id}>
              <DataTableSelectTd
                checked={selectedIds.has(a.id)}
                ariaLabel={tc('table.selectRow')}
                onChange={(checked) => {
                  setSelectedIds(prev => {
                    const next = new Set(prev);
                    if (checked) next.add(a.id); else next.delete(a.id);
                    return next;
                  });
                }}
              />
              <DataTableTd>
                <span className="adm-table__id-cell">{a.lesankofa_transaction_id ? `#${a.lesankofa_transaction_id}` : '—'}</span>
              </DataTableTd>
              <DataTableTd>
                {a.feature_image ? (
                  <img
                    src={a.feature_image}
                    alt={a.feature_image_alt || a.title || ''}
                    className="adm-table__cover-thumb"
                    loading="lazy"
                  />
                ) : (
                  <span className="adm-table__cover-missing" title={t('news.articles.noContent')}>—</span>
                )}
              </DataTableTd>
              <DataTableTd>
                <div className="admin-news-articles__title-cell">
                  <button type="button" className="adm-table__title-btn" onClick={() => { setPreviewTab('web'); openArticle(a, 'preview'); }}>
                    {a.title.length > 60 ? `${a.title.slice(0, 60)}…` : a.title}
                  </button>
                </div>
              </DataTableTd>
              <DataTableTd>
                <StatusBadge label={t(`news.articles.statuses.${a.status}`)} variant={articleStatusVariant(a.status)} />
              </DataTableTd>
              <DataTableTd>{a.locale?.toUpperCase()}</DataTableTd>
              <DataTableTd>{articleMetadataValue(a, 'article_format') || '—'}</DataTableTd>
              <DataTableTd>{fmtDate(a.published_at ?? a.created_at)}</DataTableTd>
              <DataTableTd>
                <div className="adm-table__actions">
                  <DataTableAction icon={EyeIcon} label={t('news.articles.preview')} onClick={() => openArticle(a, 'preview')} />
                  {a.status === 'published' && (
                    <DataTableAction icon={ArrowUpRightIcon} label={t('news.articles.goto')} onClick={() => gotoArticle(a)} />
                  )}
                  <DataTableAction icon={Trash2Icon} label={t('common.delete')} variant="danger" onClick={() => deleteArticle(a)} />
                </div>
              </DataTableTd>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>

      <PaginationBar
        page={page}
        pageCount={totalPages}
        from={total ? (page - 1) * PER_PAGE + 1 : undefined}
        to={Math.min(page * PER_PAGE, total)}
        total={total}
        onChange={(p) => { setPage(p); setSelectedIds(new Set()); reload(search, statusFilter, p); }}
      />

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={modalMode === 'edit' ? t('common.edit') : t('news.articles.preview')}
        size="lg"
        footer={
          modalMode === 'edit' ? (
            <>
              <button
                type="button"
                className="adm-btn adm-btn--ghost"
                onClick={() => { if (cameFromPreview) { setEditSocialPlatform(null); setModalMode('preview'); } else { closeModal(); } }}
              >
                {t('common.cancel')}
              </button>
              <button type="button" className="adm-btn adm-btn--primary" onClick={save} disabled={saving}>
                {saving ? <RefreshCwIcon size={14} className="adm-spin" /> : null}
                {t('common.save')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="adm-btn adm-btn--ghost" onClick={closeModal}>{t('common.cancel')}</button>
              <button
                type="button"
                className="adm-btn adm-btn--ghost"
                onClick={() => { setEditSocialPlatform(previewTab === 'web' ? null : previewTab); setCameFromPreview(true); setModalMode('edit'); }}
                disabled={!editing.id}
              >
                <PenLineIcon size={14} />
                {t('common.edit')}
              </button>
              {previewTab === 'web' ? (
                <>
                  <button type="button" className="adm-btn adm-btn--ghost" onClick={() => togglePublish(editing)} disabled={!editing.id || actionId === `publish-${editing.id}`}>
                    {actionId === `publish-${editing.id}` ? <RefreshCwIcon size={14} className="adm-spin" /> : editing.status === 'published' ? <MegaphoneOffIcon size={14} /> : <MegaphoneIcon size={14} />}
                    {editing.status === 'published' ? t('news.articles.unpublish') : t('news.articles.publish')}
                  </button>
                  <button type="button" className="adm-btn adm-btn--primary" onClick={() => gotoArticle(editing)} disabled={editing.status !== 'published'}>
                    <ArrowUpRightIcon size={14} />
                    {t('news.articles.goto')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="adm-btn adm-btn--ghost"
                    onClick={() => socialStatus?.[previewTab]?.status === 'posted' ? unpublishFromSocial(previewTab) : (previewTab === 'linkedin' ? publishToLinkedin() : publishToFacebook())}
                    disabled={
                      socialPublishing ||
                      (socialStatus?.[previewTab]?.status !== 'posted' && (editing.status !== 'published' || socialStatus?.[previewTab]?.status === 'pending'))
                    }
                  >
                    {socialPublishing
                      ? <RefreshCwIcon size={14} className="adm-spin" />
                      : socialStatus?.[previewTab]?.status === 'posted' ? <MegaphoneOffIcon size={14} /> : <MegaphoneIcon size={14} />}
                    {socialStatus?.[previewTab]?.status === 'posted' ? 'Dépublier' : 'Publier'}
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn--primary"
                    onClick={() => window.open(socialPostUrl(previewTab, socialStatus?.[previewTab]?.platform_post_id), '_blank')}
                    disabled={socialStatus?.[previewTab]?.status !== 'posted'}
                  >
                    <ArrowUpRightIcon size={14} />
                    Voir le post
                  </button>
                </>
              )}
            </>
          )
        }
      >
        {modalMode === 'preview' ? (
          <div>
            <div className="adm-tabs__list" style={{ marginBottom: 16 }}>
              <button type="button" role="tab" aria-selected={previewTab === 'web'} className={`adm-tabs__trigger${previewTab === 'web' ? ' adm-tabs__trigger--active' : ''}`} onClick={() => setPreviewTab('web')}>
                <GlobeIcon size={13} /> Web
                {editing.status === 'published' && <StatusBadge label="Publié" variant="success" />}
              </button>
              <button type="button" role="tab" aria-selected={previewTab === 'linkedin'} className={`adm-tabs__trigger${previewTab === 'linkedin' ? ' adm-tabs__trigger--active' : ''}`} onClick={() => setPreviewTab('linkedin')}>
                <LinkedinIcon size={13} /> LinkedIn
                {socialStatus?.linkedin?.status === 'posted' && <StatusBadge label="Publié" variant="success" />}
              </button>
              <button type="button" role="tab" aria-selected={previewTab === 'facebook'} className={`adm-tabs__trigger${previewTab === 'facebook' ? ' adm-tabs__trigger--active' : ''}`} onClick={() => setPreviewTab('facebook')}>
                <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                Facebook
                {fbConnected && <span className="adm-tabs__connected-dot" title="Compte Facebook connecté" />}
                {socialStatus?.facebook?.status === 'posted' && <StatusBadge label="Publié" variant="success" />}
              </button>
            </div>
            {previewTab === 'web' ? (
              <article className="admin-news-articles__preview">
                {editing.feature_image ? (
                  <div className="admin-news-articles__preview-hero">
                    <img src={editing.feature_image} alt={editing.feature_image_alt || editing.title || ''} />
                    {editing.feature_image_alt && (
                      <span className="admin-news-articles__preview-hero-credit">{articleMetadataValue(editing, 'feature_image_credit') || editing.feature_image_alt}</span>
                    )}
                  </div>
                ) : (
                  <div className="admin-news-articles__preview-hero admin-news-articles__preview-hero--empty">
                    <CameraIcon size={28} />
                    <span>Pas d'image</span>
                  </div>
                )}

                <div className="admin-news-articles__preview-body">
                  <div className="admin-news-articles__preview-topbar">
                    <div className="admin-news-articles__preview-badges">
                      {editing.category && <span className="preview-badge preview-badge--category">{editing.category}</span>}
                      <span className="preview-badge">{formatOptional(editing.locale).toUpperCase()}</span>
                      {articleMetadataValue(editing, 'article_format') && (
                        <span className="preview-badge preview-badge--format">{articleMetadataValue(editing, 'article_format')}</span>
                      )}
                    </div>
                    {editing.status && (
                      <StatusBadge label={t(`news.articles.statuses.${editing.status}`)} variant={articleStatusVariant(editing.status)} />
                    )}
                  </div>

                  <h2 className="admin-news-articles__preview-title">{editing.title || t('news.articles.noContent')}</h2>

                  {editing.excerpt && (
                    <p className="admin-news-articles__preview-excerpt">{editing.excerpt}</p>
                  )}

                  <div className="admin-news-articles__preview-datebar">
                    {editing.reading_time_minutes && <span>{editing.reading_time_minutes} min de lecture</span>}
                    <span>{fmtDate(editing.published_at ?? editing.created_at)}</span>
                    {editing.lesankofa_transaction_id && <span className="preview-badge--number">#{editing.lesankofa_transaction_id}</span>}
                  </div>

                  {!!editing.tags?.length && (
                    <div className="admin-news-articles__tags">
                      {editing.tags.map(tag => <span key={tag}>#{tag}</span>)}
                    </div>
                  )}

                  <div className="admin-news-articles__preview-divider" />

                  <div className="admin-news-articles__markdown">
                    {editing.content_markdown ? <MarkdownRenderer content={editing.content_markdown} /> : <p className="preview-no-content">{t('news.articles.noContent')}</p>}
                  </div>
                </div>
              </article>
            ) : previewTab === 'linkedin' ? (
              <div className="admin-news-articles__social-preview">

                {/* ── LinkedIn ── */}
                <div className="spc spc--linkedin">
                  <div className="spc__bar spc__bar--linkedin">
                    <LinkedinIcon size={14} />
                    <span>Aperçu LinkedIn</span>
                  </div>
                  <div className="spc__li-previews">

                    {/* Desktop */}
                    <div className="spc__li-col">
                      <span className="spc__preview-label">Desktop</span>
                      <div className="spc__feed spc__feed--linkedin">
                        <div className="spc__post">
                          <div className="spc__author">
                            <img className="spc__favicon" src="/favicon/favicon-32x32.png" alt="SonnaLab" />
                            <div className="spc__author-info">
                              <strong>SonnaLab</strong>
                              <span>Page entreprise · {fmtDate(editing.published_at ?? editing.created_at)}</span>
                            </div>
                          </div>
                          <p className={`spc__text${expandedPosts.linkedin ? '' : ' spc__text--clamped'}`}>{editing.linkedin_post_text || editing.title}</p>
                          {(editing.linkedin_post_text || editing.title || '').length > 180 && (
                            <button type="button" className="spc__see-more" onClick={() => setExpandedPosts(p => ({ ...p, linkedin: !p.linkedin }))}>
                              {expandedPosts.linkedin ? 'Voir moins' : 'Voir plus'}
                            </button>
                          )}
                          {!editing.linkedin_post_text && !!editing.tags?.length && (
                            <p className="spc__hashtags">{editing.tags.slice(0, 4).map(tag => `#${tag}`).join(' ')}</p>
                          )}
                          {editing.feature_image && (
                            <img className="spc__native-image" src={editing.feature_image} alt={editing.feature_image_alt || ''} />
                          )}
                          <div className="spc__reactions">
                            <em>42 réactions</em>
                            <span>12 commentaires · 5 partages</span>
                          </div>
                          <div className="spc__actions spc__actions--linkedin">
                            <button type="button">J'aime</button>
                            <button type="button">Commenter</button>
                            <button type="button">Envoyer</button>
                            <button type="button">Partager</button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Mobile */}
                    <div className="spc__li-col">
                      <span className="spc__preview-label">Mobile</span>
                      <div className="spc__feed spc__feed--linkedin">
                        <div className="spc__post">
                          <div className="spc__author">
                            <img className="spc__favicon" src="/favicon/favicon-32x32.png" alt="SonnaLab" />
                            <div className="spc__author-info">
                              <strong>SonnaLab</strong>
                              <span>Page entreprise · {fmtDate(editing.published_at ?? editing.created_at)}</span>
                            </div>
                          </div>
                          <p className={`spc__text${expandedPosts.linkedin ? '' : ' spc__text--clamped'}`}>{editing.linkedin_post_text || editing.title}</p>
                          {(editing.linkedin_post_text || editing.title || '').length > 180 && (
                            <button type="button" className="spc__see-more" onClick={() => setExpandedPosts(p => ({ ...p, linkedin: !p.linkedin }))}>
                              {expandedPosts.linkedin ? 'Voir moins' : 'Voir plus'}
                            </button>
                          )}
                          {!editing.linkedin_post_text && !!editing.tags?.length && (
                            <p className="spc__hashtags">{editing.tags.slice(0, 3).map(tag => `#${tag}`).join(' ')}</p>
                          )}
                          {editing.feature_image && (
                            <img className="spc__native-image" src={editing.feature_image} alt={editing.feature_image_alt || ''} />
                          )}
                          <div className="spc__reactions">
                            <em>42 réactions</em>
                            <span>12 commentaires</span>
                          </div>
                          <div className="spc__actions spc__actions--linkedin">
                            <button type="button">J'aime</button>
                            <button type="button">Commenter</button>
                            <button type="button">Envoyer</button>
                          </div>
                        </div>
                      </div>
                    </div>

                  </div>
                </div>

              </div>
            ) : (
              <div className="admin-news-articles__social-preview">

                {/* ── Facebook ── */}
                <div className="spc spc--facebook">
                  <div className="spc__bar spc__bar--facebook">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="#1877F2"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                    <span>Aperçu Facebook</span>
                    {fbConnected ? (
                      <button
                        type="button"
                        className="spc__bar-connect-btn spc__bar-connect-btn--icon"
                        disabled={fbConnecting}
                        title="Reconnecter Facebook (par ex. après l'ajout d'une nouvelle permission côté Meta)"
                        onClick={async () => {
                          setFbConnecting(true);
                          try {
                            const { url } = await apiService.adminFacebookConnectUrl();
                            window.location.href = url;
                          } catch (e: any) {
                            toast.error(e?.response?.data?.error || 'Erreur de connexion à Facebook');
                            setFbConnecting(false);
                          }
                        }}
                      >
                        <RefreshCwIcon size={12} className={fbConnecting ? 'adm-spin' : undefined} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="spc__bar-connect-btn"
                        disabled={fbConnecting}
                        onClick={async () => {
                          setFbConnecting(true);
                          try {
                            const { url } = await apiService.adminFacebookConnectUrl();
                            window.location.href = url;
                          } catch (e: any) {
                            toast.error(e?.response?.data?.error || 'Erreur de connexion à Facebook');
                            setFbConnecting(false);
                          }
                        }}
                      >
                        {fbConnecting ? <RefreshCwIcon size={12} className="adm-spin" /> : null}
                        Connecter Facebook
                      </button>
                    )}
                  </div>
                  <div className="spc__fb-previews">

                    {/* Desktop — 1.91:1, image full-width + info strip */}
                    <div className="spc__li-col">
                      <span className="spc__preview-label">Desktop</span>
                      <div className="spc__feed spc__feed--facebook">
                        <div className="spc__post">
                          <div className="spc__author">
                            <img className="spc__favicon spc__favicon--fb" src="/favicon/favicon-32x32.png" alt="SonnaLab" />
                            <div className="spc__author-info">
                              <strong>SonnaLab <span className="spc__verified">v</span></strong>
                              <span>{fmtDate(editing.published_at ?? editing.created_at)} · Public</span>
                            </div>
                          </div>
                          <p className={`spc__text${expandedPosts.facebook ? '' : ' spc__text--clamped'}`}>{editing.facebook_post_text || editing.title}</p>
                          {(editing.facebook_post_text || editing.title || '').length > 180 && (
                            <button type="button" className="spc__see-more" onClick={() => setExpandedPosts(p => ({ ...p, facebook: !p.facebook }))}>
                              {expandedPosts.facebook ? 'Voir moins' : 'Voir plus'}
                            </button>
                          )}
                          {editing.feature_image && (
                            <img className="spc__native-image" src={editing.feature_image} alt={editing.feature_image_alt || ''} />
                          )}
                          <div className="spc__reactions spc__reactions--facebook">
                            <em>118 réactions</em>
                            <span>34 commentaires · 21 partages</span>
                          </div>
                          <div className="spc__actions spc__actions--facebook">
                            <button type="button">J'aime</button>
                            <button type="button">Commenter</button>
                            <button type="button">Partager</button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Mobile — 1:1 square crop, narrower card */}
                    <div className="spc__li-col">
                      <span className="spc__preview-label">Mobile</span>
                      <div className="spc__feed spc__feed--facebook">
                        <div className="spc__post">
                          <div className="spc__author">
                            <img className="spc__favicon spc__favicon--fb" src="/favicon/favicon-32x32.png" alt="SonnaLab" />
                            <div className="spc__author-info">
                              <strong>SonnaLab <span className="spc__verified">v</span></strong>
                              <span>{fmtDate(editing.published_at ?? editing.created_at)}</span>
                            </div>
                          </div>
                          <p className={`spc__text${expandedPosts.facebook ? '' : ' spc__text--clamped'}`}>{editing.facebook_post_text || editing.title}</p>
                          {(editing.facebook_post_text || editing.title || '').length > 180 && (
                            <button type="button" className="spc__see-more" onClick={() => setExpandedPosts(p => ({ ...p, facebook: !p.facebook }))}>
                              {expandedPosts.facebook ? 'Voir moins' : 'Voir plus'}
                            </button>
                          )}
                          {editing.feature_image && (
                            <img className="spc__native-image" src={editing.feature_image} alt={editing.feature_image_alt || ''} />
                          )}
                          <div className="spc__reactions spc__reactions--facebook">
                            <em>118 réactions</em>
                            <span>34 commentaires</span>
                          </div>
                          <div className="spc__actions spc__actions--facebook">
                            <button type="button">J'aime</button>
                            <button type="button">Commenter</button>
                            <button type="button">Partager</button>
                          </div>
                        </div>
                      </div>
                    </div>

                  </div>
                </div>

              </div>
            )}
          </div>
        ) : editSocialPlatform ? (
          <div className="adm-form">
            <div className="adm-form__field">
              <label className="adm-form__label">
                Texte du post {editSocialPlatform === 'linkedin' ? 'LinkedIn' : 'Facebook'}
              </label>
              <textarea
                className="adm-input"
                rows={12}
                value={(editSocialPlatform === 'linkedin' ? editing.linkedin_post_text : editing.facebook_post_text) ?? ''}
                onChange={e => setEditing(p => ({
                  ...p,
                  [editSocialPlatform === 'linkedin' ? 'linkedin_post_text' : 'facebook_post_text']: e.target.value,
                }))}
              />
            </div>
          </div>
        ) : (
          <div className="adm-form">
          <div className="adm-form__field">
            <label className="adm-form__label">{t('news.articles.form.title')}</label>
            <input
              type="text"
              className="adm-input"
              placeholder={t('news.articles.form.titlePlaceholder')}
              value={editing.title ?? ''}
              onChange={e => setEditing(p => ({ ...p, title: e.target.value }))}
            />
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label">{t('news.articles.form.slug')}</label>
            <input
              type="text"
              className="adm-input"
              placeholder={t('news.articles.form.slugPlaceholder')}
              value={editing.slug ?? ''}
              onChange={e => setEditing(p => ({ ...p, slug: e.target.value }))}
            />
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label">{t('news.articles.form.excerpt')}</label>
            <textarea
              className="adm-textarea"
              rows={3}
              placeholder={t('news.articles.form.excerptPlaceholder')}
              value={editing.excerpt ?? ''}
              onChange={e => setEditing(p => ({ ...p, excerpt: e.target.value }))}
            />
          </div>
          <div className="adm-form__row">
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.locale')}</label>
              <select
                className="adm-select"
                value={editing.locale ?? 'fr'}
                onChange={e => setEditing(p => ({ ...p, locale: e.target.value }))}
              >
                {localeOptions.map(locale => (
                  <option key={locale} value={locale}>{locale.toUpperCase()}</option>
                ))}
              </select>
            </div>
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.status')}</label>
              <select
                className="adm-select"
                value={editing.status ?? 'draft'}
                onChange={e => setEditing(p => ({ ...p, status: e.target.value as ArticleStatus }))}
              >
                <option value="draft">{t('news.articles.statuses.draft')}</option>
                <option value="published">{t('news.articles.statuses.published')}</option>
                <option value="scheduled">{t('news.articles.statuses.scheduled')}</option>
              </select>
            </div>
          </div>
          <div className="adm-form__row">
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.category')}</label>
              <input
                type="text"
                className="adm-input"
                placeholder={t('news.articles.form.categoryPlaceholder')}
                value={editing.category ?? ''}
                onChange={e => setEditing(p => ({ ...p, category: e.target.value }))}
              />
            </div>
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.tags')}</label>
              <input
                type="text"
                className="adm-input"
                placeholder={t('news.articles.form.tagsPlaceholder')}
                value={(editing.tags ?? []).join(', ')}
                onChange={e => setEditing(p => ({ ...p, tags: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }))}
              />
            </div>
          </div>
          <div className="adm-form__row">
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.seoTitle')}</label>
              <input
                type="text"
                className="adm-input"
                placeholder={t('news.articles.form.seoTitlePlaceholder')}
                value={editing.seo_title ?? ''}
                onChange={e => setEditing(p => ({ ...p, seo_title: e.target.value }))}
              />
            </div>
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.readingTime')}</label>
              <input
                type="number"
                className="adm-input"
                min={1}
                value={editing.reading_time_minutes ?? 5}
                onChange={e => setEditing(p => ({ ...p, reading_time_minutes: Number(e.target.value) || 5 }))}
              />
            </div>
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label">{t('news.articles.form.metaDescription')}</label>
            <textarea
              className="adm-textarea"
              rows={3}
              placeholder={t('news.articles.form.metaDescriptionPlaceholder')}
              value={editing.meta_description ?? ''}
              onChange={e => setEditing(p => ({ ...p, meta_description: e.target.value }))}
            />
          </div>
          <div className="adm-form__row">
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.featureImage')}</label>
              <input
                type="text"
                className="adm-input"
                placeholder={t('news.articles.form.featureImagePlaceholder')}
                value={editing.feature_image ?? ''}
                onChange={e => setEditing(p => ({ ...p, feature_image: e.target.value }))}
              />
            </div>
            <div className="adm-form__field">
              <label className="adm-form__label">{t('news.articles.form.featureImageAlt')}</label>
              <input
                type="text"
                className="adm-input"
                placeholder={t('news.articles.form.featureImageAltPlaceholder')}
                value={editing.feature_image_alt ?? ''}
                onChange={e => setEditing(p => ({ ...p, feature_image_alt: e.target.value }))}
              />
            </div>
          </div>
          <div className="adm-form__field">
            <label className="adm-form__label">{t('news.articles.form.content')}</label>
            <textarea
              className="adm-textarea admin-news-articles__content-input"
              rows={14}
              placeholder={t('news.articles.form.contentPlaceholder')}
              value={editing.content_markdown ?? ''}
              onChange={e => setEditing(p => ({ ...p, content_markdown: e.target.value }))}
            />
          </div>
        </div>
        )}
      </Modal>

      <Modal
        open={!!bulkConfirmAction}
        onClose={() => setBulkConfirmAction(null)}
        title={t(
          bulkConfirmAction === 'delete' ? 'news.articles.bulkDeleteTitle' : 'news.articles.bulkPublishTitle',
          { count: selectedIds.size }
        )}
        size="sm"
        footer={
          <>
            <button type="button" className="adm-btn adm-btn--ghost" onClick={() => setBulkConfirmAction(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className={`adm-btn ${bulkConfirmAction === 'delete' ? 'adm-btn--danger' : 'adm-btn--primary'}`}
              disabled={bulkActionRunning}
              onClick={confirmBulkAction}
            >
              {bulkConfirmAction === 'delete' ? <Trash2Icon size={14} /> : <MegaphoneIcon size={14} />}
              {t(bulkConfirmAction === 'delete' ? 'news.articles.delete' : 'news.articles.publish')}
            </button>
          </>
        }
      >
        <p>{t(bulkConfirmAction === 'delete' ? 'news.articles.bulkDeleteBody' : 'news.articles.bulkPublishBody')}</p>
      </Modal>
    </div>
  );
}

// ─────────────────────────────────────────────
// Tab: Calendar
// ─────────────────────────────────────────────

const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const DAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Articles of the blog scheduled or published in the month (GET /admin/news/calendar). */
function CalendarTab() {
  const { t, i18n } = useTranslation('admin');
  const today = new Date();

  const [year, setYear]       = useState(today.getFullYear());
  const [month, setMonth]     = useState(today.getMonth()); // 0-based
  const [entries, setEntries] = useState<CalendarEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const isFr = i18n.language.startsWith('fr');
  const DAYS = isFr ? DAYS_FR : DAYS_EN;
  const MONTHS = isFr ? MONTHS_FR : MONTHS_EN;

  useEffect(() => {
    setLoading(true);
    apiService.adminNewsCalendar({ year, month: month + 1 })
      .then(cal => setEntries(cal.entries ?? []))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [year, month]);

  const prevMonth = () => {
    if (month === 0) { setMonth(11); setYear(y => y - 1); } else setMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (month === 11) { setMonth(0); setYear(y => y + 1); } else setMonth(m => m + 1);
  };
  const goToday = () => {
    setYear(today.getFullYear());
    setMonth(today.getMonth());
  };

  const renderMonthly = () => {
    const firstDay    = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = [
      ...Array(startOffset).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (cells.length % 7 !== 0) cells.push(null);

    const entriesForDay = (day: number) => {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return entries.filter(e => e.date.startsWith(dateStr));
    };

    const MAX_VISIBLE = 5;

    return (
      <div className="admin-news-calendar__grid">
        {DAYS.map(d => <div key={d} className="admin-news-calendar__day-header">{d}</div>)}
        {cells.map((day, idx) => {
          const isToday = day !== null && year === today.getFullYear() && month === today.getMonth() && day === today.getDate();
          const dayEntries = day ? entriesForDay(day) : [];
          const visible = dayEntries.slice(0, MAX_VISIBLE);
          const hiddenCount = dayEntries.length - visible.length;
          return (
            <div key={idx} className={['admin-news-calendar__cell', !day ? 'admin-news-calendar__cell--empty' : '', isToday ? 'admin-news-calendar__cell--today' : ''].filter(Boolean).join(' ')}>
              {day && <span className="admin-news-calendar__cell-day">{day}</span>}
              {visible.map(entry => (
                <span key={entry.id} className={`admin-news-calendar__event admin-news-calendar__event--${entry.status}`} title={entry.title}>{entry.title}</span>
              ))}
              {hiddenCount > 0 && (
                <span className="admin-news-calendar__cell-more">+{hiddenCount}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="admin-news-calendar">
      <div className="admin-news-calendar__toolbar">
        <div className="admin-news-calendar__nav">
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={prevMonth}>‹</button>
          <span className="admin-news-calendar__month-label">{MONTHS[month]} {year}</span>
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={nextMonth}>›</button>
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={goToday}>
            {t('news.calendar.today')}
          </button>
        </div>
      </div>

      {loading ? <p className="adm-loading">{t('common.loading')}</p> : (
        <>
          {renderMonthly()}
          {entries.length === 0 && <p className="adm-empty-state-text">{t('news.calendar.empty')}</p>}
        </>
      )}
    </div>
  );
}
