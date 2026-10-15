import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  FolderTree,
  ArrowRight,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Category } from '../types';
import toast from 'react-hot-toast';
import { CategoryModal } from '../components/CategoryModal';
import { DeleteConfirmationModal } from '../components/DeleteConfirmationModal';

export const Categories: React.FC = () => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [categoryToEdit, setCategoryToEdit] = useState<Category | null>(null);

  // Delete modal states
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Subtopic counts map (category_id -> count)
  const [subtopicCounts, setSubtopicCounts] = useState<Record<string, number>>({});

  const fetchCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch categories
      let query = supabase
        .from('categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name_en', { ascending: true });

      if (statusFilter === 'active') {
        query = query.eq('is_active', true);
      } else if (statusFilter === 'inactive') {
        query = query.eq('is_active', false);
      }

      const { data, error: catError } = await query;

      if (catError) {
        throw catError;
      }

      setCategories((data as Category[]) || []);

      // Also fetch subtopic counts for each category
      const { data: subtopicsData } = await supabase
        .from('subtopics')
        .select('category_id');

      if (subtopicsData) {
        const counts: Record<string, number> = {};
        subtopicsData.forEach((st) => {
          if (st.category_id) {
            counts[st.category_id] = (counts[st.category_id] || 0) + 1;
          }
        });
        setSubtopicCounts(counts);
      }
    } catch (err: any) {
      console.error('Error fetching categories:', err);
      setError(err.message || 'Failed to load categories from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Client-side search filtering
  const filteredCategories = categories.filter((cat) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      cat.name_en?.toLowerCase().includes(q) ||
      cat.name_hi?.toLowerCase().includes(q) ||
      cat.name_mr?.toLowerCase().includes(q) ||
      cat.slug?.toLowerCase().includes(q)
    );
  });

  const handleOpenAdd = () => {
    setCategoryToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (category: Category) => {
    setCategoryToEdit(category);
    setIsModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!categoryToDelete) return;

    try {
      setIsDeleting(true);
      const { error: delError } = await supabase
        .from('categories')
        .delete()
        .eq('id', categoryToDelete.id);

      if (delError) {
        throw delError;
      }

      toast.success(`Category "${categoryToDelete.name_en}" deleted successfully`);
      setCategoryToDelete(null);
      fetchCategories();
    } catch (err: any) {
      console.error('Failed to delete category:', err);
      toast.error(err.message || 'Failed to delete category');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Navigation Tabs & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              Taxonomy Module
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Categories Management
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Configure root knowledge domains, multilingual titles, and order for Dharma teachings.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/subtopics"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
          >
            <FolderTree className="w-3.5 h-3.5 text-neutral-500" />
            <span>View Subtopics</span>
            <ArrowRight className="w-3 h-3 text-neutral-400" />
          </Link>

          <button
            type="button"
            onClick={fetchCategories}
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
            <span>Add Category</span>
          </button>
        </div>
      </div>

      {/* Module Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-neutral-200/80 -mb-2">
        <Link
          to="/categories"
          className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 border-orange-600 text-orange-600 cursor-pointer"
        >
          <Layers className="w-4 h-4" />
          <span>Categories ({categories.length})</span>
        </Link>
        <Link
          to="/subtopics"
          className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 border-transparent text-neutral-500 hover:text-neutral-800 transition-colors cursor-pointer"
        >
          <FolderTree className="w-4 h-4 text-neutral-400" />
          <span>Subtopics</span>
        </Link>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        {/* Search Input */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name in EN / HI / MR or slug..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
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

          {(searchQuery || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-1 rounded cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={fetchCategories}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Categories Table Container */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4">English Name</th>
                <th className="py-3.5 px-4">Hindi Name</th>
                <th className="py-3.5 px-4">Marathi Name</th>
                <th className="py-3.5 px-4">Slug</th>
                <th className="py-3.5 px-4 text-center">Subtopics</th>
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
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-8 bg-neutral-200 rounded mx-auto" />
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
              {!loading && filteredCategories.length > 0 &&
                filteredCategories.map((cat, idx) => {
                  const subCount = subtopicCounts[cat.id] || 0;
                  return (
                    <tr
                      key={cat.id}
                      className="hover:bg-neutral-50/60 transition-colors group"
                    >
                      {/* Index */}
                      <td className="py-4 px-4 text-center text-neutral-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      {/* English Name */}
                      <td className="py-4 px-4">
                        <span className="font-semibold text-neutral-900 block text-sm">
                          {cat.name_en}
                        </span>
                      </td>

                      {/* Hindi Name */}
                      <td className="py-4 px-4 text-neutral-800 font-medium">
                        {cat.name_hi || <span className="text-neutral-300">—</span>}
                      </td>

                      {/* Marathi Name */}
                      <td className="py-4 px-4 text-neutral-800 font-medium">
                        {cat.name_mr || <span className="text-neutral-300">—</span>}
                      </td>

                      {/* Slug */}
                      <td className="py-4 px-4 font-mono text-neutral-500 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-neutral-100 border border-neutral-200">
                          /{cat.slug}
                        </span>
                      </td>

                      {/* Subtopics Count */}
                      <td className="py-4 px-4 text-center">
                        <Link
                          to={`/subtopics?category=${cat.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 hover:bg-orange-50 text-neutral-700 hover:text-orange-700 border border-neutral-200 transition-colors"
                          title="View subtopics in this category"
                        >
                          <FolderTree className="w-3 h-3" />
                          <span>{subCount}</span>
                        </Link>
                      </td>

                      {/* Sort Order */}
                      <td className="py-4 px-4 text-center font-mono text-neutral-600">
                        {cat.sort_order ?? 0}
                      </td>

                      {/* Active / Inactive Status */}
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        {cat.is_active ? (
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
                            onClick={() => handleOpenEdit(cat)}
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Category"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setCategoryToDelete(cat)}
                            className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Category"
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
        {!loading && filteredCategories.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto mb-3 border border-orange-200/80">
              <Layers className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900">
              {searchQuery || statusFilter !== 'all'
                ? 'No matching categories'
                : 'No categories created yet'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search query or status filter.'
                : 'Create your first knowledge domain (e.g. Epics, Philosophy, Deities) to categorize Dharma content.'}
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Category</span>
              </button>
            </div>
          </div>
        )}

        {/* Table Footer Summary */}
        {!loading && categories.length > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-500">
            <div>
              Total Categories:{' '}
              <span className="font-semibold text-neutral-900">{categories.length}</span>
              {filteredCategories.length !== categories.length && (
                <span className="ml-1 text-neutral-400">
                  ({filteredCategories.length} matching search)
                </span>
              )}
            </div>

            <div className="text-[11px] text-neutral-400">
              Active: {categories.filter((c) => c.is_active).length} | Inactive:{' '}
              {categories.filter((c) => !c.is_active).length}
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Category Modal */}
      <CategoryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchCategories}
        categoryToEdit={categoryToEdit}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={!!categoryToDelete}
        title="Delete Category"
        itemName={categoryToDelete?.name_en || ''}
        itemType="category"
        isDeleting={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setCategoryToDelete(null)}
      />
    </div>
  );
};

export default Categories;
