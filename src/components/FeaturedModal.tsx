import React, { useState, useEffect } from 'react';
import { X, Sparkles, Save, AlertCircle, Search, Check, ChevronDown, Clock, HelpCircle, Scroll, BookOpen, Sun, Flower2, Compass, BookMarked, CircleDot, Landmark } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { FeaturedContentItem, FeaturedSection, FeaturedLanguage } from '../types';
import toast from 'react-hot-toast';

interface AvailableContent {
  id: string;
  type: string;
  slug: string;
  status: string;
  translations: Record<string, string>; // lang -> title
}

interface FeaturedModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  itemToEdit?: FeaturedContentItem | null;
  defaultSection?: FeaturedSection;
}

export const FeaturedModal: React.FC<FeaturedModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  itemToEdit,
  defaultSection = 'today_discovery',
}) => {
  const isEdit = !!itemToEdit;

  const [section, setSection] = useState<FeaturedSection>(defaultSection);
  const [language, setLanguage] = useState<FeaturedLanguage>('en');
  const [contentId, setContentId] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<number>(0);
  const [activeFrom, setActiveFrom] = useState<string>('');
  const [activeTo, setActiveTo] = useState<string>('');
  const [isActive, setIsActive] = useState<boolean>(true);

  // Content picker states
  const [availableContents, setAvailableContents] = useState<AvailableContent[]>([]);
  const [contentSearchQuery, setContentSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [loadingContents, setLoadingContents] = useState(false);

  // Form submitting / error states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Convert ISO string to datetime-local format (YYYY-MM-DDTHH:mm)
  const toLocalInputValue = (isoStr?: string | null) => {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return '';
    }
  };

  // Convert datetime-local value to ISO string or null
  const toISOStringOrNull = (val: string) => {
    if (!val.trim()) return null;
    try {
      return new Date(val).toISOString();
    } catch {
      return null;
    }
  };

  // Load available content items for picker
  useEffect(() => {
    if (!isOpen) return;

    const fetchAvailable = async () => {
      try {
        setLoadingContents(true);

        const { data: items, error: itemsError } = await supabase
          .from('content_items')
          .select(`
            id,
            type,
            slug,
            status,
            content_translations (
              language,
              title
            )
          `)
          .order('created_at', { ascending: false });

        if (itemsError) throw itemsError;

        const formatted: AvailableContent[] = (items || []).map((it: any) => {
          const transMap: Record<string, string> = {};
          (it.content_translations || []).forEach((tr: any) => {
            if (tr.language && tr.title) {
              transMap[tr.language] = tr.title;
            }
          });

          return {
            id: it.id,
            type: it.type,
            slug: it.slug,
            status: it.status,
            translations: transMap,
          };
        });

        setAvailableContents(formatted);
      } catch (err: any) {
        console.warn('Error loading available content for picker:', err);
      } finally {
        setLoadingContents(false);
      }
    };

    fetchAvailable();
  }, [isOpen]);

  // Initialize or reset form fields
  useEffect(() => {
    if (itemToEdit) {
      setSection(itemToEdit.section);
      setLanguage(itemToEdit.language);
      setContentId(itemToEdit.content_id);
      setSortOrder(itemToEdit.sort_order ?? 0);
      setActiveFrom(toLocalInputValue(itemToEdit.active_from));
      setActiveTo(toLocalInputValue(itemToEdit.active_to));
      setIsActive(itemToEdit.is_active ?? true);
      setErrorMessage(null);
    } else {
      setSection(defaultSection);
      setLanguage('en');
      setContentId('');
      setSortOrder(0);
      setActiveFrom('');
      setActiveTo('');
      setIsActive(true);
      setErrorMessage(null);
    }
    setContentSearchQuery('');
    setIsDropdownOpen(false);
  }, [itemToEdit, isOpen, defaultSection]);

  const selectedContent = availableContents.find((c) => c.id === contentId);

  // Filter content items based on search query
  const filteredContents = availableContents.filter((c) => {
    if (!contentSearchQuery.trim()) return true;
    const q = contentSearchQuery.toLowerCase().trim();
    const titleMatch = Object.values(c.translations).some((t) => t.toLowerCase().includes(q));
    const slugMatch = c.slug.toLowerCase().includes(q);
    const typeMatch = c.type.toLowerCase().includes(q);
    return titleMatch || slugMatch || typeMatch;
  });

  const getDisplayTitle = (item?: AvailableContent) => {
    if (!item) return '';
    return item.translations[language] || item.translations['en'] || Object.values(item.translations)[0] || item.slug;
  };

  const renderTypeIcon = (type: string) => {
    switch (type.toLowerCase()) {
      case 'question':
        return <HelpCircle className="w-3 h-3 text-violet-600" />;
      case 'shloka':
        return <Scroll className="w-3 h-3 text-amber-600" />;
      case 'story':
        return <BookOpen className="w-3 h-3 text-indigo-600" />;
      case 'deity':
        return <Sparkles className="w-3 h-3 text-rose-600" />;
      case 'festival':
        return <Sun className="w-3 h-3 text-orange-600" />;
      case 'tradition':
        return <Flower2 className="w-3 h-3 text-emerald-600" />;
      case 'philosophy':
        return <Compass className="w-3 h-3 text-teal-600" />;
      case 'scripture':
        return <BookMarked className="w-3 h-3 text-blue-600" />;
      case 'symbol':
        return <CircleDot className="w-3 h-3 text-cyan-600" />;
      case 'temple':
        return <Landmark className="w-3 h-3 text-purple-600" />;
      case 'discovery':
        return <Sparkles className="w-3 h-3 text-yellow-600" />;
      default:
        return <BookOpen className="w-3 h-3 text-neutral-500" />;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Required fields check
    if (!contentId) {
      setErrorMessage('Please select a content item to feature.');
      return;
    }
    if (!section) {
      setErrorMessage('Section is required.');
      return;
    }
    if (!language) {
      setErrorMessage('Language is required.');
      return;
    }

    // Time window validation: active_to cannot be earlier than active_from
    if (activeFrom && activeTo) {
      const fromTime = new Date(activeFrom).getTime();
      const toTime = new Date(activeTo).getTime();
      if (toTime < fromTime) {
        setErrorMessage('Active To date/time cannot be earlier than Active From date/time.');
        return;
      }
    }

    try {
      setIsSubmitting(true);

      const payload = {
        section,
        language,
        content_id: contentId,
        sort_order: Number(sortOrder) || 0,
        active_from: toISOStringOrNull(activeFrom),
        active_to: toISOStringOrNull(activeTo),
        is_active: isActive,
      };

      if (isEdit && itemToEdit) {
        const { error: updateError } = await supabase
          .from('featured_content')
          .update(payload)
          .eq('id', itemToEdit.id);

        if (updateError) throw updateError;
        toast.success('Featured content updated successfully');
      } else {
        const { error: insertError } = await supabase
          .from('featured_content')
          .insert([payload]);

        if (insertError) throw insertError;
        toast.success('Featured content added successfully');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error saving featured content:', err);
      const msg = err.message || 'Failed to save featured content. Please try again.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-xl w-full border border-neutral-200 shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">
                {isEdit ? 'Edit Featured Content' : 'Feature Content Item'}
              </h2>
              <p className="text-xs text-neutral-500">
                Configure curated sections, target language, and schedule window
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

          {/* Section & Language Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Section Dropdown */}
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Featured Section <span className="text-red-500">*</span>
              </label>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value as FeaturedSection)}
                required
                className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer"
              >
                <option value="today_discovery">Today's Discovery (Hero Card)</option>
                <option value="explore_more_today">Explore More Today</option>
                <option value="recommended">Recommended For You</option>
                <option value="popular">Popular Highlights</option>
              </select>
            </div>

            {/* Language Dropdown */}
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Language <span className="text-red-500">*</span>
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as FeaturedLanguage)}
                required
                className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer font-sans"
              >
                <option value="en">English (EN)</option>
                <option value="hi">Hindi — हिन्दी (HI)</option>
                <option value="mr">Marathi — मराठी (MR)</option>
              </select>
            </div>
          </div>

          {/* Searchable Content Selector */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Select Content Item <span className="text-red-500">*</span>
            </label>

            {/* If content is already selected */}
            {selectedContent && !isDropdownOpen ? (
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
                    {renderTypeIcon(selectedContent.type)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-neutral-900 truncate">
                      {getDisplayTitle(selectedContent)}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] font-mono text-neutral-500 truncate">
                        /{selectedContent.slug}
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-neutral-200/70 text-neutral-700 text-[10px] font-medium capitalize">
                        {selectedContent.type}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsDropdownOpen(true)}
                  className="px-2.5 py-1 text-xs font-medium text-orange-600 hover:text-orange-700 bg-white hover:bg-orange-50 border border-orange-200 rounded-lg transition-colors cursor-pointer shrink-0 ml-3"
                >
                  Change
                </button>
              </div>
            ) : (
              /* Dropdown picker */
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={contentSearchQuery}
                    onChange={(e) => setContentSearchQuery(e.target.value)}
                    placeholder="Search content by title, slug, or type..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    autoFocus={isDropdownOpen}
                  />
                </div>

                <div className="max-h-52 overflow-y-auto rounded-xl border border-neutral-200 bg-white divide-y divide-neutral-100 shadow-2xs">
                  {loadingContents && (
                    <div className="p-4 text-center text-xs text-neutral-400">
                      Loading repository contents...
                    </div>
                  )}

                  {!loadingContents && filteredContents.length === 0 && (
                    <div className="p-4 text-center text-xs text-neutral-400">
                      No matching content found.
                    </div>
                  )}

                  {!loadingContents &&
                    filteredContents.map((c) => {
                      const isSelected = c.id === contentId;
                      const title = getDisplayTitle(c);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setContentId(c.id);
                            setIsDropdownOpen(false);
                          }}
                          className={`w-full text-left p-2.5 flex items-center justify-between hover:bg-neutral-50 transition-colors cursor-pointer ${
                            isSelected ? 'bg-orange-50/70' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-6 h-6 rounded bg-neutral-100 flex items-center justify-center shrink-0">
                              {renderTypeIcon(c.type)}
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-neutral-900 block truncate">
                                {title}
                              </span>
                              <span className="text-[10px] text-neutral-400 font-mono block truncate">
                                /{c.slug} • {c.type}
                              </span>
                            </div>
                          </div>

                          {isSelected && (
                            <Check className="w-4 h-4 text-orange-600 shrink-0 ml-2" />
                          )}
                        </button>
                      );
                    })}
                </div>

                {selectedContent && isDropdownOpen && (
                  <button
                    type="button"
                    onClick={() => setIsDropdownOpen(false)}
                    className="text-[11px] text-neutral-500 hover:text-neutral-800 font-medium cursor-pointer"
                  >
                    Keep current: <span className="font-semibold">{getDisplayTitle(selectedContent)}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Sort Order */}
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
            <p className="text-[10px] text-neutral-400 mt-1">
              Ascending order within the section (0 is first)
            </p>
          </div>

          {/* Time Window (active_from & active_to) */}
          <div className="space-y-3 bg-neutral-50/70 p-4 rounded-xl border border-neutral-200/80">
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-semibold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-orange-600" />
                <span>Schedule Window</span>
              </span>
              <span className="text-[11px] text-neutral-400">Optional</span>
            </div>

            <p className="text-[11px] text-neutral-500 leading-relaxed">
              Define when this content automatically goes live and expires. If left empty, it remains active indefinitely (until toggled off).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Active From (Go Live)
                </label>
                <input
                  type="datetime-local"
                  value={activeFrom}
                  onChange={(e) => setActiveFrom(e.target.value)}
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Active To (Expiry)
                </label>
                <input
                  type="datetime-local"
                  value={activeTo}
                  onChange={(e) => setActiveTo(e.target.value)}
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>

            {(activeFrom || activeTo) && (
              <button
                type="button"
                onClick={() => {
                  setActiveFrom('');
                  setActiveTo('');
                }}
                className="text-[11px] text-neutral-500 hover:text-red-600 font-medium cursor-pointer"
              >
                Clear Schedule Dates
              </button>
            )}
          </div>

          {/* Active Status Toggle */}
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Status Flag
            </label>
            <div className="h-9 flex items-center">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 text-orange-600 rounded border-neutral-300 focus:ring-orange-500"
                />
                <span className="text-xs font-semibold text-neutral-800">
                  {isActive ? (
                    <span className="text-emerald-700">Active Flag Enabled</span>
                  ) : (
                    <span className="text-neutral-500">Disabled / Inactive</span>
                  )}
                </span>
              </label>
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
              <span>{isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Feature Content'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
