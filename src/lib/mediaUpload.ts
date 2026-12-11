import { supabase } from './supabase';

export const MAX_MEDIA_SIZE_MB = 100;
export const MAX_MEDIA_SIZE_BYTES = MAX_MEDIA_SIZE_MB * 1024 * 1024; // 100 MB

export const MAX_BULK_AUDIO_SIZE_MB = 20;
export const MAX_BULK_AUDIO_SIZE_BYTES = MAX_BULK_AUDIO_SIZE_MB * 1024 * 1024; // 20 MB

// Backwards-compatible alias
export const MAX_AUDIO_SIZE_MB = MAX_MEDIA_SIZE_MB;
export const MAX_AUDIO_SIZE_BYTES = MAX_MEDIA_SIZE_BYTES;

export const MAX_THUMBNAIL_SIZE_MB = 5;
export const MAX_THUMBNAIL_SIZE_BYTES = MAX_THUMBNAIL_SIZE_MB * 1024 * 1024; // 5 MB

export const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a'] as const;
export const SUPPORTED_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov'] as const;
export const SUPPORTED_THUMBNAIL_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

export const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
]);

export const SUPPORTED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
]);

export const SUPPORTED_THUMBNAIL_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const EXTENSION_DEFAULT_AUDIO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
};

const CANONICAL_AUDIO_MIME: Record<string, string> = {
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/aac': 'audio/aac',
};

const EXTENSION_DEFAULT_VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const CANONICAL_VIDEO_MIME: Record<string, string> = {
  'video/mp4': 'video/mp4',
  'video/webm': 'video/webm',
  'video/quicktime': 'video/quicktime',
  'video/x-m4v': 'video/mp4',
};

const EXTENSION_DEFAULT_THUMBNAIL_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const CANONICAL_THUMBNAIL_MIME: Record<string, string> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
};

export const MEDIA_UPLOAD_WORKER_URL =
  'https://dharma-audio-uploader.learn-dharma-app.workers.dev/';

export const AUDIO_UPLOAD_WORKER_URL = MEDIA_UPLOAD_WORKER_URL;

export interface MediaValidationResult {
  valid: boolean;
  error?: string;
  contentType?: string;
  extension?: string;
}

export type AudioValidationResult = MediaValidationResult;

export interface AudioWorkerUploadResponse {
  ok: true;
  publicUrl: string;
  objectKey: string;
}

export interface VideoWorkerUploadResponse {
  ok: true;
  publicUrl: string;
  thumbnailUrl: string | null;
  objectKey: string;
  thumbnailObjectKey: string | null;
}

/**
 * Validate an audio File before uploading.
 * Enforces configurable max size (defaults to MAX_MEDIA_SIZE_MB) and MP3 / WAV / M4A formats.
 */
export function validateAudioFile(
  file: File | null | undefined,
  maxBytes: number = MAX_MEDIA_SIZE_BYTES
): MediaValidationResult {
  if (!file) {
    return { valid: false, error: 'Please select an audio file to upload.' };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected audio file is empty (0 bytes).' };
  }

  if (file.size > maxBytes) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `File size (${sizeMb} MB) exceeds the maximum allowed limit of ${limitMb} MB.`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const matchedExt = SUPPORTED_AUDIO_EXTENSIONS.find((ext) => lowerName.endsWith(ext));
  const rawMime = (file.type || '').toLowerCase().trim();
  const isGenericMobileMime = rawMime === '' || rawMime === 'application/octet-stream';
  const isMimeSupported = !isGenericMobileMime && SUPPORTED_AUDIO_MIME_TYPES.has(rawMime);

  if (!matchedExt) {
    return {
      valid: false,
      error: `Unsupported file format "${file.name}". Only MP3, WAV, and M4A audio files are supported.`,
    };
  }

  if (!isGenericMobileMime && !isMimeSupported) {
    return {
      valid: false,
      error: `Unsupported MIME type "${file.type}". Please upload a valid MP3, WAV, or M4A audio file.`,
    };
  }

  const contentType =
    (!isGenericMobileMime && CANONICAL_AUDIO_MIME[rawMime]) ||
    EXTENSION_DEFAULT_AUDIO_MIME[matchedExt] ||
    'audio/mpeg';

  return {
    valid: true,
    contentType,
    extension: matchedExt,
  };
}

/**
 * Validate a video File before uploading.
 * Enforces max 100 MB and MP4 / WEBM / MOV formats.
 */
export function validateVideoFile(file: File | null | undefined): MediaValidationResult {
  if (!file) {
    return { valid: false, error: 'Please select a video file to upload.' };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected video file is empty (0 bytes).' };
  }

  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `Video size (${sizeMb} MB) exceeds the maximum allowed limit of ${MAX_MEDIA_SIZE_MB} MB.`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const matchedExt = SUPPORTED_VIDEO_EXTENSIONS.find((ext) => lowerName.endsWith(ext));
  const rawMime = (file.type || '').toLowerCase().trim();
  const isGenericMobileMime = rawMime === '' || rawMime === 'application/octet-stream';
  const isMimeSupported = !isGenericMobileMime && SUPPORTED_VIDEO_MIME_TYPES.has(rawMime);

  if (!matchedExt) {
    return {
      valid: false,
      error: `Unsupported video format "${file.name}". Only MP4, WEBM, and MOV video files are supported.`,
    };
  }

  if (!isGenericMobileMime && !isMimeSupported) {
    return {
      valid: false,
      error: `Unsupported MIME type "${file.type}". Please upload a valid MP4, WEBM, or MOV video file.`,
    };
  }

  const contentType =
    (!isGenericMobileMime && CANONICAL_VIDEO_MIME[rawMime]) ||
    EXTENSION_DEFAULT_VIDEO_MIME[matchedExt] ||
    'video/mp4';

  return {
    valid: true,
    contentType,
    extension: matchedExt,
  };
}

/**
 * Validate a thumbnail image File before uploading.
 * Enforces max 5 MB and JPG / JPEG / PNG / WEBP formats.
 */
export function validateThumbnailFile(file: File | null | undefined): MediaValidationResult {
  if (!file) {
    return { valid: false, error: 'Please select a thumbnail image to upload.' };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected thumbnail image is empty (0 bytes).' };
  }

  if (file.size > MAX_THUMBNAIL_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `Thumbnail size (${sizeMb} MB) exceeds the maximum allowed limit of ${MAX_THUMBNAIL_SIZE_MB} MB.`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const matchedExt = SUPPORTED_THUMBNAIL_EXTENSIONS.find((ext) => lowerName.endsWith(ext));
  const rawMime = (file.type || '').toLowerCase().trim();
  const isGenericMobileMime = rawMime === '' || rawMime === 'application/octet-stream';
  const isMimeSupported = !isGenericMobileMime && SUPPORTED_THUMBNAIL_MIME_TYPES.has(rawMime);

  if (!matchedExt) {
    return {
      valid: false,
      error: `Unsupported image format "${file.name}". Only JPG, JPEG, PNG, and WEBP images are supported.`,
    };
  }

  if (!isGenericMobileMime && !isMimeSupported) {
    return {
      valid: false,
      error: `Unsupported MIME type "${file.type}". Please upload a valid JPG, JPEG, PNG, or WEBP image.`,
    };
  }

  const contentType =
    (!isGenericMobileMime && CANONICAL_THUMBNAIL_MIME[rawMime]) ||
    EXTENSION_DEFAULT_THUMBNAIL_MIME[matchedExt] ||
    'image/jpeg';

  return {
    valid: true,
    contentType,
    extension: matchedExt,
  };
}

/**
 * Extract duration in whole seconds from an audio File/Blob using browser audio metadata.
 */
export function extractAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(objectUrl);
    };

    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Timed out while reading audio duration metadata.'));
      }
    }, 10000);

    audio.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      const duration = audio.duration;
      cleanup();
      if (typeof duration === 'number' && Number.isFinite(duration) && duration >= 0) {
        resolve(Math.round(duration));
      } else {
        reject(new Error('Audio duration metadata is not finite.'));
      }
    };

    audio.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      reject(new Error('Could not read audio metadata from this file.'));
    };

    audio.src = objectUrl;
    audio.load();
  });
}

/**
 * Extract duration in whole seconds from a video File/Blob using browser video metadata.
 */
export function extractVideoDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    let settled = false;
    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Timed out while reading video duration metadata.'));
      }
    }, 10000);

    video.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      const duration = video.duration;
      cleanup();
      if (typeof duration === 'number' && Number.isFinite(duration) && duration >= 0) {
        resolve(Math.round(duration));
      } else {
        reject(new Error('Video duration metadata is not finite.'));
      }
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      reject(new Error('Could not read video metadata from this file.'));
    };

    video.src = objectUrl;
    video.load();
  });
}

/**
 * Extract the R2 object key from a public URL.
 * Never returns a full URL (http/https).
 */
export function extractR2ObjectKey(publicUrl: string): string | null {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const trimmed = publicUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const rawKey = parsed.pathname.replace(/^\/+/, '');
    if (!rawKey) return null;
    try {
      return decodeURIComponent(rawKey);
    } catch {
      return rawKey;
    }
  } catch {
    if (/^https?:\/\//i.test(trimmed)) return null;
    const cleaned = trimmed.replace(/^\/+/, '').split(/[?#]/)[0];
    return cleaned || null;
  }
}

/**
 * Format duration in seconds into mm:ss or h:mm:ss.
 */
export function formatDuration(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Format file size in bytes into human-readable KB / MB.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Retrieve the currently authenticated admin's Supabase JWT access token.
 * Never uses service-role credentials.
 */
export async function getAdminAccessToken(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new Error(`Authentication session error: ${error.message}`);
  }

  if (!session?.access_token) {
    throw new Error('Your admin session is missing or expired. Please sign in again.');
  }

  return session.access_token;
}

/**
 * Sanitize filename for the Worker upload FormData field while preserving extension.
 */
export function sanitizeMediaFileName(fileName: string, fallback = 'media.bin'): string {
  const trimmed = (fileName || fallback).trim();
  const sanitized = trimmed
    .replace(/[^\w.\-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return sanitized || fallback;
}

export function sanitizeAudioFileName(fileName: string): string {
  return sanitizeMediaFileName(fileName, 'audio.mp3');
}

/**
 * Map a media AudioLanguage ('hi' | 'en' | 'mr' | 'sa') to the matching
 * content_translations language code ('hi' | 'en' | 'mr').
 */
export function getTranslationLanguageForMedia(
  language: string | undefined | null
): 'hi' | 'en' | 'mr' {
  if (language === 'en' || language === 'mr' || language === 'hi') {
    return language;
  }
  return 'hi';
}

/**
 * Generate a URL-safe lowercase slug from text or filename.
 */
export function generateMediaSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\.[^/.]+$/, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Internal XHR uploader for Cloudflare Worker FormData requests.
 * Does NOT manually set Content-Type so browser sets multipart/form-data boundary automatically.
 */
async function postFormDataToWorker(
  formData: FormData,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<any> {
  if (signal?.aborted) {
    throw new Error('Media upload was cancelled.');
  }

  const accessToken = await getAdminAccessToken();

  if (signal?.aborted) {
    throw new Error('Media upload was cancelled.');
  }

  return new Promise<any>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.withCredentials = false;
    xhr.timeout = 10 * 60 * 1000; // 10 minutes for up to 100 MB media uploads
    xhr.open('POST', MEDIA_UPLOAD_WORKER_URL, true);

    const handleAbortSignal = () => {
      if (xhr.readyState !== XMLHttpRequest.DONE) {
        xhr.abort();
      }
    };

    if (signal) {
      signal.addEventListener('abort', handleAbortSignal, { once: true });
    }

    const cleanupSignal = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbortSignal);
      }
    };

    // IMPORTANT: Only set Authorization. Do NOT manually set Content-Type so the browser
    // automatically sets multipart/form-data with the generated boundary.
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      cleanupSignal();
      const rawText = typeof xhr.responseText === 'string' ? xhr.responseText : '';
      let payload: any = null;
      try {
        payload = rawText ? JSON.parse(rawText) : null;
      } catch {
        payload = null;
      }

      const isHttpOk = xhr.status >= 200 && xhr.status < 300;

      if (!isHttpOk) {
        if (xhr.status === 401 || xhr.status === 403) {
          reject(
            new Error(
              payload?.error ||
                payload?.message ||
                `Unauthorized (${xhr.status}): Active admin authentication is required to upload media.`
            )
          );
          return;
        }
        reject(
          new Error(
            payload?.error ||
              payload?.message ||
              rawText ||
              `Media upload failed with HTTP ${xhr.status}.`
          )
        );
        return;
      }

      if (!payload || payload.ok !== true) {
        reject(
          new Error(
            payload?.error ||
              payload?.message ||
              'Invalid response from media upload worker: expected { "ok": true, ... }.'
          )
        );
        return;
      }

      onProgress?.(100);
      resolve(payload);
    };

    xhr.onerror = () => {
      cleanupSignal();
      reject(
        new Error(
          'Network error while uploading media to the Cloudflare Worker API. Please check your internet connection and try again.'
        )
      );
    };

    xhr.ontimeout = () => {
      cleanupSignal();
      reject(new Error('Media upload timed out after 10 minutes.'));
    };

    xhr.onabort = () => {
      cleanupSignal();
      reject(new Error('Media upload was cancelled.'));
    };

    xhr.send(formData);
  });
}

/**
 * Upload an audio file via the Cloudflare Worker API (`POST https://dharma-audio-uploader.learn-dharma-app.workers.dev/`).
 * FormData: file, fileName, mediaType = 'audio'
 */
export async function uploadAudioViaWorker(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<AudioWorkerUploadResponse> {
  const fileName = sanitizeMediaFileName(file.name, 'audio.mp3');

  const formData = new FormData();
  formData.append('file', file);
  formData.append('fileName', fileName);
  formData.append('mediaType', 'audio');

  const payload = await postFormDataToWorker(formData, onProgress, signal);

  const publicUrl =
    typeof payload?.publicUrl === 'string' ? payload.publicUrl.trim() : '';

  if (!publicUrl) {
    throw new Error(
      payload?.error ||
        payload?.message ||
        'Invalid response from upload worker: expected { "ok": true, "publicUrl": "..." }.'
    );
  }

  return {
    ok: true,
    publicUrl,
    objectKey: extractR2ObjectKey(publicUrl) || fileName,
  };
}

/**
 * Upload a video file and/or thumbnail via the Cloudflare Worker API (`POST https://dharma-audio-uploader.learn-dharma-app.workers.dev/`).
 * FormData: file, thumbnail, fileName, mediaType = 'video'
 */
export async function uploadVideoViaWorker(
  params: {
    videoFile?: File | null;
    thumbnailFile?: File | null;
  },
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<VideoWorkerUploadResponse> {
  const { videoFile, thumbnailFile } = params;

  if (!videoFile && !thumbnailFile) {
    throw new Error('Please select a video file or thumbnail image to upload.');
  }

  const fileName = videoFile
    ? sanitizeMediaFileName(videoFile.name, 'video.mp4')
    : sanitizeMediaFileName(thumbnailFile!.name, 'thumbnail.jpg');

  const formData = new FormData();
  if (videoFile) {
    formData.append('file', videoFile);
  }
  if (thumbnailFile) {
    formData.append('thumbnail', thumbnailFile);
  }
  formData.append('fileName', fileName);
  formData.append('mediaType', 'video');

  const payload = await postFormDataToWorker(formData, onProgress, signal);

  const publicUrl =
    typeof payload?.publicUrl === 'string' ? payload.publicUrl.trim() : '';
  const thumbnailUrl =
    typeof payload?.thumbnailUrl === 'string' && payload.thumbnailUrl.trim()
      ? payload.thumbnailUrl.trim()
      : null;

  if (videoFile && !publicUrl) {
    throw new Error(
      payload?.error ||
        payload?.message ||
        'Invalid response from video upload worker: missing "publicUrl".'
    );
  }

  if (thumbnailFile && !thumbnailUrl && !publicUrl) {
    throw new Error(
      payload?.error ||
        payload?.message ||
        'Invalid response from video upload worker: missing "thumbnailUrl".'
    );
  }

  return {
    ok: true,
    publicUrl,
    thumbnailUrl,
    objectKey: publicUrl ? extractR2ObjectKey(publicUrl) || fileName : '',
    thumbnailObjectKey: thumbnailUrl ? extractR2ObjectKey(thumbnailUrl) : null,
  };
}

/**
 * Delete one or more R2 files through the Worker DELETE API:
 * DELETE https://dharma-audio-uploader.learn-dharma-app.workers.dev/
 * Headers: Authorization: Bearer <admin_token>, Content-Type: application/json
 * Body: { "fileUrls": [...] }
 */
export async function deleteR2FilesByUrls(
  fileUrls: Array<string | null | undefined>
): Promise<{ deletedUrls: string[] }> {
  const cleanUrls = Array.from(
    new Set(
      fileUrls
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
    )
  );

  if (cleanUrls.length === 0) {
    throw new Error('No valid R2 file URLs provided for deletion.');
  }

  const accessToken = await getAdminAccessToken();

  let response: Response;
  try {
    response = await fetch(MEDIA_UPLOAD_WORKER_URL, {
      method: 'DELETE',
      mode: 'cors',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fileUrls: cleanUrls }),
    });
  } catch (err: any) {
    const baseMsg = err?.message || 'Network error';
    throw new Error(`Unable to reach R2 deletion endpoint (${baseMsg}).`);
  }

  const rawText = await response.text();
  let payload: any = null;
  try {
    payload = rawText ? JSON.parse(rawText) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        payload?.error ||
          payload?.message ||
          `Unauthorized (${response.status}): Admin permission required to delete R2 objects.`
      );
    }
    throw new Error(
      payload?.error ||
        payload?.message ||
        rawText ||
        `R2 deletion failed with HTTP ${response.status}.`
    );
  }

  if (payload && payload.ok === false) {
    throw new Error(
      payload.error ||
        payload.message ||
        'Cloudflare Worker declined R2 file deletion.'
    );
  }

  return { deletedUrls: cleanUrls };
}
