import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  UploadCloud,
  Headphones,
  FileAudio,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Globe,
  Clock,
  RotateCcw,
  XCircle,
  AlertTriangle,
  Play,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { AudioLanguage } from '../types';
import {
  validateAudioFile,
  extractAudioDuration,
  uploadAudioViaWorker,
  deleteR2FilesByUrls,
  formatDuration,
  formatFileSize,
  getTranslationLanguageForMedia,
  generateMediaSlug,
  MAX_BULK_AUDIO_SIZE_MB,
  MAX_BULK_AUDIO_SIZE_BYTES,
} from '../lib/audioUpload';

interface BulkAudioUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type ItemUploadStatus =
  | 'pending'
  | 'uploading'
  | 'saving_db'
  | 'completed'
  | 'failed'
  | 'cancelled';

interface BulkAudioRow {
  id: string;
  file: File;
  mimeType: string;
  title: string;
  durationSeconds: number | null;
  uploadStatus: ItemUploadStatus;
  uploadProgress: number;
  uploadError: string | null;
  validationError: string | null;
  publicUrl: string | null;
}

const AUDIO_LANGUAGES: Array<{ value: AudioLanguage; label: string; native: string }> = [
  { value: 'hi', label: 'Hindi', native: 'हिन्दी (hi)' },
  { value: 'en', label: 'English', native: 'English (en)' },
  { value: 'mr', label: 'Marathi', native: 'मराठी (mr)' },
  { value: 'sa', label: 'Sanskrit', native: 'संस्कृतम् (sa)' },
];

const TITLE_PLACEHOLDERS: Record<'hi' | 'en' | 'mr', string> = {
  hi: 'उदा. गायत्री मंत्र पाठ',
  en: 'e.g. Gayatri Mantra Recitation',
  mr: 'उदा. गायत्री मंत्र पठण',
};

function createRowId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `aud_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

async function resolveUniqueAudioSlug(
  title: string,
  fileName: string,
  reservedInBatch: Set<string>
): Promise<string> {
  const base =
    generateMediaSlug(title) || generateMediaSlug(fileName) || `audio-${Date.now()}`;

  let candidate = base;
  for (let attempt = 0; attempt < 8; attempt++) {
    if (!reservedInBatch.has(candidate)) {
      const { data, error } = await supabase
        .from('content_items')
        .select('id')
        .eq('slug', candidate)
        .maybeSingle();

      if (!error && !data) {
        reservedInBatch.add(candidate);
        return candidate;
      }
    }
    const suffix =
      attempt === 0
        ? '2'
        : `${Date.now().toString(36).slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
    candidate = `${base}-${suffix}`;
  }

  const fallback = `${base}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  reservedInBatch.add(fallback);
  return fallback;
}

export const BulkAudioUploadModal: React.FC<BulkAudioUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rows, setRows] = useState<BulkAudioRow[]>([]);
  const [commonLanguage, setCommonLanguage] = useState<AudioLanguage>('hi');
  const [isQueueRunning, setIsQueueRunning] = useState(false);
  const [currentUploadingId, setCurrentUploadingId] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const rowsRef = useRef<BulkAudioRow[]>([]);
  rowsRef.current = rows;

  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const isQueueRunningRef = useRef(false);
  const cancelQueueRequestedRef = useRef(false);
  const activeUploadAbortRef = useRef<AbortController | null>(null);

  const updateRow = useCallback((id: string, patch: Partial<BulkAudioRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);

  // Warn before browser refresh/tab close during an active upload queue
  useEffect(() => {
    if (!isOpen || !isQueueRunning) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isOpen, isQueueRunning]);

  // Reset modal state on close
  useEffect(() => {
    if (!isOpen) {
      cancelQueueRequestedRef.current = true;
      isQueueRunningRef.current = false;
      activeUploadAbortRef.current?.abort();
      activeUploadAbortRef.current = null;

      setRows([]);
      setCommonLanguage('hi');
      setIsQueueRunning(false);
      setCurrentUploadingId(null);
      setGlobalError(null);
      setShowCloseConfirm(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [isOpen]);

  const handleFilesAdded = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setGlobalError(null);

    const incoming = Array.from(fileList);
    const validRows: BulkAudioRow[] = [];
    const rejectedMessages: string[] = [];

    for (const file of incoming) {
      const validation = validateAudioFile(file, MAX_BULK_AUDIO_SIZE_BYTES);
      if (!validation.valid) {
        rejectedMessages.push(`${file.name}: ${validation.error}`);
        continue;
      }

      validRows.push({
        id: createRowId(),
        file,
        mimeType: validation.contentType || 'audio/mpeg',
        title: '',
        durationSeconds: null,
        uploadStatus: 'pending',
        uploadProgress: 0,
        uploadError: null,
        validationError: null,
        publicUrl: null,
      });
    }

    if (rejectedMessages.length > 0) {
      const msg =
        rejectedMessages.length === 1
          ? rejectedMessages[0]
          : `${rejectedMessages.length} file(s) rejected: ${rejectedMessages
              .slice(0, 2)
              .join(' | ')}`;
      setGlobalError(msg);
      toast.error(msg);
    }

    if (validRows.length === 0) return;

    setRows((prev) => [...prev, ...validRows]);

    // Extract audio durations sequentially in lightweight metadata pass
    for (const row of validRows) {
      if (!isOpenRef.current) break;
      try {
        const secs = await extractAudioDuration(row.file);
        updateRow(row.id, { durationSeconds: secs });
      } catch {
        // Duration optional if browser cannot read metadata
      }
    }
  };

  const handleRemoveRow = (rowId: string) => {
    const target = rowsRef.current.find((r) => r.id === rowId);
    if (!target) return;
    if (
      target.uploadStatus === 'uploading' ||
      target.uploadStatus === 'saving_db'
    ) {
      return;
    }

    setRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const runSequentialQueue = async (targetIds: string[]) => {
    if (isQueueRunningRef.current || targetIds.length === 0) return;

    isQueueRunningRef.current = true;
    cancelQueueRequestedRef.current = false;
    setIsQueueRunning(true);
    setGlobalError(null);
    setShowCloseConfirm(false);

    const reservedSlugs = new Set<string>();
    const targetTransLang = getTranslationLanguageForMedia(commonLanguage);
    let batchCompleted = 0;
    let batchFailed = 0;

    for (const rowId of targetIds) {
      if (cancelQueueRequestedRef.current || !isOpenRef.current) {
        break;
      }

      const row = rowsRef.current.find((r) => r.id === rowId);
      // Never re-upload completed files
      if (!row || row.uploadStatus === 'completed') {
        continue;
      }

      setCurrentUploadingId(rowId);

      let uploadedPublicUrl: string | null = null;
      let createdContentId: string | null = null;

      try {
        const fileValidation = validateAudioFile(row.file, MAX_BULK_AUDIO_SIZE_BYTES);
        if (!fileValidation.valid) {
          throw new Error(fileValidation.error || 'Invalid audio file.');
        }

        // 1. Upload original audio file directly via Cloudflare Worker POST API
        updateRow(rowId, {
          uploadStatus: 'uploading',
          uploadProgress: 0,
          uploadError: null,
          validationError: null,
        });

        const uploadAbort = new AbortController();
        activeUploadAbortRef.current = uploadAbort;

        const workerResult = await uploadAudioViaWorker(
          row.file,
          (pct) => updateRow(rowId, { uploadProgress: pct }),
          uploadAbort.signal
        );

        activeUploadAbortRef.current = null;
        uploadedPublicUrl = workerResult.publicUrl;

        // 2. Save content_items, content_translations, and content_media in Supabase
        updateRow(rowId, {
          uploadStatus: 'saving_db',
          uploadProgress: 100,
        });

        const uniqueSlug = await resolveUniqueAudioSlug(
          row.title,
          row.file.name,
          reservedSlugs
        );

        const { data: insertedContent, error: contentErr } = await supabase
          .from('content_items')
          .insert([
            {
              type: 'audio',
              slug: uniqueSlug,
              status: 'published',
              published_at: new Date().toISOString(),
              sort_order: 0,
              is_multi_scene: false,
            },
          ])
          .select('id')
          .single();

        if (contentErr || !insertedContent?.id) {
          throw new Error(
            contentErr?.message || 'Failed to create audio content_items record.'
          );
        }

        createdContentId = insertedContent.id;

        const { error: transErr } = await supabase
          .from('content_translations')
          .insert([
            {
              content_id: createdContentId,
              language: targetTransLang,
              title: row.title.trim(),
              short_intro: null,
              body: null,
            },
          ]);

        if (transErr) {
          throw new Error(`Failed to save audio translation: ${transErr.message}`);
        }

        const { error: mediaErr } = await supabase.from('content_media').insert([
          {
            content_id: createdContentId,
            media_type: 'audio',
            language: commonLanguage,
            media_url: uploadedPublicUrl,
            thumbnail_url: null,
            duration_seconds:
              row.durationSeconds !== null
                ? Math.max(0, Math.round(row.durationSeconds))
                : null,
            transcript: null,
          },
        ]);

        if (mediaErr) {
          throw new Error(`Failed to save content_media record: ${mediaErr.message}`);
        }

        // 3. Mark Completed before starting the next file
        updateRow(rowId, {
          uploadStatus: 'completed',
          uploadProgress: 100,
          uploadError: null,
          publicUrl: uploadedPublicUrl,
        });
        batchCompleted += 1;
      } catch (err: any) {
        activeUploadAbortRef.current = null;

        const isCancelledByQueue =
          cancelQueueRequestedRef.current && !uploadedPublicUrl;

        if (isCancelledByQueue) {
          updateRow(rowId, {
            uploadStatus: 'cancelled',
            uploadProgress: 0,
            uploadError: 'Upload cancelled before completion.',
          });
          break;
        }

        let errMsg = err?.message || 'Audio upload failed.';

        // Rollback partial DB / R2 artifacts if R2 upload succeeded before DB error
        if (createdContentId) {
          try {
            await supabase.from('content_items').delete().eq('id', createdContentId);
          } catch (dbCleanupErr) {
            console.warn('Failed to clean up partial content_items row:', dbCleanupErr);
          }
        }

        if (uploadedPublicUrl) {
          try {
            await deleteR2FilesByUrls([uploadedPublicUrl]);
            errMsg = `${errMsg} (Uploaded R2 object was cleaned up.)`;
          } catch (r2CleanupErr: any) {
            errMsg = `${errMsg} (Warning: R2 cleanup failed: ${
              r2CleanupErr?.message || 'error'
            })`;
          }
        }

        updateRow(rowId, {
          uploadStatus: 'failed',
          uploadProgress: 0,
          uploadError: errMsg,
        });
        batchFailed += 1;
      }
    }

    isQueueRunningRef.current = false;
    setIsQueueRunning(false);
    setCurrentUploadingId(null);

    if (batchCompleted > 0) {
      onSuccess();
    }

    if (!isOpenRef.current) return;

    if (cancelQueueRequestedRef.current) {
      toast('Bulk audio upload queue cancelled.');
    } else if (batchFailed === 0 && batchCompleted > 0) {
      toast.success(
        `Bulk upload complete! ${batchCompleted} audio ${
          batchCompleted === 1 ? 'file' : 'files'
        } uploaded.`
      );
    } else if (batchCompleted > 0 && batchFailed > 0) {
      toast.error(
        `Uploaded ${batchCompleted} audio file(s); ${batchFailed} failed. You can retry failed files.`
      );
    } else if (batchFailed > 0) {
      toast.error(`${batchFailed} audio file(s) failed to upload.`);
    }
  };

  const handleStartBulkUpload = () => {
    if (isQueueRunningRef.current) return;
    setGlobalError(null);

    const eligibleRows = rowsRef.current.filter(
      (r) => r.uploadStatus !== 'completed'
    );

    if (eligibleRows.length === 0) {
      toast.error('Please select at least one pending audio file to upload.');
      return;
    }

    let invalidCount = 0;
    const validatedRows = rowsRef.current.map((r) => {
      if (r.uploadStatus === 'completed') return r;
      if (!r.title.trim()) {
        invalidCount += 1;
        return { ...r, validationError: 'Title is required for every audio file.' };
      }
      return { ...r, validationError: null };
    });

    if (invalidCount > 0) {
      setRows(validatedRows);
      const msg = `Please enter a required title for ${invalidCount} pending audio ${
        invalidCount === 1 ? 'file' : 'files'
      }.`;
      setGlobalError(msg);
      toast.error(msg);
      return;
    }

    setRows(
      validatedRows.map((r) =>
        r.uploadStatus === 'failed' || r.uploadStatus === 'cancelled'
          ? { ...r, uploadStatus: 'pending', uploadError: null }
          : r
      )
    );

    void runSequentialQueue(eligibleRows.map((r) => r.id));
  };

  const handleRetryFailed = () => {
    if (isQueueRunningRef.current) return;
    setGlobalError(null);

    const retryRows = rowsRef.current.filter(
      (r) => r.uploadStatus === 'failed' || r.uploadStatus === 'cancelled'
    );
    if (retryRows.length === 0) return;

    let invalidCount = 0;
    const validatedRows = rowsRef.current.map((r) => {
      if (r.uploadStatus !== 'failed' && r.uploadStatus !== 'cancelled') return r;
      if (!r.title.trim()) {
        invalidCount += 1;
        return { ...r, validationError: 'Title is required.' };
      }
      return {
        ...r,
        validationError: null,
        uploadStatus: 'pending' as ItemUploadStatus,
        uploadError: null,
        uploadProgress: 0,
      };
    });

    setRows(validatedRows);

    if (invalidCount > 0) {
      const msg = 'Please fill in all required titles before retrying failed uploads.';
      setGlobalError(msg);
      toast.error(msg);
      return;
    }

    void runSequentialQueue(retryRows.map((r) => r.id));
  };

  const handleCancelQueue = () => {
    if (!isQueueRunningRef.current) return;
    cancelQueueRequestedRef.current = true;
    activeUploadAbortRef.current?.abort();
  };

  const handleRequestClose = () => {
    if (isQueueRunning) {
      setShowCloseConfirm(true);
      return;
    }
    onClose();
  };

  const handleConfirmStopAndClose = () => {
    handleCancelQueue();
    setShowCloseConfirm(false);
    onClose();
  };

  if (!isOpen) return null;

  const totalCount = rows.length;
  const completedCount = rows.filter((r) => r.uploadStatus === 'completed').length;
  const failedCount = rows.filter((r) => r.uploadStatus === 'failed').length;
  const pendingCount = rows.filter(
    (r) => r.uploadStatus === 'pending' || r.uploadStatus === 'cancelled'
  ).length;
  const activeCount = rows.filter(
    (r) => r.uploadStatus === 'uploading' || r.uploadStatus === 'saving_db'
  ).length;
  const currentUploadingRow = currentUploadingId
    ? rows.find((r) => r.id === currentUploadingId) || null
    : null;
  const processedCount = completedCount + failedCount;
  const overallProgressPercent =
    totalCount > 0
      ? Math.round(
          ((completedCount +
            failedCount +
            (currentUploadingRow
              ? currentUploadingRow.uploadProgress / 100
              : 0)) /
            totalCount) *
            100
        )
      : 0;

  const targetTransLang = getTranslationLanguageForMedia(commonLanguage);
  const uploadableCount = rows.filter((r) => r.uploadStatus !== 'completed').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-neutral-900/60 backdrop-blur-xs overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleRequestClose();
        }
      }}
    >
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-4xl my-4 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between bg-neutral-50/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 border border-orange-200/80 flex items-center justify-center shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-neutral-900 truncate">
                Bulk Upload Audio
              </h3>
              <p className="text-xs text-neutral-500 truncate">
                Select multiple audio files and upload them sequentially to Cloudflare R2
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close bulk audio upload modal"
            className="p-2 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Close Warning Banner during Active Upload */}
        {showCloseConfirm && isQueueRunning && (
          <div className="px-4 sm:px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-start gap-2 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Bulk audio upload is currently in progress.
                </p>
                <p className="text-[11px] text-amber-800">
                  Closing now will cancel remaining uploads. Already completed files will remain saved.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCloseConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer"
              >
                Keep Uploading
              </button>
              <button
                type="button"
                onClick={handleConfirmStopAndClose}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Stop &amp; Close
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {globalError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{globalError}</span>
            </div>
          )}

          {/* Top Settings + Multi-File Picker */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Common Audio Language */}
            <div className="p-4 rounded-xl bg-neutral-50/80 border border-neutral-200/80 space-y-2">
              <label
                htmlFor="bulk-audio-common-language"
                className="block text-xs font-bold text-neutral-800"
              >
                Common Audio Language <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="bulk-audio-common-language"
                  value={commonLanguage}
                  onChange={(e) => setCommonLanguage(e.target.value as AudioLanguage)}
                  disabled={isQueueRunning}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer disabled:opacity-60"
                >
                  {AUDIO_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label} — {lang.native}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                Applied to every file in this batch. Each individual title saves to{' '}
                <code className="font-mono font-semibold text-neutral-700">
                  {targetTransLang}
                </code>{' '}
                translations.
              </p>
            </div>

            {/* Multi-File Dropzone */}
            <div className="lg:col-span-2">
              <input
                ref={fileInputRef}
                id="bulk-audio-files-input"
                type="file"
                multiple
                accept=".mp3,.wav,.m4a,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/m4a,audio/aac"
                disabled={isQueueRunning}
                onChange={(e) => {
                  void handleFilesAdded(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <label
                htmlFor="bulk-audio-files-input"
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isQueueRunning) setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  if (!isQueueRunning && e.dataTransfer.files) {
                    void handleFilesAdded(e.dataTransfer.files);
                  }
                }}
                className={`h-full flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-all ${
                  isQueueRunning
                    ? 'opacity-50 cursor-not-allowed border-neutral-200 bg-neutral-50'
                    : isDragOver
                    ? 'border-orange-500 bg-orange-50/40 cursor-pointer'
                    : 'border-neutral-300 hover:border-orange-400 bg-neutral-50/50 hover:bg-orange-50/20 cursor-pointer'
                }`}
              >
                <UploadCloud className="w-6 h-6 text-orange-600 mb-1.5" />
                <span className="text-xs font-semibold text-neutral-800">
                  {rows.length > 0
                    ? 'Click or drop to add more audio files'
                    : 'Click to select multiple audio files or drag & drop'}
                </span>
                <span className="text-[11px] text-neutral-500 mt-1">
                  Supported: MP3, WAV, M4A • Max {MAX_BULK_AUDIO_SIZE_MB} MB per file
                </span>
              </label>
            </div>
          </div>

          {/* Queue Summary & Progress Bar */}
          {rows.length > 0 && (
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/90 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-md bg-white border border-neutral-200 font-semibold text-neutral-800">
                    Total: {totalCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 font-semibold text-emerald-700">
                    Completed: {completedCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-red-50 border border-red-200 font-semibold text-red-700">
                    Failed: {failedCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-neutral-100 border border-neutral-200 font-semibold text-neutral-700">
                    Pending: {pendingCount + activeCount}
                  </span>
                </div>

                <span className="text-xs font-mono font-bold text-orange-700">
                  Overall: {Math.min(100, overallProgressPercent)}% ({processedCount}/{totalCount})
                </span>
              </div>

              <div className="w-full h-2 bg-neutral-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-orange-600 transition-all duration-200 rounded-full"
                  style={{ width: `${Math.min(100, overallProgressPercent)}%` }}
                />
              </div>

              {currentUploadingRow && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-orange-900 bg-orange-50/80 border border-orange-200 rounded-lg px-3 py-2">
                  <span className="font-semibold flex items-center gap-1.5 min-w-0">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange-600 shrink-0" />
                    <span className="truncate">
                      Currently uploading:{' '}
                      {currentUploadingRow.title || currentUploadingRow.file.name}
                    </span>
                  </span>
                  <span className="font-mono font-semibold shrink-0">
                    {currentUploadingRow.uploadStatus === 'saving_db'
                      ? 'Saving record...'
                      : `${currentUploadingRow.uploadProgress}%`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Individual File Rows */}
          {rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-800">
                  Audio Files ({rows.length})
                </span>
                {!isQueueRunning && rows.some((r) => r.uploadStatus !== 'completed') && (
                  <span className="text-[11px] text-neutral-400">
                    Each file requires its own individual title
                  </span>
                )}
              </div>

              {rows.map((row, index) => {
                const isCompleted = row.uploadStatus === 'completed';
                const isActive =
                  row.uploadStatus === 'uploading' || row.uploadStatus === 'saving_db';
                const isLocked = isCompleted || isQueueRunning;

                return (
                  <div
                    key={row.id}
                    className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
                      isCompleted
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : row.uploadStatus === 'failed'
                        ? 'bg-red-50/40 border-red-200'
                        : isActive
                        ? 'bg-orange-50/40 border-orange-300'
                        : row.validationError
                        ? 'bg-red-50/30 border-red-300'
                        : 'bg-white border-neutral-200'
                    }`}
                  >
                    {/* Row Header: File Info + Upload Status + Remove */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center shrink-0 text-xs font-bold">
                          {index + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <FileAudio className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                            <span className="text-xs font-semibold text-neutral-900 truncate">
                              {row.file.name}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 mt-0.5">
                            <span>{formatFileSize(row.file.size)}</span>
                            <span>•</span>
                            <span className="font-mono text-[10px]">{row.mimeType}</span>
                            {row.durationSeconds !== null && (
                              <>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {formatDuration(row.durationSeconds)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isCompleted && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Completed</span>
                          </span>
                        )}
                        {row.uploadStatus === 'failed' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-100 text-red-700">
                            <AlertCircle className="w-3 h-3" />
                            <span>Failed</span>
                          </span>
                        )}
                        {row.uploadStatus === 'cancelled' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-800">
                            <XCircle className="w-3 h-3" />
                            <span>Cancelled</span>
                          </span>
                        )}
                        {isActive && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-orange-100 text-orange-800">
                            <RefreshCw className="w-3 h-3 animate-spin" />
                            <span>
                              {row.uploadStatus === 'saving_db'
                                ? 'Saving DB'
                                : `Uploading ${row.uploadProgress}%`}
                            </span>
                          </span>
                        )}
                        {row.uploadStatus === 'pending' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-600">
                            Pending
                          </span>
                        )}

                        {!isActive && !isCompleted && !isQueueRunning && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            title="Remove file from queue"
                            className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Individual Title Input */}
                    <div>
                      <label
                        htmlFor={`bulk-audio-title-${row.id}`}
                        className="block text-[11px] font-semibold text-neutral-700 mb-1"
                      >
                        Title ({targetTransLang.toUpperCase()}){' '}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        id={`bulk-audio-title-${row.id}`}
                        type="text"
                        value={row.title}
                        disabled={isLocked}
                        onChange={(e) =>
                          updateRow(row.id, {
                            title: e.target.value,
                            validationError: null,
                          })
                        }
                        placeholder={TITLE_PLACEHOLDERS[targetTransLang]}
                        className={`w-full px-3 py-2 text-xs bg-white border rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 disabled:bg-neutral-50 disabled:text-neutral-600 ${
                          row.validationError ? 'border-red-400' : 'border-neutral-200'
                        }`}
                      />
                      {row.validationError && (
                        <p className="text-[11px] text-red-600 mt-1">
                          {row.validationError}
                        </p>
                      )}
                    </div>

                    {/* Active Upload Progress Bar */}
                    {row.uploadStatus === 'uploading' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-orange-900">
                          <span>Uploading to Cloudflare R2...</span>
                          <span className="font-mono font-bold">{row.uploadProgress}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-orange-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-orange-600 transition-all duration-150 rounded-full"
                            style={{ width: `${row.uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Row Upload Error */}
                    {row.uploadError && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-800 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                        <span>{row.uploadError}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-neutral-200/80 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="text-[11px] text-neutral-500">
            {rows.length === 0
              ? `Select MP3, WAV, or M4A files (max ${MAX_BULK_AUDIO_SIZE_MB} MB each) to begin.`
              : isQueueRunning
              ? 'Processing files strictly one by one...'
              : `${completedCount} of ${totalCount} uploaded`}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {isQueueRunning ? (
              <button
                type="button"
                onClick={handleCancelQueue}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel Queue</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
                >
                  {completedCount > 0 && uploadableCount === 0 ? 'Done' : 'Close'}
                </button>

                {failedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Failed ({failedCount})</span>
                  </button>
                )}

                {uploadableCount > 0 && (
                  <button
                    type="button"
                    onClick={handleStartBulkUpload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Bulk Upload Audio ({uploadableCount})</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
