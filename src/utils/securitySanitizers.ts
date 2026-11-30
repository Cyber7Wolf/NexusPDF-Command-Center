import DOMPurify from 'dompurify';

export const ZIP_MAX_FILES = 200;
export const ZIP_MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * Strips directory traversal sequences, null bytes, and control characters
 * from uploaded or exported filenames.
 */
export function sanitizeFileName(rawName: string, fallback = 'document'): string {
  const cleaned = String(rawName || '')
    .replace(/\0/g, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[/\\]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+/, '')
    .trim();

  const safe = cleaned.slice(0, 180);
  return safe || fallback;
}

/**
 * Normalizes and confines relative ZIP entry paths to prevent Zip Slip traversal.
 */
export function sanitizeRelativeZipPath(rawPath: string): string {
  const normalized = String(rawPath || '')
    .replace(/\0/g, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\\/g, '/');

  const safeSegments = normalized
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');

  return safeSegments.join('/') || 'entry';
}

/**
 * Sanitizes untrusted HTML (e.g., from .docx or .epub files) using DOMPurify.
 */
export function sanitizeHtml(dirtyHtml: string): string {
  return DOMPurify.sanitize(dirtyHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'form',
      'base',
      'svg',
      'math',
      'meta',
      'link',
      'template',
    ],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'onchange',
      'onsubmit',
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

/**
 * Strips executable elements, inline event handlers, and dangerous URI schemes
 * inside an epubjs iframe Document.
 */
export function sanitizeEpubIframeDocument(doc: Document): void {
  const dangerousSelectors = 'script, object, embed, iframe, form, base, meta[http-equiv]';
  doc.querySelectorAll(dangerousSelectors).forEach((el) => el.remove());

  const allElements = doc.querySelectorAll('*');
  allElements.forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'style' && /(expression\s*\(|javascript:|vbscript:|url\s*\(\s*["']?\s*javascript:)/i.test(val)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (
        (name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action') &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html'))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
}

/**
 * Recursively clones plain JSON objects while removing prototype-pollution keys
 * (__proto__, constructor, prototype).
 */
export function stripDangerousObjectKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousObjectKeys(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = stripDangerousObjectKeys(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Validates that an image URL is strictly a safe raster image data URL (not SVG/JS).
 */
export function isSafeRasterDataUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(url.trim());
}
