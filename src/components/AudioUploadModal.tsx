import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  UploadCloud,
  Headphones,
  Link2,
  FileAudio,
  Search,
  Check,
  AlertCircle,
  RefreshCw,
  Trash2,
  Copy,
  Clock,
  Globe,
  FileText,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { AudioLanguage } from '../types';
import {
  validateAudioFile,
  extractAudioDuration,
  requestPresignedUploadUrl,
  uploadFileToR2,
  deleteR2ObjectByKey,
  formatDuration,
  formatFileSize,
  MAX_AUDIO_SIZE_MB,
  R2UploadError,
  type R2UploadDiagnostics,
} from '../lib/audioUpload';

interface AudioUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface SelectableContentItem {
  id: string;
  type: string;
  slug: string;
  status: string;
  titleEn: string;
  titleHi: string;
  titleMr: string;
  displayTitle: string;
}

type UploadMode = 'standalone' | 'attach';

type UploadStage =
  | 'idle'
  | 'validating'
  | 'creating_content'
  | 'requesting_url'
  | 'uploading_r2'
  | 'saving_media';

interface R2RecoveryState {
  publicUrl: string;
  objectKey: string;
  contentId: string;
  mode: UploadMode;
  dbError: string;
}

const AUDIO_LANGUAGES: Array<{ value: AudioLanguage; label: string; native: string }> = [
  { value: 'hi', label: 'Hindi', native: 'हिन्दी (hi)' },
  { value: 'en', label: 'English', native: 'English (en)' },
  { value: 'mr', label: 'Marathi', native: 'मराठी (mr)' },
  { value: 'sa', label: 'Sanskrit', native: 'संस्कृतम् (sa)' },
];

function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\.[^/.]+$/, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const AudioUploadModal: React.FC<AudioUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Mode
  const [mode, setMode] = useState<UploadMode>('standalone');

  // Shared Audio File & Metadata fields
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validatedMimeType, setValidatedMimeType] = useState<string>('');
  const [language, setLanguage] = useState<AudioLanguage>('hi');
  const [durationSeconds, setDurationSeconds] = useState<string>('');
  const [isExtractingDuration, setIsExtractingDuration] = useState(false);
  const [durationWarning, setDurationWarning] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');

  // Standalone Audio Fields
  const [titleHi, setTitleHi] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [titleMr, setTitleMr] = useState('');
  const [slug, setSlug] = useState('');
  const [autoSlug, setAutoSlug] = useState(true);

  // Attach to Existing Content Fields
  const [availableContents, setAvailableContents] = useState<SelectableContentItem[]>([]);
  const [loadingContents, setLoadingContents] = useState(false);
  const [contentSearch, setContentSearch] = useState('');
  const [selectedContentId, setSelectedContentId] = useState('');
  const [isContentDropdownOpen, setIsContentDropdownOpen] = useState(false);

  // Submission / Progress / Error / Recovery states
  const [stage, setStage] = useState<UploadStage>('idle');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadDiagnostics, setUploadDiagnostics] = useState<R2UploadDiagnostics | null>(null);
  const [recoveryState, setRecoveryState] = useState<R2RecoveryState | null>(null);
  const [isRecovering, setIsRecovering] = useState(false);

  const isBusy = stage !== 'idle' || isRecovering;

  // Reset modal when opened
  useEffect(() => {
    if (!isOpen) return;

    setMode('standalone');
    setSelectedFile(null);
    setValidatedMimeType('');
    setLanguage('hi');
    setDurationSeconds('');
    setIsExtractingDuration(false);
    setDurationWarning(null);
    setTranscript('');
    setTitleHi('');
    setTitleEn('');
    setTitleMr('');
    setSlug('');
    setAutoSlug(true);
    setContentSearch('');
    setSelectedContentId('');
    setIsContentDropdownOpen(false);
    setStage('idle');
    setUploadProgress(0);
    setErrorMessage(null);
    setUploadDiagnostics(null);
    setRecoveryState(null);
    setIsRecovering(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [isOpen]);

  // Load existing content items for Attach mode
  useEffect(() => {
    if (!isOpen) return;

    const loadContents = async () => {
      try {
        setLoadingContents(true);
        const { data, error } = await supabase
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
          .order('created_at', { ascending: false })
          .limit(300);

        if (error) {
          console.error('Error loading content items for audio attachment:', error);
          return;
        }

        const formatted: SelectableContentItem[] = (data || []).map((c: any) => {
          const translations = c.content_translations || [];
          const en = translations.find((t: any) => t.language === 'en')?.title?.trim() || '';
          const hi = translations.find((t: any) => t.language === 'hi')?.title?.trim() || '';
          const mr = translations.find((t: any) => t.language === 'mr')?.title?.trim() || '';
          const anyTitle = translations.find((t: any) => t.title?.trim())?.title?.trim() || '';
          return {
            id: c.id,
            type: c.type,
            slug: c.slug,
            status: c.status,
            titleEn: en,
            titleHi: hi,
            titleMr: mr,
            displayTitle: en || hi || mr || anyTitle || c.slug,
          };
        });

        setAvailableContents(formatted);
      } catch (err) {
        console.error('Exception loading content items:', err);
      } finally {
        setLoadingContents(false);
      }
    };

    loadContents();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileSelect = async (file: File | null) => {
    setErrorMessage(null);
    setUploadDiagnostics(null);
    setDurationWarning(null);

    if (!file) {
      setSelectedFile(null);
      setValidatedMimeType('');
      setDurationSeconds('');
      return;
    }

    // Immediate validation before requesting presigned URL
    const validation = validateAudioFile(file);
    if (!validation.valid) {
      setSelectedFile(null);
      setValidatedMimeType('');
      setDurationSeconds('');
      setErrorMessage(validation.error || 'Unsupported audio file.');
      toast.error(validation.error || 'Unsupported audio file.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setSelectedFile(file);
    setValidatedMimeType(validation.contentType || 'audio/mpeg');

    // Auto-populate slug from file name if standalone and slug is still empty
    if (autoSlug && !slug && !titleEn.trim()) {
      const generated = generateSlug(file.name);
      if (generated) setSlug(generated);
    }

    // Extract duration automatically from audio metadata
    setIsExtractingDuration(true);
    try {
      const secs = await extractAudioDuration(file);
      setDurationSeconds(String(secs));
    } catch (err: any) {
      console.warn('Duration metadata extraction failed:', err);
      setDurationWarning(
        'Could not automatically detect duration from this file. You can enter duration in seconds manually.'
      );
    } finally {
      setIsExtractingDuration(false);
    }
  };

  const handleTitleEnChange = (val: string) => {
    setTitleEn(val);
    if (autoSlug) {
      const generated = generateSlug(val);
      if (generated) {
        setSlug(generated);
      }
    }
  };

  const filteredContents = availableContents.filter((c) => {
    const q = contentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.displayTitle.toLowerCase().includes(q) ||
      c.titleEn.toLowerCase().includes(q) ||
      c.titleHi.toLowerCase().includes(q) ||
      c.titleMr.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      c.type.toLowerCase().includes(q)
    );
  });

  const selectedContentObj = availableContents.find((c) => c.id === selectedContentId);

  const insertContentMediaRecord = async (
    targetContentId: string,
    publicUrl: string
  ) => {
    const parsedDuration =
      durationSeconds.trim() !== '' && !Number.isNaN(Number(durationSeconds))
        ? Math.max(0, Math.round(Number(durationSeconds)))
        : null;

    const { error: mediaErr } = await supabase.from('content_media').insert([
      {
        content_id: targetContentId,
        media_type: 'audio',
        language,
        media_url: publicUrl,
        duration_seconds: parsedDuration,
        transcript: transcript.trim() || null,
      },
    ]);

    if (mediaErr) {
      throw mediaErr;
    }
  };

  // Recovery action: retry DB insert without re-uploading to R2
  const handleRetryDatabaseSave = async () => {
    if (!recoveryState || isBusy) return;

    try {
      setIsRecovering(true);
      setErrorMessage(null);

      await insertContentMediaRecord(recoveryState.contentId, recoveryState.publicUrl);

      toast.success('Audio metadata saved to database successfully!');
      setRecoveryState(null);
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Database insertion failed again.';
      setErrorMessage(msg);
      setRecoveryState((prev) => (prev ? { ...prev, dbError: msg } : null));
      toast.error(msg);
    } finally {
      setIsRecovering(false);
    }
  };

  // Recovery action: clean up the uploaded R2 object (and orphan standalone content_item if applicable)
  const handleCleanupUploadedR2 = async () => {
    if (!recoveryState || isBusy) return;

    try {
      setIsRecovering(true);
      setErrorMessage(null);

      await deleteR2ObjectByKey(recoveryState.objectKey);

      if (recoveryState.mode === 'standalone' && recoveryState.contentId) {
        await supabase.from('content_items').delete().eq('id', recoveryState.contentId);
      }

      toast.success('Uploaded R2 object cleaned up successfully.');
      setRecoveryState(null);
    } catch (err: any) {
      const msg = err?.message || 'Failed to clean up uploaded R2 file.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsRecovering(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    setErrorMessage(null);
    setUploadDiagnostics(null);

    // 1. Validate audio file strictly BEFORE requesting presigned URL
    const validation = validateAudioFile(selectedFile);
    if (!validation.valid || !selectedFile || !validation.contentType) {
      const msg = validation.error || 'Please select a valid MP3, WAV, or M4A audio file.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const parsedDuration =
      durationSeconds.trim() !== '' ? Number(durationSeconds) : null;
    if (
      parsedDuration !== null &&
      (!Number.isFinite(parsedDuration) || parsedDuration < 0)
    ) {
      setErrorMessage('Duration in seconds must be a valid non-negative number.');
      return;
    }

    if (mode === 'standalone') {
      const hasAnyTitle =
        titleHi.trim().length > 0 ||
        titleEn.trim().length > 0 ||
        titleMr.trim().length > 0;

      if (!hasAnyTitle) {
        setErrorMessage(
          'Please enter a title in at least one language (Hindi, English, or Marathi).'
        );
        return;
      }

      const cleanSlug = slug.trim().toLowerCase();
      if (!cleanSlug) {
        setErrorMessage('Please enter a unique slug for this standalone audio.');
        return;
      }

      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
        setErrorMessage(
          'Slug must contain only lowercase letters, numbers, and hyphens (e.g. gayatri-mantra-audio).'
        );
        return;
      }
    } else {
      if (!selectedContentId) {
        setErrorMessage('Please search and select an existing content item to attach this audio.');
        return;
      }
    }

    let createdStandaloneContentId: string | null = null;
    let r2Uploaded = false;
    let uploadedPublicUrl = '';
    let uploadedObjectKey = '';

    try {
      setStage('validating');
      setUploadProgress(0);

      let targetContentId = selectedContentId;

      if (mode === 'standalone') {
        const cleanSlug = slug.trim().toLowerCase();

        // Check slug uniqueness before creating records or uploading
        const { data: existingSlugRow, error: slugCheckErr } = await supabase
          .from('content_items')
          .select('id')
          .eq('slug', cleanSlug)
          .maybeSingle();

        if (slugCheckErr) {
          throw new Error(`Failed to verify slug uniqueness: ${slugCheckErr.message}`);
        }

        if (existingSlugRow) {
          throw new Error(
            `The slug "${cleanSlug}" is already in use. Please choose a different unique slug.`
          );
        }

        // Step 2 (Standalone): Create content_items record with type = 'audio', unique slug, status = 'published'
        setStage('creating_content');
        const { data: insertedContent, error: contentInsertErr } = await supabase
          .from('content_items')
          .insert([
            {
              type: 'audio',
              slug: cleanSlug,
              status: 'published',
              published_at: new Date().toISOString(),
              sort_order: 0,
              is_multi_scene: false,
            },
          ])
          .select('id')
          .single();

        if (contentInsertErr) {
          if (contentInsertErr.code === '23505') {
            throw new Error(
              `A content item with slug "${cleanSlug}" already exists. Please use a unique slug.`
            );
          }
          throw new Error(`Failed to create audio content item: ${contentInsertErr.message}`);
        }

        if (!insertedContent?.id) {
          throw new Error('Content item was created but no ID was returned.');
        }

        createdStandaloneContentId = insertedContent.id;
        targetContentId = insertedContent.id;

        // Step 3 (Standalone): Insert provided language translations into content_translations
        const translationRows: Array<{
          content_id: string;
          language: 'hi' | 'en' | 'mr';
          title: string;
          short_intro: null;
          body: null;
        }> = [];

        if (titleHi.trim()) {
          translationRows.push({
            content_id: targetContentId,
            language: 'hi',
            title: titleHi.trim(),
            short_intro: null,
            body: null,
          });
        }
        if (titleEn.trim()) {
          translationRows.push({
            content_id: targetContentId,
            language: 'en',
            title: titleEn.trim(),
            short_intro: null,
            body: null,
          });
        }
        if (titleMr.trim()) {
          translationRows.push({
            content_id: targetContentId,
            language: 'mr',
            title: titleMr.trim(),
            short_intro: null,
            body: null,
          });
        }

        if (translationRows.length > 0) {
          const { error: transErr } = await supabase
            .from('content_translations')
            .insert(translationRows);

          if (transErr) {
            throw new Error(`Failed to save audio translations: ${transErr.message}`);
          }
        }
      }

      // Step 4: Request R2 presigned upload URL from deployed Edge Function
      setStage('requesting_url');
      const presigned = await requestPresignedUploadUrl(
        selectedFile.name,
        validation.contentType
      );

      // Step 5: Upload actual binary File directly to Cloudflare R2 via PUT
      // Uses presigned.effectiveContentType so PUT Content-Type matches the presigned signature exactly
      setStage('uploading_r2');
      await uploadFileToR2(
        presigned.uploadUrl,
        selectedFile,
        presigned.effectiveContentType,
        (pct) => setUploadProgress(pct),
        {
          requestedContentType: presigned.requestedContentType,
          extraHeaders: presigned.extraHeaders,
          inspection: presigned.inspection,
        }
      );

      r2Uploaded = true;
      uploadedPublicUrl = presigned.publicUrl;
      uploadedObjectKey = presigned.objectKey;

      // Step 6: Insert uploaded audio metadata into content_media
      setStage('saving_media');
      await insertContentMediaRecord(targetContentId, presigned.publicUrl);

      toast.success(
        mode === 'standalone'
          ? 'Standalone audio uploaded and published successfully!'
          : 'Audio attached to content item successfully!'
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Audio upload workflow failed:', err);
      const actualError = err?.message || 'Audio upload failed.';

      if (r2Uploaded && uploadedPublicUrl) {
        // R2 upload succeeded, but content_media DB insertion failed -> retain URL & object key for recovery
        const targetId = createdStandaloneContentId || selectedContentId;
        setRecoveryState({
          publicUrl: uploadedPublicUrl,
          objectKey: uploadedObjectKey,
          contentId: targetId,
          mode,
          dbError: actualError,
        });
        setErrorMessage(
          `File uploaded to R2, but database insertion failed: ${actualError}`
        );
        toast.error('R2 upload succeeded, but saving to database failed.');
      } else {
        // Roll back newly created standalone content_items row if R2 upload never completed
        if (createdStandaloneContentId) {
          try {
            await supabase
              .from('content_items')
              .delete()
              .eq('id', createdStandaloneContentId);
          } catch (rollbackErr) {
            console.warn('Could not roll back orphan standalone content_item:', rollbackErr);
          }
        }
        if (err instanceof R2UploadError) {
          setUploadDiagnostics(err.diagnostics);
        }
        setErrorMessage(actualError);
        toast.error(actualError);
      }
    } finally {
      setStage('idle');
    }
  };

  const getStageLabel = (): string => {
    switch (stage) {
      case 'validating':
        return 'Validating audio file & metadata...';
      case 'creating_content':
        return 'Creating audio content item & translations...';
      case 'requesting_url':
        return 'Requesting secure R2 presigned upload URL...';
      case 'uploading_r2':
        return `Uploading audio directly to Cloudflare R2 (${uploadProgress}%)...`;
      case 'saving_media':
        return 'Saving audio record to content_media...';
      default:
        return '';
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard`);
    } catch {
      toast.error('Failed to copy to clipboard');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-neutral-200 shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
              <Headphones className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">Upload Audio</h2>
              <p className="text-xs text-neutral-500">
                Direct Cloudflare R2 upload via authenticated presigned URL
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Mode Switcher */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-2">
              Upload Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isBusy || !!recoveryState}
                onClick={() => {
                  setMode('standalone');
                  setErrorMessage(null);
                  setUploadDiagnostics(null);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                  mode === 'standalone'
                    ? 'bg-orange-50/80 border-orange-300 ring-1 ring-orange-500/20'
                    : 'bg-white border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Headphones
                    className={`w-4 h-4 ${
                      mode === 'standalone' ? 'text-orange-600' : 'text-neutral-400'
                    }`}
                  />
                  <span
                    className={`text-xs font-semibold ${
                      mode === 'standalone' ? 'text-orange-900' : 'text-neutral-800'
                    }`}
                  >
                    Standalone Audio
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 mt-1">
                  Create a new audio content item with trilingual titles & slug
                </p>
              </button>

              <button
                type="button"
                disabled={isBusy || !!recoveryState}
                onClick={() => {
                  setMode('attach');
                  setErrorMessage(null);
                  setUploadDiagnostics(null);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                  mode === 'attach'
                    ? 'bg-orange-50/80 border-orange-300 ring-1 ring-orange-500/20'
                    : 'bg-white border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Link2
                    className={`w-4 h-4 ${
                      mode === 'attach' ? 'text-orange-600' : 'text-neutral-400'
                    }`}
                  />
                  <span
                    className={`text-xs font-semibold ${
                      mode === 'attach' ? 'text-orange-900' : 'text-neutral-800'
                    }`}
                  >
                    Attach to Existing Content
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 mt-1">
                  Link audio narration to an existing shloka, story, or topic
                </p>
              </button>
            </div>
          </div>

          {/* Recovery Panel (shown if R2 upload succeeded but DB insert failed) */}
          {recoveryState && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1 min-w-0">
                  <h4 className="text-xs font-bold text-amber-950">
                    R2 File Uploaded — Database Save Failed (Recovery Available)
                  </h4>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {recoveryState.dbError}
                  </p>
                </div>
              </div>

              <div className="bg-white/90 rounded-lg border border-amber-200 p-3 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-500 font-medium shrink-0">Object Key:</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <code className="font-mono text-neutral-800 truncate">
                      {recoveryState.objectKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(recoveryState.objectKey, 'Object key')}
                      className="p-1 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                      title="Copy object key"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-500 font-medium shrink-0">Public URL:</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <code className="font-mono text-neutral-800 truncate">
                      {recoveryState.publicUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(recoveryState.publicUrl, 'Public URL')}
                      className="p-1 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                      title="Copy public URL"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRetryDatabaseSave}
                  disabled={isRecovering}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRecovering ? 'animate-spin' : ''}`} />
                  <span>Retry Database Save</span>
                </button>
                <button
                  type="button"
                  onClick={handleCleanupUploadedR2}
                  disabled={isRecovering}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clean Up R2 File</span>
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && !recoveryState && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed break-words">{errorMessage}</span>
              </div>

              {uploadDiagnostics && (
                <div className="bg-white/90 border border-red-200/80 rounded-lg p-3 space-y-2 text-[11px] text-neutral-700">
                  <div className="flex items-center justify-between gap-2 border-b border-red-100 pb-1.5">
                    <span className="font-semibold text-red-900">
                      R2 Upload Diagnostics (HTTP {uploadDiagnostics.httpStatus}
                      {uploadDiagnostics.s3ErrorCode ? ` • ${uploadDiagnostics.s3ErrorCode}` : ''})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          JSON.stringify(uploadDiagnostics, null, 2),
                          'R2 diagnostics'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200/80 rounded cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                  </div>

                  {uploadDiagnostics.detectedIssues.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded p-2 text-amber-950 space-y-1">
                      <p className="font-semibold text-[10px] uppercase tracking-wide text-amber-800">
                        Detected Presigned URL / Request Issue
                      </p>
                      {uploadDiagnostics.detectedIssues.map((issue, idx) => (
                        <p key={idx} className="leading-relaxed">
                          {issue}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 font-mono text-[10px]">
                    <div className="truncate" title={uploadDiagnostics.targetUrl}>
                      <span className="text-neutral-500">Target: </span>
                      <span className="text-neutral-900">
                        {uploadDiagnostics.method} {uploadDiagnostics.targetHost}
                      </span>
                    </div>
                    <div className="truncate" title={uploadDiagnostics.pageOrigin}>
                      <span className="text-neutral-500">Origin: </span>
                      <span className="text-neutral-900">{uploadDiagnostics.pageOrigin}</span>
                    </div>
                    <div>
                      <span className="text-neutral-500">Presign Content-Type: </span>
                      <span className="text-neutral-900">
                        {uploadDiagnostics.requestedContentType}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-500">PUT Content-Type: </span>
                      <span className="text-neutral-900">
                        {uploadDiagnostics.putContentType}{' '}
                        ({uploadDiagnostics.contentTypeMatched ? 'exact match' : 'differs'})
                      </span>
                    </div>
                    <div className="sm:col-span-2 break-all">
                      <span className="text-neutral-500">X-Amz-SignedHeaders: </span>
                      <span className="text-neutral-900">
                        {uploadDiagnostics.signedHeaders.length > 0
                          ? uploadDiagnostics.signedHeaders.join('; ')
                          : '(none in URL)'}
                      </span>
                    </div>
                    {uploadDiagnostics.checksumParams.length > 0 && (
                      <div className="sm:col-span-2 break-all">
                        <span className="text-neutral-500">Checksum Params: </span>
                        <span className="text-neutral-900">
                          {uploadDiagnostics.checksumParams.join(', ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {uploadDiagnostics.responseBody && (
                    <div className="pt-1 border-t border-neutral-100">
                      <span className="text-[10px] font-semibold text-neutral-500 block mb-0.5">
                        Response Body (HTTP {uploadDiagnostics.httpStatus}
                        {uploadDiagnostics.httpStatusText
                          ? ` — ${uploadDiagnostics.httpStatusText}`
                          : ''}
                        ):
                      </span>
                      <pre className="text-[10px] font-mono bg-neutral-50 border border-neutral-200 rounded p-2 whitespace-pre-wrap break-all max-h-28 overflow-y-auto text-neutral-800">
                        {uploadDiagnostics.responseBody}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Mode 2: Searchable Existing Content Selector */}
          {mode === 'attach' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                Select Existing Content Item <span className="text-red-500">*</span>
              </label>

              <div className="relative">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={contentSearch}
                    onFocus={() => setIsContentDropdownOpen(true)}
                    onChange={(e) => {
                      setContentSearch(e.target.value);
                      setIsContentDropdownOpen(true);
                    }}
                    disabled={isBusy || !!recoveryState}
                    placeholder="Search content by title (EN/HI/MR), slug, or type..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/60 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>

                {/* Selected Content Chip */}
                {selectedContentObj && (
                  <div className="mt-2 p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="text-xs font-semibold text-neutral-900 truncate">
                          {selectedContentObj.displayTitle}
                        </span>
                      </div>
                      <div className="text-[10px] text-neutral-500 font-mono mt-0.5 truncate">
                        /{selectedContentObj.slug} • {selectedContentObj.type} • {selectedContentObj.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || !!recoveryState}
                      onClick={() => setSelectedContentId('')}
                      className="text-[11px] font-medium text-neutral-500 hover:text-red-600 px-2 py-0.5 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                )}

                {/* Dropdown List */}
                {isContentDropdownOpen && !selectedContentObj && (
                  <div className="mt-1.5 max-h-52 overflow-y-auto bg-white border border-neutral-200 rounded-xl shadow-md divide-y divide-neutral-100">
                    {loadingContents ? (
                      <div className="p-4 text-center text-xs text-neutral-400 flex items-center justify-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading existing content...</span>
                      </div>
                    ) : filteredContents.length === 0 ? (
                      <div className="p-4 text-center text-xs text-neutral-400">
                        No content items matching "{contentSearch}".
                      </div>
                    ) : (
                      filteredContents.slice(0, 50).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedContentId(item.id);
                            setContentSearch('');
                            setIsContentDropdownOpen(false);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-orange-50/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-900 block truncate">
                              {item.displayTitle}
                            </span>
                            <span className="text-[10px] text-neutral-400 font-mono block truncate">
                              /{item.slug}
                              {item.titleHi && item.titleHi !== item.displayTitle
                                ? ` • ${item.titleHi}`
                                : ''}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 text-neutral-700 capitalize shrink-0">
                            {item.type}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <p className="text-[11px] text-neutral-400">
                Attaching audio adds a media record only and does not modify the existing content&apos;s text, slug, or translations.
              </p>
            </div>
          )}

          {/* Audio File Picker */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-neutral-700">
              Audio File <span className="text-red-500">*</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
              onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
              disabled={isBusy || !!recoveryState}
              className="hidden"
              id="dharma-audio-file-input"
            />

            {!selectedFile ? (
              <label
                htmlFor="dharma-audio-file-input"
                className={`block rounded-xl border-2 border-dashed border-neutral-300 hover:border-orange-400 bg-neutral-50/50 hover:bg-orange-50/20 p-6 text-center transition-all ${
                  isBusy || recoveryState ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <UploadCloud className="w-7 h-7 text-orange-600 mx-auto mb-2" />
                <span className="text-xs font-semibold text-neutral-800 block">
                  Click to choose an audio file
                </span>
                <span className="text-[11px] text-neutral-500 block mt-1">
                  Supported formats: MP3, WAV, M4A • Maximum size: {MAX_AUDIO_SIZE_MB} MB
                </span>
              </label>
            ) : (
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
                    <FileAudio className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-neutral-900 block truncate">
                      {selectedFile.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 mt-0.5">
                      <span>{formatFileSize(selectedFile.size)}</span>
                      <span>•</span>
                      <span className="font-mono text-[10px]">{validatedMimeType}</span>
                      {durationSeconds && (
                        <>
                          <span>•</span>
                          <span>{formatDuration(Number(durationSeconds))}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isBusy || !!recoveryState}
                  onClick={() => {
                    handleFileSelect(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="text-xs font-medium text-neutral-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          {/* Mode 1: Standalone Audio Title & Slug Fields */}
          {mode === 'standalone' && (
            <div className="space-y-4 p-4 rounded-xl bg-neutral-50/70 border border-neutral-200/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-800">
                  Standalone Audio Titles & Slug
                </span>
                <span className="text-[11px] text-neutral-400">
                  At least one title required
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Title in Hindi (हिन्दी)
                  </label>
                  <input
                    type="text"
                    value={titleHi}
                    onChange={(e) => setTitleHi(e.target.value)}
                    disabled={isBusy || !!recoveryState}
                    placeholder="गायत्री मंत्र पाठ"
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Title in English
                  </label>
                  <input
                    type="text"
                    value={titleEn}
                    onChange={(e) => handleTitleEnChange(e.target.value)}
                    disabled={isBusy || !!recoveryState}
                    placeholder="Gayatri Mantra Recitation"
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Title in Marathi (मराठी)
                  </label>
                  <input
                    type="text"
                    value={titleMr}
                    onChange={(e) => setTitleMr(e.target.value)}
                    disabled={isBusy || !!recoveryState}
                    placeholder="गायत्री मंत्र पठण"
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-semibold text-neutral-700">
                    Slug <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    disabled={isBusy || !!recoveryState}
                    onClick={() => {
                      const sourceText = titleEn || selectedFile?.name || '';
                      const generated = generateSlug(sourceText);
                      if (generated) {
                        setSlug(generated);
                        setAutoSlug(true);
                      }
                    }}
                    className="text-[10px] font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    Auto-generate
                  </button>
                </div>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setAutoSlug(false);
                    setSlug(e.target.value.toLowerCase());
                  }}
                  disabled={isBusy || !!recoveryState}
                  placeholder="gayatri-mantra-recitation"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
                <p className="text-[10px] text-neutral-400 mt-1">
                  Created as <code className="font-mono">type = &quot;audio&quot;</code> with <code className="font-mono">status = &quot;published&quot;</code> in <code className="font-mono">content_items</code>.
                </p>
              </div>
            </div>
          )}

          {/* Language & Duration Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Audio Language <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as AudioLanguage)}
                  disabled={isBusy || !!recoveryState}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer"
                >
                  {AUDIO_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label} — {lang.native}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Duration (seconds)
              </label>
              <div className="relative">
                <Clock className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(e.target.value)}
                  disabled={isBusy || !!recoveryState}
                  placeholder={isExtractingDuration ? 'Detecting...' : 'Auto-extracted from audio'}
                  className="w-full pl-9 pr-14 py-2 text-xs bg-neutral-50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
                {durationSeconds !== '' && !Number.isNaN(Number(durationSeconds)) && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-neutral-500">
                    {formatDuration(Number(durationSeconds))}
                  </span>
                )}
              </div>
              {durationWarning && (
                <p className="text-[10px] text-amber-700 mt-1">{durationWarning}</p>
              )}
            </div>
          </div>

          {/* Optional Transcript */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Transcript <span className="text-neutral-400 font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <FileText className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5 pointer-events-none" />
              <textarea
                rows={3}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                disabled={isBusy || !!recoveryState}
                placeholder="Optional audio transcript, verse lyrics, or narration text..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>

          {/* Live Upload Progress Indicator */}
          {stage !== 'idle' && (
            <div className="p-3.5 rounded-xl bg-orange-50/70 border border-orange-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-orange-900 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange-600" />
                  <span>{getStageLabel()}</span>
                </span>
                {stage === 'uploading_r2' && (
                  <span className="font-mono font-bold text-orange-700">
                    {uploadProgress}%
                  </span>
                )}
              </div>
              <div className="w-full h-2 bg-orange-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-orange-600 transition-all duration-200 rounded-full"
                  style={{
                    width:
                      stage === 'uploading_r2'
                        ? `${uploadProgress}%`
                        : stage === 'saving_media'
                        ? '95%'
                        : stage === 'requesting_url'
                        ? '35%'
                        : stage === 'creating_content'
                        ? '20%'
                        : '10%',
                  }}
                />
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 border-t border-neutral-200/80 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>

            {!recoveryState && (
              <button
                type="submit"
                disabled={isBusy || !selectedFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isBusy ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {mode === 'standalone'
                        ? 'Upload Standalone Audio'
                        : 'Upload & Attach Audio'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
