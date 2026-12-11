import React, { useState, useEffect, useRef } from 'react';
import {
  Headphones,
  UploadCloud,
  Search,
  RefreshCw,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  Link2,
  FileAudio,
  Clock,
  Globe,
  FileText,
  X,
  RotateCcw,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Layers,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { ContentMediaItem } from '../types';
import { AudioUploadModal } from '../components/AudioUploadModal';
import { BulkAudioUploadModal } from '../components/BulkAudioUploadModal';
import {
  deleteR2FilesByUrls,
  extractR2ObjectKey,
  formatDuration,
  MAX_MEDIA_SIZE_MB,
} from '../lib/mediaUpload';
import { cn } from '../lib/utils';

const LANGUAGE_LABELS: Record<string, string> = {
  hi: 'Hindi (HI)',
  en: 'English (EN)',
  mr: 'Marathi (MR)',
  sa: 'Sanskrit (SA)',
};

const LANGUAGE_BADGE_STYLES: Record<string, string> = {
  hi: 'bg-orange-50 text-orange-700 border-orange-200',
  en: 'bg-blue-50 text-blue-700 border-blue-200',
  mr: 'bg-amber-50 text-amber-800 border-amber-200',
  sa: 'bg-purple-50 text-purple-700 border-purple-200',
};

const AUDIO_PAGE_SIZE = 10;

interface MediaStats {
  total: number;
  standalone: number;
  linked: number;
  languages: number;
}

const Audio: React.FC = () => {
  const [items, setItems] = useState<ContentMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Summary Stats (fetched via count-only HEAD queries, never full library load)
  const [stats, setStats] = useState<MediaStats>({
    total: 0,
    standalone: 0,
    linked: 0,
    languages: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'standalone' | 'linked'>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Upload / Edit modal & Bulk Upload modal
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentMediaItem | null>(null);

  // Copy state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Transcript preview modal
  const [transcriptItem, setTranscriptItem] = useState<ContentMediaItem | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ContentMediaItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'idle' | 'r2' | 'db'>('idle');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Track active audio element so only one preview plays at a time
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  // Request counter to discard stale out-of-order responses
  const fetchRequestIdRef = useRef(0);

  // Debounce search input and reset to page 1 when search changes
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setCurrentPage(1);
      setDebouncedSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, debouncedSearch]);

  const fetchAudioStats = async () => {
    try {
      setStatsLoading(true);
      const langs = ['hi', 'en', 'mr', 'sa'];
      const [totalRes, standaloneRes, ...langRes] = await Promise.all([
        supabase
          .from('content_media')
          .select('id', { count: 'exact', head: true })
          .eq('media_type', 'audio'),
        supabase
          .from('content_media')
          .select('id, content_items!inner(id)', { count: 'exact', head: true })
          .eq('media_type', 'audio')
          .eq('content_items.type', 'audio'),
        ...langs.map((lang) =>
          supabase
            .from('content_media')
            .select('id', { count: 'exact', head: true })
            .eq('media_type', 'audio')
            .eq('language', lang)
        ),
      ]);

      const total = totalRes.count ?? 0;
      const standalone = standaloneRes.count ?? 0;
      const linked = Math.max(0, total - standalone);
      const languages = langRes.filter((res) => (res.count ?? 0) > 0).length;

      setStats({ total, standalone, linked, languages });
    } catch (err) {
      console.warn('Error fetching audio summary stats:', err);
    } finally {
      setStatsLoading(false);
    }
  };

  const fetchAudioMedia = async (isManualRefresh = false) => {
    const reqId = ++fetchRequestIdRef.current;

    try {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }

      const needsInnerContentJoin = modeFilter !== 'all';
      const contentJoinClause = needsInnerContentJoin
        ? `content_items!inner (
            id,
            type,
            slug,
            status,
            content_translations (
              language,
              title,
              short_intro
            )
          )`
        : `content_items (
            id,
            type,
            slug,
            status,
            content_translations (
              language,
              title,
              short_intro
            )
          )`;

      let query = supabase
        .from('content_media')
        .select(
          `
          id,
          content_id,
          media_type,
          language,
          media_url,
          thumbnail_url,
          duration_seconds,
          transcript,
          created_at,
          ${contentJoinClause}
        `,
          { count: 'exact' }
        )
        .eq('media_type', 'audio');

      if (languageFilter !== 'all') {
        query = query.eq('language', languageFilter);
      }

      if (modeFilter === 'standalone') {
        query = query.eq('content_items.type', 'audio');
      } else if (modeFilter === 'linked') {
        query = query.neq('content_items.type', 'audio');
      }

      if (debouncedSearch) {
        const cleanTerm = debouncedSearch.replace(/[,()]/g, ' ').trim();
        if (cleanTerm) {
          const [transRes, itemsRes] = await Promise.all([
            supabase
              .from('content_translations')
              .select('content_id')
              .ilike('title', `%${cleanTerm}%`)
              .limit(400),
            supabase
              .from('content_items')
              .select('id')
              .or(`slug.ilike.%${cleanTerm}%,type.ilike.%${cleanTerm}%`)
              .limit(400),
          ]);

          if (reqId !== fetchRequestIdRef.current) return;

          const matchedContentIds = Array.from(
            new Set([
              ...(transRes.data || []).map((r: any) => r.content_id).filter(Boolean),
              ...(itemsRes.data || []).map((r: any) => r.id).filter(Boolean),
            ])
          );

          const orClauses = [
            `transcript.ilike.%${cleanTerm}%`,
            `media_url.ilike.%${cleanTerm}%`,
            `language.ilike.%${cleanTerm}%`,
          ];
          if (matchedContentIds.length > 0) {
            orClauses.push(`content_id.in.(${matchedContentIds.slice(0, 400).join(',')})`);
          }
          query = query.or(orClauses.join(','));
        }
      }

      const from = (currentPage - 1) * AUDIO_PAGE_SIZE;
      const to = from + AUDIO_PAGE_SIZE - 1;

      const { data, count, error: queryError } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);

      if (reqId !== fetchRequestIdRef.current) return;

      if (queryError) throw queryError;

      const normalized = ((data || []) as any[]).map((row) => ({
        ...row,
        content_items: Array.isArray(row.content_items)
          ? row.content_items[0] || null
          : row.content_items || null,
      })) as ContentMediaItem[];

      setItems(normalized);
      setTotalCount(count ?? 0);
    } catch (err: any) {
      if (reqId !== fetchRequestIdRef.current) return;
      console.error('Error loading audio records:', err);
      setError(err?.message || 'Failed to load audio records from content_media.');
    } finally {
      if (reqId === fetchRequestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    fetchAudioStats();
    return () => {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    fetchAudioMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, debouncedSearch, languageFilter, modeFilter]);

  const getDisplayTitle = (item: ContentMediaItem): string => {
    const translations = item.content_items?.content_translations || [];
    const exactLang = translations.find((t) => t.language === item.language && t.title?.trim());
    if (exactLang) return exactLang.title;

    const en = translations.find((t) => t.language === 'en' && t.title?.trim());
    if (en) return en.title;

    const hi = translations.find((t) => t.language === 'hi' && t.title?.trim());
    if (hi) return hi.title;

    const mr = translations.find((t) => t.language === 'mr' && t.title?.trim());
    if (mr) return mr.title;

    const firstAny = translations.find((t) => t.title?.trim());
    if (firstAny) return firstAny.title;

    return item.content_items?.slug || `Audio (${item.id.slice(0, 8)})`;
  };

  const getSecondaryTitles = (item: ContentMediaItem, primaryTitle: string): string[] => {
    const translations = item.content_items?.content_translations || [];
    return translations
      .filter((t) => t.title?.trim() && t.title.trim() !== primaryTitle.trim())
      .map((t) => `${t.language.toUpperCase()}: ${t.title.trim()}`);
  };

  const isStandaloneItem = (item: ContentMediaItem): boolean => {
    return item.content_items?.type === 'audio';
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / AUDIO_PAGE_SIZE));

  const hasActiveFilters =
    debouncedSearch !== '' ||
    searchQuery.trim() !== '' ||
    languageFilter !== 'all' ||
    modeFilter !== 'all';

  const handleClearFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setLanguageFilter('all');
    setModeFilter('all');
    setCurrentPage(1);
  };

  const handleCopyUrl = async (item: ContentMediaItem) => {
    try {
      await navigator.clipboard.writeText(item.media_url);
      setCopiedId(item.id);
      toast.success('Public audio URL copied');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 2000);
    } catch {
      toast.error('Could not copy URL to clipboard');
    }
  };

  const handleAudioPlay = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const current = e.currentTarget;
    if (activeAudioRef.current && activeAudioRef.current !== current) {
      activeAudioRef.current.pause();
    }
    activeAudioRef.current = current;
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setIsUploadModalOpen(true);
  };

  const openEditModal = (item: ContentMediaItem) => {
    setEditingItem(item);
    setIsUploadModalOpen(true);
  };

  const closeUploadModal = () => {
    setIsUploadModalOpen(false);
    setEditingItem(null);
  };

  const openDeleteModal = (item: ContentMediaItem) => {
    setDeleteTarget(item);
    setDeleteError(null);
    setDeleteStep('idle');
  };

  const closeDeleteModal = () => {
    if (isDeleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
    setDeleteStep('idle');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
      }

      // STEP 1: Delete old R2 file(s) through Worker DELETE API first.
      // Never delete the database record if R2 deletion fails.
      setDeleteStep('r2');
      await deleteR2FilesByUrls([deleteTarget.media_url]);

      // STEP 2: Only after Worker confirms R2 deletion success, delete the content_media row.
      setDeleteStep('db');
      const { error: mediaDeleteError } = await supabase
        .from('content_media')
        .delete()
        .eq('id', deleteTarget.id);

      if (mediaDeleteError) {
        throw new Error(
          `Audio file was removed from Cloudflare R2, but failed to remove database record: ${mediaDeleteError.message}`
        );
      }

      // STEP 3: If standalone audio item, clean up parent content_items row if no media remains.
      if (isStandaloneItem(deleteTarget) && deleteTarget.content_id) {
        try {
          const { count, error: countError } = await supabase
            .from('content_media')
            .select('id', { count: 'exact', head: true })
            .eq('content_id', deleteTarget.content_id);

          if (!countError && (count ?? 0) === 0) {
            await supabase
              .from('content_items')
              .delete()
              .eq('id', deleteTarget.content_id)
              .eq('type', 'audio');
          }
        } catch (cleanupErr) {
          console.warn('Optional standalone content_items cleanup skipped:', cleanupErr);
        }
      }

      toast.success('Audio file deleted from Cloudflare R2 and database');
      setDeleteTarget(null);
      setDeleteStep('idle');
      fetchAudioStats();
      if (items.length === 1 && currentPage > 1) {
        setCurrentPage((p) => p - 1);
      } else {
        fetchAudioMedia(true);
      }
    } catch (err: any) {
      console.error('Audio deletion failed:', err);
      const message =
        err?.message || 'Failed to delete audio file. Database record was preserved.';
      setDeleteError(message);
      toast.error(message);
    } finally {
      setIsDeleting(false);
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200/80 text-[11px] font-semibold text-orange-700 mb-1.5">
            <Headphones className="w-3 h-3" />
            <span>Audio Library</span>
          </div>
          <h2 className="text-xl font-bold text-neutral-900 tracking-tight">
            Audio Management
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Upload standalone audio tracks or attach audio narrations to existing wisdom content via Cloudflare R2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              fetchAudioMedia(true);
              fetchAudioStats();
            }}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setIsBulkModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors cursor-pointer"
          >
            <Layers className="w-4 h-4" />
            <span>Bulk Upload Audio</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Upload Audio</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Total Audio Files</span>
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
              <FileAudio className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2">
            {statsLoading ? '—' : stats.total}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">Stored in content_media</p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Standalone Audio</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Headphones className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2">
            {statsLoading ? '—' : stats.standalone}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">Independent audio tracks</p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Linked to Content</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Link2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2">
            {statsLoading ? '—' : stats.linked}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">Attached narrations</p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Languages Covered</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2">
            {statsLoading ? '—' : stats.languages}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">HI, EN, MR & Sanskrit</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, slug, content type, transcript, or URL..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 transition-colors"
            />
          </div>

          {/* Language Filter */}
          <div className="w-full md:w-44">
            <select
              value={languageFilter}
              onChange={(e) => {
                setCurrentPage(1);
                setLanguageFilter(e.target.value);
              }}
              aria-label="Filter by language"
              className="w-full px-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            >
              <option value="all">All Languages</option>
              <option value="hi">Hindi (hi)</option>
              <option value="en">English (en)</option>
              <option value="mr">Marathi (mr)</option>
              <option value="sa">Sanskrit (sa)</option>
            </select>
          </div>

          {/* Mode Filter */}
          <div className="w-full md:w-44">
            <select
              value={modeFilter}
              onChange={(e) => {
                setCurrentPage(1);
                setModeFilter(e.target.value as 'all' | 'standalone' | 'linked');
              }}
              aria-label="Filter by audio mode"
              className="w-full px-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            >
              <option value="all">All Audio Types</option>
              <option value="standalone">Standalone Audio</option>
              <option value="linked">Linked to Content</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-red-900">
                Could not load audio library
              </p>
              <p className="text-xs text-red-700 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchAudioMedia()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Audio Records Table */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200/80 flex items-center justify-between bg-neutral-50/50">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-neutral-800">
              Uploaded Audio Tracks
            </span>
            {!loading && (
              <span className="px-2 py-0.5 text-[11px] font-medium bg-neutral-100 text-neutral-600 rounded-full">
                {totalCount} {totalCount === 1 ? 'record' : 'records'}
              </span>
            )}
          </div>
          <span className="text-[11px] text-neutral-400 hidden sm:inline">
            Max {MAX_MEDIA_SIZE_MB} MB · MP3, WAV, M4A
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200/80 bg-neutral-50/40 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                <th className="py-3 px-4 min-w-[220px]">Title & Transcript</th>
                <th className="py-3 px-4 min-w-[180px]">Linked Content / Status</th>
                <th className="py-3 px-4 w-28">Language</th>
                <th className="py-3 px-4 w-24">Duration</th>
                <th className="py-3 px-4 min-w-[230px]">Audio Preview</th>
                <th className="py-3 px-4 min-w-[170px]">Public URL</th>
                <th className="py-3 px-4 w-24 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3.5 px-4">
                      <div className="h-3.5 bg-neutral-200 rounded w-40 mb-1.5" />
                      <div className="h-2.5 bg-neutral-100 rounded w-28" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-5 bg-neutral-200 rounded w-24 mb-1.5" />
                      <div className="h-2.5 bg-neutral-100 rounded w-32" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-5 bg-neutral-200 rounded w-14" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-3.5 bg-neutral-200 rounded w-12" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-8 bg-neutral-100 rounded-lg w-48" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-6 bg-neutral-100 rounded w-28" />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="h-7 w-14 bg-neutral-100 rounded ml-auto" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center mx-auto mb-3">
                      <Headphones className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-semibold text-neutral-900">
                      {hasActiveFilters
                        ? 'No audio files match your filters'
                        : 'No audio files uploaded yet'}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                      {hasActiveFilters
                        ? 'Try adjusting your search query, language filter, or audio mode.'
                        : 'Upload a standalone audio recording or attach narration audio to an existing content item.'}
                    </p>
                    <div className="mt-4 flex items-center justify-center gap-2">
                      {hasActiveFilters ? (
                        <button
                          type="button"
                          onClick={handleClearFilters}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Filters</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={openCreateModal}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors cursor-pointer"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>Upload First Audio</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const title = getDisplayTitle(item);
                  const secondaryTitles = getSecondaryTitles(item, title);
                  const standalone = isStandaloneItem(item);
                  const langCode = (item.language || '').toLowerCase();
                  const langStyle =
                    LANGUAGE_BADGE_STYLES[langCode] ||
                    'bg-neutral-100 text-neutral-700 border-neutral-200';
                  const objectKey = extractR2ObjectKey(item.media_url);

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-neutral-50/70 transition-colors align-middle"
                    >
                      {/* Title & Transcript */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-neutral-900 leading-snug">
                          {title}
                        </div>
                        {secondaryTitles.length > 0 && (
                          <div
                            className="text-[11px] text-neutral-500 mt-0.5 truncate max-w-[260px]"
                            title={secondaryTitles.join(' · ')}
                          >
                            {secondaryTitles[0]}
                          </div>
                        )}
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-neutral-400">
                          <span>Added {formatDate(item.created_at)}</span>
                          {item.transcript && item.transcript.trim() !== '' && (
                            <>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => setTranscriptItem(item)}
                                className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-700 font-medium cursor-pointer"
                              >
                                <FileText className="w-3 h-3" />
                                <span>Transcript</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Linked Content / Status */}
                      <td className="py-3.5 px-4">
                        {standalone ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                              <Headphones className="w-3 h-3" />
                              <span>Standalone</span>
                            </span>
                            {item.content_items?.slug && (
                              <p
                                className="text-[11px] text-neutral-500 font-mono truncate max-w-[200px]"
                                title={item.content_items.slug}
                              >
                                /{item.content_items.slug}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                <Link2 className="w-3 h-3" />
                                <span>Linked</span>
                              </span>
                              {item.content_items?.type && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-neutral-100 text-neutral-600 capitalize">
                                  {item.content_items.type}
                                </span>
                              )}
                            </div>
                            <p
                              className="text-[11px] text-neutral-600 font-medium truncate max-w-[210px]"
                              title={item.content_items?.slug || item.content_id}
                            >
                              {item.content_items?.slug || item.content_id}
                            </p>
                          </div>
                        )}
                      </td>

                      {/* Language */}
                      <td className="py-3.5 px-4">
                        <span
                          title={LANGUAGE_LABELS[langCode] || item.language}
                          className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border uppercase',
                            langStyle
                          )}
                        >
                          {item.language || '—'}
                        </span>
                      </td>

                      {/* Duration */}
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-1 text-neutral-700 font-mono text-xs">
                          <Clock className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{formatDuration(item.duration_seconds)}</span>
                        </div>
                      </td>

                      {/* Audio Preview */}
                      <td className="py-3.5 px-4">
                        {item.media_url ? (
                          <audio
                            controls
                            preload="none"
                            src={item.media_url}
                            onPlay={handleAudioPlay}
                            className="h-8 w-56 max-w-full"
                          />
                        ) : (
                          <span className="text-[11px] text-neutral-400">No URL</span>
                        )}
                      </td>

                      {/* Public URL */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(item)}
                            title={item.media_url}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200/80 rounded-md transition-colors cursor-pointer"
                          >
                            {copiedId === item.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3 text-neutral-500" />
                                <span>Copy URL</span>
                              </>
                            )}
                          </button>

                          <a
                            href={item.media_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open audio file in new tab"
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-md transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                        {objectKey && (
                          <p
                            className="text-[10px] text-neutral-400 font-mono truncate max-w-[170px] mt-1"
                            title={objectKey}
                          >
                            {objectKey}
                          </p>
                        )}
                      </td>

                      {/* Edit & Delete Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit audio details or replace audio file"
                            className="inline-flex items-center justify-center p-2 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(item)}
                            title="Delete audio from R2 and database"
                            className="inline-flex items-center justify-center p-2 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalCount > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
            <div>
              Showing{' '}
              <span className="font-semibold text-neutral-900">
                {(currentPage - 1) * AUDIO_PAGE_SIZE + 1}
              </span>{' '}
              to{' '}
              <span className="font-semibold text-neutral-900">
                {Math.min(currentPage * AUDIO_PAGE_SIZE, totalCount)}
              </span>{' '}
              of <span className="font-semibold text-neutral-900">{totalCount}</span> records
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1 || loading || refreshing}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 font-medium hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              <span className="px-2.5 py-1 font-medium text-neutral-700">
                Page {currentPage} of {totalPages}
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages || loading || refreshing}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 font-medium hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Upload / Edit Audio Modal */}
      <AudioUploadModal
        isOpen={isUploadModalOpen}
        editItem={editingItem}
        onClose={closeUploadModal}
        onSuccess={() => {
          fetchAudioStats();
          if (!editingItem && currentPage !== 1) {
            setCurrentPage(1);
          } else {
            fetchAudioMedia(true);
          }
        }}
      />

      {/* Bulk Audio Upload Modal */}
      <BulkAudioUploadModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        onSuccess={() => {
          fetchAudioStats();
          if (currentPage !== 1) {
            setCurrentPage(1);
          } else {
            fetchAudioMedia(true);
          }
        }}
      />

      {/* Transcript Viewer Modal */}
      {transcriptItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl border border-neutral-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="min-w-0 pr-4">
                <h3 className="text-sm font-semibold text-neutral-900 truncate">
                  Transcript — {getDisplayTitle(transcriptItem)}
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Language: {(transcriptItem.language || '').toUpperCase()} · Duration:{' '}
                  {formatDuration(transcriptItem.duration_seconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTranscriptItem(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto">
              <p className="text-xs text-neutral-700 whitespace-pre-wrap leading-relaxed">
                {transcriptItem.transcript}
              </p>
            </div>
            <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex justify-end">
              <button
                type="button"
                onClick={() => setTranscriptItem(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl border border-neutral-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">
                    Delete Audio File
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Removes the object from Cloudflare R2 and database metadata
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={isDeleting}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <p className="text-neutral-600 leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <span className="font-semibold text-neutral-900">
                  {getDisplayTitle(deleteTarget)}
                </span>
                ? This action cannot be undone.
              </p>

              <div className="bg-neutral-50 border border-neutral-200/80 rounded-lg p-3 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-500">Mode:</span>
                  <span className="font-semibold text-neutral-800">
                    {isStandaloneItem(deleteTarget)
                      ? 'Standalone Audio'
                      : `Linked to ${deleteTarget.content_items?.type || 'Content'}`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-500">Language:</span>
                  <span className="font-semibold text-neutral-800 uppercase">
                    {deleteTarget.language}
                  </span>
                </div>
                <div className="pt-1 border-t border-neutral-200/70">
                  <span className="text-neutral-500 block mb-0.5">R2 Object Key:</span>
                  <code className="block text-[11px] text-neutral-800 bg-white px-2 py-1 rounded border border-neutral-200 break-all">
                    {extractR2ObjectKey(deleteTarget.media_url) || 'Unable to parse key'}
                  </code>
                </div>
              </div>

              {!isStandaloneItem(deleteTarget) && (
                <p className="text-[11px] text-neutral-500">
                  The linked content item, slug, and text translations will remain untouched.
                </p>
              )}

              {deleteError && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2 text-red-800">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-relaxed">
                    <p className="font-semibold text-red-900">Deletion failed</p>
                    <p className="mt-0.5">{deleteError}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-neutral-200 bg-neutral-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={isDeleting}
                className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {deleteStep === 'r2'
                        ? 'Deleting from R2...'
                        : 'Removing DB record...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Audio</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Audio;
