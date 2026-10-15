import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  Layers,
  ArrowRight,
  Filter,
  Eye,
  HelpCircle,
  Scroll,
  BookOpen,
  Sun,
  Flower2,
  Compass,
  BookMarked,
  CircleDot,
  Landmark,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { FeaturedContentItem, FeaturedSection, FeaturedLanguage } from '../types';
import toast from 'react-hot-toast';
import { FeaturedModal } from '../components/FeaturedModal';
import { DeleteConfirmationModal } from '../components/DeleteConfirmationModal';

interface ContentTranslationRow {
  language: string;
  title: string;
  short_intro?: string | null;
}

interface ContentItemRow {
  id: string;
  type: string;
  slug: string;
  status: string;
  content_translations?: ContentTranslationRow[];
}

export const Featured: React.FC = () => {
  const [featuredItems, setFeaturedItems] = useState<FeaturedContentItem[]>([]);
  const [contentMap, setContentMap] = useState<Record<string, ContentItemRow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSection, setSelectedSection] = useState<'all' | FeaturedSection>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<'all' | FeaturedLanguage>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'live' | 'scheduled' | 'expired' | 'inactive'>('all');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [itemToEdit, setItemToEdit] = useState<FeaturedContentItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<FeaturedContentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Fetch featured items and corresponding content items
  const fetchFeaturedItems = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // 1. Fetch featured_content records
      let query = supabase
        .from('featured_content')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });

      if (selectedSection !== 'all') {
        query = query.eq('section', selectedSection);
      }
      if (selectedLanguage !== 'all') {
        query = query.eq('language', selectedLanguage);
      }

      const { data: featuredData, error: featError } = await query;

      if (featError) throw featError;

      const rawItems = (featuredData as FeaturedContentItem[]) || [];
      setFeaturedItems(rawItems);

      // 2. Fetch related content_items with translations
      const contentIds = Array.from(new Set(rawItems.map((f) => f.content_id).filter(Boolean)));

      if (contentIds.length > 0) {
        const { data: contentsData, error: contentsError } = await supabase
          .from('content_items')
          .select(`
            id,
            type,
            slug,
            status,
            content_translations (
              language,
              title,
              short_intro
            )
          `)
          .in('id', contentIds);

        if (!contentsError && contentsData) {
          const map: Record<string, ContentItemRow> = {};
          contentsData.forEach((c: any) => {
            map[c.id] = c;
          });
          setContentMap(map);
        }
      } else {
        setContentMap({});
      }
    } catch (err: any) {
      console.error('Error fetching featured content:', err);
      setError(err.message || 'Failed to load featured content from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [selectedSection, selectedLanguage]);

  useEffect(() => {
    fetchFeaturedItems();
  }, [fetchFeaturedItems]);

  // Compute status for an item based on the required time window logic:
  // - active_from IS NULL OR active_from <= now
  // - active_to IS NULL OR active_to >= now
  // - is_active = true
  const computeItemStatus = (item: FeaturedContentItem): 'live' | 'scheduled' | 'expired' | 'inactive' => {
    if (!item.is_active) {
      return 'inactive';
    }

    const now = Date.now();

    if (item.active_from && new Date(item.active_from).getTime() > now) {
      return 'scheduled';
    }

    if (item.active_to && new Date(item.active_to).getTime() < now) {
      return 'expired';
    }

    return 'live';
  };

  // Helper to extract title in selected language, fallback to 'en', or first available
  const getResolvedTitle = (item: FeaturedContentItem): string => {
    const content = contentMap[item.content_id];
    if (!content) return 'Loading title...';

    const translations = content.content_translations || [];

    // 1. Match item.language
    const matchLang = translations.find((t) => t.language.toLowerCase() === item.language.toLowerCase());
    if (matchLang && matchLang.title.trim()) return matchLang.title;

    // 2. Fallback to English
    const fallbackEn = translations.find((t) => t.language.toLowerCase() === 'en');
    if (fallbackEn && fallbackEn.title.trim()) return fallbackEn.title;

    // 3. Fallback to first available translation
    if (translations[0] && translations[0].title.trim()) return translations[0].title;

    // 4. Final fallback to slug
    return content.slug || item.content_id;
  };

  // Helper for content type
  const getResolvedType = (item: FeaturedContentItem): string => {
    const content = contentMap[item.content_id];
    return content?.type || 'shloka';
  };

  // Helper for slug
  const getResolvedSlug = (item: FeaturedContentItem): string => {
    const content = contentMap[item.content_id];
    return content?.slug || '';
  };

  // Client-side search and status filtering
  const filteredItems = useMemo(() => {
    return featuredItems.filter((item) => {
      // 1. Status Filter
      if (selectedStatus !== 'all') {
        const itemStatus = computeItemStatus(item);
        if (itemStatus !== selectedStatus) return false;
      }

      // 2. Search Query Filter
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const title = getResolvedTitle(item).toLowerCase();
      const slug = getResolvedSlug(item).toLowerCase();
      const type = getResolvedType(item).toLowerCase();
      const section = item.section.toLowerCase();

      return title.includes(q) || slug.includes(q) || type.includes(q) || section.includes(q);
    });
  }, [featuredItems, contentMap, selectedStatus, searchQuery]);

  // Section badge helper
  const renderSectionBadge = (sec: FeaturedSection) => {
    switch (sec) {
      case 'today_discovery':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300">
            <Sparkles className="w-3 h-3 text-amber-600" />
            <span>Today's Discovery</span>
          </span>
        );
      case 'explore_more_today':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
            <Layers className="w-3 h-3 text-indigo-600" />
            <span>Explore More Today</span>
          </span>
        );
      case 'recommended':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            <span>Recommended</span>
          </span>
        );
      case 'popular':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
            <Sun className="w-3 h-3 text-orange-600" />
            <span>Popular</span>
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-neutral-100 text-neutral-700">
            {sec}
          </span>
        );
    }
  };

  // Language badge helper
  const renderLanguageBadge = (lang: FeaturedLanguage) => {
    switch (lang) {
      case 'en':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200 font-mono">
            EN
          </span>
        );
      case 'hi':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-50 text-orange-800 border border-orange-200 font-sans">
            HI (हिन्दी)
          </span>
        );
      case 'mr':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 font-sans">
            MR (मराठी)
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-neutral-100 text-neutral-700 font-mono">
            {String(lang).toUpperCase()}
          </span>
        );
    }
  };

  // Content type badge helper
  const renderContentTypeBadge = (type: string) => {
    switch (type.toLowerCase()) {
      case 'question':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-800 border border-violet-200">
            <HelpCircle className="w-2.5 h-2.5 text-violet-600" />
            Question
          </span>
        );
      case 'shloka':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <Scroll className="w-2.5 h-2.5 text-amber-600" />
            Shloka
          </span>
        );
      case 'story':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
            <BookOpen className="w-2.5 h-2.5 text-indigo-600" />
            Story
          </span>
        );
      case 'deity':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
            <Sparkles className="w-2.5 h-2.5 text-rose-600" />
            Deity
          </span>
        );
      case 'festival':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
            <Sun className="w-2.5 h-2.5 text-orange-600" />
            Festival
          </span>
        );
      case 'tradition':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Flower2 className="w-2.5 h-2.5 text-emerald-600" />
            Tradition
          </span>
        );
      case 'philosophy':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200">
            <Compass className="w-2.5 h-2.5 text-teal-600" />
            Philosophy
          </span>
        );
      case 'scripture':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
            <BookMarked className="w-2.5 h-2.5 text-blue-600" />
            Scripture
          </span>
        );
      case 'symbol':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-50 text-cyan-800 border border-cyan-200">
            <CircleDot className="w-2.5 h-2.5 text-cyan-600" />
            Symbol
          </span>
        );
      case 'temple':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-800 border border-purple-200">
            <Landmark className="w-2.5 h-2.5 text-purple-600" />
            Temple
          </span>
        );
      case 'discovery':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-yellow-50 text-yellow-800 border border-yellow-200">
            <Sparkles className="w-2.5 h-2.5 text-yellow-600" />
            Discovery
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200 capitalize">
            {type}
          </span>
        );
    }
  };

  // Status badge with time window logic
  const renderStatusBadge = (item: FeaturedContentItem) => {
    const status = computeItemStatus(item);

    switch (status) {
      case 'live':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Currently Live</span>
          </span>
        );
      case 'scheduled':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200" title="Future active date">
            <Clock className="w-3 h-3 text-sky-600" />
            <span>Scheduled</span>
          </span>
        );
      case 'expired':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200" title="Passed active_to date">
            <AlertCircle className="w-3 h-3 text-amber-600" />
            <span>Expired</span>
          </span>
        );
      case 'inactive':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-600 border border-neutral-200">
            <XCircle className="w-3 h-3 text-neutral-400" />
            <span>Inactive</span>
          </span>
        );
    }
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return <span className="text-neutral-300">—</span>;
    try {
      const d = new Date(dateStr);
      return (
        <span className="text-[11px] text-neutral-600 font-mono">
          {d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}{' '}
          <span className="text-neutral-400">
            {d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </span>
      );
    } catch {
      return dateStr;
    }
  };

  const handleOpenAdd = () => {
    setItemToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: FeaturedContentItem) => {
    setItemToEdit(item);
    setIsModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return;

    try {
      setIsDeleting(true);
      const { error: delError } = await supabase
        .from('featured_content')
        .delete()
        .eq('id', itemToDelete.id);

      if (delError) throw delError;

      toast.success('Featured content removed successfully');
      setItemToDelete(null);
      fetchFeaturedItems();
    } catch (err: any) {
      console.error('Failed to delete featured content:', err);
      toast.error(err.message || 'Failed to remove featured content');
    } finally {
      setIsDeleting(false);
    }
  };

  // Section counts for metrics cards
  const metrics = useMemo(() => {
    const total = featuredItems.length;
    let live = 0;
    let todayDisc = 0;
    let exploreMore = 0;
    let recommended = 0;
    let popular = 0;

    featuredItems.forEach((it) => {
      if (computeItemStatus(it) === 'live') live++;
      if (it.section === 'today_discovery') todayDisc++;
      if (it.section === 'explore_more_today') exploreMore++;
      if (it.section === 'recommended') recommended++;
      if (it.section === 'popular') popular++;
    });

    return { total, live, todayDisc, exploreMore, recommended, popular };
  }, [featuredItems]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              Curation Engine
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Featured & Today's Discovery
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Curate hero discovery cards, explore sections, recommendations, and popular highlights.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchFeaturedItems}
            disabled={loading}
            className="p-2 text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
            title="Refresh list"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Feature Content</span>
          </button>
        </div>
      </div>

      {/* Metrics Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-neutral-500 font-medium block">Total Curated</span>
          <span className="text-lg font-bold text-neutral-900 mt-0.5 block">{metrics.total}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-emerald-700 font-medium block">Currently Live</span>
          <span className="text-lg font-bold text-emerald-800 mt-0.5 block">{metrics.live}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-amber-700 font-medium block">Today's Discovery</span>
          <span className="text-lg font-bold text-amber-900 mt-0.5 block">{metrics.todayDisc}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-indigo-700 font-medium block">Explore More</span>
          <span className="text-lg font-bold text-indigo-900 mt-0.5 block">{metrics.exploreMore}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs col-span-2 sm:col-span-1">
          <span className="text-[11px] text-orange-700 font-medium block">Recommended / Popular</span>
          <span className="text-lg font-bold text-orange-900 mt-0.5 block">
            {metrics.recommended + metrics.popular}
          </span>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col lg:flex-row gap-3 items-center justify-between">
        {/* Search */}
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search featured items by title or slug..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
        </div>

        {/* Filters Group */}
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {/* Section Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Section:</span>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Sections (4)</option>
              <option value="today_discovery">Today's Discovery</option>
              <option value="explore_more_today">Explore More Today</option>
              <option value="recommended">Recommended</option>
              <option value="popular">Popular</option>
            </select>
          </div>

          {/* Language Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Language:</span>
            <select
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer font-sans"
            >
              <option value="all">All Languages</option>
              <option value="en">English (EN)</option>
              <option value="hi">Hindi (HI)</option>
              <option value="mr">Marathi (MR)</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Status:</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="live">Currently Live Only</option>
              <option value="scheduled">Scheduled Only</option>
              <option value="expired">Expired Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          {/* Reset Filters */}
          {(searchQuery || selectedSection !== 'all' || selectedLanguage !== 'all' || selectedStatus !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedSection('all');
                setSelectedLanguage('all');
                setSelectedStatus('all');
              }}
              className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-1 rounded cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Error State Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={fetchFeaturedItems}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Table Container */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4">Section</th>
                <th className="py-3.5 px-4 text-center">Lang</th>
                <th className="py-3.5 px-4">Content Title</th>
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4 text-center">Sort</th>
                <th className="py-3.5 px-4 text-center">Status Window</th>
                <th className="py-3.5 px-4">Active From</th>
                <th className="py-3.5 px-4">Active To</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-100">
              {/* Loading Skeletons */}
              {loading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-4 px-4">
                      <div className="h-5 w-28 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-8 bg-neutral-200 rounded mx-auto" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-44 bg-neutral-200 rounded mb-1" />
                      <div className="h-3 w-28 bg-neutral-100 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-16 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-6 bg-neutral-200 rounded mx-auto" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-5 w-20 bg-neutral-200 rounded-full mx-auto" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-24 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-24 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="h-6 w-12 bg-neutral-200 rounded ml-auto" />
                    </td>
                  </tr>
                ))}

              {/* Data Rows */}
              {!loading && filteredItems.length > 0 &&
                filteredItems.map((item) => {
                  const title = getResolvedTitle(item);
                  const type = getResolvedType(item);
                  const slug = getResolvedSlug(item);

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-neutral-50/60 transition-colors group"
                    >
                      {/* Section */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderSectionBadge(item.section)}
                      </td>

                      {/* Language */}
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        {renderLanguageBadge(item.language)}
                      </td>

                      {/* Content Title & Slug */}
                      <td className="py-4 px-4 max-w-xs">
                        <Link
                          to={`/content/${item.content_id}/edit`}
                          className="font-semibold text-neutral-900 hover:text-orange-600 transition-colors block truncate"
                          title="Open content in editor"
                        >
                          {title}
                        </Link>
                        {slug && (
                          <span className="text-[11px] font-mono text-neutral-400 block truncate mt-0.5">
                            /{slug}
                          </span>
                        )}
                      </td>

                      {/* Content Type */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderContentTypeBadge(type)}
                      </td>

                      {/* Sort Order */}
                      <td className="py-4 px-4 text-center font-mono text-neutral-600">
                        {item.sort_order ?? 0}
                      </td>

                      {/* Status Badge with Live/Scheduled/Expired computation */}
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        {renderStatusBadge(item)}
                      </td>

                      {/* Active From */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {formatDate(item.active_from)}
                      </td>

                      {/* Active To */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {formatDate(item.active_to)}
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Featured Item"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setItemToDelete(item)}
                            className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Remove from Featured"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {!loading && filteredItems.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto mb-3 border border-orange-200/80">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900">
              {searchQuery || selectedSection !== 'all' || selectedLanguage !== 'all' || selectedStatus !== 'all'
                ? 'No matching featured items'
                : 'No featured items curated yet'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
              {searchQuery || selectedSection !== 'all' || selectedLanguage !== 'all' || selectedStatus !== 'all'
                ? 'Try adjusting your search query, section, or language filters.'
                : 'Highlight daily discovery cards, explore sections, and recommended shlokas for learners.'}
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Feature Content</span>
              </button>
            </div>
          </div>
        )}

        {/* Table Footer Summary */}
        {!loading && featuredItems.length > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-500">
            <div>
              Total Items:{' '}
              <span className="font-semibold text-neutral-900">{featuredItems.length}</span>
              {filteredItems.length !== featuredItems.length && (
                <span className="ml-1 text-neutral-400">
                  ({filteredItems.length} matching filters)
                </span>
              )}
            </div>

            <div className="text-[11px] text-neutral-400">
              Currently Live: <span className="text-emerald-700 font-semibold">{metrics.live}</span> | 
              Scheduled: <span className="font-semibold">{featuredItems.filter((i) => computeItemStatus(i) === 'scheduled').length}</span> | 
              Expired: <span className="font-semibold">{featuredItems.filter((i) => computeItemStatus(i) === 'expired').length}</span>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Featured Modal */}
      <FeaturedModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchFeaturedItems}
        itemToEdit={itemToEdit}
        defaultSection={selectedSection !== 'all' ? selectedSection : 'today_discovery'}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={!!itemToDelete}
        title="Remove From Featured"
        itemName={itemToDelete ? getResolvedTitle(itemToDelete) : ''}
        itemType="featured item"
        isDeleting={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
};

export default Featured;
