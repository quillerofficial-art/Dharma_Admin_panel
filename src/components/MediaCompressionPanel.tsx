import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  RefreshCw,
  XCircle,
  CheckCircle2,
  AlertCircle,
  ArrowDownRight,
  RotateCcw,
  Sliders,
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

interface MediaCompressionPanelProps {
  mediaKind: 'audio' | 'video';
  originalFile: File | null;
  durationSeconds?: number | null;
  disabled?: boolean;
  onFileChoiceChange: (chosenFile: File | null, isCompressed: boolean) => void;
  onCompressionBusyChange?: (isCompressing: boolean) => void;
}

export const MediaCompressionPanel: React.FC<MediaCompressionPanelProps> = ({
  mediaKind,
  originalFile,
  durationSeconds,
  disabled = false,
  onFileChoiceChange,
  onCompressionBusyChange,
}) => {
  const [stage, setStage] = useState<CompressionStage>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [useCompressed, setUseCompressed] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const prevFileRef = useRef<File | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const replacePreviewUrl = (nextUrl: string | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  };

  const isCompressing = stage === 'loading_engine' || stage === 'compressing';
  const supportCheck = isFfmpegSupported();
  const efficiencyCheck =
    mediaKind === 'audio' && originalFile
      ? analyzeAudioEfficiency(originalFile, durationSeconds)
      : null;

  useEffect(() => {
    onCompressionBusyChange?.(isCompressing);
  }, [isCompressing, onCompressionBusyChange]);

  // Reset compression state whenever originalFile changes
  useEffect(() => {
    if (prevFileRef.current === originalFile) return;
    prevFileRef.current = originalFile;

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
    replacePreviewUrl(null);

    onFileChoiceChange(originalFile, false);
  }, [originalFile, onFileChoiceChange]);

  // Cleanup preview object URL & abort active compression on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        terminateFfmpegInstance();
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  if (!originalFile) return null;

  const handleStartCompression = async () => {
    if (!originalFile || isCompressing || disabled) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStage('loading_engine');
    setProgress(0);
    setStatusMessage('Preparing FFmpeg.wasm...');
    setErrorMessage(null);
    setResult(null);
    setUseCompressed(false);
    replacePreviewUrl(null);

    try {
      const compressor = mediaKind === 'video' ? compressVideoFile : compressAudioFile;
      const compressionResult = await compressor(originalFile, {
        signal: controller.signal,
        onStatus: (msg) => {
          setStatusMessage(msg);
          if (msg.toLowerCase().includes('compressing')) {
            setStage('compressing');
          }
        },
        onProgress: (pct) => {
          setStage('compressing');
          setProgress(pct);
        },
      });

      if (controller.signal.aborted) {
        return;
      }

      const objUrl = URL.createObjectURL(compressionResult.compressedFile);
      replacePreviewUrl(objUrl);
      setResult(compressionResult);
      setStage('completed');

      // Prefer compressed output if it reduced size; otherwise keep original selected by default
      const shouldUseCompressed = compressionResult.isSmaller;
      setUseCompressed(shouldUseCompressed);
      onFileChoiceChange(
        shouldUseCompressed ? compressionResult.compressedFile : originalFile,
        shouldUseCompressed
      );
    } catch (err: any) {
      if (err instanceof CompressionCancelledError || controller.signal.aborted) {
        setStage('cancelled');
        setStatusMessage('Compression cancelled. Using original file.');
        setUseCompressed(false);
        onFileChoiceChange(originalFile, false);
      } else {
        setStage('error');
        setErrorMessage(
          err?.message || 'Compression failed on this device. You can upload the original file.'
        );
        setUseCompressed(false);
        onFileChoiceChange(originalFile, false);
      }
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleCancelCompression = () => {
    if (!isCompressing) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    terminateFfmpegInstance();
    setStage('cancelled');
    setProgress(0);
    setStatusMessage('Compression cancelled. Using original file.');
    setUseCompressed(false);
    onFileChoiceChange(originalFile, false);
  };

  const handleSelectVersion = (chooseCompressed: boolean) => {
    if (!result || isCompressing || disabled) return;
    setUseCompressed(chooseCompressed);
    onFileChoiceChange(
      chooseCompressed ? result.compressedFile : originalFile,
      chooseCompressed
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
              Client-Side {mediaKind === 'video' ? 'Video' : 'Audio'} Compression (FFmpeg.wasm)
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

        {!isCompressing && supportCheck.supported && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleStartCompression}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {result
                ? 'Re-compress'
                : efficiencyCheck?.alreadyEfficient
                ? 'Compress Anyway'
                : mediaKind === 'video'
                ? 'Compress Video'
                : 'Compress Audio'}
            </span>
          </button>
        )}
      </div>

      {/* Browser support notice */}
      {!supportCheck.supported && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            {supportCheck.reason} Original file will be uploaded directly.
          </span>
        </div>
      )}

      {/* Efficient audio hint */}
      {stage === 'idle' && efficiencyCheck?.alreadyEfficient && (
        <div className="p-2.5 rounded-lg bg-emerald-50/80 border border-emerald-200 text-[11px] text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{efficiencyCheck.reason}</span>
        </div>
      )}

      {/* Active Compression Progress */}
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

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10px] text-neutral-500">
              Processing inside Web Worker — UI stays responsive
            </span>
            <button
              type="button"
              onClick={handleCancelCompression}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel Compression</span>
            </button>
          </div>
        </div>
      )}

      {/* Cancelled Notice */}
      {stage === 'cancelled' && (
        <div className="p-2.5 rounded-lg bg-neutral-100 border border-neutral-200 text-[11px] text-neutral-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-neutral-500" />
            <span>{statusMessage}</span>
          </span>
        </div>
      )}

      {/* Failure Notice */}
      {stage === 'error' && errorMessage && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-red-900">
              Compression failed — Original file selected for upload
            </p>
            <p className="leading-relaxed">{errorMessage}</p>
          </div>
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
                The source file is already compact; re-encoding did not reduce size. Original file is selected by default.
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
