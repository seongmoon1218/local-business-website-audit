import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSite, auditSites } from '../src/auditor.js';
import { startMockServer, GZIP_HTML } from './helpers/mock-server.js';

const local = (mock, extra = {}) => ({ allowLoopback: true, maxContactPages: 1, timeoutMs: 4000, ...extra });
const codes = (list) => list.map((x) => x.code);

test('good site: full SEO/contact/score audit with contact subpage merge', async () => {
  const mock = await startMockServer();
  try {
    const r = await auditSite(`${mock.baseUrl}/good`, local(mock));

    assert.equal(r.auditStatus, 'audited');
    assert.equal(r.chargeable, true);
    assert.equal(r.ok, true);
    assert.equal(r.statusCode, 200);
    assert.equal(r.isHttps, false);
    assert.equal(r.finalUrl, `${mock.baseUrl}/good`);
    assert.equal(r.domain, '127.0.0.1');
    assert.equal(typeof r.responseTimeMs, 'number');
    assert.ok(r.pageSizeBytes > 500);
    assert.equal(r.contentType, 'text/html; charset=utf-8');
    assert.equal(r.error, null);
    assert.ok(!Number.isNaN(Date.parse(r.auditedAt)));

    // SEO
    assert.equal(r.title, 'Kim Dental Clinic — Family Dentist in Uiwang');
    assert.match(r.seo.metaDescription, /Family and cosmetic dentistry/);
    assert.deepEqual(r.seo.h1, ['Family Dentistry in Uiwang']);
    assert.equal(r.seo.h1Count, 1);
    assert.equal(r.seo.hasViewport, true);
    assert.equal(r.seo.viewportResponsive, true);
    assert.equal(r.seo.canonical, `${mock.baseUrl}/good`);
    assert.equal(r.seo.ogImage, `${mock.baseUrl}/img/clinic.jpg`);
    assert.equal(r.seo.lang, 'en');
    assert.equal(r.seo.noindex, false);
    assert.equal(r.seo.jsonLd.count, 1);
    assert.equal(r.seo.jsonLd.hasLocalBusinessSchema, true);
    assert.ok(r.seo.jsonLd.types.includes('Dentist'));
    assert.equal(r.seo.imagesCount, 1);
    assert.equal(r.seo.imagesMissingAlt, 0);
    assert.ok(r.seo.internalLinks >= 1);
    assert.ok(r.seo.externalLinks >= 3);

    // Security headers
    assert.equal(r.security.https, false);
    assert.equal(r.security.contentSecurityPolicy, true);
    assert.equal(r.security.xContentTypeOptions, true);
    assert.equal(r.security.xFrameOptions, true);
    assert.equal(r.security.referrerPolicy, true);

    // robots.txt + sitemap
    assert.equal(r.robotsTxt.exists, true);
    assert.equal(r.robotsTxt.statusCode, 200);
    assert.equal(r.robotsTxt.allowsHomepage, true);
    assert.equal(r.sitemap.exists, true);
    assert.equal(r.sitemap.type, 'urlset');
    assert.equal(r.sitemap.urlCount, 3);

    // Contacts merged from homepage + contact page
    assert.deepEqual(r.contacts.emails, ['hello@kimdental.co.kr', 'contact@kimdental.co.kr']);
    assert.ok(r.contacts.phones.includes('+82315550100'));
    assert.ok(r.contacts.phones.includes('0315550100'));
    assert.ok(r.contacts.phones.includes('0315550199'));
    assert.deepEqual(r.contacts.socials.instagram, ['https://instagram.com/kimdental_clinic']);
    assert.deepEqual(r.contacts.socials.facebook, ['https://facebook.com/kimdentalclinic']);
    assert.deepEqual(r.contacts.socials.linkedin, ['https://linkedin.com/company/kim-dental-clinic']);
    assert.equal(r.contacts.socialCount, 3);
    assert.equal(r.contacts.hasContactForm, true);
    assert.equal(r.primaryEmail, 'hello@kimdental.co.kr');
    assert.equal(r.primaryPhone, '+82315550100');

    // Pages audited
    assert.deepEqual(
      r.pagesAudited.map((p) => [p.role, p.url, p.statusCode]),
      [
        ['homepage', `${mock.baseUrl}/good`, 200],
        ['contact', `${mock.baseUrl}/good/contact`, 200],
      ],
    );

    // Scores: contactability 50 (capped) + opportunity 14 (no-https only) + baseline 7 = 71
    assert.deepEqual(r.scoreBreakdown, { contactabilityScore: 50, opportunityScore: 14, baselineScore: 7, total: 71 });
    assert.equal(r.leadScore, 71);
    assert.equal(r.leadGrade, 'B');
    assert.equal(r.websiteHealthScore, 88);
    assert.deepEqual(codes(r.warnings), ['no-https']);
    assert.deepEqual(codes(r.opportunities), ['no-https']);
    assert.equal(r.topOpportunity, 'Move the site to HTTPS');
    assert.equal(r.opportunityCount, 1);
    assert.match(r.leadSummary, /Reachable via email \(hello@kimdental\.co\.kr\), phone \(\+82315550100\), 3 social profile\(s\), contact form/);
  } finally {
    await mock.close();
  }
});

test('poor site: missing SEO basics, contacts, robots and sitemap produce many opportunities and a low score', async () => {
  const mock = await startMockServer({ robotsTxt: null, sitemapXml: null });
  try {
    const r = await auditSite(`${mock.baseUrl}/poor`, local(mock));
    assert.equal(r.auditStatus, 'audited');
    assert.equal(r.statusCode, 200);

    const warningCodes = codes(r.warnings);
    for (const expected of [
      'no-https', 'missing-title', 'missing-meta-description', 'multiple-h1', 'missing-viewport', 'missing-canonical',
      'missing-og-image', 'missing-json-ld', 'missing-csp', 'missing-x-content-type-options', 'missing-lang',
      'images-missing-alt', 'no-email', 'no-phone', 'no-social', 'no-contact-form', 'missing-robots-txt',
      'missing-sitemap', 'no-contact-page',
    ]) {
      assert.ok(warningCodes.includes(expected), `expected warning ${expected}, got ${warningCodes.join(',')}`);
    }
    assert.ok(!warningCodes.includes('missing-hsts'), 'HSTS only applies to HTTPS sites');

    const oppCodes = codes(r.opportunities);
    assert.ok(oppCodes.includes('missing-viewport'));
    assert.ok(oppCodes.includes('missing-json-ld'));
    assert.ok(oppCodes.includes('no-contact-page'));
    // sorted by impact descending
    for (let i = 1; i < r.opportunities.length; i += 1) {
      assert.ok(r.opportunities[i - 1].impact >= r.opportunities[i].impact);
    }
    const viewportOpp = r.opportunities.find((o) => o.code === 'missing-viewport');
    assert.equal(viewportOpp.category, 'mobile');
    assert.equal(viewportOpp.priority, 'high');
    assert.match(viewportOpp.salesAngle, /mobile/i);

    assert.equal(r.robotsTxt.exists, false);
    assert.equal(r.robotsTxt.statusCode, 404);
    assert.equal(r.sitemap.exists, false);
    assert.equal(r.seo.hasViewport, false);
    assert.equal(r.seo.title, '');
    assert.equal(r.seo.h1Count, 2);
    assert.equal(r.seo.imagesMissingAlt, 1);
    assert.equal(r.contacts.emails.length, 0);
    assert.equal(r.contacts.phones.length, 0);
    assert.equal(r.opportunityCount, r.opportunities.length);
    assert.ok(r.opportunityCount >= 18);

    // opportunity component capped at 40, no contacts → contactability 0, baseline 6 (ok 4 + h1 1 + fast 1)
    assert.equal(r.scoreBreakdown.contactabilityScore, 0);
    assert.equal(r.scoreBreakdown.opportunityScore, 40);
    assert.equal(r.scoreBreakdown.baselineScore, 6);
    assert.equal(r.leadScore, 46);
    assert.equal(r.leadGrade, 'D');
    assert.ok(r.websiteHealthScore < 40);
    assert.equal(r.primaryEmail, null);
    assert.equal(r.topOpportunity, 'Move the site to HTTPS');
  } finally {
    await mock.close();
  }
});

test('contact-rich site: filters fake emails/phones, merges socials and contact subpage', async () => {
  const mock = await startMockServer();
  try {
    const r = await auditSite(`${mock.baseUrl}/rich`, local(mock));

    // Fake / asset / placeholder / no-reply addresses removed, duplicates removed
    assert.deepEqual(r.contacts.emails.slice().sort(), [
      'info@richbiz.com', 'owner@richbiz.co.kr', 'press@richbiz.com', 'sales@richbiz.com', 'support@richbiz.com',
    ]);
    assert.ok(!r.contacts.emails.includes('your@email.com'));
    assert.ok(!r.contacts.emails.includes('logo@2x.png'));
    assert.ok(!r.contacts.emails.includes('test@example.com'));
    assert.ok(!r.contacts.emails.includes('no-reply@richbiz.com'));

    for (const phone of ['+14155550132', '0212345678', '4155550199', '0317778888', '15884321', '+442079460958', '0317778000', '01022223333']) {
      assert.ok(r.contacts.phones.includes(phone), `expected phone ${phone} in ${JSON.stringify(r.contacts.phones)}`);
    }
    assert.ok(!r.contacts.phones.includes('029998888'), 'fax number excluded');
    assert.ok(!r.contacts.phones.includes('1234567890'), 'business registration number excluded');

    assert.deepEqual(r.contacts.socials.instagram, ['https://instagram.com/richbiz']);
    assert.deepEqual(r.contacts.socials.facebook, ['https://facebook.com/richbiz']);
    assert.deepEqual(r.contacts.socials.linkedin, ['https://linkedin.com/company/rich-biz']);
    assert.deepEqual(r.contacts.socials.youtube, ['https://youtube.com/@richbiz']);
    assert.deepEqual(r.contacts.socials.x, ['https://x.com/richbiz']);
    assert.deepEqual(r.contacts.socials.tiktok, ['https://tiktok.com/@richbiz']);
    assert.equal(r.contacts.socialCount, 6);
    assert.equal(r.socialCount, 6);

    assert.equal(r.contacts.hasContactForm, true);
    assert.equal(r.contacts.contactForms, 1);
    assert.equal(r.contacts.newsletterForms, 1);
    assert.equal(r.contacts.hasNewsletterForm, true);
    assert.equal(r.pagesAudited.length, 2);
    assert.equal(r.pagesAudited[1].url, `${mock.baseUrl}/rich/contact-us`);
    assert.equal(r.seo.jsonLd.hasLocalBusinessSchema, false);
    assert.ok(codes(r.opportunities).includes('no-local-business-schema'));
    assert.ok(r.leadScore >= 70, `rich contactable site should score high, got ${r.leadScore}`);
  } finally {
    await mock.close();
  }
});

test('broken 404 and 500 sites are reported (not thrown) and flagged as availability leads', async () => {
  const mock = await startMockServer();
  try {
    const notFound = await auditSite(`${mock.baseUrl}/broken`, local(mock));
    assert.equal(notFound.auditStatus, 'audited');
    assert.equal(notFound.ok, false);
    assert.equal(notFound.statusCode, 404);
    assert.equal(notFound.chargeable, true);
    assert.ok(codes(notFound.warnings).includes('http-error'));
    assert.equal(notFound.opportunities[0].code, 'http-error');
    assert.match(notFound.opportunities[0].title, /HTTP 404/);
    assert.match(notFound.leadSummary, /HTTP 404/);
    assert.ok(notFound.leadScore < 50);
    assert.equal(notFound.leadGrade, notFound.leadScore >= 30 ? 'D' : 'F');

    const serverError = await auditSite(`${mock.baseUrl}/error`, local(mock));
    assert.equal(serverError.statusCode, 500);
    assert.ok(codes(serverError.warnings).includes('http-error'));
  } finally {
    await mock.close();
  }
});

test('slow site times out quickly; unreachable host becomes an error record', async () => {
  const mock = await startMockServer();
  try {
    const started = Date.now();
    const timedOut = await auditSite(`${mock.baseUrl}/slow?ms=1500`, local(mock, { timeoutMs: 250, maxContactPages: 0 }));
    assert.ok(Date.now() - started < 1200, 'timeout should abort promptly');
    assert.equal(timedOut.auditStatus, 'error');
    assert.equal(timedOut.chargeable, false);
    assert.equal(timedOut.error.code, 'TIMEOUT');
    assert.equal(timedOut.leadScore, 0);
    assert.equal(timedOut.leadGrade, 'F');
  } finally {
    await mock.close();
  }

  // Port now closed → connection refused
  const refused = await auditSite(mock.baseUrl + '/good', local(mock, { timeoutMs: 1000, maxContactPages: 0 }));
  assert.equal(refused.auditStatus, 'error');
  assert.equal(refused.chargeable, false);
  assert.ok(['NETWORK_ERROR', 'TIMEOUT'].includes(refused.error.code), `unexpected error code ${refused.error.code}`);
});

test('SSRF guard: loopback blocked without test flag; redirects to metadata/private IPs blocked', async () => {
  const mock = await startMockServer();
  try {
    // Strict default: loopback is never contacted
    const blocked = await auditSite(`${mock.baseUrl}/good`, { timeoutMs: 2000 });
    assert.equal(blocked.auditStatus, 'error');
    assert.equal(blocked.error.code, 'SSRF_BLOCKED');
    assert.equal(blocked.chargeable, false);
    assert.equal(mock.requests.length, 0);

    // Redirect to cloud metadata / private range still blocked even in loopback test mode
    const metaRedirect = await auditSite(`${mock.baseUrl}/redirect-meta`, local(mock));
    assert.equal(metaRedirect.auditStatus, 'error');
    assert.equal(metaRedirect.error.code, 'SSRF_BLOCKED');
    assert.equal(metaRedirect.chargeable, false);
    assert.equal(metaRedirect.redirectChain.length, 1);
    assert.match(metaRedirect.error.message, /169\.254\.169\.254/);

    const privateRedirect = await auditSite(`${mock.baseUrl}/redirect-private`, local(mock));
    assert.equal(privateRedirect.error.code, 'SSRF_BLOCKED');
    assert.match(privateRedirect.error.message, /10\.0\.0\.1/);

    const invalid = await auditSite('not a url at all://', local(mock));
    assert.equal(invalid.auditStatus, 'error');
    assert.equal(invalid.chargeable, false);
  } finally {
    await mock.close();
  }
});

test('robots.txt is respected by default; disallowed URLs are skipped and never fetched', async () => {
  const mock = await startMockServer({ robotsTxt: 'User-agent: *\nDisallow: /private\nAllow: /\n' });
  try {
    const skipped = await auditSite(`${mock.baseUrl}/private/page`, local(mock));
    assert.equal(skipped.auditStatus, 'skipped');
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.skipReason, 'robots_disallowed');
    assert.equal(skipped.chargeable, false);
    assert.equal(skipped.robotsTxt.allowsHomepage, false);
    assert.match(skipped.robotsTxt.matchedRule, /Disallow: \/private/);
    assert.ok(!mock.requests.some((r) => r.pathname === '/private/page'), 'disallowed page must not be requested');

    // Same URL with respectRobotsTxt=false is fetched and audited
    const forced = await auditSite(`${mock.baseUrl}/private/page`, local(mock, { respectRobotsTxt: false }));
    assert.equal(forced.auditStatus, 'audited');
    assert.equal(forced.statusCode, 200);
    assert.equal(forced.chargeable, true);
    assert.ok(mock.requests.some((r) => r.pathname === '/private/page'));
  } finally {
    await mock.close();
  }
});

test('robots.txt: a LocalBizAuditBot group overrides *, and HTML fallbacks are treated as missing', async () => {
  const allowBot = await startMockServer({
    robotsTxt: 'User-agent: *\nDisallow: /\n\nUser-agent: LocalBizAuditBot\nAllow: /\n',
  });
  try {
    const r = await auditSite(`${allowBot.baseUrl}/good`, local(allowBot));
    assert.equal(r.auditStatus, 'audited');
    assert.equal(r.robotsTxt.exists, true);
    assert.equal(r.robotsTxt.allowsHomepage, true);
  } finally {
    await allowBot.close();
  }

  const blockBot = await startMockServer({
    robotsTxt: 'User-agent: *\nAllow: /\n\nUser-agent: LocalBizAuditBot\nDisallow: /\n',
  });
  try {
    const r = await auditSite(`${blockBot.baseUrl}/good`, local(blockBot));
    assert.equal(r.auditStatus, 'skipped');
    assert.equal(r.skipReason, 'robots_disallowed');
  } finally {
    await blockBot.close();
  }

  const htmlRobots = await startMockServer({ robotsAsHtml: true });
  try {
    const r = await auditSite(`${htmlRobots.baseUrl}/good`, local(htmlRobots));
    assert.equal(r.auditStatus, 'audited');
    assert.equal(r.robotsTxt.exists, false);
    assert.equal(r.robotsTxt.statusCode, 200);
    assert.ok(codes(r.warnings).includes('missing-robots-txt'));
  } finally {
    await htmlRobots.close();
  }
});

test('redirects are followed, recorded and applied to finalUrl', async () => {
  const mock = await startMockServer();
  try {
    const r = await auditSite(`${mock.baseUrl}/redirect`, local(mock, { maxContactPages: 0 }));
    assert.equal(r.auditStatus, 'audited');
    assert.equal(r.url, `${mock.baseUrl}/redirect`);
    assert.equal(r.finalUrl, `${mock.baseUrl}/good`);
    assert.deepEqual(r.redirectChain, [{ from: `${mock.baseUrl}/redirect`, to: `${mock.baseUrl}/good`, statusCode: 302 }]);
    assert.equal(r.statusCode, 200);

    const loop = await auditSite(`${mock.baseUrl}/redirect-loop`, local(mock, { maxContactPages: 0 }));
    assert.equal(loop.auditStatus, 'error');
    assert.equal(loop.error.code, 'TOO_MANY_REDIRECTS');
    assert.equal(loop.chargeable, false);
  } finally {
    await mock.close();
  }
});

test('oversized responses are truncated at the size cap and still audited', async () => {
  const mock = await startMockServer();
  try {
    const r = await auditSite(`${mock.baseUrl}/huge`, local(mock, { maxResponseBytes: 64 * 1024, maxContactPages: 0 }));
    assert.equal(r.auditStatus, 'audited');
    assert.equal(r.pageSizeBytes, 64 * 1024);
    assert.ok(codes(r.warnings).includes('response-truncated'));
    assert.match(r.title, /Huge page/);
  } finally {
    await mock.close();
  }
});

test('gzip bodies are decompressed and EUC-KR pages are decoded correctly', async () => {
  const mock = await startMockServer();
  try {
    const gz = await auditSite(`${mock.baseUrl}/gzip`, local(mock, { maxContactPages: 0 }));
    assert.equal(gz.auditStatus, 'audited');
    assert.equal(gz.title, 'Gzipped Bakery in Uiwang — Fresh Bread Daily');
    assert.equal(gz.pageSizeBytes, Buffer.byteLength(GZIP_HTML));
    assert.deepEqual(gz.contacts.emails, ['orders@gzipbakery.net']);
    assert.ok(gz.contacts.phones.includes('0315550123'));

    const euckr = await auditSite(`${mock.baseUrl}/euckr`, local(mock, { maxContactPages: 0, respectRobotsTxt: false }));
    assert.equal(euckr.auditStatus, 'audited');
    assert.equal(euckr.title, '한글 식당');
    assert.deepEqual(euckr.seo.h1, ['한글 식당']);
    assert.equal(euckr.seo.lang, 'ko');
  } finally {
    await mock.close();
  }
});

test('noindex, non-HTML responses and long meta tags are detected', async () => {
  const mock = await startMockServer();
  try {
    const noindex = await auditSite(`${mock.baseUrl}/noindex`, local(mock, { maxContactPages: 0 }));
    assert.equal(noindex.seo.noindex, true);
    assert.ok(codes(noindex.warnings).includes('noindex'));
    assert.ok(codes(noindex.opportunities).includes('noindex'));

    const json = await auditSite(`${mock.baseUrl}/no-html`, local(mock, { maxContactPages: 0 }));
    assert.equal(json.auditStatus, 'audited');
    assert.equal(json.contentType, 'application/json');
    assert.ok(codes(json.warnings).includes('non-html-response'));
    assert.ok(codes(json.warnings).includes('missing-title'));
  } finally {
    await mock.close();
  }
});

test('auditSites respects maxConcurrency, keeps input order and reports every result', async () => {
  const mock = await startMockServer();
  try {
    const urls = Array.from({ length: 9 }, (_, i) => `${mock.baseUrl}/slow?ms=70&i=${i}`);
    const started = Date.now();
    const results = await auditSites(urls, {
      allowLoopback: true,
      maxConcurrency: 3,
      maxContactPages: 0,
      respectRobotsTxt: false,
      timeoutMs: 5000,
    });
    const elapsed = Date.now() - started;

    assert.equal(results.length, 9);
    assert.deepEqual(results.map((r) => r.url), urls);
    assert.ok(results.every((r) => r.auditStatus === 'audited' && r.statusCode === 200));
    assert.ok(mock.slowPeakInFlight <= 3, `peak concurrency ${mock.slowPeakInFlight} exceeded limit 3`);
    assert.ok(mock.slowPeakInFlight >= 2, `expected parallel workers, peak was ${mock.slowPeakInFlight}`);
    assert.ok(elapsed < 9 * 70, `expected concurrency to finish faster than sequential (${elapsed} ms)`);
  } finally {
    await mock.close();
  }
});

test('auditSites stops scheduling when onResult asks to stop (charge limit reached)', async () => {
  const mock = await startMockServer();
  try {
    const urls = Array.from({ length: 6 }, () => `${mock.baseUrl}/good`);
    // dedupe is in input normalization, not auditSites — make URLs distinct with query strings
    const distinct = urls.map((u, i) => `${u}?n=${i}`);
    const seen = [];
    const results = await auditSites(
      distinct,
      { allowLoopback: true, maxConcurrency: 1, maxContactPages: 0, respectRobotsTxt: false },
      (result) => {
        seen.push(result.url);
        return seen.length >= 2;
      },
    );
    assert.equal(seen.length, 2);
    assert.equal(results.length, 2);
  } finally {
    await mock.close();
  }
});
