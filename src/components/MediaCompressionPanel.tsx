import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  RefreshCw,
  XCircle,
  CheckCircle2,
  AlertCircle,
  ArrowDownRight,
  RotateCcw,
  Sliders,
  ShieldCheck,
} from 'lucide-react';
import {
  analyzeAudioEfficiency,
  compressAudioFile,
  compressVideoFile,
  CompressionCancelledError,
  CompressionResult,
  CompressionStage,
  isFfmpegSupported,
  terminateFfmpegInstance,
} from '../lib/mediaCompression';
import { formatFileSize } from '../lib/mediaUpload';

export type CompressionResolution =
  | { status: 'none'; file: null }
  | { status: 'compressing'; file: null }
  | { status: 'ready_compressed'; file: File }
  | { status: 'ready_original'; file: File }
  | { status: 'needs_confirmation'; file: null; reason: 'error' | 'cancelled' };

interface MediaCompressionPanelProps {
  mediaKind: 'audio' | 'video';
  originalFile: File | null;
  durationSeconds?: number | null;
  disabled?: boolean;
  onResolutionChange: (resolution: CompressionResolution) => void;
}

export const MediaCompressionPanel: React.FC<MediaCompressionPanelProps> = ({
  mediaKind,
  originalFile,
  durationSeconds,
  disabled = false,
  onResolutionChange,
}) => {
  const [stage, setStage] = useState<CompressionStage>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [useCompressed, setUseCompressed] = useState<boolean>(false);
  const [confirmedOriginal, setConfirmedOriginal] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const runIdRef = useRef<number>(0);
  const previewUrlRef = useRef<string | null>(null);

  const isCompressing = stage === 'loading_engine' || stage === 'compressing';
  const supportCheck = isFfmpegSupported();
  const efficiencyCheck =
    mediaKind === 'audio' && originalFile
      ? analyzeAudioEfficiency(originalFile, durationSeconds)
      : null;

  const replacePreviewUrl = useCallback((nextUrl: string | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }, []);

  const startCompressionForFile = useCallback(
    async (fileToCompress: File) => {
      // Cancel any previous in-flight compression job first
      runIdRef.current += 1;
      const myRunId = runIdRef.current;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        terminateFfmpegInstance();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setStage('loading_engine');
      setProgress(0);
      setStatusMessage('Preparing FFmpeg.wasm...');
      setErrorMessage(null);
      setResult(null);
      setUseCompressed(false);
      setConfirmedOriginal(false);
      replacePreviewUrl(null);
      onResolutionChange({ status: 'compressing', file: null });

      try {
        const compressor = mediaKind === 'video' ? compressVideoFile : compressAudioFile;
        const compressionResult = await compressor(fileToCompress, {
          signal: controller.signal,
          onStatus: (msg) => {
            if (runIdRef.current !== myRunId || controller.signal.aborted) return;
            setStatusMessage(msg);
            if (msg.toLowerCase().includes('compressing')) {
              setStage('compressing');
            }
          },
          onProgress: (pct) => {
            if (runIdRef.current !== myRunId || controller.signal.aborted) return;
            setStage('compressing');
            setProgress(pct);
          },
        });

        // Ignore stale results if another file replaced this one or it was cancelled
        if (runIdRef.current !== myRunId || controller.signal.aborted) {
          return;
        }

        const objUrl = URL.createObjectURL(compressionResult.compressedFile);
        replacePreviewUrl(objUrl);
        setResult(compressionResult);
        setStage('completed');

        const preferCompressed = compressionResult.isSmaller;
        setUseCompressed(preferCompressed);
        onResolutionChange(
          preferCompressed
            ? { status: 'ready_compressed', file: compressionResult.compressedFile }
            : { status: 'ready_original', file: fileToCompress }
        );
      } catch (err: any) {
        // Ignore stale errors from replaced/unmounted jobs
        if (runIdRef.current !== myRunId) {
          return;
        }

        if (err instanceof CompressionCancelledError || controller.signal.aborted) {
          setStage('cancelled');
          setStatusMessage('Compression was cancelled.');
          setUseCompressed(false);
          setConfirmedOriginal(false);
          onResolutionChange({
            status: 'needs_confirmation',
            file: null,
            reason: 'cancelled',
          });
        } else {
          setStage('error');
          setErrorMessage(
            err?.message ||
              'Compression failed on this device. Please confirm if you want to upload the original file.'
          );
          setUseCompressed(false);
          setConfirmedOriginal(false);
          onResolutionChange({
            status: 'needs_confirmation',
            file: null,
            reason: 'error',
          });
        }
      } finally {
        if (runIdRef.current === myRunId) {
          abortControllerRef.current = null;
        }
      }
    },
    [mediaKind, onResolutionChange, replacePreviewUrl]
  );

  // Automatically start compression immediately whenever originalFile changes
  useEffect(() => {
    if (!originalFile) {
      runIdRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        terminateFfmpegInstance();
      }
      setStage('idle');
      setProgress(0);
      setStatusMessage('');
      setErrorMessage(null);
      setResult(null);
      setUseCompressed(false);
      setConfirmedOriginal(false);
      replacePreviewUrl(null);
      onResolutionChange({ status: 'none', file: null });
      return;
    }

    const browserSupport = isFfmpegSupported();
    if (!browserSupport.supported) {
      runIdRef.current += 1;
      setStage('error');
      setProgress(0);
      setResult(null);
      setUseCompressed(false);
      setConfirmedOriginal(false);
      replacePreviewUrl(null);
      setErrorMessage(
        `${browserSupport.reason || 'FFmpeg.wasm is unavailable.'} Confirm below to upload the original file directly.`
      );
      onResolutionChange({
        status: 'needs_confirmation',
        file: null,
        reason: 'error',
      });
      return;
    }

    void startCompressionForFile(originalFile);

    return () => {
      // Cancel active compression & free temporary resources on file replacement or unmount
      runIdRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        terminateFfmpegInstance();
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [originalFile, startCompressionForFile, onResolutionChange, replacePreviewUrl]);

  if (!originalFile) return null;

  const handleCancelCompression = () => {
    if (!isCompressing) return;
    runIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    terminateFfmpegInstance();
    setStage('cancelled');
    setProgress(0);
    setStatusMessage('Compression was cancelled.');
    setUseCompressed(false);
    setConfirmedOriginal(false);
    onResolutionChange({
      status: 'needs_confirmation',
      file: null,
      reason: 'cancelled',
    });
  };

  const handleSkipAndConfirmOriginal = () => {
    if (!originalFile || disabled) return;
    runIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      terminateFfmpegInstance();
    }
    setStage('cancelled');
    setProgress(0);
    setStatusMessage('Compression skipped. Original file confirmed for upload.');
    setUseCompressed(false);
    setConfirmedOriginal(true);
    onResolutionChange({ status: 'ready_original', file: originalFile });
  };

  const handleConfirmOriginalFallback = () => {
    if (!originalFile || isCompressing || disabled) return;
    setConfirmedOriginal(true);
    setUseCompressed(false);
    onResolutionChange({ status: 'ready_original', file: originalFile });
  };

  const handleSelectVersion = (chooseCompressed: boolean) => {
    if (!result || !originalFile || isCompressing || disabled) return;
    setUseCompressed(chooseCompressed);
    onResolutionChange(
      chooseCompressed
        ? { status: 'ready_compressed', file: result.compressedFile }
        : { status: 'ready_original', file: originalFile }
    );
  };

  return (
    <div className="p-3.5 rounded-xl bg-neutral-50/90 border border-neutral-200/90 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-orange-50 text-orange-600 border border-orange-200/80 flex items-center justify-center shrink-0">
            <Sliders className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-neutral-900 block">
              Automatic {mediaKind === 'video' ? 'Video' : 'Audio'} Compression (FFmpeg.wasm)
            </span>
            <span className="text-[11px] text-neutral-500 block">
              Original size:{' '}
              <strong className="text-neutral-800">{formatFileSize(originalFile.size)}</strong>
              {mediaKind === 'video'
                ? ' · Target: H.264 MP4 (CRF 23, aspect ratio preserved)'
                : ' · Target: 192 kbps MP3/AAC'}
            </span>
          </div>
        </div>

        {!isCompressing && supportCheck.supported && (stage === 'error' || stage === 'cancelled') && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void startCompressionForFile(originalFile)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Retry Compression</span>
          </button>
        )}
      </div>

      {/* Active Automatic Compression Progress */}
      {isCompressing && (
        <div className="p-3 rounded-lg bg-white border border-orange-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-orange-900 flex items-center gap-2 min-w-0">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange-600 shrink-0" />
              <span className="truncate">{statusMessage || 'Compressing...'}</span>
            </span>
            <span className="font-mono font-bold text-orange-700 shrink-0">
              {progress}%
            </span>
          </div>

          <div className="w-full h-2 bg-orange-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-600 transition-all duration-200 rounded-full"
              style={{ width: `${Math.max(4, progress)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-orange-800">
              Compression in progress. Please wait before uploading.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={handleSkipAndConfirmOriginal}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>Skip &amp; Use Original</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={handleCancelCompression}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancelled Notice & Explicit Original Confirmation */}
      {stage === 'cancelled' && (
        <div
          className={`p-3 rounded-lg border text-[11px] space-y-2.5 ${
            confirmedOriginal
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {confirmedOriginal ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <RotateCcw className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {confirmedOriginal
                  ? `Confirmed: Original file (${formatFileSize(originalFile.size)}) selected for upload`
                  : 'Compression cancelled — confirmation required'}
              </p>
              <p>
                {confirmedOriginal
                  ? statusMessage
                  : 'Confirm below if you want to upload the original uncompressed file, or retry compression.'}
              </p>
            </div>
          </div>

          {!confirmedOriginal && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={handleConfirmOriginalFallback}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirm &amp; Use Original File</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Failure Notice & Explicit Original Confirmation */}
      {stage === 'error' && errorMessage && (
        <div
          className={`p-3 rounded-lg border text-[11px] space-y-2.5 ${
            confirmedOriginal
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2">
            {confirmedOriginal ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {confirmedOriginal
                  ? `Confirmed: Original file (${formatFileSize(originalFile.size)}) selected for upload`
                  : 'Compression failed — confirm fallback to upload original file'}
              </p>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          </div>

          {!confirmedOriginal && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={handleConfirmOriginalFallback}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirm &amp; Use Original File</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Completed Result + Metrics + Preview + Choice Toggle */}
      {stage === 'completed' && result && (
        <div className="space-y-3 p-3 rounded-lg bg-white border border-neutral-200">
          {/* Size Comparison Grid */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-neutral-50 border border-neutral-200/70">
              <span className="text-[10px] text-neutral-500 block">Original Size</span>
              <span className="text-xs font-bold text-neutral-900">
                {formatFileSize(result.originalSize)}
              </span>
            </div>

            <div className="p-2 rounded-lg bg-neutral-50 border border-neutral-200/70">
              <span className="text-[10px] text-neutral-500 block">Compressed Size</span>
              <span className="text-xs font-bold text-neutral-900">
                {formatFileSize(result.compressedSize)}
              </span>
            </div>

            <div
              className={`p-2 rounded-lg border ${
                result.isSmaller
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-amber-50/70 border-amber-200'
              }`}
            >
              <span className="text-[10px] text-neutral-600 block">Reduction</span>
              <span
                className={`text-xs font-bold inline-flex items-center gap-0.5 ${
                  result.isSmaller ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                {result.isSmaller && <ArrowDownRight className="w-3.5 h-3.5" />}
                {result.isSmaller
                  ? `${result.reductionPercent}% smaller`
                  : `${Math.abs(result.reductionPercent)}% larger`}
              </span>
            </div>
          </div>

          {!result.isSmaller && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {efficiencyCheck?.alreadyEfficient
                  ? `${efficiencyCheck.reason} Original file is selected by default.`
                  : 'The source file is already compact; re-encoding did not reduce size. Original file is selected by default.'}
              </span>
            </div>
          )}

          {/* Compressed Output Preview */}
          {previewUrl && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-neutral-700">
                  Compressed Output Preview ({result.outputFormatLabel})
                </span>
                <span className="font-mono text-[10px] text-neutral-400 truncate max-w-[200px]">
                  {result.compressedFile.name}
                </span>
              </div>
              {mediaKind === 'video' ? (
                <video
                  controls
                  preload="metadata"
                  src={previewUrl}
                  className="w-full max-h-44 rounded-lg bg-black object-contain"
                />
              ) : (
                <audio controls preload="metadata" src={previewUrl} className="w-full h-9" />
              )}
            </div>
          )}

          {/* Choose Version to Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleSelectVersion(true)}
              className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-50 ${
                useCompressed
                  ? 'bg-orange-50/80 border-orange-300 ring-1 ring-orange-500/20'
                  : 'bg-white border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-semibold ${
                    useCompressed ? 'text-orange-900' : 'text-neutral-800'
                  }`}
                >
                  Use Compressed File
                </span>
                {useCompressed && <CheckCircle2 className="w-3.5 h-3.5 text-orange-600" />}
              </div>
              <span className="text-[10px] text-neutral-500 block mt-0.5">
                {formatFileSize(result.compressedSize)} · {result.outputFormatLabel}
              </span>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => handleSelectVersion(false)}
              className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-50 ${
                !useCompressed
                  ? 'bg-orange-50/80 border-orange-300 ring-1 ring-orange-500/20'
                  : 'bg-white border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-semibold ${
                    !useCompressed ? 'text-orange-900' : 'text-neutral-800'
                  }`}
                >
                  Use Original File
                </span>
                {!useCompressed && <CheckCircle2 className="w-3.5 h-3.5 text-orange-600" />}
              </div>
              <span className="text-[10px] text-neutral-500 block mt-0.5">
                {formatFileSize(result.originalSize)} · Untouched source quality
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
