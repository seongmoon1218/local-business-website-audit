import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWarnings,
  buildOpportunities,
  computeWebsiteHealth,
  computeLeadScore,
  leadGradeForScore,
  buildLeadSummary,
} from '../src/scoring.js';

test('buildOpportunities sorts by impact, interpolates values and dedupes codes', () => {
  const opps = buildOpportunities([
    { code: 'missing-viewport' },
    { code: 'missing-viewport' },
    { code: 'http-error', meta: { statusCode: 503 } },
    { code: 'slow-response', meta: { responseTimeMs: 4200 } },
    { code: 'response-truncated', meta: { maxResponseBytes: 1024 } }, // warning-only, no opportunity
  ]);
  assert.deepEqual(opps.map((o) => o.code), ['http-error', 'missing-viewport', 'slow-response']);
  assert.equal(opps[0].title, 'Fix the broken homepage (HTTP 503)');
  assert.equal(opps[1].category, 'mobile');
  assert.equal(opps[1].priority, 'high');
  assert.equal(opps[2].title, 'Improve page speed (4200 ms)');
  for (const o of opps) {
    assert.ok(o.salesAngle.length > 10);
    assert.ok(o.detail.length > 10);
    assert.equal(typeof o.impact, 'number');
  }
});

test('buildWarnings produces severity + interpolated message', () => {
  const warnings = buildWarnings([{ code: 'http-error', meta: { statusCode: 404 } }, { code: 'no-https' }]);
  assert.deepEqual(warnings[0], { code: 'http-error', severity: 'high', message: 'Homepage returned HTTP 404.' });
  assert.equal(warnings[1].severity, 'high');
});

test('lead score = contactability (max 50) + opportunity (max 40) + baseline (max 10)', () => {
  const rich = computeLeadScore({
    contacts: {
      emails: ['a@shop.com', 'b@shop.com'],
      phones: ['0315550100', '0315550199'],
      socialProfiles: ['https://instagram.com/x', 'https://facebook.com/x', 'https://x.com/x', 'https://youtube.com/@x'],
      hasContactForm: true,
      contactPagesAudited: 1,
    },
    opportunityRaw: 100,
    page: { ok: true, isHttps: true, hasTitle: true, hasH1: true, responseTimeMs: 300 },
  });
  assert.deepEqual(rich, { contactabilityScore: 50, opportunityScore: 40, baselineScore: 10, total: 100 });

  const empty = computeLeadScore({
    contacts: { emails: [], phones: [], socialProfiles: [], hasContactForm: false, contactPagesAudited: 0 },
    opportunityRaw: 0,
    page: { ok: false, isHttps: false, hasTitle: false, hasH1: false, responseTimeMs: 9000 },
  });
  assert.deepEqual(empty, { contactabilityScore: 0, opportunityScore: 0, baselineScore: 0, total: 0 });

  const mid = computeLeadScore({
    contacts: { emails: ['a@shop.com'], phones: [], socialProfiles: ['https://instagram.com/x'], hasContactForm: false, contactPagesAudited: 0 },
    opportunityRaw: 20,
    page: { ok: true, isHttps: false, hasTitle: true, hasH1: false, responseTimeMs: 3000 },
  });
  assert.equal(mid.contactabilityScore, 21); // email 18 + 1 social 3
  assert.equal(mid.opportunityScore, 20);
  assert.equal(mid.baselineScore, 5); // ok 4 + title 1
  assert.equal(mid.total, 46);
});

test('lead grade thresholds', () => {
  assert.equal(leadGradeForScore(100), 'A');
  assert.equal(leadGradeForScore(80), 'A');
  assert.equal(leadGradeForScore(79), 'B');
  assert.equal(leadGradeForScore(65), 'B');
  assert.equal(leadGradeForScore(64), 'C');
  assert.equal(leadGradeForScore(50), 'C');
  assert.equal(leadGradeForScore(49), 'D');
  assert.equal(leadGradeForScore(30), 'D');
  assert.equal(leadGradeForScore(29), 'F');
});

test('website health subtracts penalties and clamps to 0-100', () => {
  assert.equal(computeWebsiteHealth([]), 100);
  assert.equal(computeWebsiteHealth([{ code: 'missing-viewport' }, { code: 'missing-viewport' }]), 88);
  assert.equal(computeWebsiteHealth([{ code: 'http-error' }, { code: 'no-https' }, { code: 'missing-title' }]), 31);
  const many = ['http-error', 'no-https', 'missing-title', 'noindex', 'missing-viewport', 'missing-meta-description', 'missing-h1', 'missing-json-ld', 'missing-canonical'];
  assert.equal(computeWebsiteHealth(many.map((code) => ({ code }))), 0);
});

test('buildLeadSummary mentions reachable channels and top fixes', () => {
  const summary = buildLeadSummary({
    contacts: { emails: ['info@shop.com'], phones: [], socialProfiles: [], hasContactForm: false },
    opportunities: [{ title: 'Add a responsive viewport meta tag.' }, { title: 'Add LocalBusiness JSON-LD structured data' }],
    page: { ok: true, statusCode: 200 },
  });
  assert.match(summary, /Reachable via email \(info@shop\.com\)/);
  assert.match(summary, /Top fixes: Add a responsive viewport meta tag; Add LocalBusiness JSON-LD structured data\./);

  const failed = buildLeadSummary({
    contacts: { emails: [], phones: [], socialProfiles: [], hasContactForm: false },
    opportunities: [],
    page: { ok: false, statusCode: 404 },
  });
  assert.match(failed, /No public contact channel found/);
  assert.match(failed, /HTTP 404/);
});
