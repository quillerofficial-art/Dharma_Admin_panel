import React, { useEffect, useState, useId } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { ContentType } from '../types';
import {
  ArrowLeft,
  Save,
  BookOpen,
  Scroll,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Layers,
  Sparkles,
  Info,
} from 'lucide-react';
import toast from 'react-hot-toast';

interface CategoryItem {
  id: string;
  slug: string;
  name_en?: string | null;
  name_hi?: string | null;
}

interface SubtopicItem {
  id: string;
  category_id: string;
  slug: string;
  name_en?: string | null;
  name_hi?: string | null;
}

interface LanguageTranslationForm {
  title: string;
  short_intro: string;
  body: string;
  deep_explanation: string;
  source: string;
}

interface StorySceneForm {
  id?: string;
  scene_number: number;
  translations: {
    en: { title: string; body: string };
    hi: { title: string; body: string };
    mr: { title: string; body: string };
  };
}

export const ContentForm: React.FC<{ mode?: 'create' | 'edit' }> = ({ mode = 'create' }) => {
  const { id: contentId } = useParams<{ id: string }>();
  const isEdit = mode === 'edit' || !!contentId;
  const navigate = useNavigate();

  // Basic Info
  const [contentType, setContentType] = useState<ContentType>('shloka');
  const [categoryId, setCategoryId] = useState<string>('');
  const [subtopicId, setSubtopicId] = useState<string>('');
  const [slug, setSlug] = useState<string>('');
  const [autoSlug, setAutoSlug] = useState<boolean>(!isEdit);
  const [readingTime, setReadingTime] = useState<string>('');
  const [status, setStatus] = useState<'draft' | 'published' | 'archived'>('draft');
  const [publishedAt, setPublishedAt] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<number>(0);
  const [isMultiScene, setIsMultiScene] = useState<boolean>(false);

  // Translations per language
  const [activeLangTab, setActiveLangTab] = useState<'en' | 'hi' | 'mr'>('en');
  const [translations, setTranslations] = useState<Record<'en' | 'hi' | 'mr', LanguageTranslationForm>>({
    en: { title: '', short_intro: '', body: '', deep_explanation: '', source: '' },
    hi: { title: '', short_intro: '', body: '', deep_explanation: '', source: '' },
    mr: { title: '', short_intro: '', body: '', deep_explanation: '', source: '' },
  });

  // Shloka specific fields
  const [shlokaChapter, setShlokaChapter] = useState<string>('');
  const [shlokaVerse, setShlokaVerse] = useState<string>('');
  const [shlokaSanskrit, setShlokaSanskrit] = useState<string>('');

  // Story scenes specific fields
  const [storyScenes, setStoryScenes] = useState<StorySceneForm[]>([
    {
      scene_number: 1,
      translations: {
        en: { title: '', body: '' },
        hi: { title: '', body: '' },
        mr: { title: '', body: '' },
      },
    },
  ]);
  const [activeSceneLang, setActiveSceneLang] = useState<'en' | 'hi' | 'mr'>('en');

  // Relational options & UI states
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [subtopics, setSubtopics] = useState<SubtopicItem[]>([]);
  const [filteredSubtopics, setFilteredSubtopics] = useState<SubtopicItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(isEdit);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Helper to convert title to slug
  const generateSlug = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  // Sync slug from English title if autoSlug is enabled
  const handleEnglishTitleChange = (val: string) => {
    setTranslations((prev) => ({
      ...prev,
      en: { ...prev.en, title: val },
    }));

    if (autoSlug) {
      setSlug(generateSlug(val));
    }
  };

  // Fetch Categories & Subtopics
  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const [catsRes, subsRes] = await Promise.all([
          supabase.from('categories').select('id, slug, name_en, name_hi').order('sort_order', { ascending: true }),
          supabase.from('subtopics').select('id, category_id, slug, name_en, name_hi').order('sort_order', { ascending: true }),
        ]);

        if (catsRes.data) setCategories(catsRes.data);
        if (subsRes.data) setSubtopics(subsRes.data);
      } catch (err) {
        console.warn('Error loading taxonomy data:', err);
      }
    };
    fetchMetadata();
  }, []);

  // Filter subtopics when category changes
  useEffect(() => {
    if (!categoryId) {
      setFilteredSubtopics([]);
      setSubtopicId('');
    } else {
      const filtered = subtopics.filter((s) => s.category_id === categoryId);
      setFilteredSubtopics(filtered);
      if (!filtered.some((s) => s.id === subtopicId)) {
        setSubtopicId('');
      }
    }
  }, [categoryId, subtopics]);

  // Load existing data in Edit mode
  useEffect(() => {
    if (!isEdit || !contentId) return;

    const loadContentItem = async () => {
      try {
        setIsLoading(true);
        setFormError(null);

        // 1. Fetch content item
        const { data: item, error: itemError } = await supabase
          .from('content_items')
          .select('*')
          .eq('id', contentId)
          .single();

        if (itemError) throw itemError;
        if (!item) throw new Error('Content item not found');

        setContentType(item.type || 'shloka');
        setCategoryId(item.category_id || '');
        setSubtopicId(item.subtopic_id || '');
        setSlug(item.slug || '');
        setAutoSlug(false);
        setReadingTime(item.reading_time_minutes ? String(item.reading_time_minutes) : '');
        setStatus(item.status || 'draft');
        setPublishedAt(item.published_at ? item.published_at.slice(0, 16) : '');
        setSortOrder(item.sort_order || 0);
        setIsMultiScene(Boolean(item.is_multi_scene));

        // 2. Fetch translations
        const { data: transData, error: transError } = await supabase
          .from('content_translations')
          .select('*')
          .eq('content_id', contentId);

        if (transError) throw transError;

        if (transData) {
          const loadedTranslations: Record<'en' | 'hi' | 'mr', LanguageTranslationForm> = {
            en: { title: '', short_intro: '', body: '', deep_explanation: '', source: '' },
            hi: { title: '', short_intro: '', body: '', deep_explanation: '', source: '' },
            mr: { title: '', short_intro: '', body: '', deep_explanation: '', source: '' },
          };

          transData.forEach((t) => {
            const lang = t.language as 'en' | 'hi' | 'mr';
            if (loadedTranslations[lang]) {
              loadedTranslations[lang] = {
                title: t.title || '',
                short_intro: t.short_intro || '',
                body: t.body || '',
                deep_explanation: t.deep_explanation || '',
                source: t.source || '',
              };
            }
          });
          setTranslations(loadedTranslations);
        }

        // 3. If type is shloka, fetch shlokas record
        if (item.type === 'shloka') {
          const { data: shlokaData } = await supabase
            .from('shlokas')
            .select('*')
            .eq('content_id', contentId)
            .maybeSingle();

          if (shlokaData) {
            setShlokaChapter(shlokaData.chapter ? String(shlokaData.chapter) : '');
            setShlokaVerse(shlokaData.verse ? String(shlokaData.verse) : '');
            setShlokaSanskrit(shlokaData.sanskrit || '');
          }
        }

        // 4. If type is story, fetch story scenes and scene translations
        if (item.type === 'story') {
          const { data: scenesData } = await supabase
            .from('story_scenes')
            .select('*')
            .eq('content_id', contentId)
            .order('scene_number', { ascending: true });

          if (scenesData && scenesData.length > 0) {
            const sceneIds = scenesData.map((s) => s.id);
            const { data: sceneTransData } = await supabase
              .from('story_scene_translations')
              .select('*')
              .in('scene_id', sceneIds);

            const mappedScenes: StorySceneForm[] = scenesData.map((scene) => {
              const transObj = {
                en: { title: '', body: '' },
                hi: { title: '', body: '' },
                mr: { title: '', body: '' },
              };
              sceneTransData
                ?.filter((st) => st.scene_id === scene.id)
                .forEach((st) => {
                  const lang = st.language as 'en' | 'hi' | 'mr';
                  if (transObj[lang]) {
                    transObj[lang] = {
                      title: st.title || '',
                      body: st.body || '',
                    };
                  }
                });
              return {
                id: scene.id,
                scene_number: scene.scene_number,
                translations: transObj,
              };
            });
            setStoryScenes(mappedScenes);
          }
        }
      } catch (err: any) {
        console.error('Error loading content for edit:', err);
        setFormError(err.message || 'Failed to load content record.');
      } finally {
        setIsLoading(false);
      }
    };

    loadContentItem();
  }, [isEdit, contentId]);

  // Story scene operations
  const addStoryScene = () => {
    const nextNumber = storyScenes.length + 1;
    setStoryScenes((prev) => [
      ...prev,
      {
        scene_number: nextNumber,
        translations: {
          en: { title: '', body: '' },
          hi: { title: '', body: '' },
          mr: { title: '', body: '' },
        },
      },
    ]);
  };

  const removeStoryScene = (index: number) => {
    if (storyScenes.length <= 1) {
      toast.error('At least one story scene is required.');
      return;
    }
    const updated = storyScenes
      .filter((_, i) => i !== index)
      .map((s, idx) => ({ ...s, scene_number: idx + 1 }));
    setStoryScenes(updated);
  };

  const moveStoryScene = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= storyScenes.length) return;

    const newScenes = [...storyScenes];
    const [moved] = newScenes.splice(index, 1);
    newScenes.splice(targetIndex, 0, moved);

    const renumbered = newScenes.map((s, idx) => ({ ...s, scene_number: idx + 1 }));
    setStoryScenes(renumbered);
  };

  const updateSceneTranslation = (
    sceneIdx: number,
    lang: 'en' | 'hi' | 'mr',
    field: 'title' | 'body',
    value: string
  ) => {
    setStoryScenes((prev) => {
      const copy = [...prev];
      copy[sceneIdx] = {
        ...copy[sceneIdx],
        translations: {
          ...copy[sceneIdx].translations,
          [lang]: {
            ...copy[sceneIdx].translations[lang],
            [field]: value,
          },
        },
      };
      return copy;
    });
  };

  // Form submission & atomic save flow
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validation 1: Slug
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) {
      setFormError('Slug is required.');
      toast.error('Please specify a unique slug.');
      return;
    }

    // Validation 2: At least 1 language title required
    const validLanguages = (['en', 'hi', 'mr'] as const).filter((lang) => {
      return translations[lang].title.trim().length > 0;
    });

    if (validLanguages.length === 0) {
      setFormError('At least 1 language must have a title (English, Hindi, or Marathi).');
      toast.error('At least 1 language translation is required.');
      return;
    }

    // Validation 3: Shloka sanskrit verse
    if (contentType === 'shloka' && !shlokaSanskrit.trim()) {
      setFormError('Sanskrit verse text is required for Shloka content.');
      toast.error('Please enter the Sanskrit verse.');
      return;
    }

    // Validation 4: Story scenes
    if (contentType === 'story' && isMultiScene) {
      for (const scene of storyScenes) {
        const hasAnyBody =
          scene.translations.en.body.trim() ||
          scene.translations.hi.body.trim() ||
          scene.translations.mr.body.trim();
        if (!hasAnyBody) {
          setFormError(`Scene #${scene.scene_number} must have narrative body text in at least one language.`);
          toast.error(`Scene #${scene.scene_number} body text is missing.`);
          return;
        }
      }
    }

    try {
      setIsSaving(true);

      // Handle Published At
      let finalPublishedAt: string | null = null;
      if (status === 'published') {
        if (publishedAt) {
          finalPublishedAt = new Date(publishedAt).toISOString();
        } else {
          finalPublishedAt = new Date().toISOString();
        }
      } else if (status === 'draft') {
        finalPublishedAt = null;
      } else if (publishedAt) {
        finalPublishedAt = new Date(publishedAt).toISOString();
      }

      // Payload for content_items
      const contentItemPayload = {
        type: contentType,
        category_id: categoryId || null,
        subtopic_id: subtopicId || null,
        slug: cleanSlug,
        status,
        published_at: finalPublishedAt,
        reading_time_minutes: readingTime ? parseInt(readingTime, 10) : null,
        sort_order: Number(sortOrder) || 0,
        is_multi_scene: contentType === 'story' ? isMultiScene : false,
        updated_at: new Date().toISOString(),
      };

      let currentId = contentId;

      if (isEdit && currentId) {
        // UPDATE content_items
        const { error: updateErr } = await supabase
          .from('content_items')
          .update(contentItemPayload)
          .eq('id', currentId);

        if (updateErr) {
          if (updateErr.code === '23505') {
            throw new Error(`A content item with the slug "${cleanSlug}" already exists. Please choose a unique slug.`);
          }
          throw updateErr;
        }
      } else {
        // INSERT content_items
        const { data: insertedItem, error: insertErr } = await supabase
          .from('content_items')
          .insert([contentItemPayload])
          .select('id')
          .single();

        if (insertErr) {
          if (insertErr.code === '23505') {
            throw new Error(`A content item with the slug "${cleanSlug}" already exists. Please choose a unique slug.`);
          }
          throw insertErr;
        }

        if (!insertedItem?.id) throw new Error('Failed to retrieve newly created content item ID.');
        currentId = insertedItem.id;
      }

      // Save Translations
      // Delete existing translations for this content item and insert the filled languages
      const { error: delTransErr } = await supabase
        .from('content_translations')
        .delete()
        .eq('content_id', currentId);

      if (delTransErr) throw delTransErr;

      const translationRowsToInsert: any[] = [];
      (['en', 'hi', 'mr'] as const).forEach((lang) => {
        const itemTrans = translations[lang];
        if (itemTrans.title.trim() || itemTrans.body.trim()) {
          translationRowsToInsert.push({
            content_id: currentId,
            language: lang,
            title: itemTrans.title.trim(),
            short_intro: itemTrans.short_intro.trim() || null,
            body: itemTrans.body.trim() || null,
            deep_explanation: itemTrans.deep_explanation.trim() || null,
            source: itemTrans.source.trim() || null,
          });
        }
      });

      if (translationRowsToInsert.length > 0) {
        const { error: insTransErr } = await supabase
          .from('content_translations')
          .insert(translationRowsToInsert);

        if (insTransErr) throw insTransErr;
      }

      // Shloka Section Handling
      if (contentType === 'shloka') {
        const shlokaPayload = {
          content_id: currentId,
          chapter: shlokaChapter.trim() || null,
          verse: shlokaVerse.trim() || null,
          sanskrit: shlokaSanskrit.trim(),
        };

        const { error: shlokaErr } = await supabase
          .from('shlokas')
          .upsert(shlokaPayload, { onConflict: 'content_id' });

        if (shlokaErr) throw shlokaErr;
      }

      // Story Section Handling
      if (contentType === 'story' && isMultiScene) {
        // Remove existing scenes for this content to keep scenes synchronized
        const { data: existingScenes } = await supabase
          .from('story_scenes')
          .select('id')
          .eq('content_id', currentId);

        if (existingScenes && existingScenes.length > 0) {
          const exIds = existingScenes.map((s) => s.id);
          await supabase.from('story_scene_translations').delete().in('scene_id', exIds);
          await supabase.from('story_scenes').delete().eq('content_id', currentId);
        }

        // Insert new scenes and their translations
        for (let i = 0; i < storyScenes.length; i++) {
          const scene = storyScenes[i];
          const { data: newScene, error: scErr } = await supabase
            .from('story_scenes')
            .insert([
              {
                content_id: currentId,
                scene_number: i + 1,
              },
            ])
            .select('id')
            .single();

          if (scErr) throw scErr;
          if (newScene?.id) {
            const sceneTransRows: any[] = [];
            (['en', 'hi', 'mr'] as const).forEach((lang) => {
              const scTrans = scene.translations[lang];
              if (scTrans.body.trim() || scTrans.title.trim()) {
                sceneTransRows.push({
                  scene_id: newScene.id,
                  language: lang,
                  title: scTrans.title.trim() || null,
                  body: scTrans.body.trim(),
                });
              }
            });

            if (sceneTransRows.length > 0) {
              const { error: scTransErr } = await supabase
                .from('story_scene_translations')
                .insert(sceneTransRows);

              if (scTransErr) throw scTransErr;
            }
          }
        }
      }

      toast.success(isEdit ? 'Content updated successfully!' : 'Content created successfully!');
      navigate('/content');
    } catch (err: any) {
      console.error('Save failed:', err);
      const msg = err.message || 'An unexpected error occurred while saving.';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center">
        <div className="w-6 h-6 border-2 border-neutral-200 border-t-orange-600 rounded-full animate-spin mb-3" />
        <p className="text-xs text-neutral-500 font-medium">Loading content details...</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8 pb-16">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div className="flex items-center gap-3">
          <Link
            to="/content"
            className="p-2 text-neutral-500 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/80 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              {isEdit ? 'Edit Content Item' : 'Create New Content'}
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isEdit ? `Updating /${slug}` : 'Compose shlokas, stories, or sacred knowledge with multi-lingual support'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/content"
            className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving Content...' : isEdit ? 'Save Changes' : 'Create Content'}</span>
          </button>
        </div>
      </div>

      {/* Global Error Banner */}
      {formError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-red-900">Cannot Save Content</p>
            <p className="text-red-700 mt-0.5 leading-relaxed">{formError}</p>
          </div>
        </div>
      )}

      {/* Section 1: Basic Info & Publishing */}
      <div className="bg-white rounded-xl border border-neutral-200/80 p-6 shadow-2xs space-y-6">
        <div className="border-b border-neutral-100 pb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 flex items-center gap-2">
            <Info className="w-4 h-4 text-orange-600" />
            <span>Basic Information & Taxonomy</span>
          </h2>
          <span className="text-xs text-neutral-400">Core Metadata</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Content Type */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Content Type <span className="text-red-500">*</span>
            </label>
            <select
              value={contentType}
              onChange={(e) => setContentType(e.target.value as ContentType)}
              disabled={isEdit} // keep type consistent on edit
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
            >
              <option value="question">Question</option>
              <option value="shloka">Shloka (Verse & Sanskrit)</option>
              <option value="story">Story (Narrative & Scenes)</option>
              <option value="deity">Deity</option>
              <option value="festival">Festival</option>
              <option value="tradition">Tradition</option>
              <option value="philosophy">Philosophy</option>
              <option value="scripture">Scripture</option>
              <option value="symbol">Symbol</option>
              <option value="temple">Temple</option>
              <option value="discovery">Discovery</option>
            </select>
            <p className="text-[11px] text-neutral-400 mt-1">
              Determines additional fields (e.g. Sanskrit verse or multi-scene story).
            </p>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Category
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer"
            >
              <option value="">None / General</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_en || c.slug} {c.name_hi ? `(${c.name_hi})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Subtopic */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Subtopic
            </label>
            <select
              value={subtopicId}
              onChange={(e) => setSubtopicId(e.target.value)}
              disabled={!categoryId || filteredSubtopics.length === 0}
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <option value="">None</option>
              {filteredSubtopics.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name_en || s.slug} {s.name_hi ? `(${s.name_hi})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Slug & Settings Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
          {/* Slug */}
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                URL Slug <span className="text-red-500">*</span>
              </label>
              {!isEdit && (
                <button
                  type="button"
                  onClick={() => setAutoSlug(!autoSlug)}
                  className="text-[11px] text-orange-600 hover:text-orange-700 font-medium cursor-pointer"
                >
                  {autoSlug ? 'Auto-generating from title (Click to manual)' : 'Manual slug mode'}
                </button>
              )}
            </div>
            <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/20 focus-within:border-orange-500 overflow-hidden">
              <span className="px-3 py-2 text-xs text-neutral-400 bg-neutral-100 border-r border-neutral-200 select-none font-mono">
                /content/
              </span>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setAutoSlug(false);
                  setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'));
                }}
                required
                placeholder="e.g. gita-chapter-2-verse-47"
                className="w-full px-3 py-2 text-xs bg-transparent text-neutral-800 focus:outline-none font-mono"
              />
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              Must be unique across the platform. Lowercase alphanumeric and hyphens.
            </p>
          </div>

          {/* Reading Time */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Est. Reading Time (Minutes)
            </label>
            <input
              type="number"
              min="1"
              max="120"
              value={readingTime}
              onChange={(e) => setReadingTime(e.target.value)}
              placeholder="e.g. 3"
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
            />
          </div>
        </div>

        {/* Publishing & Sorting Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-neutral-100">
          {/* Status */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Publication Status
            </label>
            <select
              value={status}
              onChange={(e) => {
                const newStatus = e.target.value as 'draft' | 'published' | 'archived';
                setStatus(newStatus);
                if (newStatus === 'published' && !publishedAt) {
                  // Prepopulate with current time in local format for datetime-local
                  const now = new Date();
                  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                  setPublishedAt(now.toISOString().slice(0, 16));
                } else if (newStatus === 'draft') {
                  setPublishedAt('');
                }
              }}
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer"
            >
              <option value="draft">Draft (Unpublished)</option>
              <option value="published">Published (Live / Scheduled)</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {/* Published At Date Time */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                Published At (Date & Time)
              </label>
              {publishedAt && (
                <button
                  type="button"
                  onClick={() => setPublishedAt('')}
                  className="text-[10px] text-neutral-400 hover:text-red-600 cursor-pointer"
                >
                  Clear date
                </button>
              )}
            </div>
            <input
              type="datetime-local"
              value={publishedAt}
              onChange={(e) => setPublishedAt(e.target.value)}
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer"
            />
            <p className="text-[11px] text-neutral-400 mt-1">
              Set a future timestamp for scheduled publication.
            </p>
          </div>

          {/* Sort Order */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Sort Order
            </label>
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 0)}
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
            />
          </div>
        </div>

        {/* Multi-scene toggle for Stories */}
        {contentType === 'story' && (
          <div className="pt-4 border-t border-neutral-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-neutral-900">Multi-Scene Narrative Story</p>
              <p className="text-[11px] text-neutral-500">
                Enable sequential scenes for interactive storytelling across languages.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isMultiScene}
                onChange={(e) => setIsMultiScene(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-neutral-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-600"></div>
            </label>
          </div>
        )}
      </div>

      {/* Section 2: Shloka Section (If type === 'shloka') */}
      {contentType === 'shloka' && (
        <div className="bg-white rounded-xl border border-neutral-200/80 p-6 shadow-2xs space-y-6">
          <div className="border-b border-neutral-100 pb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 flex items-center gap-2">
              <Scroll className="w-4 h-4 text-orange-600" />
              <span>Shloka & Sanskrit Details</span>
            </h2>
            <span className="text-xs text-amber-800 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              shlokas table
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Chapter
              </label>
              <input
                type="text"
                value={shlokaChapter}
                onChange={(e) => setShlokaChapter(e.target.value)}
                placeholder="e.g. 2 or Chapter 2 (Sankhya Yoga)"
                className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Verse Number
              </label>
              <input
                type="text"
                value={shlokaVerse}
                onChange={(e) => setShlokaVerse(e.target.value)}
                placeholder="e.g. 47"
                className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Sanskrit Verse (Devanagari) <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={4}
              value={shlokaSanskrit}
              onChange={(e) => setShlokaSanskrit(e.target.value)}
              placeholder="कर्मण्येवाधिकारस्ते मा फलेषु कदाचन।&#10;मा कर्मफलहेतुर्भूर्मा ते सङ्गोऽस्त्वकर्मणि॥"
              className="w-full text-sm font-serif bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg p-3 text-neutral-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* Section 3: Multi-Language Content Translations */}
      <div className="bg-white rounded-xl border border-neutral-200/80 p-6 shadow-2xs space-y-6">
        <div className="border-b border-neutral-100 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-orange-600" />
              <span>Multi-Lingual Content Translations</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              At least 1 language title is required. English is the default admin fallback.
            </p>
          </div>

          {/* Language Tabs */}
          <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg">
            {(
              [
                { code: 'en', label: 'English', short: 'EN' },
                { code: 'hi', label: 'हिन्दी (Hindi)', short: 'HI' },
                { code: 'mr', label: 'मराठी (Marathi)', short: 'MR' },
              ] as const
            ).map((lang) => {
              const hasContent = Boolean(translations[lang.code].title.trim());
              return (
                <button
                  type="button"
                  key={lang.code}
                  onClick={() => setActiveLangTab(lang.code)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                    activeLangTab === lang.code
                      ? 'bg-white text-orange-700 shadow-2xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  <span>{lang.label}</span>
                  {hasContent && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Content provided" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Translation Fields for Active Language */}
        <div className="space-y-5">
          {/* Title */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                Title ({activeLangTab.toUpperCase()}){' '}
                {activeLangTab === 'en' ? <span className="text-red-500">*</span> : null}
              </label>
              <span className="text-[11px] text-neutral-400">
                {translations[activeLangTab].title ? 'Provided' : 'Optional if another language is provided'}
              </span>
            </div>
            <input
              type="text"
              value={translations[activeLangTab].title}
              onChange={(e) => {
                if (activeLangTab === 'en') {
                  handleEnglishTitleChange(e.target.value);
                } else {
                  setTranslations((prev) => ({
                    ...prev,
                    [activeLangTab]: { ...prev[activeLangTab], title: e.target.value },
                  }));
                }
              }}
              placeholder={`Enter title in ${activeLangTab === 'en' ? 'English' : activeLangTab === 'hi' ? 'Hindi' : 'Marathi'}...`}
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
            />
          </div>

          {/* Short Intro */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Short Intro / Summary ({activeLangTab.toUpperCase()})
            </label>
            <textarea
              rows={2}
              value={translations[activeLangTab].short_intro}
              onChange={(e) =>
                setTranslations((prev) => ({
                  ...prev,
                  [activeLangTab]: { ...prev[activeLangTab], short_intro: e.target.value },
                }))
              }
              placeholder="Brief introductory summary for card view..."
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg p-3 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
            />
          </div>

          {/* Main Body */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Main Body / Meaning ({activeLangTab.toUpperCase()})
            </label>
            <textarea
              rows={5}
              value={translations[activeLangTab].body}
              onChange={(e) =>
                setTranslations((prev) => ({
                  ...prev,
                  [activeLangTab]: { ...prev[activeLangTab], body: e.target.value },
                }))
              }
              placeholder="Full translation, story narrative, or explanatory text..."
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg p-3 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all leading-relaxed"
            />
          </div>

          {/* Deep Explanation */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Deep Explanation / Philosophical Commentary ({activeLangTab.toUpperCase()})
            </label>
            <textarea
              rows={3}
              value={translations[activeLangTab].deep_explanation}
              onChange={(e) =>
                setTranslations((prev) => ({
                  ...prev,
                  [activeLangTab]: { ...prev[activeLangTab], deep_explanation: e.target.value },
                }))
              }
              placeholder="Spiritual significance, philosophical analysis, life applications..."
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg p-3 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
            />
          </div>

          {/* Source Attribution */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Source Reference / Attribution ({activeLangTab.toUpperCase()})
            </label>
            <input
              type="text"
              value={translations[activeLangTab].source}
              onChange={(e) =>
                setTranslations((prev) => ({
                  ...prev,
                  [activeLangTab]: { ...prev[activeLangTab], source: e.target.value },
                }))
              }
              placeholder="e.g. Bhagavad Gita, Chapter 2, Verse 47"
              className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
            />
          </div>
        </div>
      </div>

      {/* Section 4: Story Scenes Manager (If type === 'story' && isMultiScene) */}
      {contentType === 'story' && isMultiScene && (
        <div className="bg-white rounded-xl border border-neutral-200/80 p-6 shadow-2xs space-y-6">
          <div className="border-b border-neutral-100 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-orange-600" />
                <span>Story Scenes Narrative</span>
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Organize story scenes in order. Each scene has independent multilingual translations.
              </p>
            </div>

            <button
              type="button"
              onClick={addStoryScene}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Scene</span>
            </button>
          </div>

          {/* Scenes List */}
          <div className="space-y-4">
            {storyScenes.map((scene, sceneIdx) => (
              <div
                key={sceneIdx}
                className="bg-neutral-50/70 border border-neutral-200/90 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-neutral-200/60 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white font-bold text-xs flex items-center justify-center">
                      {scene.scene_number}
                    </span>
                    <span className="text-xs font-bold text-neutral-800">
                      Scene #{scene.scene_number}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {/* Move Up */}
                    <button
                      type="button"
                      disabled={sceneIdx === 0}
                      onClick={() => moveStoryScene(sceneIdx, 'up')}
                      className="p-1 text-neutral-500 hover:text-neutral-900 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      title="Move up"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>

                    {/* Move Down */}
                    <button
                      type="button"
                      disabled={sceneIdx === storyScenes.length - 1}
                      onClick={() => moveStoryScene(sceneIdx, 'down')}
                      className="p-1 text-neutral-500 hover:text-neutral-900 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      title="Move down"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>

                    {/* Delete Scene */}
                    <button
                      type="button"
                      onClick={() => removeStoryScene(sceneIdx)}
                      className="p-1 text-neutral-400 hover:text-red-600 transition-colors ml-2 cursor-pointer"
                      title="Remove scene"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Scene Language Tabs */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-neutral-400 font-medium">Language:</span>
                  {(['en', 'hi', 'mr'] as const).map((lang) => {
                    const hasSceneBody = Boolean(scene.translations[lang].body.trim());
                    return (
                      <button
                        type="button"
                        key={lang}
                        onClick={() => setActiveSceneLang(lang)}
                        className={`px-2 py-0.5 text-xs font-semibold rounded cursor-pointer ${
                          activeSceneLang === lang
                            ? 'bg-neutral-800 text-white'
                            : 'bg-white border border-neutral-200 text-neutral-600'
                        }`}
                      >
                        {lang.toUpperCase()}
                        {hasSceneBody && <span className="ml-1 text-emerald-400">•</span>}
                      </button>
                    );
                  })}
                </div>

                {/* Scene Inputs for activeSceneLang */}
                <div className="space-y-3 bg-white p-4 rounded-lg border border-neutral-200/80">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                      Scene Title ({activeSceneLang.toUpperCase()}) - Optional
                    </label>
                    <input
                      type="text"
                      value={scene.translations[activeSceneLang].title}
                      onChange={(e) =>
                        updateSceneTranslation(sceneIdx, activeSceneLang, 'title', e.target.value)
                      }
                      placeholder={`Scene #${scene.scene_number} title in ${activeSceneLang.toUpperCase()}`}
                      className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded px-2.5 py-1.5 text-neutral-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                      Scene Narrative Body ({activeSceneLang.toUpperCase()}){' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={scene.translations[activeSceneLang].body}
                      onChange={(e) =>
                        updateSceneTranslation(sceneIdx, activeSceneLang, 'body', e.target.value)
                      }
                      placeholder={`Enter narrative text for scene #${scene.scene_number}...`}
                      className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded p-2.5 text-neutral-800 focus:outline-none focus:ring-1 focus:ring-orange-500 leading-relaxed"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Save Bar */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200/80">
        <Link
          to="/content"
          className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors"
        >
          Cancel
        </Link>

        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'Saving Content...' : isEdit ? 'Save Changes' : 'Create Content'}</span>
        </button>
      </div>
    </form>
  );
};

export default ContentForm;
