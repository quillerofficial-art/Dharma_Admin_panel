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

export interface PresignedUrlResponse {
  uploadUrl: string;
  publicUrl: string;
  objectKey: string;
}

/**
 * Validate an audio File before requesting a presigned URL.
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
  const isMimeSupported = rawMime !== '' && SUPPORTED_AUDIO_MIME_TYPES.has(rawMime);

  if (!matchedExt) {
    return {
      valid: false,
      error: `Unsupported file format "${file.name}". Only MP3, WAV, and M4A audio files are supported.`,
    };
  }

  // Reject files with a known non-audio MIME type even if renamed to .mp3/.wav/.m4a
  if (rawMime !== '' && !isMimeSupported) {
    return {
      valid: false,
      error: `Unsupported MIME type "${file.type}". Please upload a valid MP3, WAV, or M4A audio file.`,
    };
  }

  // Canonical MIME type so the presigned URL signature and R2 PUT Content-Type header match exactly
  const contentType = rawMime || EXTENSION_DEFAULT_MIME[matchedExt] || 'audio/mpeg';

  return {
    valid: true,
    contentType,
    extension: matchedExt,
  };
}

/**
 * Extract duration in whole seconds from an audio File using browser audio metadata.
 */
export function extractAudioDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const cleanup = () => {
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
    // Strip leading slashes from pathname
    const rawKey = parsed.pathname.replace(/^\/+/, '');
    if (!rawKey) return null;
    try {
      return decodeURIComponent(rawKey);
    } catch {
      return rawKey;
    }
  } catch {
    // If someone passed an already relative key (not a URL), guard against protocol strings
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
 * Internal helper to call the deployed `generate-presigned-url` Edge Function.
 * Attempts same-origin `/functions/v1/generate-presigned-url` first (which works cleanly
 * through the Vite dev proxy without CORS preflight failures), and automatically falls back
 * to the direct Supabase Edge Function endpoint if the static host returns an HTML SPA fallback.
 */
async function callPresignedEdgeFunction(
  queryString: string,
  init: RequestInit
): Promise<Response> {
  const path = `/functions/v1/generate-presigned-url${queryString}`;
  const directUrl = `${DIRECT_SUPABASE_URL.replace(/\/+$/, '')}${path}`;
  const sameOriginUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${path}`
      : null;

  if (sameOriginUrl) {
    try {
      const res = await fetch(sameOriginUrl, init);
      const resContentType = (res.headers.get('content-type') || '').toLowerCase();
      // If a static host rewrote /functions/v1/* to index.html (SPA fallback) or returned 404/405 for proxy,
      // fall back to calling the deployed Supabase Edge Function directly.
      const isSpaHtmlFallback = resContentType.includes('text/html');
      if (!isSpaHtmlFallback && res.status !== 404) {
        return res;
      }
    } catch {
      // Fall through to direct Supabase URL
    }
  }

  try {
    return await fetch(directUrl, init);
  } catch (err: any) {
    const baseMsg = err?.message || 'Network error';
    throw new Error(
      `Unable to reach Edge Function (${baseMsg}). If calling from a browser directly, verify that CORS headers (Access-Control-Allow-Origin and OPTIONS preflight handling) are enabled on the Supabase "generate-presigned-url" Edge Function.`
    );
  }
}

/**
 * Request an R2 presigned upload URL from the deployed Edge Function.
 */
export async function requestPresignedUploadUrl(
  fileName: string,
  contentType: string
): Promise<PresignedUrlResponse> {
  const accessToken = await getAdminAccessToken();

  const response = await callPresignedEdgeFunction('', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fileName,
      contentType,
    }),
  });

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
          `Unauthorized (${response.status}): Active admin authentication is required to generate upload URLs.`
      );
    }
    throw new Error(
      payload?.error ||
        payload?.message ||
        rawText ||
        `Presigned URL request failed with HTTP ${response.status}.`
    );
  }

  const uploadUrl = payload?.uploadUrl;
  const publicUrl = payload?.publicUrl;

  if (!uploadUrl || !publicUrl) {
    throw new Error(
      'Invalid response from generate-presigned-url Edge Function: missing uploadUrl or publicUrl.'
    );
  }

  const objectKey = extractR2ObjectKey(publicUrl) || fileName;

  return {
    uploadUrl,
    publicUrl,
    objectKey,
  };
}

/**
 * Upload the binary File object directly to Cloudflare R2 using HTTP PUT.
 * Tracks real upload progress via XMLHttpRequest.
 */
export function uploadFileToR2(
  uploadUrl: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        const detail = xhr.responseText ? `: ${xhr.responseText.slice(0, 200)}` : '';
        reject(new Error(`Cloudflare R2 upload failed with HTTP ${xhr.status}${detail}`));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Direct upload to Cloudflare R2 failed due to a network or CORS error. Please ensure your R2 bucket CORS policy allows PUT requests from this origin with the Content-Type header.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Audio upload to Cloudflare R2 was cancelled.'));
    };

    xhr.send(file);
  });
}

/**
 * Delete an audio object from Cloudflare R2 via the deployed Edge Function.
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

  const response = await callPresignedEdgeFunction(query, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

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
