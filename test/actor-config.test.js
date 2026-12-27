import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACTOR_NAME,
  ACTOR_VERSION,
  SITE_AUDITED_EVENT,
  SITE_AUDITED_PRICE_USD,
  FREE_TIER_EVENTS_PER_RUN,
  PRICING_PLAN,
} from '../src/pricing.js';
import { DEFAULT_AUDIT_OPTIONS } from '../src/auditor.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));
const exists = (p) => fs.existsSync(path.join(root, p));

test('required Apify Store project files exist', () => {
  for (const file of [
    'Dockerfile',
    '.actor/actor.json',
    '.actor/input_schema.json',
    '.actor/dataset_schema.json',
    'README.md',
    'package.json',
    'src/main.js',
    'src/auditor.js',
    'src/safe-http.js',
    'src/robots.js',
    'src/extractors.js',
    'src/scoring.js',
    'src/input.js',
    'src/pricing.js',
    'examples/sample-output.json',
    'examples/sample-output.csv',
    'docs/DEPLOYMENT.md',
    'docs/MONETIZATION.md',
  ]) {
    assert.ok(exists(file), `${file} is missing`);
  }
  assert.match(read('Dockerfile'), /FROM apify\/actor-node:22/);
  assert.match(read('Dockerfile'), /npm install --omit=dev/);
  assert.match(read('Dockerfile'), /CMD \["npm", "start", "--silent"\]/);
});

test('actor.json is a valid Apify Actor definition wired to input/dataset schemas', () => {
  const actor = readJson('.actor/actor.json');
  assert.equal(actor.actorSpecification, 1);
  assert.equal(actor.name, ACTOR_NAME);
  assert.match(actor.version, /^\d+\.\d+$/);
  assert.ok(actor.title.includes('Local Business Website Audit'));
  assert.equal(actor.input, './input_schema.json');
  assert.equal(actor.storages.dataset, './dataset_schema.json');
  assert.equal(actor.dockerfile, '../Dockerfile');
  assert.equal(actor.readme, '../README.md');
  assert.ok(actor.minMemoryMbytes >= 128 && actor.maxMemoryMbytes <= 4096);
  assert.equal(actor.usesStandbyMode, false);
});

test('input schema prefill is a real working URL (never helloWorld) and defaults match the code', () => {
  const schema = readJson('.actor/input_schema.json');
  assert.equal(schema.schemaVersion, 1);
  assert.equal(schema.type, 'object');
  assert.ok(schema.required.includes('startUrls'));

  const startUrls = schema.properties.startUrls;
  assert.equal(startUrls.type, 'array');
  assert.equal(startUrls.editor, 'requestListSources');
  assert.ok(Array.isArray(startUrls.prefill) && startUrls.prefill.length >= 1);
  const prefillUrl = new URL(startUrls.prefill[0].url);
  assert.equal(prefillUrl.protocol, 'https:');
  assert.ok(prefillUrl.hostname.includes('.'), 'prefill should be a real domain');
  assert.ok(!/helloWorld|example\.invalid|localhost|127\.0\.0\.1/i.test(JSON.stringify(startUrls.prefill)));

  // No leftover template `helloWorld` anywhere in Actor files or samples
  for (const file of ['.actor/actor.json', '.actor/input_schema.json', '.actor/dataset_schema.json', 'examples/sample-output.json']) {
    assert.ok(!/helloWorld/.test(read(file)), `${file} must not contain helloWorld`);
  }

  const p = schema.properties;
  assert.equal(p.maxContactPages.default, DEFAULT_AUDIT_OPTIONS.maxContactPages);
  assert.equal(p.maxContactPages.minimum, 0);
  assert.equal(p.maxContactPages.maximum, 3);
  assert.equal(p.respectRobotsTxt.default, true);
  assert.equal(p.requestTimeoutSecs.default * 1000, DEFAULT_AUDIT_OPTIONS.timeoutMs);
  assert.equal(p.maxResponseKb.default * 1024, DEFAULT_AUDIT_OPTIONS.maxResponseBytes);
  assert.equal(p.maxConcurrency.default, DEFAULT_AUDIT_OPTIONS.maxConcurrency);
});

test('dataset schema covers every top-level field of the sample records and defines views', () => {
  const schema = readJson('.actor/dataset_schema.json');
  assert.equal(schema.actorSpecification, 1);
  assert.equal(schema.fields.type, 'object');
  const props = new Set(Object.keys(schema.fields.properties));

  for (const required of ['url', 'finalUrl', 'auditStatus', 'statusCode', 'isHttps', 'responseTimeMs', 'pageSizeBytes', 'leadScore', 'leadGrade', 'scoreBreakdown', 'opportunities', 'warnings', 'seo', 'security', 'contacts', 'robotsTxt', 'sitemap', 'primaryEmail', 'primaryPhone', 'socialProfiles', 'chargeable', 'auditedAt']) {
    assert.ok(props.has(required), `dataset schema missing ${required}`);
  }
  for (const view of ['leads', 'contacts', 'issues']) {
    assert.ok(schema.views[view], `missing view ${view}`);
    assert.ok(Array.isArray(schema.views[view].transformation.fields));
    for (const field of schema.views[view].transformation.fields) {
      if (field !== '*') assert.ok(props.has(field), `view ${view} references unknown field ${field}`);
    }
  }

  const records = readJson('examples/sample-output.json');
  assert.ok(Array.isArray(records) && records.length >= 8);
  for (const record of records) {
    for (const key of Object.keys(record)) {
      assert.ok(props.has(key), `sample record key ${key} is not in the dataset schema`);
    }
    assert.equal(record.actorVersion, ACTOR_VERSION);
    assert.ok(!Number.isNaN(Date.parse(record.auditedAt)));
  }
});

test('sample output demonstrates every audit status, scoring and opportunities', () => {
  const records = readJson('examples/sample-output.json');
  const statuses = new Set(records.map((r) => r.auditStatus));
  assert.deepEqual([...statuses].sort(), ['audited', 'error', 'skipped']);

  const audited = records.filter((r) => r.auditStatus === 'audited');
  assert.ok(audited.length >= 5);
  assert.ok(audited.every((r) => Number.isInteger(r.leadScore) && r.leadScore >= 0 && r.leadScore <= 100));
  assert.ok(audited.every((r) => ['A', 'B', 'C', 'D', 'F'].includes(r.leadGrade)));
  assert.ok(audited.every((r) => r.chargeable === true));

  const good = records.find((r) => r.url.endsWith('/good') && r.auditStatus === 'audited');
  assert.equal(good.leadScore, 71);
  assert.equal(good.primaryEmail, 'hello@kimdental.co.kr');
  assert.equal(good.contacts.emails.length, 2);
  assert.equal(good.contacts.socials.instagram[0], 'https://instagram.com/kimdental_clinic');
  assert.equal(good.seo.jsonLd.hasLocalBusinessSchema, true);
  assert.ok(good.opportunities.every((o) => o.code && o.title && o.detail && o.salesAngle && o.impact > 0));

  const poor = records.find((r) => r.url.endsWith('/poor'));
  assert.ok(poor.opportunityCount >= 18);
  assert.ok(poor.warnings.some((w) => w.code === 'missing-viewport'));
  assert.ok(poor.websiteHealthScore < 40);

  const skipped = records.find((r) => r.auditStatus === 'skipped');
  assert.equal(skipped.skipReason, 'robots_disallowed');
  assert.equal(skipped.chargeable, false);

  const errors = records.filter((r) => r.auditStatus === 'error');
  assert.deepEqual(errors.map((e) => e.error.code).sort(), ['SSRF_BLOCKED', 'TIMEOUT']);
  assert.ok(errors.every((e) => e.chargeable === false && e.leadScore === 0));

  // CSV mirrors the JSON records
  const csv = read('examples/sample-output.csv').trim().split('\n');
  assert.equal(csv.length, records.length + 1);
  assert.ok(csv[0].startsWith('url,finalUrl,domain,auditStatus'));
  for (const column of ['leadScore', 'leadGrade', 'primaryEmail', 'primaryPhone', 'socialProfiles', 'topOpportunity', 'errorCode']) {
    assert.ok(csv[0].split(',').includes(column), `CSV missing column ${column}`);
  }
});

test('pricing constants and main.js implement the documented pay-per-event design', () => {
  assert.equal(SITE_AUDITED_EVENT, 'site-audited');
  assert.equal(SITE_AUDITED_PRICE_USD, 0.004);
  assert.equal(FREE_TIER_EVENTS_PER_RUN, 25);
  assert.equal(PRICING_PLAN.pricingModel, 'PAY_PER_EVENT');
  assert.equal(PRICING_PLAN.primaryEvent, 'site-audited');
  assert.equal(PRICING_PLAN.events[0].priceUsd, 0.004);
  assert.equal(PRICING_PLAN.freeTierEventsPerRun, 25);

  const main = read('src/main.js');
  assert.match(main, /Actor\.charge\(\s*\{\s*eventName:\s*SITE_AUDITED_EVENT/);
  assert.match(main, /FREE_TIER_EVENTS_PER_RUN/);
  assert.match(main, /APIFY_USER_IS_PAYING/);
  assert.match(main, /APIFY_IS_AT_HOME/); // loopback test env cannot enable itself on the platform

  const readme = read('README.md');
  for (const keyword of ['Local Business', 'Website Audit', 'Lead Quality Score', 'JSON-LD', 'site-audited', '$0.004', '1,000 websites = $4.00', 'robots.txt', 'SSRF', 'Legal', '25 `site-audited`']) {
    assert.ok(readme.includes(keyword), `README should mention "${keyword}"`);
  }
});
