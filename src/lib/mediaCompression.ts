import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

const FFMPEG_CORE_VERSION = '0.12.9';

const CORE_CDN_BASES = [
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`,
  `https://unpkg.com/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`,
];

export type CompressionStage =
  | 'idle'
  | 'loading_engine'
  | 'compressing'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface CompressionResult {
  compressedFile: File;
  originalSize: number;
  compressedSize: number;
  reductionPercent: number;
  isSmaller: boolean;
  outputFormatLabel: string;
}

export interface AudioEfficiencyCheck {
  alreadyEfficient: boolean;
  estimatedBitrateKbps: number | null;
  reason?: string;
}

export class CompressionCancelledError extends Error {
  constructor(message = 'Compression was cancelled by user.') {
    super(message);
    this.name = 'CompressionCancelledError';
  }
}

let ffmpegInstance: FFmpeg | null = null;
let cachedCoreURL: string | null = null;
let cachedWasmURL: string | null = null;
let latestJobId = 0;
let activeJobId = 0;

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
}

export function isFfmpegSupported(): { supported: boolean; reason?: string } {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Browser environment is unavailable.' };
  }
  if (typeof WebAssembly === 'undefined') {
    return {
      supported: false,
      reason: 'WebAssembly is not supported on this browser.',
    };
  }
  if (typeof Worker === 'undefined') {
    return {
      supported: false,
      reason: 'Web Workers are not supported on this browser.',
    };
  }
  return { supported: true };
}

/**
 * Estimate whether an audio file is already efficiently compressed
 * (e.g. MP3/M4A at <= 210 kbps) to avoid unnecessary re-encoding.
 */
export function analyzeAudioEfficiency(
  file: File,
  durationSeconds?: number | null
): AudioEfficiencyCheck {
  const lower = file.name.toLowerCase();
  const isWav = lower.endsWith('.wav') || file.type.includes('wav');

  if (isWav) {
    return {
      alreadyEfficient: false,
      estimatedBitrateKbps:
        durationSeconds && durationSeconds > 0
          ? Math.round((file.size * 8) / (durationSeconds * 1000))
          : null,
      reason: 'Uncompressed WAV audio benefits significantly from MP3 compression.',
    };
  }

  if (durationSeconds && durationSeconds > 0) {
    const kbps = Math.round((file.size * 8) / (durationSeconds * 1000));
    if (kbps <= 210) {
      return {
        alreadyEfficient: true,
        estimatedBitrateKbps: kbps,
        reason: `Already efficiently compressed (~${kbps} kbps). Keeping original avoids unnecessary re-encoding.`,
      };
    }
    return {
      alreadyEfficient: false,
      estimatedBitrateKbps: kbps,
      reason: `High bitrate detected (~${kbps} kbps). Compressing to 192 kbps can reduce file size.`,
    };
  }

  return {
    alreadyEfficient: false,
    estimatedBitrateKbps: null,
  };
}

/**
 * Lazy-load FFmpeg.wasm core inside its dedicated Web Worker.
 * Only invoked when compression is explicitly requested.
 */
async function ensureFfmpegLoaded(
  jobId: number,
  onStatus?: (message: string) => void,
  signal?: AbortSignal
): Promise<FFmpeg> {
  const support = isFfmpegSupported();
  if (!support.supported) {
    throw new Error(support.reason || 'FFmpeg.wasm is not supported on this device.');
  }

  if (signal?.aborted || activeJobId !== jobId) {
    throw new CompressionCancelledError();
  }

  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }

  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // Ignore cleanup errors
    }
    ffmpegInstance = null;
  }

  const ffmpeg = new FFmpeg();

  if (!cachedCoreURL || !cachedWasmURL) {
    onStatus?.('Downloading compression engine (~30 MB)...');
    let lastError: unknown = null;

    for (const base of CORE_CDN_BASES) {
      if (signal?.aborted || activeJobId !== jobId) {
        throw new CompressionCancelledError();
      }
      try {
        const [coreURL, wasmURL] = await Promise.all([
          toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
          toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
        ]);
        cachedCoreURL = coreURL;
        cachedWasmURL = wasmURL;
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!cachedCoreURL || !cachedWasmURL) {
      const detail =
        lastError instanceof Error ? lastError.message : 'Network error';
      throw new Error(
        `Could not download FFmpeg compression engine (${detail}). You can upload the original file instead.`
      );
    }
  }

  if (signal?.aborted || activeJobId !== jobId) {
    throw new CompressionCancelledError();
  }

  onStatus?.('Initializing WebAssembly worker...');
  await ffmpeg.load(
    {
      coreURL: cachedCoreURL,
      wasmURL: cachedWasmURL,
    },
    { signal }
  );

  if (signal?.aborted || activeJobId !== jobId) {
    try {
      ffmpeg.terminate();
    } catch {
      // Ignore cleanup errors
    }
    throw new CompressionCancelledError();
  }

  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

/**
 * Immediately terminate the FFmpeg worker to cancel an active job and free memory.
 */
export function terminateFfmpegInstance(): void {
  latestJobId += 1;
  activeJobId = 0;
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // Ignore termination error
    }
    ffmpegInstance = null;
  }
}

function getSafeExtension(fileName: string, fallback: string): string {
  const match = fileName.toLowerCase().match(/(\.[a-z0-9]+)$/);
  return match ? match[1] : fallback;
}

function buildCompressedFileName(originalName: string, targetExt: string): string {
  const base = originalName.replace(/\.[^/.]+$/, '') || 'media';
  return `${base}-compressed${targetExt}`;
}

function mapFfmpegError(err: unknown): Error {
  if (err instanceof CompressionCancelledError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new CompressionCancelledError();
  }
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'Media compression failed.';

  const lower = message.toLowerCase();
  if (
    lower.includes('out of memory') ||
    lower.includes('memory') ||
    lower.includes('oom') ||
    lower.includes('allocation')
  ) {
    return new Error(
      'Device ran out of browser memory while compressing this file. Please upload the original file instead.'
    );
  }
  if (lower.includes('abort')) {
    return new CompressionCancelledError();
  }
  return new Error(message);
}

/**
 * Compress a video file using FFmpeg.wasm:
 * - H.264 (libx264) + AAC in MP4
 * - CRF 23, sensible speed/quality preset
 * - Preserves aspect ratio & resolution without upscaling, stretching, or cropping
 */
export async function compressVideoFile(
  file: File,
  options?: {
    onProgress?: (percent: number) => void;
    onStatus?: (message: string) => void;
    signal?: AbortSignal;
  }
): Promise<CompressionResult> {
  // Cancel any stale active worker cleanly before starting this job
  if (activeJobId !== 0 && ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // Ignore termination error
    }
    ffmpegInstance = null;
  }

  latestJobId += 1;
  const myJobId = latestJobId;
  activeJobId = myJobId;

  const { onProgress, onStatus, signal } = options || {};
  const inputExt = getSafeExtension(file.name, '.mp4');
  const inputPath = `vid_in_${myJobId}_${Date.now()}${inputExt}`;
  const outputPath = `vid_out_${myJobId}_${Date.now()}.mp4`;

  let ffmpeg: FFmpeg | null = null;
  let lastLogMessage = '';

  const isStale = () => Boolean(signal?.aborted) || activeJobId !== myJobId;

  const progressHandler = ({ progress }: { progress: number }) => {
    if (isStale()) return;
    if (typeof progress === 'number' && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(99, Math.round(progress * 100)));
      onProgress?.(clamped);
    }
  };

  const logHandler = ({ message }: { message: string }) => {
    if (isStale()) return;
    if (message && message.trim()) {
      lastLogMessage = message.trim();
    }
  };

  try {
    ffmpeg = await ensureFfmpegLoaded(myJobId, onStatus, signal);

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    onStatus?.('Reading video into worker memory...');
    onProgress?.(0);

    const fileBytes = await fetchFile(file);
    if (isStale()) {
      throw new CompressionCancelledError();
    }

    await ffmpeg.writeFile(inputPath, fileBytes, { signal });

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    ffmpeg.on('progress', progressHandler);
    ffmpeg.on('log', logHandler);

    const preset = isMobileBrowser() ? 'veryfast' : 'fast';
    onStatus?.(`Compressing video (H.264 CRF 23, ${preset})...`);

    // scale=trunc(iw/2)*2:trunc(ih/2)*2 guarantees even dimensions required by yuv420p/libx264
    // without stretching, cropping, or upscaling.
    const exitCode = await ffmpeg.exec(
      [
        '-i',
        inputPath,
        '-c:v',
        'libx264',
        '-crf',
        '23',
        '-preset',
        preset,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        outputPath,
      ],
      undefined,
      { signal }
    );

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    if (exitCode !== 0) {
      throw new Error(
        `Video compression failed (exit code ${exitCode})${
          lastLogMessage ? `: ${lastLogMessage}` : '.'
        }`
      );
    }

    onStatus?.('Finalizing compressed MP4...');
    const outputData = await ffmpeg.readFile(outputPath, undefined, { signal });

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    const uint8 =
      outputData instanceof Uint8Array
        ? outputData
        : new TextEncoder().encode(String(outputData));

    if (uint8.byteLength === 0) {
      throw new Error('Compressed video output was empty.');
    }

    // Copy into a standard ArrayBuffer to satisfy strict BlobPart typing
    const copiedBytes = new Uint8Array(uint8.byteLength);
    copiedBytes.set(uint8);

    const compressedBlob = new Blob([copiedBytes], { type: 'video/mp4' });
    const compressedFile = new File(
      [compressedBlob],
      buildCompressedFileName(file.name, '.mp4'),
      { type: 'video/mp4', lastModified: Date.now() }
    );

    onProgress?.(100);

    const originalSize = file.size;
    const compressedSize = compressedFile.size;
    const reductionPercent =
      originalSize > 0
        ? Math.round(((originalSize - compressedSize) / originalSize) * 1000) / 10
        : 0;

    return {
      compressedFile,
      originalSize,
      compressedSize,
      reductionPercent,
      isSmaller: compressedSize < originalSize,
      outputFormatLabel: 'MP4 (H.264 / AAC)',
    };
  } catch (err) {
    const mapped = mapFfmpegError(err);
    if (mapped instanceof CompressionCancelledError && activeJobId === myJobId) {
      terminateFfmpegInstance();
    }
    throw mapped;
  } finally {
    if (ffmpeg) {
      ffmpeg.off('progress', progressHandler);
      ffmpeg.off('log', logHandler);
      if (ffmpeg.loaded && activeJobId === myJobId) {
        try {
          await ffmpeg.deleteFile(inputPath);
        } catch {
          // Ignore cleanup errors
        }
        try {
          await ffmpeg.deleteFile(outputPath);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
    if (activeJobId === myJobId) {
      activeJobId = 0;
    }
  }
}

/**
 * Compress an audio file using FFmpeg.wasm:
 * - Targets MP3 192 kbps (or AAC 192 kbps for M4A sources)
 * - Preserves original sample rate & channel configuration
 * - Avoids clipping, distortion, normalization, or volume changes
 */
export async function compressAudioFile(
  file: File,
  options?: {
    onProgress?: (percent: number) => void;
    onStatus?: (message: string) => void;
    signal?: AbortSignal;
  }
): Promise<CompressionResult> {
  if (activeJobId !== 0 && ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // Ignore termination error
    }
    ffmpegInstance = null;
  }

  latestJobId += 1;
  const myJobId = latestJobId;
  activeJobId = myJobId;

  const { onProgress, onStatus, signal } = options || {};
  const inputExt = getSafeExtension(file.name, '.mp3');
  const keepM4a = inputExt === '.m4a' || file.type.includes('mp4') || file.type.includes('m4a');
  const targetExt = keepM4a ? '.m4a' : '.mp3';
  const targetMime = keepM4a ? 'audio/mp4' : 'audio/mpeg';

  const inputPath = `aud_in_${myJobId}_${Date.now()}${inputExt}`;
  const outputPath = `aud_out_${myJobId}_${Date.now()}${targetExt}`;

  let ffmpeg: FFmpeg | null = null;
  let lastLogMessage = '';

  const isStale = () => Boolean(signal?.aborted) || activeJobId !== myJobId;

  const progressHandler = ({ progress }: { progress: number }) => {
    if (isStale()) return;
    if (typeof progress === 'number' && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(99, Math.round(progress * 100)));
      onProgress?.(clamped);
    }
  };

  const logHandler = ({ message }: { message: string }) => {
    if (isStale()) return;
    if (message && message.trim()) {
      lastLogMessage = message.trim();
    }
  };

  try {
    ffmpeg = await ensureFfmpegLoaded(myJobId, onStatus, signal);

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    onStatus?.('Reading audio into worker memory...');
    onProgress?.(0);

    const fileBytes = await fetchFile(file);
    if (isStale()) {
      throw new CompressionCancelledError();
    }

    await ffmpeg.writeFile(inputPath, fileBytes, { signal });

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    ffmpeg.on('progress', progressHandler);
    ffmpeg.on('log', logHandler);

    onStatus?.(
      keepM4a
        ? 'Compressing audio (AAC 192 kbps)...'
        : 'Compressing audio (MP3 192 kbps)...'
    );

    const args = keepM4a
      ? [
          '-i',
          inputPath,
          '-vn',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-movflags',
          '+faststart',
          outputPath,
        ]
      : ['-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outputPath];

    const exitCode = await ffmpeg.exec(args, undefined, { signal });

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    if (exitCode !== 0) {
      throw new Error(
        `Audio compression failed (exit code ${exitCode})${
          lastLogMessage ? `: ${lastLogMessage}` : '.'
        }`
      );
    }

    onStatus?.('Finalizing compressed audio...');
    const outputData = await ffmpeg.readFile(outputPath, undefined, { signal });

    if (isStale()) {
      throw new CompressionCancelledError();
    }

    const uint8 =
      outputData instanceof Uint8Array
        ? outputData
        : new TextEncoder().encode(String(outputData));

    if (uint8.byteLength === 0) {
      throw new Error('Compressed audio output was empty.');
    }

    const copiedBytes = new Uint8Array(uint8.byteLength);
    copiedBytes.set(uint8);

    const compressedBlob = new Blob([copiedBytes], { type: targetMime });
    const compressedFile = new File(
      [compressedBlob],
      buildCompressedFileName(file.name, targetExt),
      { type: targetMime, lastModified: Date.now() }
    );

    onProgress?.(100);

    const originalSize = file.size;
    const compressedSize = compressedFile.size;
    const reductionPercent =
      originalSize > 0
        ? Math.round(((originalSize - compressedSize) / originalSize) * 1000) / 10
        : 0;

    return {
      compressedFile,
      originalSize,
      compressedSize,
      reductionPercent,
      isSmaller: compressedSize < originalSize,
      outputFormatLabel: keepM4a ? 'M4A (AAC 192 kbps)' : 'MP3 (192 kbps)',
    };
  } catch (err) {
    const mapped = mapFfmpegError(err);
    if (mapped instanceof CompressionCancelledError && activeJobId === myJobId) {
      terminateFfmpegInstance();
    }
    throw mapped;
  } finally {
    if (ffmpeg) {
      ffmpeg.off('progress', progressHandler);
      ffmpeg.off('log', logHandler);
      if (ffmpeg.loaded && activeJobId === myJobId) {
        try {
          await ffmpeg.deleteFile(inputPath);
        } catch {
          // Ignore cleanup errors
        }
        try {
          await ffmpeg.deleteFile(outputPath);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
    if (activeJobId === myJobId) {
      activeJobId = 0;
    }
  }
}
