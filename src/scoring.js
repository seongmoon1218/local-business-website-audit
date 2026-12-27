/**
 * Issue catalog, lead scoring and website health scoring.
 *
 * Lead Quality Score (0-100) = contactability (max 50) + opportunity (max 40) + baseline (max 10)
 *   - contactability: how easy it is to reach the business with a public channel
 *   - opportunity:    how many fixable, sales-relevant problems the site has (capped)
 *   - baseline:       the site is live, HTTPS, has a title/H1 and responds fast
 *
 * Website Health Score (0-100) = 100 - sum(healthPenalty of detected issues), clamped 0-100.
 */

function interpolate(template, meta = {}) {
  return String(template).replace(/\{(\w+)\}/g, (_, key) => (meta[key] === undefined || meta[key] === null ? '' : String(meta[key])));
}

/**
 * Each entry:
 *   warning      : { severity: 'high'|'medium'|'low', message }  (template)
 *   opportunity? : { category, priority, impact, title, detail, salesAngle } (templates)
 *   healthPenalty: number subtracted from Website Health Score
 */
export const ISSUE_CATALOG = {
  'http-error': {
    warning: { severity: 'high', message: 'Homepage returned HTTP {statusCode}.' },
    opportunity: {
      category: 'availability',
      priority: 'high',
      impact: 15,
      title: 'Fix the broken homepage (HTTP {statusCode})',
      detail: 'The page responded with HTTP {statusCode}; visitors see an error and search engines may drop the page.',
      salesAngle: 'Their homepage is returning HTTP {statusCode} right now — pitch an emergency fix or rebuild.',
    },
    healthPenalty: 45,
  },
  'no-https': {
    warning: { severity: 'high', message: 'Site is served over plain HTTP (no TLS).' },
    opportunity: {
      category: 'security',
      priority: 'high',
      impact: 14,
      title: 'Move the site to HTTPS',
      detail: 'The homepage is served over plain HTTP. Browsers show a "Not secure" warning and HTTPS is a confirmed ranking signal.',
      salesAngle: 'No HTTPS: browsers flag the site as "Not secure" — offer an SSL install + 301 redirect migration.',
    },
    healthPenalty: 12,
  },
  'missing-title': {
    warning: { severity: 'high', message: 'Missing <title> tag.' },
    opportunity: {
      category: 'seo',
      priority: 'high',
      impact: 10,
      title: 'Add a descriptive <title> tag',
      detail: 'No title tag was found; Google shows a different headline and the site loses brand + keyword visibility.',
      salesAngle: 'No page title — a quick SEO win to open the conversation with.',
    },
    healthPenalty: 12,
  },
  'title-too-long': {
    warning: { severity: 'low', message: 'Title tag is {titleLength} characters (Google truncates around 60).' },
    opportunity: {
      category: 'seo',
      priority: 'low',
      impact: 2,
      title: 'Shorten the title tag to under 60 characters',
      detail: 'The title tag is {titleLength} characters long and will be cut off in Google results.',
      salesAngle: 'Title tags are truncated in search — small on-page SEO cleanup.',
    },
    healthPenalty: 2,
  },
  noindex: {
    warning: { severity: 'high', message: 'Page has a noindex directive (meta robots or X-Robots-Tag).' },
    opportunity: {
      category: 'seo',
      priority: 'high',
      impact: 12,
      title: 'Remove the noindex directive',
      detail: 'The page tells search engines not to index it. The business is effectively invisible in Google.',
      salesAngle: 'Their site is blocked from Google by a noindex tag — an urgent, easy-to-explain fix.',
    },
    healthPenalty: 15,
  },
  'missing-viewport': {
    warning: { severity: 'high', message: 'Missing <meta name="viewport"> — not mobile-friendly.' },
    opportunity: {
      category: 'mobile',
      priority: 'high',
      impact: 12,
      title: 'Add a responsive viewport meta tag',
      detail: 'No <meta name="viewport"> found. Phones render the desktop layout zoomed out, which fails mobile-first indexing and drives visitors away.',
      salesAngle: 'Not mobile-friendly (viewport missing) — lead with a responsive redesign offer.',
    },
    healthPenalty: 12,
  },
  'viewport-not-responsive': {
    warning: { severity: 'medium', message: 'Viewport meta tag does not include width=device-width.' },
    opportunity: {
      category: 'mobile',
      priority: 'medium',
      impact: 6,
      title: 'Set viewport to width=device-width, initial-scale=1',
      detail: 'The viewport tag exists but does not enable responsive scaling: "{viewport}".',
      salesAngle: 'Half-finished mobile setup — quick mobile polish pitch.',
    },
    healthPenalty: 6,
  },
  'missing-meta-description': {
    warning: { severity: 'high', message: 'Missing <meta name="description">.' },
    opportunity: {
      category: 'seo',
      priority: 'high',
      impact: 8,
      title: 'Write a meta description',
      detail: 'No meta description was found; Google writes its own snippet, which usually lowers click-through rate.',
      salesAngle: 'No meta description — Google is inventing their search snippet; quick SEO copywriting win.',
    },
    healthPenalty: 6,
  },
  'meta-description-too-long': {
    warning: { severity: 'low', message: 'Meta description is {metaDescriptionLength} characters (usually truncated after ~160).' },
    opportunity: {
      category: 'seo',
      priority: 'low',
      impact: 2,
      title: 'Trim the meta description to under 160 characters',
      detail: 'The meta description is {metaDescriptionLength} characters long and gets cut off in search results.',
      salesAngle: 'Search snippets are being truncated — small SEO copywriting fix.',
    },
    healthPenalty: 2,
  },
  'missing-h1': {
    warning: { severity: 'medium', message: 'Missing <h1> heading.' },
    opportunity: {
      category: 'seo',
      priority: 'medium',
      impact: 6,
      title: 'Add one clear H1 heading',
      detail: 'No H1 heading was found, weakening the page topic for search engines and screen readers.',
      salesAngle: 'Headline structure is missing — on-page SEO/content cleanup.',
    },
    healthPenalty: 6,
  },
  'multiple-h1': {
    warning: { severity: 'low', message: 'Page has {h1Count} <h1> headings (use one).' },
    opportunity: {
      category: 'seo',
      priority: 'low',
      impact: 2,
      title: 'Use a single H1 per page',
      detail: 'Found {h1Count} H1 headings; one clear headline is best practice.',
      salesAngle: 'Heading structure needs cleanup — small on-page SEO fix.',
    },
    healthPenalty: 2,
  },
  'missing-json-ld': {
    warning: { severity: 'medium', message: 'No JSON-LD structured data found.' },
    opportunity: {
      category: 'seo',
      priority: 'medium',
      impact: 8,
      title: 'Add LocalBusiness JSON-LD structured data',
      detail: 'No schema.org JSON-LD found. LocalBusiness markup (name, address, phone, hours) feeds Google rich results, local ranking signals and AI answer engines.',
      salesAngle: 'No structured data: pitch LocalBusiness schema + Google Business Profile alignment.',
    },
    healthPenalty: 6,
  },
  'invalid-json-ld': {
    warning: { severity: 'medium', message: '{invalidJsonLd} JSON-LD block(s) could not be parsed.' },
    opportunity: {
      category: 'seo',
      priority: 'medium',
      impact: 4,
      title: 'Fix broken JSON-LD structured data',
      detail: '{invalidJsonLd} JSON-LD block(s) contain invalid JSON and are ignored by Google.',
      salesAngle: 'Structured data is broken — quick technical SEO repair.',
    },
    healthPenalty: 4,
  },
  'no-local-business-schema': {
    warning: { severity: 'low', message: 'JSON-LD found ({jsonLdTypes}) but no LocalBusiness type.' },
    opportunity: {
      category: 'seo',
      priority: 'medium',
      impact: 5,
      title: 'Add a LocalBusiness type with address, phone and hours',
      detail: 'Structured data exists ({jsonLdTypes}) but does not describe the local business itself.',
      salesAngle: 'Structured data exists but misses LocalBusiness details — small upgrade, strong local SEO payoff.',
    },
    healthPenalty: 3,
  },
  'missing-canonical': {
    warning: { severity: 'medium', message: 'Missing canonical link.' },
    opportunity: {
      category: 'seo',
      priority: 'medium',
      impact: 4,
      title: 'Add a canonical link',
      detail: 'No rel="canonical" link; duplicate URLs (http/https, www, tracking parameters) can split ranking signals.',
      salesAngle: 'Duplicate-content risk (no canonical) — technical SEO cleanup.',
    },
    healthPenalty: 4,
  },
  'missing-og-image': {
    warning: { severity: 'medium', message: 'Missing og:image (social share preview).' },
    opportunity: {
      category: 'social',
      priority: 'medium',
      impact: 4,
      title: 'Add an og:image for link previews',
      detail: 'No og:image meta tag; shared links on social and messaging apps show a blank preview.',
      salesAngle: 'Links share with no image — social preview / Open Graph setup.',
    },
    healthPenalty: 4,
  },
  'missing-sitemap': {
    warning: { severity: 'low', message: 'sitemap.xml not found.' },
    opportunity: {
      category: 'seo',
      priority: 'low',
      impact: 3,
      title: 'Publish a sitemap.xml',
      detail: 'No sitemap.xml found; search engines have a harder time discovering all pages.',
      salesAngle: 'No sitemap — quick technical SEO deliverable.',
    },
    healthPenalty: 3,
  },
  'missing-robots-txt': {
    warning: { severity: 'low', message: 'robots.txt not found.' },
    opportunity: {
      category: 'seo',
      priority: 'low',
      impact: 2,
      title: 'Add a robots.txt with a sitemap reference',
      detail: 'No robots.txt found; the site cannot point crawlers to its sitemap or control crawling.',
      salesAngle: 'No robots.txt — tiny technical SEO fix.',
    },
    healthPenalty: 2,
  },
  'slow-response': {
    warning: { severity: 'medium', message: 'Homepage took {responseTimeMs} ms to respond (threshold 2500 ms).' },
    opportunity: {
      category: 'performance',
      priority: 'medium',
      impact: 6,
      title: 'Improve page speed ({responseTimeMs} ms)',
      detail: 'The homepage took {responseTimeMs} ms to load. Slow pages lose visitors and rank worse.',
      salesAngle: 'Slow homepage ({responseTimeMs} ms) — performance tune-up or hosting upgrade pitch.',
    },
    healthPenalty: 6,
  },
  'missing-hsts': {
    warning: { severity: 'medium', message: 'Strict-Transport-Security header not set.' },
    opportunity: {
      category: 'security',
      priority: 'medium',
      impact: 4,
      title: 'Enable HSTS (Strict-Transport-Security)',
      detail: 'HTTPS is on, but without HSTS the first visit can still be downgraded to HTTP.',
      salesAngle: 'HTTPS without HSTS — small security hardening add-on.',
    },
    healthPenalty: 4,
  },
  'missing-csp': {
    warning: { severity: 'low', message: 'Content-Security-Policy header not set.' },
    opportunity: {
      category: 'security',
      priority: 'low',
      impact: 2,
      title: 'Add a Content-Security-Policy header',
      detail: 'No CSP header; adding one reduces script-injection and ad-script abuse risk.',
      salesAngle: 'No security headers — bundle with a security hardening package.',
    },
    healthPenalty: 2,
  },
  'missing-x-content-type-options': {
    warning: { severity: 'low', message: 'X-Content-Type-Options header not set.' },
    opportunity: {
      category: 'security',
      priority: 'low',
      impact: 1,
      title: 'Add X-Content-Type-Options: nosniff',
      detail: 'Browsers may MIME-sniff responses without this header.',
      salesAngle: 'Basic security header missing — tiny add-on to a security package.',
    },
    healthPenalty: 1,
  },
  'missing-lang': {
    warning: { severity: 'low', message: '<html lang="..."> attribute missing.' },
    opportunity: {
      category: 'accessibility',
      priority: 'low',
      impact: 1,
      title: 'Add a lang attribute to <html>',
      detail: 'The page language is not declared, hurting screen readers and translation tools.',
      salesAngle: 'Accessibility basics missing (lang) — small cleanup.',
    },
    healthPenalty: 2,
  },
  'images-missing-alt': {
    warning: { severity: 'low', message: '{imagesMissingAlt} image(s) missing alt text.' },
    opportunity: {
      category: 'accessibility',
      priority: 'low',
      impact: 2,
      title: 'Add alt text to {imagesMissingAlt} image(s)',
      detail: '{imagesMissingAlt} of {imagesCount} images have no alt attribute; alt text improves accessibility and image SEO.',
      salesAngle: 'Images lack alt text — accessibility + image SEO cleanup.',
    },
    healthPenalty: 3,
  },
  'no-email': {
    warning: { severity: 'high', message: 'No public business email found.' },
    opportunity: {
      category: 'conversion',
      priority: 'medium',
      impact: 5,
      title: 'Add a visible business email address',
      detail: 'No public email was found on the homepage or contact pages; visitors and B2B buyers have fewer ways to reach the business.',
      salesAngle: 'No email visible — pitch a contact-path/conversion fix (reach this lead by phone or social).',
    },
    healthPenalty: 0,
  },
  'no-phone': {
    warning: { severity: 'medium', message: 'No public phone number found.' },
    opportunity: {
      category: 'conversion',
      priority: 'medium',
      impact: 4,
      title: 'Show a clickable phone number (tel: link)',
      detail: 'No phone number was found on the site; phone calls are the top conversion for local businesses.',
      salesAngle: 'No phone number visible — conversion / click-to-call pitch.',
    },
    healthPenalty: 0,
  },
  'no-social': {
    warning: { severity: 'low', message: 'No social profile links found.' },
    opportunity: {
      category: 'social',
      priority: 'low',
      impact: 3,
      title: 'Link social profiles from the website',
      detail: 'No Instagram, Facebook, LinkedIn, YouTube, X or TikTok profile links were found.',
      salesAngle: 'No social links — social media management add-on.',
    },
    healthPenalty: 0,
  },
  'no-contact-form': {
    warning: { severity: 'low', message: 'No contact form found.' },
    opportunity: {
      category: 'conversion',
      priority: 'low',
      impact: 3,
      title: 'Add a contact form',
      detail: 'No contact form was found on the homepage or contact pages.',
      salesAngle: 'No contact form — lead-capture conversion fix.',
    },
    healthPenalty: 0,
  },
  'no-contact-page': {
    warning: { severity: 'low', message: 'No dedicated contact/about page link found.' },
    opportunity: {
      category: 'conversion',
      priority: 'low',
      impact: 2,
      title: 'Add a dedicated contact page',
      detail: 'No contact/about page was linked from the homepage.',
      salesAngle: 'No contact page — small conversion/structure improvement.',
    },
    healthPenalty: 0,
  },
  'non-html-response': {
    warning: { severity: 'medium', message: 'Homepage did not return HTML (Content-Type: {contentType}).' },
    healthPenalty: 4,
  },
  'response-truncated': {
    warning: { severity: 'low', message: 'Response exceeded the size limit and was truncated at {maxResponseBytes} bytes.' },
    healthPenalty: 0,
  },
};

export function buildWarnings(issues) {
  return issues.map(({ code, meta }) => {
    const entry = ISSUE_CATALOG[code];
    const w = entry?.warning ?? { severity: 'low', message: code };
    return { code, severity: w.severity, message: interpolate(w.message, meta) };
  });
}

/**
 * Convert detected issues into concrete, sales-ready opportunities, sorted by impact.
 * @param {Array<{code: string, meta?: object}>} issues
 */
export function buildOpportunities(issues) {
  const seen = new Set();
  const opportunities = [];
  issues.forEach(({ code, meta }, order) => {
    if (seen.has(code)) return;
    const entry = ISSUE_CATALOG[code]?.opportunity;
    if (!entry) return;
    seen.add(code);
    opportunities.push({
      code,
      category: entry.category,
      priority: entry.priority,
      impact: entry.impact,
      title: interpolate(entry.title, meta),
      detail: interpolate(entry.detail, meta),
      salesAngle: interpolate(entry.salesAngle, meta),
      _order: order,
    });
  });
  opportunities.sort((a, b) => b.impact - a.impact || a._order - b._order);
  return opportunities.map(({ _order, ...rest }) => rest);
}

/**
 * Website health 0-100 from detected issues.
 */
export function computeWebsiteHealth(issues) {
  const penalized = new Set();
  let score = 100;
  for (const { code } of issues) {
    if (penalized.has(code)) continue;
    penalized.add(code);
    score -= ISSUE_CATALOG[code]?.healthPenalty ?? 0;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Lead Quality Score (0-100).
 *
 * @param {object} input
 * @param {object} input.contacts { emails, phones, socialProfiles, hasContactForm, contactPagesAudited }
 * @param {number} input.opportunityRaw sum of opportunity impacts (will be capped at 40)
 * @param {object} input.page { ok, isHttps, hasTitle, hasH1, responseTimeMs }
 */
export function computeLeadScore({ contacts, opportunityRaw, page }) {
  // Contactability (max 50)
  let contactability = 0;
  if (contacts.emails.length > 0) contactability += 18;
  if (contacts.emails.length > 1) contactability += 4;
  if (contacts.phones.length > 0) contactability += 10;
  if (contacts.phones.length > 1) contactability += 2;
  contactability += Math.min(contacts.socialProfiles.length, 3) * 3;
  if (contacts.hasContactForm) contactability += 3;
  if (contacts.contactPagesAudited > 0) contactability += 4;
  contactability = Math.min(50, contactability);

  // Opportunity (max 40)
  const opportunity = Math.min(40, Math.max(0, Math.round(opportunityRaw || 0)));

  // Baseline (max 10)
  let baseline = 0;
  if (page.ok) baseline += 4;
  if (page.isHttps) baseline += 3;
  if (page.hasTitle) baseline += 1;
  if (page.hasH1) baseline += 1;
  if (typeof page.responseTimeMs === 'number' && page.responseTimeMs >= 0 && page.responseTimeMs < 1500) baseline += 1;
  baseline = Math.min(10, baseline);

  const total = Math.max(0, Math.min(100, contactability + opportunity + baseline));
  return {
    contactabilityScore: contactability,
    opportunityScore: opportunity,
    baselineScore: baseline,
    total,
  };
}

export function leadGradeForScore(score) {
  if (score >= 80) return 'A';
  if (score >= 65) return 'B';
  if (score >= 50) return 'C';
  if (score >= 30) return 'D';
  return 'F';
}

/**
 * One-line outreach summary: how to reach the business + top fixes worth pitching.
 */
export function buildLeadSummary({ contacts, opportunities, page }) {
  const channels = [];
  if (contacts.emails.length > 0) channels.push(`email (${contacts.emails[0]})`);
  if (contacts.phones.length > 0) channels.push(`phone (${contacts.phones[0]})`);
  if (contacts.socialProfiles.length > 0) channels.push(`${contacts.socialProfiles.length} social profile(s)`);
  if (contacts.hasContactForm) channels.push('contact form');

  const reach = channels.length > 0 ? `Reachable via ${channels.join(', ')}.` : 'No public contact channel found.';
  if (!page.ok) {
    return `${reach} Homepage returned HTTP ${page.statusCode}.`;
  }
  const top = opportunities.slice(0, 3).map((o) => o.title.replace(/\.$/, ''));
  const opp = top.length > 0 ? ` Top fixes: ${top.join('; ')}.` : ' No major technical issues found.';
  return `${reach}${opp}`;
}
