import { supabase } from './supabase';

export const MAX_AUDIO_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_AUDIO_SIZE_MB = 20;

export const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a'] as const;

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

const EXTENSION_DEFAULT_MIME: Record<string, string> = {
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

export const AUDIO_UPLOAD_WORKER_URL =
  'https://dharma-audio-uploader.learn-dharma-app.workers.dev/';

const DIRECT_SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof process !== 'undefined' && process.env?.SUPABASE_URL) ||
  'https://upgwyrxkptcztetzfzlz.supabase.co';

export interface AudioValidationResult {
  valid: boolean;
  error?: string;
  contentType?: string;
  extension?: string;
}

export interface AudioWorkerUploadResponse {
  ok: true;
  publicUrl: string;
  objectKey: string;
}

/**
 * Validate an audio File before uploading.
 * Enforces max 20 MB and MP3 / WAV / M4A formats.
 */
export function validateAudioFile(file: File | null | undefined): AudioValidationResult {
  if (!file) {
    return { valid: false, error: 'Please select an audio file to upload.' };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected audio file is empty (0 bytes).' };
  }

  if (file.size > MAX_AUDIO_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `File size (${sizeMb} MB) exceeds the maximum allowed limit of ${MAX_AUDIO_SIZE_MB} MB.`,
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

  // Reject files with a known non-audio MIME type even if renamed to .mp3/.wav/.m4a
  if (!isGenericMobileMime && !isMimeSupported) {
    return {
      valid: false,
      error: `Unsupported MIME type "${file.type}". Please upload a valid MP3, WAV, or M4A audio file.`,
    };
  }

  const contentType =
    (!isGenericMobileMime && CANONICAL_AUDIO_MIME[rawMime]) ||
    EXTENSION_DEFAULT_MIME[matchedExt] ||
    'audio/mpeg';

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
export function sanitizeAudioFileName(fileName: string): string {
  const trimmed = (fileName || 'audio.mp3').trim();
  const sanitized = trimmed
    .replace(/[^\w.\-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return sanitized || 'audio.mp3';
}

/**
 * Upload an audio file via the Cloudflare Worker API (`POST https://dharma-audio-uploader.learn-dharma-app.workers.dev/`).
 * - Sends `Authorization: Bearer <admin_access_token>`
 * - Uses FormData with `file` and `fileName`
 * - Does NOT manually set `Content-Type` so the browser generates the `multipart/form-data` boundary automatically
 * - Validates `response.ok` (`payload.ok === true`) and `publicUrl` before resolving
 */
export async function uploadAudioViaWorker(
  file: File,
  onProgress?: (percent: number) => void
): Promise<AudioWorkerUploadResponse> {
  const accessToken = await getAdminAccessToken();
  const fileName = sanitizeAudioFileName(file.name);

  const formData = new FormData();
  formData.append('file', file);
  formData.append('fileName', fileName);

  return new Promise<AudioWorkerUploadResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.withCredentials = false;
    xhr.timeout = 5 * 60 * 1000; // 5 minutes for up to 20 MB audio uploads
    xhr.open('POST', AUDIO_UPLOAD_WORKER_URL, true);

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
                `Unauthorized (${xhr.status}): Active admin authentication is required to upload audio.`
            )
          );
          return;
        }
        reject(
          new Error(
            payload?.error ||
              payload?.message ||
              rawText ||
              `Audio upload failed with HTTP ${xhr.status}.`
          )
        );
        return;
      }

      const publicUrl =
        typeof payload?.publicUrl === 'string' ? payload.publicUrl.trim() : '';

      if (!payload || payload.ok !== true || !publicUrl) {
        reject(
          new Error(
            payload?.error ||
              payload?.message ||
              'Invalid response from audio upload worker: expected { "ok": true, "publicUrl": "..." }.'
          )
        );
        return;
      }

      onProgress?.(100);
      const objectKey = extractR2ObjectKey(publicUrl) || fileName;

      resolve({
        ok: true,
        publicUrl,
        objectKey,
      });
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading audio to the Cloudflare Worker API. Please check your internet connection and try again.'
        )
      );
    };

    xhr.ontimeout = () => {
      reject(new Error('Audio upload timed out after 5 minutes.'));
    };

    xhr.onabort = () => {
      reject(new Error('Audio upload was cancelled.'));
    };

    xhr.send(formData);
  });
}

/**
 * Delete an audio object from Cloudflare R2 by public URL.
 * Extracts the object key from the public URL and never passes the full URL.
 */
export async function deleteR2ObjectByUrl(publicUrl: string): Promise<{ objectKey: string }> {
  const objectKey = extractR2ObjectKey(publicUrl);
  if (!objectKey) {
    throw new Error(
      `Could not extract a valid R2 object key from media URL: "${publicUrl}". Database record was not deleted.`
    );
  }

  return deleteR2ObjectByKey(objectKey);
}

/**
 * Delete an audio object from Cloudflare R2 directly by object key.
 */
export async function deleteR2ObjectByKey(objectKey: string): Promise<{ objectKey: string }> {
  if (!objectKey || /^https?:\/\//i.test(objectKey.trim())) {
    throw new Error('Invalid R2 object key provided for deletion.');
  }

  const accessToken = await getAdminAccessToken();
  const query = `?action=delete&fileName=${encodeURIComponent(objectKey)}`;
  const endpoint = `${DIRECT_SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/generate-presigned-url${query}`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'DELETE',
      mode: 'cors',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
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

  return { objectKey };
}
