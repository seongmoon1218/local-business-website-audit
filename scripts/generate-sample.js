/**
 * Generates examples/sample-output.json and examples/sample-output.csv by running
 * the real audit engine against local mock websites (no public internet needed).
 *
 * Run: npm run sample
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditSites, auditSite } from '../src/auditor.js';
import { startMockServer } from '../test/helpers/mock-server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const examplesDir = path.resolve(__dirname, '../examples');

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const s = Array.isArray(value) ? value.join(' | ') : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(records) {
  const columns = [
    ['url', (r) => r.url],
    ['finalUrl', (r) => r.finalUrl],
    ['domain', (r) => r.domain],
    ['auditStatus', (r) => r.auditStatus],
    ['ok', (r) => r.ok],
    ['statusCode', (r) => r.statusCode],
    ['isHttps', (r) => r.isHttps],
    ['responseTimeMs', (r) => r.responseTimeMs],
    ['pageSizeBytes', (r) => r.pageSizeBytes],
    ['title', (r) => r.title],
    ['leadScore', (r) => r.leadScore],
    ['leadGrade', (r) => r.leadGrade],
    ['websiteHealthScore', (r) => r.websiteHealthScore],
    ['primaryEmail', (r) => r.primaryEmail],
    ['primaryPhone', (r) => r.primaryPhone],
    ['emails', (r) => r.contacts?.emails ?? []],
    ['phones', (r) => r.contacts?.phones ?? []],
    ['socialProfiles', (r) => r.socialProfiles ?? []],
    ['socialCount', (r) => r.socialCount],
    ['opportunityCount', (r) => r.opportunityCount],
    ['topOpportunity', (r) => r.topOpportunity],
    ['chargeable', (r) => r.chargeable],
    ['skipReason', (r) => r.skipReason],
    ['errorCode', (r) => r.error?.code ?? ''],
    ['leadSummary', (r) => r.leadSummary],
  ];
  const lines = [columns.map(([name]) => name).join(',')];
  for (const record of records) {
    lines.push(columns.map(([, get]) => csvEscape(get(record))).join(','));
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const mock = await startMockServer();
  const poorMock = await startMockServer({ robotsTxt: null, sitemapXml: null });
  const disallowMock = await startMockServer({ robotsTxt: 'User-agent: *\nDisallow: /\n' });

  try {
    const urls = [
      `${mock.baseUrl}/good`,
      `${mock.baseUrl}/rich`,
      `${poorMock.baseUrl}/poor`,
      `${mock.baseUrl}/broken`,
      `${mock.baseUrl}/redirect`,
      `${disallowMock.baseUrl}/good`,
    ];
    const audited = await auditSites(urls, { allowLoopback: true, maxContactPages: 1, timeoutMs: 3000, maxConcurrency: 2 });

    // Two representative error records (never charged)
    const timedOut = await auditSite(`${mock.baseUrl}/slow?ms=3000`, { allowLoopback: true, timeoutMs: 300, maxContactPages: 0 });
    const ssrfBlocked = await auditSite('http://169.254.169.254/latest/meta-data/', { timeoutMs: 1000, maxContactPages: 0 });

    const records = [...audited, timedOut, ssrfBlocked];

    await fs.mkdir(examplesDir, { recursive: true });
    await fs.writeFile(path.join(examplesDir, 'sample-output.json'), `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(examplesDir, 'sample-output.csv'), toCsv(records), 'utf8');

    console.log(`Wrote ${records.length} sample records to examples/sample-output.json and examples/sample-output.csv`);
    for (const r of records) {
      console.log(
        `- ${r.url} -> status=${r.auditStatus} score=${r.leadScore} grade=${r.leadGrade} health=${r.websiteHealthScore} opps=${r.opportunityCount} email=${r.primaryEmail}`,
      );
    }
  } finally {
    await mock.close();
    await poorMock.close();
    await disallowMock.close();
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  await main();
}
