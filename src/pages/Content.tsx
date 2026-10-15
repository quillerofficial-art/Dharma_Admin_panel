import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { ContentItemWithDetails, ContentType, ContentStatus } from '../types';
import {
  Plus,
  Search,
  Filter,
  RefreshCw,
  Edit,
  Trash2,
  BookOpen,
  Scroll,
  HelpCircle,
  Sparkles,
  Sun,
  Flower2,
  Compass,
  BookMarked,
  CircleDot,
  Landmark,
  AlertCircle,
  Calendar,
  Layers,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  UploadCloud,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { DeleteConfirmationModal } from '../components/DeleteConfirmationModal';

interface CategoryOption {
  id: string;
  slug: string;
  name_en?: string | null;
  name_hi?: string | null;
}

export const Content: React.FC = () => {
  const navigate = useNavigate();

  // Data states
  const [contentList, setContentList] = useState<ContentItemWithDetails[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 10;

  // Delete modal states
  const [itemToDelete, setItemToDelete] = useState<ContentItemWithDetails | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load available categories for filter dropdown
  useEffect(() => {
    const loadCategories = async () => {
      try {
        const { data, error: catError } = await supabase
          .from('categories')
          .select('id, slug, name_en, name_hi')
          .order('sort_order', { ascending: true });

        if (catError) {
          console.warn('Could not load categories for filter:', catError);
        } else if (data) {
          setCategories(data);
        }
      } catch (err) {
        console.warn('Error fetching categories:', err);
      }
    };
    loadCategories();
  }, []);

  // Fetch content items
  const fetchContent = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Base query
      let query = supabase
        .from('content_items')
        .select(
          `
          id,
          type,
          slug,
          status,
          published_at,
          reading_time_minutes,
          sort_order,
          is_multi_scene,
          created_at,
          updated_at,
          category_id,
          subtopic_id,
          categories:category_id (
            id,
            slug,
            name_en,
            name_hi
          ),
          content_translations (
            id,
            language,
            title,
            short_intro
          )
        `,
          { count: 'exact' }
        );

      // Apply Type Filter
      if (selectedType !== 'all') {
        query = query.eq('type', selectedType);
      }

      // Apply Status Filter
      if (selectedStatus !== 'all') {
        query = query.eq('status', selectedStatus);
      }

      // Apply Category Filter
      if (selectedCategory !== 'all') {
        query = query.eq('category_id', selectedCategory);
      }

      // Apply Search Filter
      if (debouncedSearch) {
        // Find content_ids matching title in content_translations
        const { data: matchedTranslations } = await supabase
          .from('content_translations')
          .select('content_id')
          .ilike('title', `%${debouncedSearch}%`);

        const matchedIds = matchedTranslations?.map((t) => t.content_id) || [];

        if (matchedIds.length > 0) {
          query = query.or(`slug.ilike.%${debouncedSearch}%,id.in.(${matchedIds.join(',')})`);
        } else {
          query = query.ilike('slug', `%${debouncedSearch}%`);
        }
      }

      // Order and Pagination
      const from = (currentPage - 1) * pageSize;
      const to = from + pageSize - 1;

      query = query
        .order('created_at', { ascending: false })
        .range(from, to);

      const { data, count, error: fetchErr } = await query;

      if (fetchErr) {
        throw fetchErr;
      }

      setContentList((data as unknown as ContentItemWithDetails[]) || []);
      setTotalCount(count || 0);
    } catch (err: any) {
      console.error('Error fetching content items:', err);
      setError(err.message || 'Failed to load content items from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [currentPage, debouncedSearch, selectedType, selectedStatus, selectedCategory]);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  // Helper to get display title with English fallback
  const getTitle = (item: ContentItemWithDetails): string => {
    const translations = item.content_translations || [];
    if (translations.length === 0) return item.slug;

    const en = translations.find((t) => t.language === 'en');
    if (en?.title?.trim()) return en.title.trim();

    const hi = translations.find((t) => t.language === 'hi');
    if (hi?.title?.trim()) return hi.title.trim();

    const mr = translations.find((t) => t.language === 'mr');
    if (mr?.title?.trim()) return mr.title.trim();

    const anyTitle = translations.find((t) => t.title?.trim());
    return anyTitle?.title?.trim() || item.slug;
  };

  // Helper for available language badges
  const getLanguages = (item: ContentItemWithDetails): string[] => {
    const translations = item.content_translations || [];
    const langs = new Set<string>();
    translations.forEach((t) => {
      if (t.title?.trim() || t.body?.trim()) {
        langs.add(t.language.toUpperCase());
      }
    });
    return Array.from(langs);
  };

  // Category label helper
  const getCategoryName = (item: ContentItemWithDetails): string => {
    if (item.categories) {
      return item.categories.name_en || item.categories.slug || '—';
    }
    const found = categories.find((c) => c.id === item.category_id);
    return found?.name_en || found?.slug || 'General';
  };

  // Delete handler
  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return;
    try {
      setIsDeleting(true);
      const { error: delError } = await supabase
        .from('content_items')
        .delete()
        .eq('id', itemToDelete.id);

      if (delError) throw delError;

      toast.success('Content item deleted successfully');
      setItemToDelete(null);
      fetchContent();
    } catch (err: any) {
      console.error('Failed to delete content:', err);
      toast.error(err.message || 'Failed to delete content item');
    } finally {
      setIsDeleting(false);
    }
  };

  // Type badge styling & icon
  const renderTypeBadge = (type: string) => {
    switch (type.toLowerCase()) {
      case 'question':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-50 text-violet-800 border border-violet-200/80">
            <HelpCircle className="w-3 h-3 text-violet-600" />
            Question
          </span>
        );
      case 'shloka':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
            <Scroll className="w-3 h-3 text-amber-600" />
            Shloka
          </span>
        );
      case 'story':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200/80">
            <BookOpen className="w-3 h-3 text-indigo-600" />
            Story
          </span>
        );
      case 'deity':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200/80">
            <Sparkles className="w-3 h-3 text-rose-600" />
            Deity
          </span>
        );
      case 'festival':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-800 border border-orange-200/80">
            <Sun className="w-3 h-3 text-orange-600" />
            Festival
          </span>
        );
      case 'tradition':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80">
            <Flower2 className="w-3 h-3 text-emerald-600" />
            Tradition
          </span>
        );
      case 'philosophy':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200/80">
            <Compass className="w-3 h-3 text-teal-600" />
            Philosophy
          </span>
        );
      case 'scripture':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200/80">
            <BookMarked className="w-3 h-3 text-blue-600" />
            Scripture
          </span>
        );
      case 'symbol':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-50 text-cyan-800 border border-cyan-200/80">
            <CircleDot className="w-3 h-3 text-cyan-600" />
            Symbol
          </span>
        );
      case 'temple':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-800 border border-purple-200/80">
            <Landmark className="w-3 h-3 text-purple-600" />
            Temple
          </span>
        );
      case 'discovery':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-yellow-50 text-yellow-800 border border-yellow-200/80">
            <Sparkles className="w-3 h-3 text-yellow-600" />
            Discovery
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200 capitalize">
            {type}
          </span>
        );
    }
  };

  // Status badge styling
  const renderStatusBadge = (status: string, publishedAt?: string | null) => {
    const isScheduled =
      status === 'published' && publishedAt && new Date(publishedAt).getTime() > Date.now();

    if (isScheduled) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
          Scheduled
        </span>
      );
    }

    switch (status) {
      case 'published':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            Published
          </span>
        );
      case 'draft':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-neutral-100 text-neutral-700 border border-neutral-200">
            Draft
          </span>
        );
      case 'archived':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            Archived
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-neutral-100 text-neutral-700">
            {status}
          </span>
        );
    }
  };

  // Date formatter
  const formatDate = (dateString?: string | null) => {
    if (!dateString) return '—';
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateString;
    }
  };

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div className="space-y-6">
      {/* Header & Create Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Content Management
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Browse, filter, create, and manage shlokas, stories, scriptures, deities, and sacred topics.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchContent}
            disabled={loading}
            className="p-2 text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
            title="Refresh list"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <Link
            to="/bulk-import"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer shadow-2xs"
          >
            <UploadCloud className="w-3.5 h-3.5 text-orange-600" />
            <span>Bulk Import</span>
          </Link>

          <Link
            to="/content/new"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Content</span>
          </Link>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col lg:flex-row gap-3 items-center justify-between">
        {/* Search */}
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title or slug..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {/* Type Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Type:</span>
            <select
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Types</option>
              <option value="question">Question</option>
              <option value="shloka">Shloka</option>
              <option value="story">Story</option>
              <option value="deity">Deity</option>
              <option value="festival">Festival</option>
              <option value="tradition">Tradition</option>
              <option value="philosophy">Philosophy</option>
              <option value="scripture">Scripture</option>
              <option value="symbol">Symbol</option>
              <option value="temple">Temple</option>
              <option value="discovery">Discovery</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Status:</span>
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {/* Category Filter */}
          {categories.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-neutral-400 font-medium">Category:</span>
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setCurrentPage(1);
                }}
                className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer max-w-[140px] truncate"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_en || c.slug}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Reset Filters */}
          {(selectedType !== 'all' || selectedStatus !== 'all' || selectedCategory !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSelectedType('all');
                setSelectedStatus('all');
                setSelectedCategory('all');
                setSearchQuery('');
                setCurrentPage(1);
              }}
              className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-1 rounded cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={fetchContent}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Content Table Container */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4 w-28">Type</th>
                <th className="py-3.5 px-4">Title & Slug</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Languages</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Published At</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-100">
              {/* Loading Skeletons */}
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-4 px-4">
                      <div className="h-5 w-16 bg-neutral-200 rounded-full" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-48 bg-neutral-200 rounded mb-1.5" />
                      <div className="h-3 w-28 bg-neutral-100 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-20 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-16 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-5 w-16 bg-neutral-200 rounded" />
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
              {!loading && contentList.length > 0 &&
                contentList.map((item) => {
                  const displayTitle = getTitle(item);
                  const availableLanguages = getLanguages(item);

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-neutral-50/60 transition-colors group"
                    >
                      {/* Type */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderTypeBadge(item.type)}
                      </td>

                      {/* Title & Slug */}
                      <td className="py-4 px-4">
                        <Link
                          to={`/content/${item.id}/edit`}
                          className="font-semibold text-neutral-900 hover:text-orange-600 transition-colors block text-sm leading-tight"
                        >
                          {displayTitle}
                        </Link>
                        <span className="font-mono text-[11px] text-neutral-400 block mt-0.5 truncate max-w-xs">
                          /{item.slug}
                        </span>
                      </td>

                      {/* Category */}
                      <td className="py-4 px-4 text-neutral-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs">
                          <Layers className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{getCategoryName(item)}</span>
                        </div>
                      </td>

                      {/* Languages */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          {availableLanguages.length > 0 ? (
                            availableLanguages.map((lang) => (
                              <span
                                key={lang}
                                className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-neutral-100 text-neutral-600 border border-neutral-200"
                              >
                                {lang}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-neutral-400">None</span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderStatusBadge(item.status, item.published_at)}
                      </td>

                      {/* Published At */}
                      <td className="py-4 px-4 text-neutral-500 whitespace-nowrap text-xs">
                        {formatDate(item.published_at)}
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            to={`/content/${item.id}/edit`}
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Content"
                          >
                            <Edit className="w-4 h-4" />
                          </Link>

                          <button
                            type="button"
                            onClick={() => setItemToDelete(item)}
                            className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Content"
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
        {!loading && contentList.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto mb-3 border border-orange-200/80">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900">
              {searchQuery || selectedType !== 'all' || selectedStatus !== 'all' || selectedCategory !== 'all'
                ? 'No matching content items'
                : 'No content items created yet'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
              {searchQuery || selectedType !== 'all' || selectedStatus !== 'all' || selectedCategory !== 'all'
                ? 'Try adjusting your search terms or filters to find what you are looking for.'
                : 'Begin building the Dharma Hindu learning repository by adding your first shloka, story, or sacred topic.'}
            </p>
            <div className="mt-4">
              <Link
                to="/content/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create New Content</span>
              </Link>
            </div>
          </div>
        )}

        {/* Pagination Bar */}
        {totalCount > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
            <div>
              Showing{' '}
              <span className="font-semibold text-neutral-900">
                {(currentPage - 1) * pageSize + 1}
              </span>{' '}
              to{' '}
              <span className="font-semibold text-neutral-900">
                {Math.min(currentPage * pageSize, totalCount)}
              </span>{' '}
              of <span className="font-semibold text-neutral-900">{totalCount}</span> entries
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1 || loading}
                className="p-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="px-2 py-1 font-medium text-neutral-700">
                Page {currentPage} of {totalPages || 1}
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages || loading}
                className="p-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={!!itemToDelete}
        title="Delete Content Item"
        itemName={itemToDelete ? getTitle(itemToDelete) : ''}
        itemType={itemToDelete ? itemToDelete.type : 'content item'}
        isDeleting={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
};

export default Content;
