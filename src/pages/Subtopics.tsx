import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FolderTree,
  Layers,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  Filter,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Subtopic, Category } from '../types';
import toast from 'react-hot-toast';
import { SubtopicModal } from '../components/SubtopicModal';
import { DeleteConfirmationModal } from '../components/DeleteConfirmationModal';

export const Subtopics: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryFilterParam = searchParams.get('category') || 'all';

  const [subtopics, setSubtopics] = useState<Subtopic[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(categoryFilterParam);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [subtopicToEdit, setSubtopicToEdit] = useState<Subtopic | null>(null);

  // Delete modal states
  const [subtopicToDelete, setSubtopicToDelete] = useState<Subtopic | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Load Categories for Filter Dropdown
  useEffect(() => {
    const fetchCategoriesList = async () => {
      try {
        const { data, error: catError } = await supabase
          .from('categories')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('name_en', { ascending: true });

        if (catError) throw catError;
        setCategories((data as Category[]) || []);
      } catch (err: any) {
        console.warn('Error loading categories for subtopics filter:', err);
      }
    };
    fetchCategoriesList();
  }, []);

  // Sync state if URL query param changes
  useEffect(() => {
    const param = searchParams.get('category') || 'all';
    setSelectedCategory(param);
  }, [searchParams]);

  // Fetch Subtopics
  const fetchSubtopics = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      let query = supabase
        .from('subtopics')
        .select(`
          id,
          category_id,
          slug,
          name_en,
          name_hi,
          name_mr,
          sort_order,
          is_active,
          created_at,
          categories:category_id (
            id,
            slug,
            name_en,
            name_hi,
            name_mr
          )
        `)
        .order('sort_order', { ascending: true })
        .order('name_en', { ascending: true });

      // Apply category filter
      if (selectedCategory !== 'all') {
        query = query.eq('category_id', selectedCategory);
      }

      // Apply status filter
      if (statusFilter === 'active') {
        query = query.eq('is_active', true);
      } else if (statusFilter === 'inactive') {
        query = query.eq('is_active', false);
      }

      const { data, error: subError } = await query;

      if (subError) throw subError;

      setSubtopics((data as unknown as Subtopic[]) || []);
    } catch (err: any) {
      console.error('Error fetching subtopics:', err);
      setError(err.message || 'Failed to load subtopics from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, statusFilter]);

  useEffect(() => {
    fetchSubtopics();
  }, [fetchSubtopics]);

  // Client-side search
  const filteredSubtopics = subtopics.filter((st) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      st.name_en?.toLowerCase().includes(q) ||
      st.name_hi?.toLowerCase().includes(q) ||
      st.name_mr?.toLowerCase().includes(q) ||
      st.slug?.toLowerCase().includes(q) ||
      st.categories?.name_en?.toLowerCase().includes(q)
    );
  });

  const handleCategoryFilterChange = (catId: string) => {
    setSelectedCategory(catId);
    if (catId === 'all') {
      searchParams.delete('category');
      setSearchParams(searchParams);
    } else {
      setSearchParams({ category: catId });
    }
  };

  const handleOpenAdd = () => {
    setSubtopicToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (st: Subtopic) => {
    setSubtopicToEdit(st);
    setIsModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!subtopicToDelete) return;

    try {
      setIsDeleting(true);
      const { error: delError } = await supabase
        .from('subtopics')
        .delete()
        .eq('id', subtopicToDelete.id);

      if (delError) throw delError;

      toast.success(`Subtopic "${subtopicToDelete.name_en}" deleted successfully`);
      setSubtopicToDelete(null);
      fetchSubtopics();
    } catch (err: any) {
      console.error('Failed to delete subtopic:', err);
      toast.error(err.message || 'Failed to delete subtopic');
    } finally {
      setIsDeleting(false);
    }
  };

  const selectedCategoryObj = categories.find((c) => c.id === selectedCategory);

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              Taxonomy Module
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Subtopics Management
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Manage hierarchical learning topics, scriptures, and philosophical treatises under categories.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/categories"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-neutral-500" />
            <span>Manage Categories</span>
          </Link>

          <button
            type="button"
            onClick={fetchSubtopics}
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
            <span>Add Subtopic</span>
          </button>
        </div>
      </div>

      {/* Module Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-neutral-200/80 -mb-2">
        <Link
          to="/categories"
          className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 border-transparent text-neutral-500 hover:text-neutral-800 transition-colors cursor-pointer"
        >
          <Layers className="w-4 h-4 text-neutral-400" />
          <span>Categories ({categories.length})</span>
        </Link>
        <Link
          to="/subtopics"
          className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 border-orange-600 text-orange-600 cursor-pointer"
        >
          <FolderTree className="w-4 h-4" />
          <span>Subtopics ({subtopics.length})</span>
        </Link>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col lg:flex-row gap-3 items-center justify-between">
        {/* Search */}
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by subtopic name or slug..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {/* Category Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Category:</span>
            <select
              value={selectedCategory}
              onChange={(e) => handleCategoryFilterChange(e.target.value)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer max-w-[200px] truncate"
            >
              <option value="all">All Categories ({categories.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_en} ({c.slug})
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-400 font-medium">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          {/* Reset button */}
          {(searchQuery || selectedCategory !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                handleCategoryFilterChange('all');
                setStatusFilter('all');
              }}
              className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-1 rounded cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Active Filter Notice if filtered by category */}
      {selectedCategory !== 'all' && selectedCategoryObj && (
        <div className="p-3 bg-orange-50/70 border border-orange-200/80 rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="text-orange-800 font-medium">
              Showing subtopics under category:
            </span>
            <span className="font-bold text-orange-950 px-2 py-0.5 rounded bg-orange-100 border border-orange-300">
              {selectedCategoryObj.name_en} ({selectedCategoryObj.slug})
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleCategoryFilterChange('all')}
            className="text-orange-700 hover:text-orange-900 font-semibold cursor-pointer underline text-[11px]"
          >
            Clear Filter
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={fetchSubtopics}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Subtopics Table Container */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4">English Name</th>
                <th className="py-3.5 px-4">Hindi Name</th>
                <th className="py-3.5 px-4">Marathi Name</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Slug</th>
                <th className="py-3.5 px-4 text-center">Sort Order</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-100">
              {/* Loading Skeletons */}
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-4 bg-neutral-200 rounded mx-auto" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-36 bg-neutral-200 rounded mb-1" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-32 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-32 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-28 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-24 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-8 bg-neutral-200 rounded mx-auto" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-5 w-16 bg-neutral-200 rounded-full mx-auto" />
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="h-6 w-12 bg-neutral-200 rounded ml-auto" />
                    </td>
                  </tr>
                ))}

              {/* Data Rows */}
              {!loading && filteredSubtopics.length > 0 &&
                filteredSubtopics.map((st, idx) => {
                  return (
                    <tr
                      key={st.id}
                      className="hover:bg-neutral-50/60 transition-colors group"
                    >
                      {/* Index */}
                      <td className="py-4 px-4 text-center text-neutral-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      {/* English Name */}
                      <td className="py-4 px-4">
                        <span className="font-semibold text-neutral-900 block text-sm">
                          {st.name_en}
                        </span>
                      </td>

                      {/* Hindi Name */}
                      <td className="py-4 px-4 text-neutral-800 font-medium">
                        {st.name_hi || <span className="text-neutral-300">—</span>}
                      </td>

                      {/* Marathi Name */}
                      <td className="py-4 px-4 text-neutral-800 font-medium">
                        {st.name_mr || <span className="text-neutral-300">—</span>}
                      </td>

                      {/* Category Badge */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
                          <Layers className="w-3 h-3 text-orange-600" />
                          <span>
                            {st.categories?.name_en || st.categories?.slug || 'Category'}
                          </span>
                        </span>
                      </td>

                      {/* Slug */}
                      <td className="py-4 px-4 font-mono text-neutral-500 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-neutral-100 border border-neutral-200">
                          /{st.slug}
                        </span>
                      </td>

                      {/* Sort Order */}
                      <td className="py-4 px-4 text-center font-mono text-neutral-600">
                        {st.sort_order ?? 0}
                      </td>

                      {/* Active / Inactive Status */}
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        {st.is_active ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-600 border border-neutral-200">
                            <XCircle className="w-3 h-3 text-neutral-400" />
                            <span>Inactive</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(st)}
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Subtopic"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setSubtopicToDelete(st)}
                            className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Subtopic"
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
        {!loading && filteredSubtopics.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto mb-3 border border-orange-200/80">
              <FolderTree className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900">
              {searchQuery || selectedCategory !== 'all' || statusFilter !== 'all'
                ? 'No matching subtopics'
                : 'No subtopics created yet'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
              {searchQuery || selectedCategory !== 'all' || statusFilter !== 'all'
                ? 'Try adjusting your search query or category filter.'
                : 'Add subtopics under categories (e.g. Bhagavad Gita, Mahabharata, Upanishads) to organize content.'}
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Subtopic</span>
              </button>
            </div>
          </div>
        )}

        {/* Table Footer Summary */}
        {!loading && subtopics.length > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-500">
            <div>
              Total Subtopics:{' '}
              <span className="font-semibold text-neutral-900">{subtopics.length}</span>
              {filteredSubtopics.length !== subtopics.length && (
                <span className="ml-1 text-neutral-400">
                  ({filteredSubtopics.length} matching search)
                </span>
              )}
            </div>

            <div className="text-[11px] text-neutral-400">
              Active: {subtopics.filter((s) => s.is_active).length} | Inactive:{' '}
              {subtopics.filter((s) => !s.is_active).length}
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Subtopic Modal */}
      <SubtopicModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchSubtopics}
        subtopicToEdit={subtopicToEdit}
        categories={categories}
        initialCategoryId={selectedCategory !== 'all' ? selectedCategory : ''}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={!!subtopicToDelete}
        title="Delete Subtopic"
        itemName={subtopicToDelete?.name_en || ''}
        itemType="subtopic"
        isDeleting={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setSubtopicToDelete(null)}
      />
    </div>
  );
};

export default Subtopics;
