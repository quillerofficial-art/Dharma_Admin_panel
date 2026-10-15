import React, { useState, useEffect } from 'react';
import { X, Layers, Save, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Subtopic, Category } from '../types';
import toast from 'react-hot-toast';

interface SubtopicModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  subtopicToEdit?: Subtopic | null;
  categories: Category[];
  initialCategoryId?: string;
}

export const SubtopicModal: React.FC<SubtopicModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  subtopicToEdit,
  categories,
  initialCategoryId = '',
}) => {
  const isEdit = !!subtopicToEdit;

  const [categoryId, setCategoryId] = useState<string>('');
  const [nameEn, setNameEn] = useState('');
  const [nameHi, setNameHi] = useState('');
  const [nameMr, setNameMr] = useState('');
  const [slug, setSlug] = useState('');
  const [autoSlug, setAutoSlug] = useState(true);
  const [sortOrder, setSortOrder] = useState<number>(0);
  const [isActive, setIsActive] = useState<boolean>(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const generateSlug = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  useEffect(() => {
    if (subtopicToEdit) {
      setCategoryId(subtopicToEdit.category_id || '');
      setNameEn(subtopicToEdit.name_en || '');
      setNameHi(subtopicToEdit.name_hi || '');
      setNameMr(subtopicToEdit.name_mr || '');
      setSlug(subtopicToEdit.slug || '');
      setAutoSlug(false);
      setSortOrder(subtopicToEdit.sort_order ?? 0);
      setIsActive(subtopicToEdit.is_active ?? true);
      setErrorMessage(null);
    } else {
      setCategoryId(initialCategoryId || (categories.length > 0 ? categories[0].id : ''));
      setNameEn('');
      setNameHi('');
      setNameMr('');
      setSlug('');
      setAutoSlug(true);
      setSortOrder(0);
      setIsActive(true);
      setErrorMessage(null);
    }
  }, [subtopicToEdit, isOpen, initialCategoryId, categories]);

  const handleNameEnChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNameEn(val);
    if (autoSlug && !isEdit) {
      setSlug(generateSlug(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedCatId = categoryId.trim();
    const trimmedEn = nameEn.trim();
    const trimmedHi = nameHi.trim();
    const trimmedMr = nameMr.trim();
    const trimmedSlug = slug.trim().toLowerCase();

    // Validation
    if (!trimmedCatId) {
      setErrorMessage('Please select a parent category.');
      return;
    }
    if (!trimmedEn) {
      setErrorMessage('English name is required.');
      return;
    }
    if (!trimmedHi) {
      setErrorMessage('Hindi name is required.');
      return;
    }
    if (!trimmedMr) {
      setErrorMessage('Marathi name is required.');
      return;
    }
    if (!trimmedSlug) {
      setErrorMessage('Slug is required.');
      return;
    }

    try {
      setIsSubmitting(true);

      // Validate category_id + slug uniqueness against database
      let uniqueQuery = supabase
        .from('subtopics')
        .select('id')
        .eq('category_id', trimmedCatId)
        .eq('slug', trimmedSlug);

      if (isEdit && subtopicToEdit) {
        uniqueQuery = uniqueQuery.neq('id', subtopicToEdit.id);
      }

      const { data: existingSubtopic, error: checkError } = await uniqueQuery.maybeSingle();

      if (checkError) {
        throw checkError;
      }

      if (existingSubtopic) {
        setErrorMessage(
          `A subtopic with the slug "${trimmedSlug}" already exists under the selected category. Please choose a unique slug.`
        );
        setIsSubmitting(false);
        return;
      }

      const payload = {
        category_id: trimmedCatId,
        name_en: trimmedEn,
        name_hi: trimmedHi,
        name_mr: trimmedMr,
        slug: trimmedSlug,
        sort_order: Number(sortOrder) || 0,
        is_active: isActive,
      };

      if (isEdit && subtopicToEdit) {
        const { error: updateError } = await supabase
          .from('subtopics')
          .update(payload)
          .eq('id', subtopicToEdit.id);

        if (updateError) {
          if (updateError.code === '23505') {
            throw new Error(`A subtopic with this slug already exists in this category.`);
          }
          throw updateError;
        }

        toast.success('Subtopic updated successfully');
      } else {
        const { error: insertError } = await supabase
          .from('subtopics')
          .insert([payload]);

        if (insertError) {
          if (insertError.code === '23505') {
            throw new Error(`A subtopic with this slug already exists in this category.`);
          }
          throw insertError;
        }

        toast.success('Subtopic added successfully');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error saving subtopic:', err);
      const msg = err.message || 'Failed to save subtopic. Please try again.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">
                {isEdit ? 'Edit Subtopic' : 'Add New Subtopic'}
              </h2>
              <p className="text-xs text-neutral-500">
                {isEdit ? 'Update subtopic details and language names' : 'Associate a focused learning topic under a category'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4 flex-1">
          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">{errorMessage}</div>
            </div>
          )}

          {/* Category Dropdown */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Parent Category <span className="text-red-500">*</span>
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer"
            >
              <option value="" disabled>
                Select a category...
              </option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name_en} ({cat.slug}) {cat.name_hi ? `— ${cat.name_hi}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Multilingual Names Grid */}
          <div className="space-y-3 bg-neutral-50/70 p-4 rounded-xl border border-neutral-200/80">
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-semibold text-neutral-800 uppercase tracking-wider">
                Language Names <span className="text-red-500">*</span>
              </span>
              <span className="text-[11px] text-neutral-400">All 3 required</span>
            </div>

            {/* English */}
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                English Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={nameEn}
                onChange={handleNameEnChange}
                required
                placeholder="e.g. Bhagavad Gita"
                className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
              />
            </div>

            {/* Hindi */}
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Hindi Name (हिन्दी) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={nameHi}
                onChange={(e) => setNameHi(e.target.value)}
                required
                placeholder="उदा. श्रीमद्भगवद्गीता"
                className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-sans"
              />
            </div>

            {/* Marathi */}
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Marathi Name (मराठी) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={nameMr}
                onChange={(e) => setNameMr(e.target.value)}
                required
                placeholder="उदा. श्रीमद्भगवद्गीता"
                className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-sans"
              />
            </div>
          </div>

          {/* Slug */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-neutral-700">
                Slug <span className="text-red-500">*</span>
              </label>
              {!isEdit && (
                <button
                  type="button"
                  onClick={() => setAutoSlug(!autoSlug)}
                  className="text-[11px] text-orange-600 hover:text-orange-700 font-medium cursor-pointer"
                >
                  {autoSlug ? 'Auto-syncing from English' : 'Manual slug'}
                </button>
              )}
            </div>
            <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/20 focus-within:border-orange-500 overflow-hidden">
              <span className="px-3 py-2 text-xs text-neutral-400 bg-neutral-100 border-r border-neutral-200 select-none font-mono">
                /
              </span>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setAutoSlug(false);
                  setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'));
                }}
                required
                placeholder="e.g. bhagavad-gita"
                className="w-full px-3 py-2 text-xs bg-transparent text-neutral-800 focus:outline-none font-mono"
              />
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              Unique identifier within the parent category.
            </p>
          </div>

          {/* Sort Order & Active Status */}
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Sort Order
              </label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 0)}
                className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
              />
              <p className="text-[10px] text-neutral-400 mt-1">Ascending display order</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Status
              </label>
              <div className="h-9 flex items-center">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 text-orange-600 rounded border-neutral-300 focus:ring-orange-500"
                  />
                  <span className="text-xs font-semibold text-neutral-800">
                    {isActive ? (
                      <span className="text-emerald-700">Active</span>
                    ) : (
                      <span className="text-neutral-500">Inactive</span>
                    )}
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Form Actions */}
          <div className="pt-4 border-t border-neutral-200/80 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Subtopic'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
