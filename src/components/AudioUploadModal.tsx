import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  Pencil,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { AudioLanguage, ContentMediaItem } from '../types';
import {
  validateAudioFile,
  extractAudioDuration,
  extractR2ObjectKey,
  uploadAudioViaWorker,
  deleteR2FilesByUrls,
  formatDuration,
  formatFileSize,
  MAX_MEDIA_SIZE_MB,
} from '../lib/mediaUpload';
import {
  CompressionResolution,
  MediaCompressionPanel,
} from './MediaCompressionPanel';

interface AudioUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editItem?: ContentMediaItem | null;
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
  | 'uploading_r2'
  | 'deleting_old_r2'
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
  editItem = null,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isEditMode = Boolean(editItem);

  // Mode
  const [mode, setMode] = useState<UploadMode>('standalone');

  // Shared Audio File & Metadata fields
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [compressionResolution, setCompressionResolution] =
    useState<CompressionResolution>({ status: 'none', file: null });
  const [validatedMimeType, setValidatedMimeType] = useState<string>('');
  const isSubmittingRef = useRef(false);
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
  const [recoveryState, setRecoveryState] = useState<R2RecoveryState | null>(null);
  const [isRecovering, setIsRecovering] = useState(false);

  const isBusy = stage !== 'idle' || isRecovering;
  const isCompressingAudio = Boolean(selectedFile) && compressionResolution.status === 'compressing';
  const needsCompressionConfirmation =
    Boolean(selectedFile) && compressionResolution.status === 'needs_confirmation';

  const handleAudioResolutionChange = useCallback(
    (resolution: CompressionResolution) => {
      setCompressionResolution(resolution);
      if (
        resolution.status === 'ready_compressed' ||
        resolution.status === 'ready_original'
      ) {
        setErrorMessage((prev) =>
          prev === 'Compression in progress. Please wait.' ||
          prev?.startsWith('Compression did not complete')
            ? null
            : prev
        );
      }
    },
    []
  );

  // Reset or populate modal when opened
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    isSubmittingRef.current = false;
    setSelectedFile(null);
    setCompressionResolution({ status: 'none', file: null });
    setValidatedMimeType('');
    setIsExtractingDuration(false);
    setDurationWarning(null);
    setContentSearch('');
    setIsContentDropdownOpen(false);
    setStage('idle');
    setUploadProgress(0);
    setErrorMessage(null);
    setRecoveryState(null);
    setIsRecovering(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (editItem) {
      const standalone = editItem.content_items?.type === 'audio';
      setMode(standalone ? 'standalone' : 'attach');
      setLanguage((editItem.language as AudioLanguage) || 'hi');
      setDurationSeconds(
        editItem.duration_seconds !== null && editItem.duration_seconds !== undefined
          ? String(editItem.duration_seconds)
          : ''
      );
      setTranscript(editItem.transcript || '');
      setSelectedContentId(editItem.content_id || '');

      const translations = editItem.content_items?.content_translations || [];
      setTitleHi(translations.find((t) => t.language === 'hi')?.title || '');
      setTitleEn(translations.find((t) => t.language === 'en')?.title || '');
      setTitleMr(translations.find((t) => t.language === 'mr')?.title || '');
      setSlug(editItem.content_items?.slug || '');
      setAutoSlug(false);
    } else {
      setMode('standalone');
      setLanguage('hi');
      setDurationSeconds('');
      setTranscript('');
      setTitleHi('');
      setTitleEn('');
      setTitleMr('');
      setSlug('');
      setAutoSlug(true);
      setSelectedContentId('');
    }
  }, [isOpen, editItem]);

  // Load existing content items for Attach mode (in Create mode)
  useEffect(() => {
    if (!isOpen || isEditMode) return;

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
  }, [isOpen, isEditMode]);

  if (!isOpen) return null;

  const handleFileSelect = async (file: File | null) => {
    setErrorMessage(null);
    setDurationWarning(null);

    if (!file) {
      setSelectedFile(null);
      setCompressionResolution({ status: 'none', file: null });
      setValidatedMimeType('');
      if (!isEditMode) {
        setDurationSeconds('');
      }
      return;
    }

    const validation = validateAudioFile(file);
    if (!validation.valid) {
      setSelectedFile(null);
      setCompressionResolution({ status: 'none', file: null });
      setValidatedMimeType('');
      if (!isEditMode) {
        setDurationSeconds('');
      }
      setErrorMessage(validation.error || 'Unsupported audio file.');
      toast.error(validation.error || 'Unsupported audio file.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    const mimeType = validation.contentType || 'audio/mpeg';
    // Synchronously mark as compressing so there is never a stale ready window on file replacement
    setCompressionResolution({ status: 'compressing', file: null });
    setSelectedFile(file);
    setValidatedMimeType(mimeType);

    if (!isEditMode && autoSlug && !slug && !titleEn.trim()) {
      const generated = generateSlug(file.name);
      if (generated) setSlug(generated);
    }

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
    if (!isEditMode && autoSlug) {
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
        thumbnail_url: null,
        duration_seconds: parsedDuration,
        transcript: transcript.trim() || null,
      },
    ]);

    if (mediaErr) {
      throw mediaErr;
    }
  };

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

  const handleCleanupUploadedR2 = async () => {
    if (!recoveryState || isBusy) return;

    try {
      setIsRecovering(true);
      setErrorMessage(null);

      await deleteR2FilesByUrls([recoveryState.publicUrl]);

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

  const saveStandaloneTranslations = async (targetContentId: string) => {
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

    if (isEditMode) {
      const { error: delErr } = await supabase
        .from('content_translations')
        .delete()
        .eq('content_id', targetContentId);
      if (delErr) {
        throw new Error(`Failed to update audio translations: ${delErr.message}`);
      }
    }

    if (translationRows.length > 0) {
      const { error: transErr } = await supabase
        .from('content_translations')
        .insert(translationRows);

      if (transErr) {
        throw new Error(`Failed to save audio translations: ${transErr.message}`);
      }
    }
  };

  const handleEditSubmit = async () => {
    if (!editItem) return;

    const parsedDuration =
      durationSeconds.trim() !== '' ? Number(durationSeconds) : null;
    if (
      parsedDuration !== null &&
      (!Number.isFinite(parsedDuration) || parsedDuration < 0)
    ) {
      setErrorMessage('Duration in seconds must be a valid non-negative number.');
      return;
    }

    const isStandalone = editItem.content_items?.type === 'audio';

    if (isStandalone) {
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
          'Slug must contain only lowercase letters, numbers, and hyphens.'
        );
        return;
      }
    }

    const fileToUpload =
      selectedFile &&
      (compressionResolution.status === 'ready_compressed' ||
        compressionResolution.status === 'ready_original')
        ? compressionResolution.file
        : null;

    if (selectedFile && !fileToUpload) {
      const msg =
        compressionResolution.status === 'compressing'
          ? 'Compression in progress. Please wait.'
          : 'Compression did not complete. Please confirm using the original file or retry compression.';
      setErrorMessage(msg);
      toast.error(msg, { id: 'audio-compression-gate' });
      return;
    }

    if (fileToUpload) {
      const validation = validateAudioFile(fileToUpload);
      if (!validation.valid) {
        const msg = validation.error || 'Please select a valid MP3, WAV, or M4A audio file.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }
    }

    isSubmittingRef.current = true;
    let newlyUploadedUrl = '';

    try {
      setStage('validating');
      setUploadProgress(0);

      // Check slug uniqueness if standalone slug changed
      if (isStandalone && editItem.content_id) {
        const cleanSlug = slug.trim().toLowerCase();
        if (cleanSlug !== editItem.content_items?.slug) {
          const { data: existingSlugRow, error: slugCheckErr } = await supabase
            .from('content_items')
            .select('id')
            .eq('slug', cleanSlug)
            .neq('id', editItem.content_id)
            .maybeSingle();

          if (slugCheckErr) {
            throw new Error(`Failed to verify slug uniqueness: ${slugCheckErr.message}`);
          }
          if (existingSlugRow) {
            throw new Error(`The slug "${cleanSlug}" is already in use.`);
          }
        }
      }

      let finalMediaUrl = editItem.media_url;

      // Replacement sequence per API contract:
      // 1. Upload new file
      // 2. Delete old R2 file(s)
      // 3. Update Supabase record with new URLs
      // If DB update fails, clean up newly uploaded files.
      if (fileToUpload) {
        setStage('uploading_r2');
        const uploadResult = await uploadAudioViaWorker(
          fileToUpload,
          (pct) => setUploadProgress(pct)
        );
        newlyUploadedUrl = uploadResult.publicUrl;
        finalMediaUrl = uploadResult.publicUrl;

        if (editItem.media_url && editItem.media_url !== newlyUploadedUrl) {
          setStage('deleting_old_r2');
          await deleteR2FilesByUrls([editItem.media_url]);
        }
      }

      setStage('saving_media');

      if (isStandalone && editItem.content_id) {
        const cleanSlug = slug.trim().toLowerCase();
        if (cleanSlug !== editItem.content_items?.slug) {
          const { error: slugUpdateErr } = await supabase
            .from('content_items')
            .update({ slug: cleanSlug, updated_at: new Date().toISOString() })
            .eq('id', editItem.content_id);
          if (slugUpdateErr) {
            throw new Error(`Failed to update slug: ${slugUpdateErr.message}`);
          }
        }
        await saveStandaloneTranslations(editItem.content_id);
      }

      const finalDuration =
        parsedDuration !== null ? Math.max(0, Math.round(parsedDuration)) : null;

      const { error: updateErr } = await supabase
        .from('content_media')
        .update({
          language,
          media_url: finalMediaUrl,
          duration_seconds: finalDuration,
          transcript: transcript.trim() || null,
        })
        .eq('id', editItem.id);

      if (updateErr) {
        throw new Error(`Failed to update audio record: ${updateErr.message}`);
      }

      toast.success(
        selectedFile
          ? 'Audio file replaced and metadata updated!'
          : 'Audio details updated successfully!'
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Audio update failed:', err);
      const actualError = err?.message || 'Failed to update audio.';

      if (newlyUploadedUrl) {
        try {
          await deleteR2FilesByUrls([newlyUploadedUrl]);
          toast.error(`${actualError} Newly uploaded R2 file was cleaned up.`);
        } catch (cleanupErr: any) {
          console.error('Failed to clean up newly uploaded R2 file:', cleanupErr);
          toast.error(
            `${actualError} Also failed to clean up new R2 file (${cleanupErr?.message || 'error'}).`
          );
        }
      } else {
        toast.error(actualError);
      }

      setErrorMessage(actualError);
    } finally {
      isSubmittingRef.current = false;
      setStage('idle');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || isSubmittingRef.current) return;

    if (selectedFile) {
      if (compressionResolution.status === 'compressing') {
        const msg = 'Compression in progress. Please wait.';
        setErrorMessage(msg);
        toast(msg, { id: 'audio-compression-wait' });
        return;
      }

      if (
        compressionResolution.status !== 'ready_compressed' &&
        compressionResolution.status !== 'ready_original'
      ) {
        const msg =
          'Compression did not complete. Please confirm using the original file or retry compression.';
        setErrorMessage(msg);
        toast.error(msg, { id: 'audio-compression-confirm' });
        return;
      }
    }

    setErrorMessage(null);

    if (isEditMode) {
      await handleEditSubmit();
      return;
    }

    // Create Mode: Validate chosen audio file strictly BEFORE uploading
    const fileToUpload =
      compressionResolution.status === 'ready_compressed' ||
      compressionResolution.status === 'ready_original'
        ? compressionResolution.file
        : null;
    const validation = validateAudioFile(fileToUpload);
    if (!validation.valid || !fileToUpload || !validation.contentType) {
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

    isSubmittingRef.current = true;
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

        await saveStandaloneTranslations(targetContentId);
      }

      // Upload chosen audio file via Cloudflare Worker API (file, fileName, mediaType = 'audio')
      setStage('uploading_r2');
      const uploadResult = await uploadAudioViaWorker(
        fileToUpload,
        (pct) => setUploadProgress(pct)
      );

      r2Uploaded = true;
      uploadedPublicUrl = uploadResult.publicUrl;
      uploadedObjectKey = uploadResult.objectKey;

      // Insert uploaded audio metadata into content_media
      setStage('saving_media');
      await insertContentMediaRecord(targetContentId, uploadResult.publicUrl);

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
        toast.error('Audio upload succeeded, but saving to database failed.');
      } else {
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
        setErrorMessage(actualError);
        toast.error(actualError);
      }
    } finally {
      isSubmittingRef.current = false;
      setStage('idle');
    }
  };

  const getStageLabel = (): string => {
    switch (stage) {
      case 'validating':
        return 'Validating audio file & metadata...';
      case 'creating_content':
        return 'Creating audio content item & translations...';
      case 'uploading_r2':
        return `Uploading audio to Cloudflare Worker (${uploadProgress}%)...`;
      case 'deleting_old_r2':
        return 'Removing replaced audio file from Cloudflare R2...';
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

  const isStandaloneEdit = isEditMode && editItem?.content_items?.type === 'audio';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-neutral-200 shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
              {isEditMode ? <Pencil className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">
                {isEditMode ? 'Edit Audio' : 'Upload Audio'}
              </h2>
              <p className="text-xs text-neutral-500">
                {isEditMode
                  ? 'Update metadata, translations, or replace the Cloudflare R2 audio file'
                  : 'Upload standalone audio or attach to existing content via Cloudflare R2'}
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
          {/* Mode Switcher (Create mode only) */}
          {!isEditMode ? (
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
          ) : (
            <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {isStandaloneEdit ? (
                  <Headphones className="w-4 h-4 text-orange-600 shrink-0" />
                ) : (
                  <Link2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-neutral-900 block truncate">
                    {isStandaloneEdit
                      ? 'Standalone Audio Item'
                      : `Attached to ${editItem?.content_items?.type || 'Content'}`}
                  </span>
                  <span className="text-[11px] font-mono text-neutral-500 block truncate">
                    /{editItem?.content_items?.slug || editItem?.content_id}
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white border border-neutral-200 text-neutral-600 uppercase shrink-0">
                Editing
              </span>
            </div>
          )}

          {/* Recovery Panel */}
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
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed break-words">{errorMessage}</span>
            </div>
          )}

          {/* Searchable Existing Content Selector (Create + Attach mode) */}
          {!isEditMode && mode === 'attach' && (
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

                {isContentDropdownOpen && !selectedContentObj && (
                  <div className="mt-1.5 max-h-52 overflow-y-auto bg-white border border-neutral-200 rounded-xl shadow-md divide-y divide-neutral-100">
                    {loadingContents ? (
                      <div className="p-4 text-center text-xs text-neutral-400 flex items-center justify-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading existing content...</span>
                      </div>
                    ) : filteredContents.length === 0 ? (
                      <div className="p-4 text-center text-xs text-neutral-400">
                        No content items matching &quot;{contentSearch}&quot;.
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

          {/* Current Audio Preview in Edit Mode */}
          {isEditMode && editItem?.media_url && (
            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200/80 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-neutral-700">Current Audio Track</span>
                <span className="font-mono text-neutral-400 truncate max-w-[260px]">
                  {extractR2ObjectKey(editItem.media_url) || editItem.media_url}
                </span>
              </div>
              <audio controls preload="none" src={editItem.media_url} className="w-full h-9" />
            </div>
          )}

          {/* Audio File Picker */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-neutral-700">
              {isEditMode ? (
                <span>
                  Replace Audio File{' '}
                  <span className="text-neutral-400 font-normal">(Optional)</span>
                </span>
              ) : (
                <span>
                  Audio File <span className="text-red-500">*</span>
                </span>
              )}
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/m4a,audio/aac"
              onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
              disabled={isBusy || !!recoveryState}
              className="hidden"
              id="dharma-audio-file-input"
            />

            {!selectedFile ? (
              <label
                htmlFor="dharma-audio-file-input"
                className={`block rounded-xl border-2 border-dashed border-neutral-300 hover:border-orange-400 bg-neutral-50/50 hover:bg-orange-50/20 p-5 text-center transition-all ${
                  isBusy || recoveryState ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <UploadCloud className="w-6 h-6 text-orange-600 mx-auto mb-1.5" />
                <span className="text-xs font-semibold text-neutral-800 block">
                  {isEditMode
                    ? 'Click to select a new audio file (replaces current file in R2)'
                    : 'Click to choose an audio file'}
                </span>
                <span className="text-[11px] text-neutral-500 block mt-1">
                  Supported formats: MP3, WAV, M4A • Maximum size: {MAX_MEDIA_SIZE_MB} MB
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

                <div className="flex items-center gap-1 shrink-0">
                  <label
                    htmlFor="dharma-audio-file-input"
                    className={`text-xs font-medium text-orange-600 hover:text-orange-700 px-2 py-1 rounded-lg hover:bg-orange-50 transition-colors ${
                      isBusy || recoveryState
                        ? 'opacity-50 pointer-events-none'
                        : 'cursor-pointer'
                    }`}
                  >
                    Replace
                  </label>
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
              </div>
            )}

            {selectedFile && !recoveryState && (
              <div className="pt-1.5">
                <MediaCompressionPanel
                  mediaKind="audio"
                  originalFile={selectedFile}
                  durationSeconds={durationSeconds ? Number(durationSeconds) : null}
                  disabled={isBusy}
                  onResolutionChange={handleAudioResolutionChange}
                />
              </div>
            )}
          </div>

          {/* Standalone Audio Title & Slug Fields */}
          {((!isEditMode && mode === 'standalone') || isStandaloneEdit) && (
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
                {!isEditMode && (
                  <p className="text-[10px] text-neutral-400 mt-1">
                    Created as <code className="font-mono">type = &quot;audio&quot;</code> with{' '}
                    <code className="font-mono">status = &quot;published&quot;</code> in{' '}
                    <code className="font-mono">content_items</code>.
                  </p>
                )}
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
                        : stage === 'deleting_old_r2'
                        ? '85%'
                        : stage === 'saving_media'
                        ? '95%'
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
                disabled={isBusy || (!isEditMode && !selectedFile)}
                aria-disabled={isBusy || isCompressingAudio || needsCompressionConfirmation}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed ${
                  isCompressingAudio || needsCompressionConfirmation
                    ? 'bg-orange-400 hover:bg-orange-500 cursor-pointer'
                    : 'bg-orange-600 hover:bg-orange-700 active:bg-orange-800 cursor-pointer'
                }`}
              >
                {isBusy ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{isEditMode ? 'Saving...' : 'Uploading...'}</span>
                  </>
                ) : isCompressingAudio ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Compressing...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {isEditMode
                        ? selectedFile
                          ? 'Replace & Save Changes'
                          : 'Save Changes'
                        : mode === 'standalone'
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
