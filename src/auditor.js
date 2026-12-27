/**
 * Local Business Website Audit engine.
 *
 * Pure Node.js (cheerio only): no Apify SDK imports here so the engine can be
 * unit-tested and reused anywhere. `src/main.js` wires it to the Apify platform.
 */

import * as cheerio from 'cheerio';
import { createSafeFetcher, normalizeTargetUrl, SafeFetchError } from './safe-http.js';
import { parseRobotsTxt, isPathAllowedByRobots } from './robots.js';
import {
  extractEmails,
  extractPhones,
  extractSocials,
  extractJsonLd,
  extractForms,
  findContactPages,
  emptySocials,
} from './extractors.js';
import {
  buildWarnings,
  buildOpportunities,
  computeWebsiteHealth,
  computeLeadScore,
  leadGradeForScore,
  buildLeadSummary,
} from './scoring.js';
import { ACTOR_VERSION } from './pricing.js';

export const DEFAULT_AUDIT_OPTIONS = Object.freeze({
  maxContactPages: 1,
  respectRobotsTxt: true,
  timeoutMs: 15000,
  maxResponseBytes: 2 * 1024 * 1024,
  maxRedirects: 5,
  maxConcurrency: 5,
  slowThresholdMs: 2500,
  allowLoopback: false,
});

const ROBOTS_MAX_BYTES = 256 * 1024;
const SITEMAP_MAX_BYTES = 1024 * 1024;
const SUBPAGE_TIMEOUT_CAP_MS = 10000;
const MAX_REDIRECT_CHAIN_IN_RECORD = 10;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Decode a response body using the Content-Type charset, then <meta charset>, else UTF-8. */
export function decodeBody(buffer, contentType = '') {
  let charset = null;
  const m = /charset\s*=\s*["']?([\w.-]+)/i.exec(contentType || '');
  if (m) charset = m[1];
  if (!charset) {
    const head = buffer.subarray(0, 4096).toString('latin1');
    const meta = /<meta[^>]+charset\s*=\s*["']?([\w.-]+)/i.exec(head);
    if (meta) charset = meta[1];
  }
  const label = (charset || 'utf-8').trim().toLowerCase();
  try {
    return new TextDecoder(label, { fatal: false }).decode(buffer);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }
}

function findMetaContent($, { name = null, property = null } = {}) {
  let value = null;
  $('meta').each((_, el) => {
    if (value !== null) return;
    const n = String($(el).attr('name') ?? '').toLowerCase();
    const p = String($(el).attr('property') ?? '').toLowerCase();
    if ((name && n === name.toLowerCase()) || (property && p === property.toLowerCase())) {
      const c = $(el).attr('content');
      if (c !== undefined) value = String(c).trim();
    }
  });
  return value;
}

function toAbsolute(href, baseUrl) {
  if (!href) return null;
  try {
    return new URL(String(href).trim(), baseUrl).href;
  } catch {
    return null;
  }
}

function addUnique(list, value) {
  if (value && !list.includes(value)) list.push(value);
}

function mergeSocials(target, source) {
  for (const platform of Object.keys(emptySocials())) {
    for (const url of source[platform] || []) addUnique(target[platform], url);
  }
}

function flattenSocials(socials) {
  const list = [];
  for (const platform of ['instagram', 'facebook', 'linkedin', 'youtube', 'x', 'tiktok']) {
    for (const url of socials[platform] || []) addUnique(list, url);
  }
  return list;
}

/* -------------------------------------------------------------------------- */
/* SEO / technical analysis                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Analyze SEO / technical / social-meta signals of a loaded HTML document.
 * @param {import('cheerio').CheerioAPI} $
 * @param {string} finalUrl
 * @param {Record<string, string|string[]|undefined>} [headers]
 */
export function analyzeSeo($, finalUrl, headers = {}) {
  const title = String($('head title').first().text() || $('title').first().text() || '')
    .replace(/\s+/g, ' ')
    .trim();
  const metaDescription = (findMetaContent($, { name: 'description' }) ?? '').trim();
  const viewportRaw = findMetaContent($, { name: 'viewport' });
  const viewport = viewportRaw === null ? null : viewportRaw.trim();
  const hasViewport = Boolean(viewport);
  const viewportResponsive = Boolean(viewport && /width\s*=\s*device-width/i.test(viewport));

  const h1 = [];
  $('h1').each((_, el) => {
    const text = String($(el).text() ?? '').replace(/\s+/g, ' ').trim();
    if (text) h1.push(text.slice(0, 200));
  });

  const canonicalRaw = $('link[rel~="canonical"]').first().attr('href');
  const canonical = canonicalRaw ? toAbsolute(canonicalRaw, finalUrl) : null;

  const ogImageRaw = findMetaContent($, { property: 'og:image' }) ?? findMetaContent($, { name: 'og:image' });
  const ogImage = ogImageRaw ? toAbsolute(ogImageRaw, finalUrl) : null;
  const ogTitle = findMetaContent($, { property: 'og:title' }) ?? findMetaContent($, { name: 'og:title' });
  const ogDescription = findMetaContent($, { property: 'og:description' }) ?? findMetaContent($, { name: 'og:description' });
  const twitterCard = findMetaContent($, { name: 'twitter:card' });
  const lang = String($('html').attr('lang') ?? '').trim() || null;

  const metaRobots = findMetaContent($, { name: 'robots' });
  const xRobotsTag = String(headers['x-robots-tag'] ?? '');
  const noindex = /noindex/i.test(`${metaRobots ?? ''} ${xRobotsTag}`);

  let imagesCount = 0;
  let imagesMissingAlt = 0;
  $('img').each((_, el) => {
    imagesCount += 1;
    if ($(el).attr('alt') === undefined) imagesMissingAlt += 1;
  });

  let internalLinks = 0;
  let externalLinks = 0;
  let baseHost = '';
  try {
    baseHost = new URL(finalUrl).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    /* ignore */
  }
  $('a[href]').each((_, el) => {
    const href = String($(el).attr('href') ?? '').trim();
    if (!href || href.startsWith('#') || /^(?:javascript|mailto|tel|data):/i.test(href)) return;
    let u;
    try {
      u = new URL(href, finalUrl);
    } catch {
      return;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    if (u.hostname.replace(/^www\./, '').toLowerCase() === baseHost) internalLinks += 1;
    else externalLinks += 1;
  });

  const jsonLd = extractJsonLd($);

  return {
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    h1: h1.slice(0, 10),
    h1Count: h1.length,
    viewport,
    hasViewport,
    viewportResponsive,
    canonical,
    ogImage,
    ogTitle: ogTitle ?? null,
    ogDescription: ogDescription ?? null,
    twitterCard: twitterCard ?? null,
    lang,
    metaRobots: metaRobots ?? null,
    noindex,
    jsonLd: {
      count: jsonLd.count,
      validCount: jsonLd.validCount,
      invalidCount: jsonLd.invalidCount,
      types: jsonLd.types,
      hasLocalBusinessSchema: jsonLd.hasLocalBusinessSchema,
      hasOrganizationSchema: jsonLd.hasOrganizationSchema,
    },
    imagesCount,
    imagesMissingAlt,
    internalLinks,
    externalLinks,
  };
}

export function analyzeSecurity(headers = {}, isHttps = false) {
  const h = headers || {};
  return {
    https: Boolean(isHttps),
    hsts: Boolean(h['strict-transport-security']),
    contentSecurityPolicy: Boolean(h['content-security-policy']),
    xContentTypeOptions: Boolean(h['x-content-type-options']),
    xFrameOptions: Boolean(h['x-frame-options']),
    referrerPolicy: Boolean(h['referrer-policy']),
    server: h.server ? String(h.server).slice(0, 80) : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Issue detection                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Detect all page-level issues from analysis results. Each issue is `{code, meta}`.
 */
export function detectPageIssues({ seo, security, page, contacts, config }) {
  const issues = [];
  const push = (code, meta = {}) => issues.push({ code, meta });

  if (!page.ok) push('http-error', { statusCode: page.statusCode });
  if (!page.isHttps) push('no-https');
  if (seo.noindex) push('noindex');

  if (!seo.title) push('missing-title');
  else if (seo.titleLength > 60) push('title-too-long', { titleLength: seo.titleLength });

  if (!seo.metaDescription) push('missing-meta-description');
  else if (seo.metaDescriptionLength > 160) push('meta-description-too-long', { metaDescriptionLength: seo.metaDescriptionLength });

  if (seo.h1Count === 0) push('missing-h1');
  else if (seo.h1Count > 1) push('multiple-h1', { h1Count: seo.h1Count });

  if (!seo.hasViewport) push('missing-viewport');
  else if (!seo.viewportResponsive) push('viewport-not-responsive', { viewport: seo.viewport });

  if (!seo.canonical) push('missing-canonical');
  if (!seo.ogImage) push('missing-og-image');

  if (seo.jsonLd.count === 0) push('missing-json-ld');
  else {
    if (seo.jsonLd.invalidCount > 0) push('invalid-json-ld', { invalidJsonLd: seo.jsonLd.invalidCount });
    if (seo.jsonLd.validCount > 0 && !seo.jsonLd.hasLocalBusinessSchema) {
      push('no-local-business-schema', { jsonLdTypes: seo.jsonLd.types.slice(0, 4).join(', ') || 'no @type' });
    }
  }

  if (page.isHttps && !security.hsts) push('missing-hsts');
  if (!security.contentSecurityPolicy) push('missing-csp');
  if (!security.xContentTypeOptions) push('missing-x-content-type-options');
  if (!seo.lang) push('missing-lang');
  if (seo.imagesMissingAlt > 0) push('images-missing-alt', { imagesMissingAlt: seo.imagesMissingAlt, imagesCount: seo.imagesCount });

  if (page.ok && page.responseTimeMs > config.slowThresholdMs) push('slow-response', { responseTimeMs: page.responseTimeMs });

  if (contacts.emails.length === 0) push('no-email');
  if (contacts.phones.length === 0) push('no-phone');
  if (contacts.socialProfiles.length === 0) push('no-social');
  if (!contacts.hasContactForm) push('no-contact-form');

  if (!page.isHtml) push('non-html-response', { contentType: page.contentType || 'unknown' });
  if (page.truncated) push('response-truncated', { maxResponseBytes: page.maxResponseBytes });
  return issues;
}

/* -------------------------------------------------------------------------- */
/* Robots / sitemap (cached per origin for batch runs)                        */
/* -------------------------------------------------------------------------- */

function getRobotsInfo(origin, ctx) {
  if (!ctx.robotsCache.has(origin)) {
    const promise = (async () => {
      const robotsUrl = `${origin}/robots.txt`;
      const res = await ctx.fetchSafe(robotsUrl, {
        maxBytes: ROBOTS_MAX_BYTES,
        timeoutMs: Math.min(ctx.cfg.timeoutMs, 10000),
        accept: 'text/plain,*/*;q=0.5',
      });
      const text = decodeBody(res.body, String(res.headers['content-type'] || 'text/plain'));
      const looksLikeHtml = /^\s*(?:<!doctype\s+html|<html)/i.test(text.slice(0, 512));
      if (res.statusCode >= 200 && res.statusCode < 300 && !looksLikeHtml) {
        const parsed = parseRobotsTxt(text);
        return { url: robotsUrl, exists: true, statusCode: res.statusCode, parsed, sitemaps: parsed.sitemaps };
      }
      return { url: robotsUrl, exists: false, statusCode: res.statusCode, parsed: parseRobotsTxt(''), sitemaps: [] };
    })();
    promise.catch(() => {}); // mark handled; awaiting callers still receive the rejection
    ctx.robotsCache.set(origin, promise);
  }
  return ctx.robotsCache.get(origin);
}

function getSitemapInfo(origin, robots, ctx) {
  if (!ctx.sitemapCache.has(origin)) {
    const promise = (async () => {
      const candidates = [];
      for (const sm of robots.sitemaps || []) {
        try {
          const abs = new URL(sm, `${origin}/`).href;
          if (!candidates.includes(abs)) candidates.push(abs);
        } catch {
          /* ignore invalid sitemap entries */
        }
      }
      const fallback = `${origin}/sitemap.xml`;
      if (!candidates.includes(fallback)) candidates.push(fallback);

      let last = { url: candidates[0], exists: false, statusCode: null, type: null, urlCount: 0 };
      for (const candidate of candidates.slice(0, 3)) {
        try {
          const res = await ctx.fetchSafe(candidate, {
            maxBytes: SITEMAP_MAX_BYTES,
            timeoutMs: Math.min(ctx.cfg.timeoutMs, 10000),
            accept: 'application/xml,text/xml,*/*;q=0.5',
          });
          const text = decodeBody(res.body, String(res.headers['content-type'] || 'application/xml'));
          const isSitemap = /<(?:urlset|sitemapindex)\b/i.test(text);
          if (res.statusCode >= 200 && res.statusCode < 300 && isSitemap) {
            const urlCount = (text.match(/<loc>\s*[^<]+\s*<\/loc>/gi) || []).length;
            return {
              url: res.url,
              exists: true,
              statusCode: res.statusCode,
              type: /<sitemapindex\b/i.test(text) ? 'sitemapindex' : 'urlset',
              urlCount,
            };
          }
          last = { url: candidate, exists: false, statusCode: res.statusCode, type: null, urlCount: 0 };
        } catch (err) {
          last = { url: candidate, exists: false, statusCode: null, type: null, urlCount: 0, error: err.code || 'NETWORK_ERROR' };
        }
      }
      return last;
    })();
    promise.catch(() => {});
    ctx.sitemapCache.set(origin, promise);
  }
  return ctx.sitemapCache.get(origin);
}

/* -------------------------------------------------------------------------- */
/* Record builders                                                            */
/* -------------------------------------------------------------------------- */

function emptyScoreBreakdown() {
  return { contactabilityScore: 0, opportunityScore: 0, baselineScore: 0, total: 0 };
}

function baseRecord({ url, domain, auditedAt }) {
  return {
    url,
    finalUrl: null,
    domain: domain ?? hostnameOf(url),
    auditStatus: 'audited',
    ok: false,
    statusCode: null,
    isHttps: /^https:\/\//i.test(String(url)),
    responseTimeMs: null,
    pageSizeBytes: null,
    contentType: null,
    title: null,
    metaDescription: null,
    leadScore: 0,
    leadGrade: 'F',
    websiteHealthScore: null,
    leadSummary: null,
    primaryEmail: null,
    primaryPhone: null,
    socialCount: 0,
    socialProfiles: [],
    topOpportunity: null,
    opportunityCount: 0,
    scoreBreakdown: emptyScoreBreakdown(),
    seo: null,
    security: null,
    contacts: null,
    robotsTxt: null,
    sitemap: null,
    pagesAudited: [],
    redirectChain: [],
    warnings: [],
    opportunities: [],
    error: null,
    skipped: false,
    skipReason: null,
    chargeable: false,
    auditedAt,
    actorVersion: ACTOR_VERSION,
  };
}

export function buildErrorRecord({ rawUrl, error, auditedAt, robotsTxt = null }) {
  const code = error instanceof SafeFetchError ? error.code : error?.code || 'AUDIT_FAILED';
  const message = String(error?.message || error || 'Unknown error').slice(0, 300);
  const redirectChain = (error?.redirectChain || []).slice(0, MAX_REDIRECT_CHAIN_IN_RECORD);
  const record = baseRecord({ url: rawUrl, auditedAt });
  record.auditStatus = 'error';
  record.chargeable = false;
  record.robotsTxt = robotsTxt;
  record.redirectChain = redirectChain;
  record.leadSummary = `Audit failed (${code}): ${message}`;
  record.error = { code, message };
  return record;
}

export function buildSkippedRecord({ url, robotsTxt, auditedAt }) {
  const record = baseRecord({ url, auditedAt });
  record.finalUrl = url;
  record.auditStatus = 'skipped';
  record.skipped = true;
  record.skipReason = 'robots_disallowed';
  record.chargeable = false;
  record.robotsTxt = robotsTxt;
  record.leadSummary = 'Skipped: robots.txt disallows crawling this URL.';
  return record;
}

/* -------------------------------------------------------------------------- */
/* Audit context + single site audit                                          */
/* -------------------------------------------------------------------------- */

export function createAuditContext(options = {}) {
  const cfg = { ...DEFAULT_AUDIT_OPTIONS, ...options };
  const fetchSafe =
    options.fetchSafe ??
    createSafeFetcher({
      timeoutMs: cfg.timeoutMs,
      maxBytes: cfg.maxResponseBytes,
      maxRedirects: cfg.maxRedirects,
      allowLoopback: cfg.allowLoopback,
      userAgent: options.userAgent,
      lookup: options.lookup,
    });
  return { cfg, fetchSafe, robotsCache: new Map(), sitemapCache: new Map() };
}

/**
 * Audit a single website URL.
 * @param {string} rawUrl
 * @param {object} [options] see DEFAULT_AUDIT_OPTIONS (plus ctx/allowLoopback)
 * @returns {Promise<object>} dataset record
 */
export async function auditSite(rawUrl, options = {}) {
  const ctx = options.ctx ?? createAuditContext(options);
  return auditSiteWithContext(rawUrl, ctx);
}

async function auditSiteWithContext(rawUrl, ctx) {
  const { cfg, fetchSafe } = ctx;
  const auditedAt = new Date().toISOString();
  let inputUrl = String(rawUrl ?? '').trim();

  let targetUrl;
  try {
    targetUrl = normalizeTargetUrl(inputUrl);
  } catch (err) {
    return buildErrorRecord({ rawUrl: inputUrl, error: err, auditedAt });
  }
  inputUrl = targetUrl.href;

  /* ---- robots.txt ---- */
  let robots;
  try {
    robots = await getRobotsInfo(targetUrl.origin, ctx);
  } catch (err) {
    if (
      err instanceof SafeFetchError &&
      ['SSRF_BLOCKED', 'BLOCKED_PROTOCOL', 'URL_HAS_CREDENTIALS', 'DNS_ERROR', 'INVALID_URL'].includes(err.code)
    ) {
      return buildErrorRecord({ rawUrl: inputUrl, error: err, auditedAt });
    }
    robots = {
      url: `${targetUrl.origin}/robots.txt`,
      exists: false,
      statusCode: null,
      parsed: parseRobotsTxt(''),
      sitemaps: [],
      error: err?.code || 'NETWORK_ERROR',
    };
  }

  let robotsAllowsHomepage = true;
  let robotsRule = null;
  if (robots.exists) {
    const verdict = isPathAllowedByRobots(robots.parsed, `${targetUrl.pathname}${targetUrl.search}`);
    robotsAllowsHomepage = verdict.allowed;
    robotsRule = verdict.rule;
  }
  const robotsSummary = {
    url: robots.url,
    exists: robots.exists,
    statusCode: robots.statusCode ?? null,
    allowsHomepage: robotsAllowsHomepage,
    matchedRule: robotsRule,
    sitemaps: robots.sitemaps || [],
    ...(robots.error ? { error: robots.error } : {}),
  };

  if (cfg.respectRobotsTxt && !robotsAllowsHomepage) {
    return buildSkippedRecord({ url: inputUrl, robotsTxt: robotsSummary, auditedAt });
  }

  /* ---- homepage ---- */
  let page;
  try {
    page = await fetchSafe(targetUrl.href);
  } catch (err) {
    return buildErrorRecord({ rawUrl: inputUrl, error: err, auditedAt, robotsTxt: robotsSummary });
  }

  const finalUrl = page.url;
  const isHttps = finalUrl.startsWith('https:');
  const contentType = String(page.headers['content-type'] || '');
  const bodyHead = page.body.subarray(0, 512).toString('latin1');
  const looksHtml = /^\s*(?:<!doctype\s+html|<html)/i.test(bodyHead);
  const isHtml =
    /text\/html|application\/xhtml\+xml/i.test(contentType) || (looksHtml && (!contentType || /text\/plain/i.test(contentType)));
  const html = decodeBody(page.body, contentType);
  const $ = cheerio.load(isHtml ? html : '<html></html>');
  const ok = page.statusCode >= 200 && page.statusCode < 300;

  const seo = analyzeSeo($, finalUrl, page.headers);
  const security = analyzeSecurity(page.headers, isHttps);

  const contacts = {
    emails: extractEmails($),
    phones: extractPhones($),
    socials: extractSocials($, finalUrl),
    hasContactForm: false,
    hasNewsletterForm: false,
    contactForms: 0,
    newsletterForms: 0,
  };
  const homeForms = extractForms($);
  const homeJsonLd = extractJsonLd($);
  for (const email of homeJsonLd.emails) addUnique(contacts.emails, email);
  for (const phone of homeJsonLd.phones) addUnique(contacts.phones, phone);
  contacts.hasContactForm = homeForms.contactForms > 0;
  contacts.hasNewsletterForm = homeForms.newsletterForms > 0;
  contacts.contactForms = homeForms.contactForms;
  contacts.newsletterForms = homeForms.newsletterForms;

  /* ---- contact / about subpages ---- */
  const pagesAudited = [
    { url: finalUrl, role: 'homepage', statusCode: page.statusCode, responseTimeMs: page.responseTimeMs, ok },
  ];
  let contactLinks = [];
  let contactPagesAudited = 0;

  if (cfg.maxContactPages > 0 && isHtml) {
    contactLinks = findContactPages($, finalUrl, cfg.maxContactPages);
    for (const link of contactLinks) {
      let linkUrl;
      try {
        linkUrl = new URL(link);
      } catch {
        continue;
      }
      if (cfg.respectRobotsTxt && robots.exists && robots.url.startsWith(linkUrl.origin)) {
        const verdict = isPathAllowedByRobots(robots.parsed, `${linkUrl.pathname}${linkUrl.search}`);
        if (!verdict.allowed) {
          pagesAudited.push({ url: link, role: 'contact', statusCode: null, responseTimeMs: null, ok: false, skipped: 'robots_disallowed' });
          continue;
        }
      }
      let sub;
      try {
        sub = await fetchSafe(link, { timeoutMs: Math.min(cfg.timeoutMs, SUBPAGE_TIMEOUT_CAP_MS) });
      } catch (err) {
        pagesAudited.push({ url: link, role: 'contact', statusCode: null, responseTimeMs: null, ok: false, error: err.code || 'NETWORK_ERROR' });
        continue;
      }
      const subOk = sub.statusCode >= 200 && sub.statusCode < 300;
      pagesAudited.push({ url: sub.url, role: 'contact', statusCode: sub.statusCode, responseTimeMs: sub.responseTimeMs, ok: subOk });
      if (!subOk) continue;

      const subHtml = decodeBody(sub.body, String(sub.headers['content-type'] || 'text/html'));
      const $sub = cheerio.load(subHtml);
      for (const email of extractEmails($sub)) addUnique(contacts.emails, email);
      for (const phone of extractPhones($sub)) addUnique(contacts.phones, phone);
      mergeSocials(contacts.socials, extractSocials($sub, sub.url));
      const subJsonLd = extractJsonLd($sub);
      for (const email of subJsonLd.emails) addUnique(contacts.emails, email);
      for (const phone of subJsonLd.phones) addUnique(contacts.phones, phone);
      const subForms = extractForms($sub);
      contacts.contactForms += subForms.contactForms;
      contacts.newsletterForms += subForms.newsletterForms;
      if (subForms.contactForms > 0) contacts.hasContactForm = true;
      if (subForms.newsletterForms > 0) contacts.hasNewsletterForm = true;
      contactPagesAudited += 1;
    }
  }

  /* ---- sitemap ---- */
  const sitemap = await getSitemapInfo(targetUrl.origin, robots, ctx);

  /* ---- issues → warnings / opportunities ---- */
  const socialProfiles = flattenSocials(contacts.socials);
  const contactsSummary = {
    emails: contacts.emails,
    phones: contacts.phones,
    socials: contacts.socials,
    socialProfiles,
    socialCount: socialProfiles.length,
    hasContactForm: contacts.hasContactForm,
    hasNewsletterForm: contacts.hasNewsletterForm,
    contactForms: contacts.contactForms,
    newsletterForms: contacts.newsletterForms,
  };

  const pageInfo = {
    ok,
    statusCode: page.statusCode,
    isHttps,
    isHtml,
    contentType,
    responseTimeMs: page.responseTimeMs,
    truncated: page.truncated,
    maxResponseBytes: cfg.maxResponseBytes,
  };

  const issues = detectPageIssues({
    seo,
    security,
    page: pageInfo,
    contacts: { ...contactsSummary, contactPagesAudited },
    config: cfg,
  });
  if (!robots.exists) issues.push({ code: 'missing-robots-txt', meta: {} });
  if (!sitemap.exists) issues.push({ code: 'missing-sitemap', meta: {} });
  if (cfg.maxContactPages > 0 && contactLinks.length === 0) issues.push({ code: 'no-contact-page', meta: {} });

  const warnings = buildWarnings(issues);
  const opportunities = buildOpportunities(issues);
  const opportunityRaw = opportunities.reduce((sum, o) => sum + o.impact, 0);

  const scoreBreakdown = computeLeadScore({
    contacts: { ...contactsSummary, contactPagesAudited },
    opportunityRaw,
    page: { ok, isHttps, hasTitle: Boolean(seo.title), hasH1: seo.h1Count > 0, responseTimeMs: page.responseTimeMs },
  });
  const leadScore = scoreBreakdown.total;
  const leadGrade = leadGradeForScore(leadScore);
  const websiteHealthScore = computeWebsiteHealth(issues);
  const leadSummary = buildLeadSummary({
    contacts: contactsSummary,
    opportunities,
    page: { ok, statusCode: page.statusCode },
  });

  const record = baseRecord({ url: inputUrl, domain: hostnameOf(finalUrl), auditedAt });
  Object.assign(record, {
    finalUrl,
    auditStatus: 'audited',
    ok,
    statusCode: page.statusCode,
    isHttps,
    responseTimeMs: page.responseTimeMs,
    pageSizeBytes: page.bytes,
    contentType: contentType || null,
    title: seo.title || null,
    metaDescription: seo.metaDescription || null,
    leadScore,
    leadGrade,
    websiteHealthScore,
    leadSummary,
    primaryEmail: contacts.emails[0] ?? null,
    primaryPhone: contacts.phones[0] ?? null,
    socialCount: socialProfiles.length,
    socialProfiles,
    topOpportunity: opportunities[0]?.title ?? null,
    opportunityCount: opportunities.length,
    scoreBreakdown,
    seo,
    security,
    contacts: contactsSummary,
    robotsTxt: robotsSummary,
    sitemap,
    pagesAudited,
    redirectChain: (page.redirectChain || []).slice(0, MAX_REDIRECT_CHAIN_IN_RECORD),
    warnings,
    opportunities,
    error: null,
    skipped: false,
    skipReason: null,
    chargeable: true,
  });
  return record;
}

/* -------------------------------------------------------------------------- */
/* Batch with concurrency limit                                               */
/* -------------------------------------------------------------------------- */

/**
 * Audit many URLs with a bounded worker pool.
 *
 * @param {string[]} urls
 * @param {object} [options] DEFAULT_AUDIT_OPTIONS + maxConcurrency (+ ctx/allowLoopback)
 * @param {(result: object, index: number) => (boolean|void|Promise<boolean|void>)} [onResult]
 *        Return true to stop scheduling further URLs (e.g. charge limit reached).
 * @returns {Promise<object[]>} results in input order
 */
export async function auditSites(urls, options = {}, onResult = null) {
  const ctx = options.ctx ?? createAuditContext(options);
  const list = (urls || []).map((u) => String(u ?? '').trim()).filter(Boolean);
  const concurrency = Math.max(1, Math.min(Number(ctx.cfg.maxConcurrency) || 1, 20));
  const results = new Array(list.length);
  let nextIndex = 0;
  let stopped = false;

  const worker = async () => {
    while (!stopped) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= list.length) return;
      let result;
      try {
        result = await auditSiteWithContext(list[index], ctx);
      } catch (err) {
        result = buildErrorRecord({ rawUrl: list[index], error: err, auditedAt: new Date().toISOString() });
      }
      results[index] = result;
      if (onResult) {
        const stop = await onResult(result, index);
        if (stop === true) stopped = true;
      }
    }
  };

  const workerCount = Math.min(concurrency, Math.max(1, list.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results.filter(Boolean);
}
