/**
 * Apify Actor entry point: Local Business Website Audit + Contact/Social Lead Qualifier.
 *
 * Flow
 *   1. Read & normalize input (startUrls + safety options).
 *   2. Audit each URL with bounded concurrency (SSRF guard, timeouts, size cap,
 *      robots.txt respected by default).
 *   3. Push one dataset item per URL.
 *   4. Charge `site-audited` ($0.004) per audited site (skipped/unreachable are free;
 *      non-paying users get the first 25 events of a run free).
 *   5. Save a run SUMMARY to the default key-value store.
 */

import { Actor, log } from 'apify';
import { auditSites, buildErrorRecord } from './auditor.js';
import { normalizeInput } from './input.js';
import {
  ACTOR_VERSION,
  SITE_AUDITED_EVENT,
  SITE_AUDITED_PRICE_USD,
  FREE_TIER_EVENTS_PER_RUN,
} from './pricing.js';

const isPayingUser = () => process.env.APIFY_USER_IS_PAYING === '1';
// Test-only: lets local mock-server tests hit 127.0.0.1. Never enabled on the platform.
const loopbackAllowedForTests = () => process.env.AUDIT_ALLOW_LOOPBACK === '1' && process.env.APIFY_IS_AT_HOME !== '1';

await Actor.init();

let exitCode = 0;
let exitMessage = 'OK';

try {
  const rawInput = (await Actor.getInput()) ?? {};
  const { urls, options, errors } = normalizeInput(rawInput);
  const startedAt = new Date().toISOString();

  const stats = {
    totalUrls: urls.length,
    inputErrors: errors.length,
    audited: 0,
    skipped: 0,
    failed: 0,
    chargedEvents: 0,
    freeEventsUsed: 0,
    totalLeadScore: 0,
    hotLeads: 0,
  };
  let chargeLimitReached = false;

  // Invalid URL entries become error records (never charged).
  for (const bad of errors) {
    await Actor.pushData(
      buildErrorRecord({
        rawUrl: bad.url,
        error: { code: bad.error.code, message: bad.error.message },
        auditedAt: startedAt,
      }),
    );
    stats.failed += 1;
  }

  if (urls.length === 0) {
    exitMessage = 'No valid URLs provided. Add at least one website URL to "startUrls".';
  } else {
    await auditSites(urls, { ...options, allowLoopback: loopbackAllowedForTests() }, async (result) => {
      await Actor.pushData(result);

      if (result.auditStatus === 'audited') {
        stats.audited += 1;
        stats.totalLeadScore += result.leadScore ?? 0;
        if ((result.leadScore ?? 0) >= 65) stats.hotLeads += 1;
      } else if (result.auditStatus === 'skipped') {
        stats.skipped += 1;
      } else {
        stats.failed += 1;
      }

      if (!result.chargeable) return false;

      // Free tier: non-paying users get the first 25 audited sites of each run free.
      if (!isPayingUser() && stats.freeEventsUsed < FREE_TIER_EVENTS_PER_RUN) {
        stats.freeEventsUsed += 1;
        return false;
      }

      try {
        const charge = await Actor.charge({ eventName: SITE_AUDITED_EVENT, count: 1 });
        if (charge?.chargedCount > 0) stats.chargedEvents += charge.chargedCount;
        if (charge?.eventChargeLimitReached) {
          chargeLimitReached = true;
          return true; // stop scheduling further URLs
        }
      } catch (err) {
        // Billing errors must not fail an otherwise successful audit run.
        log.warning(`Could not charge "${SITE_AUDITED_EVENT}": ${err.message}`);
      }
      return false;
    });
  }

  const summary = {
    actorVersion: ACTOR_VERSION,
    startedAt,
    finishedAt: new Date().toISOString(),
    totalUrls: urls.length,
    inputErrors: errors.length,
    audited: stats.audited,
    skipped: stats.skipped,
    failed: stats.failed,
    averageLeadScore: stats.audited > 0 ? Math.round((stats.totalLeadScore / stats.audited) * 10) / 10 : null,
    hotLeads: stats.hotLeads,
    chargedEvents: stats.chargedEvents,
    freeEventsUsed: stats.freeEventsUsed,
    chargeLimitReached,
    pricing: {
      model: 'PAY_PER_EVENT',
      event: SITE_AUDITED_EVENT,
      priceUsd: SITE_AUDITED_PRICE_USD,
      freeTierEventsPerRun: FREE_TIER_EVENTS_PER_RUN,
    },
    exitMessage,
  };

  await Actor.setValue('SUMMARY', summary);

  log.info(
    `Done: ${stats.audited} audited, ${stats.skipped} skipped (robots.txt), ${stats.failed} failed. Charged events: ${stats.chargedEvents}, free tier used: ${stats.freeEventsUsed}.`,
  );
} catch (err) {
  exitCode = 1;
  exitMessage = `Actor failed: ${err?.message || err}`;
  log.exception(err, 'Actor run failed');
} finally {
  await Actor.exit({ exitCode, statusMessage: exitMessage });
}
