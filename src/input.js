/**
 * Input normalization for the Actor.
 *
 * Accepts the Apify "Start URLs" editor format (array of { url } objects) as
 * well as a plain array of strings, and clamps every numeric option.
 */

import { DEFAULT_AUDIT_OPTIONS } from './auditor.js';

export const LIMITS = Object.freeze({
  maxUrls: 5000,
  maxContactPages: { min: 0, max: 3, default: 1 },
  requestTimeoutSecs: { min: 3, max: 60, default: 15 },
  maxResponseKb: { min: 64, max: 10240, default: 2048 },
  maxConcurrency: { min: 1, max: 20, default: 5 },
});

function clampInt(value, { min, max, default: fallback }) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function candidateFromEntry(entry) {
  if (typeof entry === 'string') return entry.trim();
  if (entry && typeof entry === 'object') {
    if (typeof entry.url === 'string') return entry.url.trim();
    if (typeof entry.href === 'string') return entry.href.trim();
  }
  return '';
}

/**
 * @param {object} rawInput Actor input object (may be null/undefined)
 * @returns {{urls: string[], options: object, errors: Array<{url: string, error: {code: string, message: string}}>}}
 */
export function normalizeInput(rawInput) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const urls = [];
  const errors = [];
  const seen = new Set();

  const addEntry = (entry, where) => {
    const candidate = candidateFromEntry(entry);
    if (!candidate) {
      errors.push({
        url: typeof entry === 'string' ? entry : JSON.stringify(entry ?? null),
        error: { code: 'INVALID_URL', message: `Empty or invalid URL entry in ${where}` },
      });
      return;
    }
    let key;
    try {
      const normalized = /^[a-z][a-z0-9+.-]*:/i.test(candidate) ? candidate : `https://${candidate}`;
      key = new URL(normalized).href;
    } catch {
      errors.push({ url: candidate, error: { code: 'INVALID_URL', message: 'Not a valid URL' } });
      return;
    }
    if (seen.has(key)) return;
    if (urls.length >= LIMITS.maxUrls) {
      errors.push({ url: candidate, error: { code: 'TOO_MANY_URLS', message: `More than ${LIMITS.maxUrls} URLs were provided; this entry was skipped.` } });
      return;
    }
    seen.add(key);
    urls.push(candidate);
  };

  const source = input.startUrls ?? input.urls ?? input.urlList ?? [];
  if (Array.isArray(source)) {
    for (const entry of source) addEntry(entry, 'startUrls');
  } else if (typeof source === 'string') {
    for (const part of source.split(/[\n,]/)) {
      if (part.trim()) addEntry(part, 'startUrls');
    }
  } else if (source !== null && source !== undefined) {
    errors.push({ url: JSON.stringify(source), error: { code: 'INVALID_URL', message: 'startUrls must be an array of URLs or { url } objects' } });
  }

  const maxContactPages = clampInt(input.maxContactPages, LIMITS.maxContactPages);
  const requestTimeoutSecs = clampInt(input.requestTimeoutSecs, LIMITS.requestTimeoutSecs);
  const maxResponseKb = clampInt(input.maxResponseKb, LIMITS.maxResponseKb);
  const maxConcurrency = clampInt(input.maxConcurrency, LIMITS.maxConcurrency);
  const respectRobotsTxt = input.respectRobotsTxt !== false;

  const options = {
    ...DEFAULT_AUDIT_OPTIONS,
    maxContactPages,
    respectRobotsTxt,
    timeoutMs: requestTimeoutSecs * 1000,
    maxResponseBytes: maxResponseKb * 1024,
    maxConcurrency,
  };

  return { urls, options, errors };
}
