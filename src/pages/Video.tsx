import React, { useState, useEffect, useRef } from 'react';
import {
  Video as VideoIcon,
  UploadCloud,
  Search,
  RefreshCw,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  Link2,
  Film,
  Clock,
  Globe,
  FileText,
  X,
  RotateCcw,
  Pencil,
  Play,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Layers,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { ContentMediaItem } from '../types';
import { VideoUploadModal } from '../components/VideoUploadModal';
import { BulkVideoUploadModal } from '../components/BulkVideoUploadModal';
import {
  deleteR2FilesByUrls,
  extractR2ObjectKey,
  formatDuration,
  MAX_MEDIA_SIZE_MB,
  MAX_THUMBNAIL_SIZE_MB,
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

const VIDEO_PAGE_SIZE = 20;

interface VideoStats {
  total: number;
  standalone: number;
  linked: number;
  languages: number;
}

const Video: React.FC = () => {
  const [items, setItems] = useState<ContentMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Summary Stats (count-only HEAD queries, never loading full library)
  const [stats, setStats] = useState<VideoStats>({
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
  const [formatFilter, setFormatFilter] = useState<'all' | 'short' | 'long'>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Upload / Edit modal & Bulk Upload modal
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentMediaItem | null>(null);

  // Playback & Transcript modals
  const [playingItem, setPlayingItem] = useState<ContentMediaItem | null>(null);
  const [transcriptItem, setTranscriptItem] = useState<ContentMediaItem | null>(null);

  // Copy state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ContentMediaItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'idle' | 'r2' | 'db'>('idle');
  const [deleteError, setDeleteError] = useState<string | null>(null);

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

  const fetchVideoStats = async () => {
    try {
      setStatsLoading(true);
      const langs = ['hi', 'en', 'mr', 'sa'];
      const [totalRes, standaloneRes, ...langRes] = await Promise.all([
        supabase
          .from('content_media')
          .select('id', { count: 'exact', head: true })
          .eq('media_type', 'video'),
        supabase
          .from('content_media')
          .select('id, content_items!inner(id)', { count: 'exact', head: true })
          .eq('media_type', 'video')
          .eq('content_items.type', 'video'),
        ...langs.map((lang) =>
          supabase
            .from('content_media')
            .select('id', { count: 'exact', head: true })
            .eq('media_type', 'video')
            .eq('language', lang)
        ),
      ]);

      const total = totalRes.count ?? 0;
      const standalone = standaloneRes.count ?? 0;
      const linked = Math.max(0, total - standalone);
      const languages = langRes.filter((res) => (res.count ?? 0) > 0).length;

      setStats({ total, standalone, linked, languages });
    } catch (err) {
      console.warn('Error fetching video summary stats:', err);
    } finally {
      setStatsLoading(false);
    }
  };

  const fetchVideoMedia = async (isManualRefresh = false) => {
    const reqId = ++fetchRequestIdRef.current;

    try {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const needsInnerContentJoin = modeFilter !== 'all' || formatFilter !== 'all';
      const contentJoinClause = needsInnerContentJoin
        ? `content_items!inner (
            id,
            type,
            video_format,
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
            video_format,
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
        .eq('media_type', 'video');

      if (languageFilter !== 'all') {
        query = query.eq('language', languageFilter);
      }

      if (modeFilter === 'standalone') {
        query = query.eq('content_items.type', 'video');
      } else if (modeFilter === 'linked') {
        query = query.neq('content_items.type', 'video');
      }

      if (formatFilter !== 'all') {
        query = query.eq('content_items.video_format', formatFilter);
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

      const from = (currentPage - 1) * VIDEO_PAGE_SIZE;
      const to = from + VIDEO_PAGE_SIZE - 1;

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
      console.error('Error loading video records:', err);
      setError(err?.message || 'Failed to load video records from content_media.');
    } finally {
      if (reqId === fetchRequestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    fetchVideoStats();
  }, []);

  useEffect(() => {
    fetchVideoMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, debouncedSearch, languageFilter, modeFilter, formatFilter]);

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

    return item.content_items?.slug || `Video (${item.id.slice(0, 8)})`;
  };

  const getSecondaryTitles = (item: ContentMediaItem, primaryTitle: string): string[] => {
    const translations = item.content_items?.content_translations || [];
    return translations
      .filter((t) => t.title?.trim() && t.title.trim() !== primaryTitle.trim())
      .map((t) => `${t.language.toUpperCase()}: ${t.title.trim()}`);
  };

  const isStandaloneItem = (item: ContentMediaItem): boolean => {
    return item.content_items?.type === 'video';
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / VIDEO_PAGE_SIZE));

  const hasActiveFilters =
    debouncedSearch !== '' ||
    searchQuery.trim() !== '' ||
    languageFilter !== 'all' ||
    modeFilter !== 'all' ||
    formatFilter !== 'all';

  const handleClearFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setLanguageFilter('all');
    setModeFilter('all');
    setFormatFilter('all');
    setCurrentPage(1);
  };

  const handleCopyUrl = async (item: ContentMediaItem) => {
    try {
      await navigator.clipboard.writeText(item.media_url);
      setCopiedId(item.id);
      toast.success('Public video URL copied');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 2000);
    } catch {
      toast.error('Could not copy URL to clipboard');
    }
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
      if (playingItem?.id === deleteTarget.id) {
        setPlayingItem(null);
      }

      // STEP 1: Delete old R2 files (video + thumbnail) through Worker API first.
      // Never delete the database record if R2 deletion fails.
      setDeleteStep('r2');
      await deleteR2FilesByUrls([
        deleteTarget.media_url,
        deleteTarget.thumbnail_url,
      ]);

      // STEP 2: Confirm R2 deletion succeeded, then delete content_media row.
      setDeleteStep('db');
      const { error: mediaDeleteError } = await supabase
        .from('content_media')
        .delete()
        .eq('id', deleteTarget.id);

      if (mediaDeleteError) {
        throw new Error(
          `Video files were removed from Cloudflare R2, but failed to remove database record: ${mediaDeleteError.message}`
        );
      }

      // STEP 3: If standalone video item, clean up parent content_items row if no media remains.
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
              .eq('type', 'video');
          }
        } catch (cleanupErr) {
          console.warn('Optional standalone content_items cleanup skipped:', cleanupErr);
        }
      }

      toast.success('Video and thumbnail deleted from Cloudflare R2 and database');
      setDeleteTarget(null);
      setDeleteStep('idle');
      fetchVideoStats();
      if (items.length === 1 && currentPage > 1) {
        setCurrentPage((p) => p - 1);
      } else {
        fetchVideoMedia(true);
      }
    } catch (err: any) {
      console.error('Video deletion failed:', err);
      const message =
        err?.message || 'Failed to delete video files. Database record was preserved.';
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
            <VideoIcon className="w-3 h-3" />
            <span>Video Library</span>
          </div>
          <h2 className="text-xl font-bold text-neutral-900 tracking-tight">
            Video Management
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Upload standalone videos with thumbnails or attach video discourses to existing wisdom content via Cloudflare R2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              fetchVideoMedia(true);
              fetchVideoStats();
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
            <span>Bulk Upload Video</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Upload Video</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Total Videos</span>
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
              <Film className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2">
            {statsLoading ? '—' : stats.total}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">Stored in content_media</p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Standalone Videos</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <VideoIcon className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2">
            {statsLoading ? '—' : stats.standalone}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">Independent video items</p>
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
          <p className="text-[11px] text-neutral-400 mt-0.5">Attached video guides</p>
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
              aria-label="Filter by video mode"
              className="w-full px-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            >
              <option value="all">All Video Types</option>
              <option value="standalone">Standalone Video</option>
              <option value="linked">Linked to Content</option>
            </select>
          </div>

          {/* Format Filter */}
          <div className="w-full md:w-44">
            <select
              value={formatFilter}
              onChange={(e) => {
                setCurrentPage(1);
                setFormatFilter(e.target.value as 'all' | 'short' | 'long');
              }}
              aria-label="Filter by video format"
              className="w-full px-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            >
              <option value="all">All Formats</option>
              <option value="short">Short (Reels)</option>
              <option value="long">Long Video</option>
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
                Could not load video library
              </p>
              <p className="text-xs text-red-700 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchVideoMedia()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Video Records Table */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200/80 flex items-center justify-between bg-neutral-50/50">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-neutral-800">
              Uploaded Videos
            </span>
            {!loading && (
              <span className="px-2 py-0.5 text-[11px] font-medium bg-neutral-100 text-neutral-600 rounded-full">
                {totalCount} {totalCount === 1 ? 'record' : 'records'}
              </span>
            )}
          </div>
          <span className="text-[11px] text-neutral-400 hidden sm:inline">
            Max {MAX_MEDIA_SIZE_MB} MB · MP4, WEBM, MOV · Thumbnails max {MAX_THUMBNAIL_SIZE_MB} MB
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200/80 bg-neutral-50/40 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                <th className="py-3 px-4 w-36">Thumbnail</th>
                <th className="py-3 px-4 min-w-[210px]">Title & Transcript</th>
                <th className="py-3 px-4 min-w-[170px]">Linked Content / Status</th>
                <th className="py-3 px-4 w-32">Format</th>
                <th className="py-3 px-4 w-24">Language</th>
                <th className="py-3 px-4 w-24">Duration</th>
                <th className="py-3 px-4 w-28">Playback</th>
                <th className="py-3 px-4 min-w-[160px]">Public URLs</th>
                <th className="py-3 px-4 w-24 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3.5 px-4">
                      <div className="w-28 h-16 bg-neutral-200 rounded-lg" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-3.5 bg-neutral-200 rounded w-40 mb-1.5" />
                      <div className="h-2.5 bg-neutral-100 rounded w-28" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-5 bg-neutral-200 rounded w-24 mb-1.5" />
                      <div className="h-2.5 bg-neutral-100 rounded w-32" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-5 bg-neutral-200 rounded w-24" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-5 bg-neutral-200 rounded w-14" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-3.5 bg-neutral-200 rounded w-12" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-7 bg-neutral-100 rounded-lg w-20" />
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
                  <td colSpan={9} className="py-14 px-4 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center mx-auto mb-3">
                      <VideoIcon className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-semibold text-neutral-900">
                      {hasActiveFilters
                        ? 'No videos match your filters'
                        : 'No videos uploaded yet'}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                      {hasActiveFilters
                        ? 'Try adjusting your search query, language filter, or video mode.'
                        : 'Upload a standalone video with thumbnail or attach a video guide to an existing content item.'}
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
                          <span>Upload First Video</span>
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
                      {/* Thumbnail Preview */}
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => setPlayingItem(item)}
                          title="Play video"
                          className="relative group w-28 h-16 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-900 flex items-center justify-center cursor-pointer shrink-0"
                        >
                          {item.thumbnail_url ? (
                            <img
                              src={item.thumbnail_url}
                              alt={title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-neutral-400">
                              <ImageIcon className="w-4 h-4 mb-0.5" />
                              <span className="text-[9px]">No thumb</span>
                            </div>
                          )}
                          <div className="absolute inset-0 bg-neutral-900/35 group-hover:bg-neutral-900/50 transition-colors flex items-center justify-center">
                            <div className="w-7 h-7 rounded-full bg-white/95 text-orange-600 flex items-center justify-center shadow-sm">
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </div>
                          </div>
                        </button>
                      </td>

                      {/* Title & Transcript */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-neutral-900 leading-snug">
                          {title}
                        </div>
                        {secondaryTitles.length > 0 && (
                          <div
                            className="text-[11px] text-neutral-500 mt-0.5 truncate max-w-[240px]"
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
                              <VideoIcon className="w-3 h-3" />
                              <span>Standalone</span>
                            </span>
                            {item.content_items?.slug && (
                              <p
                                className="text-[11px] text-neutral-500 font-mono truncate max-w-[190px]"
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
                              className="text-[11px] text-neutral-600 font-medium truncate max-w-[200px]"
                              title={item.content_items?.slug || item.content_id}
                            >
                              {item.content_items?.slug || item.content_id}
                            </p>
                          </div>
                        )}
                      </td>

                      {/* Format */}
                      <td className="py-3.5 px-4">
                        {item.content_items?.video_format === 'short' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200/80 whitespace-nowrap">
                            Short (Reels)
                          </span>
                        ) : item.content_items?.video_format === 'long' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
                            Long Video
                          </span>
                        ) : (
                          <span className="text-[11px] text-neutral-400">—</span>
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

                      {/* Playback */}
                      <td className="py-3.5 px-4">
                        {item.media_url ? (
                          <button
                            type="button"
                            onClick={() => setPlayingItem(item)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200/80 rounded-lg transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Play Video</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-neutral-400">No URL</span>
                        )}
                      </td>

                      {/* Public URLs */}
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
                            title="Open video file in new tab"
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-md transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>

                          {item.thumbnail_url && (
                            <a
                              href={item.thumbnail_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open thumbnail image in new tab"
                              className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-md transition-colors"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        {objectKey && (
                          <p
                            className="text-[10px] text-neutral-400 font-mono truncate max-w-[165px] mt-1"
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
                            title="Edit video details or replace video/thumbnail"
                            className="inline-flex items-center justify-center p-2 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(item)}
                            title="Delete video and thumbnail from R2 and database"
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
                {(currentPage - 1) * VIDEO_PAGE_SIZE + 1}
              </span>{' '}
              to{' '}
              <span className="font-semibold text-neutral-900">
                {Math.min(currentPage * VIDEO_PAGE_SIZE, totalCount)}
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

      {/* Upload / Edit Video Modal */}
      <VideoUploadModal
        isOpen={isUploadModalOpen}
        editItem={editingItem}
        onClose={closeUploadModal}
        onSuccess={() => {
          fetchVideoStats();
          if (!editingItem && currentPage !== 1) {
            setCurrentPage(1);
          } else {
            fetchVideoMedia(true);
          }
        }}
      />

      {/* Bulk Video Upload Modal */}
      <BulkVideoUploadModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        onSuccess={() => {
          fetchVideoStats();
          if (currentPage !== 1) {
            setCurrentPage(1);
          } else {
            fetchVideoMedia(true);
          }
        }}
      />

      {/* Video Playback Modal */}
      {playingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-3xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="min-w-0 pr-4">
                <h3 className="text-sm font-semibold text-neutral-900 truncate">
                  {getDisplayTitle(playingItem)}
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {playingItem.content_items?.video_format === 'short'
                    ? 'Short (Reels) · '
                    : playingItem.content_items?.video_format === 'long'
                    ? 'Long Video · '
                    : ''}
                  Language: {(playingItem.language || '').toUpperCase()} · Duration:{' '}
                  {formatDuration(playingItem.duration_seconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlayingItem(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-black flex items-center justify-center">
              <video
                controls
                autoPlay
                playsInline
                poster={playingItem.thumbnail_url || undefined}
                src={playingItem.media_url}
                className="w-full max-h-[68vh] object-contain"
              />
            </div>

            <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono text-neutral-500 truncate">
                {playingItem.media_url}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyUrl(playingItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlayingItem(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                    Delete Video & Thumbnail
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Removes objects from Cloudflare R2 and database metadata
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
                      ? 'Standalone Video'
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
                  <span className="text-neutral-500 block mb-0.5">Video R2 Key:</span>
                  <code className="block text-[11px] text-neutral-800 bg-white px-2 py-1 rounded border border-neutral-200 break-all">
                    {extractR2ObjectKey(deleteTarget.media_url) || deleteTarget.media_url}
                  </code>
                </div>
                {deleteTarget.thumbnail_url && (
                  <div className="pt-1 border-t border-neutral-200/70">
                    <span className="text-neutral-500 block mb-0.5">Thumbnail R2 Key:</span>
                    <code className="block text-[11px] text-neutral-800 bg-white px-2 py-1 rounded border border-neutral-200 break-all">
                      {extractR2ObjectKey(deleteTarget.thumbnail_url) || deleteTarget.thumbnail_url}
                    </code>
                  </div>
                )}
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
                    <span>Delete Video</span>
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

export default Video;
