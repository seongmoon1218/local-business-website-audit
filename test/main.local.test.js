import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockServer } from './helpers/mock-server.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Run src/main.js as a real child process with a temporary local Apify storage. */
async function runActor({ input, env = {} }) {
  const storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lba-actor-'));
  const kvDir = path.join(storageDir, 'key_value_stores', 'default');
  await fs.mkdir(kvDir, { recursive: true });
  await fs.writeFile(path.join(kvDir, 'INPUT.json'), JSON.stringify(input ?? {}), 'utf8');

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['src/main.js'], {
      cwd: projectRoot,
      env: {
        ...process.env,
        CRAWLEE_STORAGE_DIR: storageDir,
        AUDIT_ALLOW_LOOPBACK: '1',
        APIFY_IS_AT_HOME: '',
        APIFY_TOKEN: '',
        APIFY_USER_IS_PAYING: '1',
        ACTOR_TEST_PAY_PER_EVENT: '1',
        ACTOR_USE_CHARGING_LOG_DATASET: '1',
        ACTOR_MAX_TOTAL_CHARGE_USD: '100',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    child.on('error', reject);
    child.on('exit', async (code) => {
      const readJsonDir = async (dir) => {
        try {
          const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json')).sort();
          const out = [];
          for (const f of files) out.push(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')));
          return out;
        } catch {
          return [];
        }
      };
      try {
        const items = await readJsonDir(path.join(storageDir, 'datasets', 'default'));
        const chargingLog = await readJsonDir(path.join(storageDir, 'datasets', 'charging_log'));
        let summary = null;
        try {
          summary = JSON.parse(await fs.readFile(path.join(kvDir, 'SUMMARY.json'), 'utf8'));
        } catch {
          summary = null;
        }
        resolve({ code, stdout, stderr, items, chargingLog, summary, storageDir });
      } catch (err) {
        reject(err);
      }
    });
  });
}

test('main.js end-to-end: audits sites, writes dataset + SUMMARY, charges one event per audited site', async () => {
  const mock = await startMockServer();
  try {
    const input = {
      startUrls: [
        { url: `${mock.baseUrl}/good` },
        { url: `${mock.baseUrl}/good` }, // duplicate → skipped by input normalization
        { url: `${mock.baseUrl}/rich` },
        { url: `${mock.baseUrl}/broken` },
        'http://[bad-url',
      ],
      maxConcurrency: 2,
      maxContactPages: 1,
    };
    const run = await runActor({ input });

    assert.equal(run.code, 0, `actor exited with ${run.code}\n${run.stderr}`);
    assert.equal(run.items.length, 4, '3 valid URLs + 1 invalid URL error record');

    const byUrl = Object.fromEntries(run.items.map((i) => [i.url, i]));
    assert.equal(byUrl[`${mock.baseUrl}/good`].auditStatus, 'audited');
    assert.equal(byUrl[`${mock.baseUrl}/good`].leadScore, 71);
    assert.equal(byUrl[`${mock.baseUrl}/rich`].auditStatus, 'audited');
    assert.equal(byUrl[`${mock.baseUrl}/rich`].chargeable, true);
    assert.equal(byUrl[`${mock.baseUrl}/broken`].statusCode, 404);
    assert.equal(byUrl['http://[bad-url'].auditStatus, 'error');
    assert.equal(byUrl['http://[bad-url'].chargeable, false);

    // Paying user: exactly one site-audited charge per audited site
    assert.equal(run.chargingLog.length, 3);
    assert.ok(run.chargingLog.every((c) => c.eventName === 'site-audited' && c.chargedCount === 1));

    assert.equal(run.summary.audited, 3);
    assert.equal(run.summary.failed, 1);
    assert.equal(run.summary.skipped, 0);
    assert.equal(run.summary.chargedEvents, 3);
    assert.equal(run.summary.freeEventsUsed, 0);
    assert.equal(run.summary.totalUrls, 3);
    assert.equal(run.summary.pricing.event, 'site-audited');
    assert.equal(run.summary.pricing.priceUsd, 0.004);
    assert.equal(run.summary.pricing.freeTierEventsPerRun, 25);
    assert.ok(run.summary.averageLeadScore > 0);
  } finally {
    await mock.close();
  }
});

test('main.js free tier: non-paying users get the first 25 audited sites free, then events are charged', async () => {
  const mock = await startMockServer();
  try {
    const startUrls = Array.from({ length: 27 }, (_, i) => ({ url: `${mock.baseUrl}/good?n=${i}` }));
    const run = await runActor({
      input: { startUrls, maxContactPages: 0, respectRobotsTxt: false, maxConcurrency: 5 },
      env: { APIFY_USER_IS_PAYING: '0' },
    });
    assert.equal(run.code, 0, run.stderr);
    assert.equal(run.items.length, 27);
    assert.equal(run.summary.audited, 27);
    assert.equal(run.summary.freeEventsUsed, 25);
    assert.equal(run.summary.chargedEvents, 2);
    assert.equal(run.chargingLog.length, 2);
  } finally {
    await mock.close();
  }
});

test('main.js: robots-skipped and unreachable URLs are recorded but never charged', async () => {
  const disallowMock = await startMockServer({ robotsTxt: 'User-agent: *\nDisallow: /\n' });
  const mock = await startMockServer();
  try {
    const run = await runActor({
      input: {
        startUrls: [
          { url: `${disallowMock.baseUrl}/good` },
          { url: 'http://169.254.169.254/latest/meta-data/' },
          { url: `${mock.baseUrl}/good` },
        ],
        maxContactPages: 0,
        timeoutMs: 5000,
      },
    });
    assert.equal(run.code, 0, run.stderr);
    assert.equal(run.items.length, 3);
    const byStatus = run.items.reduce((acc, item) => {
      acc[item.auditStatus] = (acc[item.auditStatus] || 0) + 1;
      return acc;
    }, {});
    assert.deepEqual(byStatus, { skipped: 1, error: 1, audited: 1 });

    const skipped = run.items.find((i) => i.auditStatus === 'skipped');
    assert.equal(skipped.skipReason, 'robots_disallowed');
    assert.equal(skipped.chargeable, false);
    const blocked = run.items.find((i) => i.auditStatus === 'error');
    assert.equal(blocked.error.code, 'SSRF_BLOCKED');
    assert.equal(blocked.chargeable, false);

    assert.equal(run.chargingLog.length, 1);
    assert.equal(run.summary.audited, 1);
    assert.equal(run.summary.skipped, 1);
    assert.equal(run.summary.failed, 1);
    assert.equal(run.summary.chargedEvents, 1);
  } finally {
    await disallowMock.close();
    await mock.close();
  }
});

test('main.js: empty / invalid input exits cleanly with a helpful message and no charges', async () => {
  const run = await runActor({ input: { startUrls: ['not a valid url'] } });
  assert.equal(run.code, 0, run.stderr);
  assert.equal(run.items.length, 1);
  assert.equal(run.items[0].auditStatus, 'error');
  assert.equal(run.summary.audited, 0);
  assert.equal(run.summary.chargedEvents, 0);
  assert.equal(run.chargingLog.length, 0);
});
