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

export interface PresignedUrlInspection {
  validUrl: boolean;
  protocol: string;
  host: string;
  origin: string;
  pathname: string;
  sanitizedUrl: string;
  signedHeaders: string[];
  includesContentType: boolean;
  extraSignedHeaders: string[];
  checksumParams: string[];
  amzDate: string | null;
  expiresSeconds: string | null;
  detectedIssues: string[];
}

export interface PresignedUrlResponse {
  uploadUrl: string;
  publicUrl: string;
  objectKey: string;
  requestedContentType: string;
  effectiveContentType: string;
  extraHeaders?: Record<string, string>;
  inspection: PresignedUrlInspection;
}

export interface R2UploadDiagnostics {
  method: 'PUT';
  targetUrl: string;
  targetHost: string;
  pageOrigin: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  requestedContentType: string;
  putContentType: string;
  contentTypeMatched: boolean;
  signedHeaders: string[];
  checksumParams: string[];
  httpStatus: number;
  httpStatusText: string;
  s3ErrorCode: string | null;
  s3ErrorMessage: string | null;
  responseBody: string;
  responseHeaders: string;
  detectedIssues: string[];
}

export class R2UploadError extends Error {
  public readonly diagnostics: R2UploadDiagnostics;

  constructor(message: string, diagnostics: R2UploadDiagnostics) {
    super(message);
    this.name = 'R2UploadError';
    this.diagnostics = diagnostics;
  }
}

const FORBIDDEN_BROWSER_HEADERS = new Set([
  'host',
  'content-length',
  'origin',
  'referer',
  'user-agent',
  'connection',
  'date',
  'expect',
]);

/**
 * Redact X-Amz-Signature from a presigned URL so diagnostics can safely display URL structure & query params.
 */
function sanitizePresignedUrl(parsed: URL): string {
  const safe = new URL(parsed.toString());
  for (const key of Array.from(safe.searchParams.keys())) {
    if (key.toLowerCase() === 'x-amz-signature' || key.toLowerCase() === 'signature') {
      safe.searchParams.set(key, '[REDACTED]');
    }
  }
  return safe.toString();
}

/**
 * Case-insensitive query parameter lookup on URLSearchParams.
 */
function getQueryParamCI(params: URLSearchParams, name: string): string | null {
  const target = name.toLowerCase();
  for (const [k, v] of params.entries()) {
    if (k.toLowerCase() === target) {
      return v;
    }
  }
  return null;
}

/**
 * Inspect a presigned R2 uploadUrl for signed headers, Content-Type consistency,
 * TLS/endpoint compatibility, and AWS SDK checksum parameters.
 */
export function inspectPresignedUploadUrl(
  uploadUrl: string,
  requestedContentType: string,
  effectiveContentType: string
): PresignedUrlInspection {
  const detectedIssues: string[] = [];

  let parsed: URL;
  try {
    parsed = new URL(uploadUrl);
  } catch {
    return {
      validUrl: false,
      protocol: '',
      host: '',
      origin: '',
      pathname: '',
      sanitizedUrl: uploadUrl,
      signedHeaders: [],
      includesContentType: false,
      extraSignedHeaders: [],
      checksumParams: [],
      amzDate: null,
      expiresSeconds: null,
      detectedIssues: [`Presigned uploadUrl is not a valid URL: "${uploadUrl.slice(0, 120)}"`],
    };
  }

  const host = parsed.host.toLowerCase();
  const protocol = parsed.protocol.toLowerCase();
  const rawSignedHeaders = getQueryParamCI(parsed.searchParams, 'X-Amz-SignedHeaders') || '';
  const signedHeaders = rawSignedHeaders
    .split(';')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  const includesContentType = signedHeaders.includes('content-type');
  const extraSignedHeaders = signedHeaders.filter(
    (h) => h !== 'host' && h !== 'content-type'
  );

  const checksumParams: string[] = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (lk.startsWith('x-amz-checksum-') || lk === 'x-amz-sdk-checksum-algorithm') {
      checksumParams.push(`${k}=${v}`);
    }
  }

  const amzDate = getQueryParamCI(parsed.searchParams, 'X-Amz-Date');
  const expiresSeconds = getQueryParamCI(parsed.searchParams, 'X-Amz-Expires');

  // Check 1: Mixed content (HTTP uploadUrl on HTTPS admin panel)
  if (
    typeof window !== 'undefined' &&
    window.location?.protocol === 'https:' &&
    protocol !== 'https:'
  ) {
    detectedIssues.push(
      `Presigned uploadUrl uses "${protocol}" while this page is loaded over HTTPS (blocked by browser mixed-content policy).`
    );
  }

  // Check 2: Virtual-hosted-style Cloudflare R2 hostname TLS certificate mismatch
  // Cloudflare R2's wildcard TLS certificate covers *.r2.cloudflarestorage.com (single subdomain only).
  // Virtual-hosted style (<bucket>.<account>.r2.cloudflarestorage.com) has 2 subdomains and fails browser SSL verification.
  if (host.endsWith('.r2.cloudflarestorage.com')) {
    const prefix = host.slice(0, -'.r2.cloudflarestorage.com'.length);
    if (prefix.includes('.')) {
      detectedIssues.push(
        `Presigned uploadUrl uses virtual-hosted R2 hostname "${host}" (2 subdomain levels). Cloudflare R2's TLS certificate only covers "*.r2.cloudflarestorage.com" (single level), causing browsers to abort PUT with ERR_CERT_COMMON_NAME_INVALID (HTTP 0). Fix: set forcePathStyle: true in the backend S3Client so the URL uses "https://<account-id>.r2.cloudflarestorage.com/<bucket>/<key>".`
      );
    }
  }

  // Check 3: Public .r2.dev domain mistakenly used as presigned PUT uploadUrl
  if (host.endsWith('.r2.dev')) {
    detectedIssues.push(
      `Presigned uploadUrl points to public domain "${host}" (.r2.dev). Public R2 domains do not accept S3 presigned PUT uploads; the Edge Function must sign against "https://<account-id>.r2.cloudflarestorage.com".`
    );
  }

  // Check 4: Extra signed headers beyond host and content-type
  if (extraSignedHeaders.length > 0) {
    detectedIssues.push(
      `Presigned URL requires additional signed header(s) [${extraSignedHeaders.join(', ')}] in X-Amz-SignedHeaders. Ensure R2 CORS AllowedHeaders permits them (or "*") and the backend only signs expected headers.`
    );
  }

  // Check 5: AWS SDK v3 automatic checksum query params
  if (checksumParams.length > 0) {
    detectedIssues.push(
      `Presigned URL contains AWS SDK checksum parameter(s) [${checksumParams.join(', ')}]. AWS SDK v3.729+ injects CRC32 checksums that Cloudflare R2 presigned PUTs can reject unless the backend S3Client sets requestChecksumCalculation: "WHEN_REQUIRED".`
    );
  }

  // Check 6: Content-Type returned by backend differs from what frontend sent
  if (
    requestedContentType &&
    effectiveContentType &&
    requestedContentType.toLowerCase() !== effectiveContentType.toLowerCase()
  ) {
    detectedIssues.push(
      `Backend returned Content-Type "${effectiveContentType}" which differs from requested "${requestedContentType}". PUT will use "${effectiveContentType}" to match the signature.`
    );
  }

  return {
    validUrl: true,
    protocol,
    host,
    origin: parsed.origin,
    pathname: parsed.pathname,
    sanitizedUrl: sanitizePresignedUrl(parsed),
    signedHeaders,
    includesContentType,
    extraSignedHeaders,
    checksumParams,
    amzDate,
    expiresSeconds,
    detectedIssues,
  };
}

/**
 * Parse S3/R2 XML error body to extract <Code> and <Message>.
 */
function parseS3ErrorXml(body: string): { code: string | null; message: string | null } {
  if (!body || !body.includes('<')) {
    return { code: null, message: null };
  }
  const codeMatch = body.match(/<Code>([^<]+)<\/Code>/i);
  const messageMatch = body.match(/<Message>([^<]+)<\/Message>/i);
  return {
    code: codeMatch?.[1]?.trim() || null,
    message: messageMatch?.[1]?.trim() || null,
  };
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
 * Internal helper to call the deployed `generate-presigned-url` Supabase Edge Function directly.
 * Avoids sending POST/DELETE to same-origin static hosting (e.g. Cloudflare Pages), which returns HTTP 405.
 */
async function callPresignedEdgeFunction(
  queryString: string,
  init: RequestInit
): Promise<Response> {
  const endpoint = `${DIRECT_SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/generate-presigned-url${queryString}`;

  try {
    return await fetch(endpoint, {
      ...init,
      mode: 'cors',
    });
  } catch (err: any) {
    const baseMsg = err?.message || 'Network error';
    throw new Error(
      `Unable to reach Edge Function (${baseMsg}). Please verify network connectivity and CORS headers on the Supabase "generate-presigned-url" Edge Function.`
    );
  }
}

/**
 * Request an R2 presigned upload URL from the deployed Edge Function.
 * Inspects the returned uploadUrl, signed headers, and Content-Type for exact PUT alignment.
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

  const uploadUrl = typeof payload?.uploadUrl === 'string' ? payload.uploadUrl.trim() : '';
  const publicUrl = typeof payload?.publicUrl === 'string' ? payload.publicUrl.trim() : '';

  if (!uploadUrl || !publicUrl) {
    throw new Error(
      `Invalid response from generate-presigned-url Edge Function (HTTP ${response.status}): missing uploadUrl or publicUrl. Response: ${rawText.slice(0, 300)}`
    );
  }

  const backendHeaders: Record<string, string> | undefined =
    payload?.headers && typeof payload.headers === 'object' ? payload.headers : undefined;

  const backendContentType =
    (typeof payload?.contentType === 'string' && payload.contentType.trim()) ||
    backendHeaders?.['Content-Type'] ||
    backendHeaders?.['content-type'] ||
    '';

  const effectiveContentType = backendContentType || contentType;
  const inspection = inspectPresignedUploadUrl(uploadUrl, contentType, effectiveContentType);

  const objectKey =
    (typeof payload?.objectKey === 'string' && payload.objectKey.trim()) ||
    (typeof payload?.key === 'string' && payload.key.trim()) ||
    extractR2ObjectKey(publicUrl) ||
    fileName;

  console.info('[AudioUpload] Presigned URL generated:', {
    status: response.status,
    targetHost: inspection.host,
    pathname: inspection.pathname,
    requestedContentType: contentType,
    effectiveContentType,
    signedHeaders: inspection.signedHeaders,
    checksumParams: inspection.checksumParams,
    expiresSeconds: inspection.expiresSeconds,
    detectedIssues: inspection.detectedIssues,
    publicUrl,
    objectKey,
  });

  return {
    uploadUrl,
    publicUrl,
    objectKey,
    requestedContentType: contentType,
    effectiveContentType,
    extraHeaders: backendHeaders,
    inspection,
  };
}

export interface UploadToR2Options {
  requestedContentType?: string;
  extraHeaders?: Record<string, string>;
  inspection?: PresignedUrlInspection;
}

/**
 * Upload the binary File object directly to Cloudflare R2 using HTTP PUT.
 * Tracks real upload progress via XMLHttpRequest and exposes exact HTTP status,
 * response body, signed headers, and Content-Type diagnostics on any failure.
 */
export function uploadFileToR2(
  uploadUrl: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void,
  options?: UploadToR2Options
): Promise<void> {
  const requestedContentType = options?.requestedContentType || contentType;
  const inspection =
    options?.inspection ||
    inspectPresignedUploadUrl(uploadUrl, requestedContentType, contentType);
  const pageOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '(unknown)';

  const buildDiagnostics = (
    httpStatus: number,
    httpStatusText: string,
    responseBody: string,
    responseHeaders: string
  ): R2UploadDiagnostics => {
    const parsedXml = parseS3ErrorXml(responseBody);
    return {
      method: 'PUT',
      targetUrl: inspection.validUrl
        ? `${inspection.origin}${inspection.pathname}`
        : uploadUrl,
      targetHost: inspection.host || '(invalid host)',
      pageOrigin,
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type || '(empty)',
      requestedContentType,
      putContentType: contentType,
      contentTypeMatched:
        requestedContentType.toLowerCase() === contentType.toLowerCase(),
      signedHeaders: inspection.signedHeaders,
      checksumParams: inspection.checksumParams,
      httpStatus,
      httpStatusText,
      s3ErrorCode: parsedXml.code,
      s3ErrorMessage: parsedXml.message,
      responseBody: responseBody.slice(0, 2000),
      responseHeaders,
      detectedIssues: inspection.detectedIssues,
    };
  };

  return new Promise((resolve, reject) => {
    if (!inspection.validUrl) {
      const diagnostics = buildDiagnostics(
        0,
        'Invalid Presigned URL',
        inspection.detectedIssues.join(' '),
        ''
      );
      reject(
        new R2UploadError(
          inspection.detectedIssues[0] || 'Invalid presigned uploadUrl returned by backend.',
          diagnostics
        )
      );
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.withCredentials = false;
    xhr.open('PUT', uploadUrl, true);

    // Only set Content-Type (matching the presigned URL) plus any explicit non-forbidden backend headers
    xhr.setRequestHeader('Content-Type', contentType);
    if (options?.extraHeaders) {
      for (const [headerName, headerValue] of Object.entries(options.extraHeaders)) {
        const lower = headerName.toLowerCase();
        if (lower === 'content-type' || FORBIDDEN_BROWSER_HEADERS.has(lower)) continue;
        if (typeof headerValue === 'string' && headerValue.trim() !== '') {
          xhr.setRequestHeader(headerName, headerValue);
        }
      }
    }

    console.info('[AudioUpload] Starting direct R2 PUT:', {
      method: 'PUT',
      target: `${inspection.origin}${inspection.pathname}`,
      pageOrigin,
      requestedContentType,
      putContentType: contentType,
      fileType: file.type || '(empty)',
      fileSize: file.size,
      signedHeaders: inspection.signedHeaders,
      checksumParams: inspection.checksumParams,
      detectedIssues: inspection.detectedIssues,
    });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      const responseText = typeof xhr.responseText === 'string' ? xhr.responseText : '';
      const responseHeaders = xhr.getAllResponseHeaders() || '';

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }

      const diagnostics = buildDiagnostics(
        xhr.status,
        xhr.statusText || '',
        responseText,
        responseHeaders
      );

      console.error('[AudioUpload] R2 PUT rejected with HTTP error:', diagnostics);

      const codePart = diagnostics.s3ErrorCode ? ` [${diagnostics.s3ErrorCode}]` : '';
      const msgPart =
        diagnostics.s3ErrorMessage ||
        (responseText ? responseText.slice(0, 400) : xhr.statusText || 'Empty error body');

      reject(
        new R2UploadError(
          `Cloudflare R2 PUT failed with HTTP ${xhr.status}${codePart}: ${msgPart}`,
          diagnostics
        )
      );
    };

    xhr.onerror = () => {
      const responseText = typeof xhr.responseText === 'string' ? xhr.responseText : '';
      const responseHeaders = xhr.getAllResponseHeaders() || '';
      const diagnostics = buildDiagnostics(
        xhr.status || 0,
        xhr.statusText || 'Browser blocked or network/TLS failure (HTTP 0)',
        responseText ||
          '(Browser provided no response body — request failed during TLS handshake, DNS/network transport, or CORS preflight.)',
        responseHeaders
      );

      console.error('[AudioUpload] R2 PUT transport/CORS/TLS error:', diagnostics);

      if (inspection.detectedIssues.length > 0) {
        reject(
          new R2UploadError(
            `Cloudflare R2 PUT failed (HTTP ${diagnostics.httpStatus}): ${inspection.detectedIssues[0]}`,
            diagnostics
          )
        );
        return;
      }

      const signedHeadersText =
        inspection.signedHeaders.length > 0
          ? inspection.signedHeaders.join('; ')
          : 'none found in URL';

      reject(
        new R2UploadError(
          `Cloudflare R2 PUT failed before receiving a readable HTTP response (HTTP ${diagnostics.httpStatus}). Origin "${pageOrigin}" -> "${inspection.host}" | Content-Type: "${contentType}" | X-Amz-SignedHeaders: "${signedHeadersText}". Check DevTools Network tab for the exact OPTIONS/PUT status (verify AllowedOrigins includes "${pageOrigin}" without trailing slash, and AllowedHeaders covers all requested headers).`,
          diagnostics
        )
      );
    };

    xhr.ontimeout = () => {
      const diagnostics = buildDiagnostics(
        0,
        'Request Timed Out',
        'Upload request to Cloudflare R2 timed out.',
        ''
      );
      console.error('[AudioUpload] R2 PUT timed out:', diagnostics);
      reject(new R2UploadError('Audio upload to Cloudflare R2 timed out.', diagnostics));
    };

    xhr.onabort = () => {
      const diagnostics = buildDiagnostics(0, 'Aborted', 'Upload cancelled.', '');
      reject(new R2UploadError('Audio upload to Cloudflare R2 was cancelled.', diagnostics));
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
