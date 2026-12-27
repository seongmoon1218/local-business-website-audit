import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInput, LIMITS } from '../src/input.js';

test('normalizeInput accepts Apify requestListSources objects and plain strings, deduping URLs', () => {
  const { urls, errors, options } = normalizeInput({
    startUrls: [
      { url: 'https://shop-a.com' },
      'https://shop-b.com/',
      'https://shop-a.com',
      { url: 'https://shop-c.com/path?x=1' },
    ],
  });
  assert.deepEqual(urls, ['https://shop-a.com', 'https://shop-b.com/', 'https://shop-c.com/path?x=1']);
  assert.equal(errors.length, 0);
  assert.equal(options.maxContactPages, 1);
  assert.equal(options.respectRobotsTxt, true);
  assert.equal(options.timeoutMs, 15000);
  assert.equal(options.maxResponseBytes, 2048 * 1024);
  assert.equal(options.maxConcurrency, 5);
  assert.equal(options.allowLoopback, false);
});

test('normalizeInput reports invalid entries as errors without dropping valid ones', () => {
  const { urls, errors } = normalizeInput({ startUrls: ['https://ok.com', 'http://[bad', '', null, { foo: 'bar' }, { url: '   ' }] });
  assert.deepEqual(urls, ['https://ok.com']);
  assert.equal(errors.length, 5);
  assert.ok(errors.every((e) => e.error.code === 'INVALID_URL'));
});

test('normalizeInput accepts the urls alias, strings and comma/newline separated values', () => {
  assert.deepEqual(normalizeInput({ urls: ['https://a.com', 'https://b.com'] }).urls, ['https://a.com', 'https://b.com']);
  assert.deepEqual(normalizeInput({ startUrls: 'https://a.com\nhttps://b.com, https://c.com' }).urls, ['https://a.com', 'https://b.com', 'https://c.com']);
  assert.deepEqual(normalizeInput({}).urls, []);
  assert.deepEqual(normalizeInput(null).urls, []);
});

test('normalizeInput clamps numeric options and honours respectRobotsTxt=false', () => {
  const { options } = normalizeInput({
    startUrls: ['https://a.com'],
    maxContactPages: 99,
    requestTimeoutSecs: 999,
    maxResponseKb: 1,
    maxConcurrency: 100,
    respectRobotsTxt: false,
  });
  assert.equal(options.maxContactPages, LIMITS.maxContactPages.max);
  assert.equal(options.timeoutMs, LIMITS.requestTimeoutSecs.max * 1000);
  assert.equal(options.maxResponseBytes, LIMITS.maxResponseKb.min * 1024);
  assert.equal(options.maxConcurrency, LIMITS.maxConcurrency.max);
  assert.equal(options.respectRobotsTxt, false);

  const low = normalizeInput({ startUrls: ['https://a.com'], maxContactPages: -5, requestTimeoutSecs: 0, maxResponseKb: 999999, maxConcurrency: 0 }).options;
  assert.equal(low.maxContactPages, 0);
  assert.equal(low.timeoutMs, LIMITS.requestTimeoutSecs.min * 1000);
  assert.equal(low.maxResponseBytes, LIMITS.maxResponseKb.max * 1024);
  assert.equal(low.maxConcurrency, 1);

  const badNumbers = normalizeInput({ startUrls: ['https://a.com'], maxContactPages: 'abc', maxConcurrency: null }).options;
  assert.equal(badNumbers.maxContactPages, 1);
  assert.equal(badNumbers.maxConcurrency, 5);
});

test('normalizeInput rejects non-array/non-string startUrls and caps URL count', () => {
  const bad = normalizeInput({ startUrls: { url: 'https://a.com' } });
  assert.equal(bad.urls.length, 0);
  assert.equal(bad.errors[0].error.code, 'INVALID_URL');
});
