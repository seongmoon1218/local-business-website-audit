/**
 * Pricing / identity constants shared by the Actor runtime, tests and docs.
 *
 * Apify Pay-Per-Event (PPE) pricing is configured in Apify Console
 * (Publishing > Monetization). This file documents the intended setup and is
 * the single source of truth for the event name used in `Actor.charge()`.
 */

export const ACTOR_NAME = 'local-business-website-audit';
export const ACTOR_TITLE = 'Local Business Website Audit + Contact & Social Lead Qualifier';
export const ACTOR_VERSION = '0.1.0';

/** User-Agent product token. Also used to match robots.txt groups. */
export const BOT_NAME = 'LocalBizAuditBot';
export const BOT_VERSION = '1.0';
export const BOT_USER_AGENT = `${BOT_NAME}/${BOT_VERSION} (+https://apify.com/feedtools-kr/${ACTOR_NAME})`;

/**
 * Primary PPE event. Charged once per website that was actually audited
 * (an HTTP response was received and a record with a lead score was produced).
 * Skipped (robots.txt) and unreachable sites are NOT charged.
 */
export const SITE_AUDITED_EVENT = 'site-audited';
export const SITE_AUDITED_PRICE_USD = 0.004;

/**
 * Suggested free tier: users on the Apify FREE plan (APIFY_USER_IS_PAYING !== '1')
 * get the first 25 `site-audited` events of each run free.
 */
export const FREE_TIER_EVENTS_PER_RUN = 25;

/**
 * Recommended monetization configuration (see docs/MONETIZATION.md).
 * This object is NOT read by Apify automatically; it is a checklist for the
 * Console setup so the numbers in code, README and Console stay in sync.
 */
export const PRICING_PLAN = Object.freeze({
  pricingModel: 'PAY_PER_EVENT',
  primaryEvent: SITE_AUDITED_EVENT,
  events: [
    {
      name: SITE_AUDITED_EVENT,
      title: 'Site audited',
      description:
        'One website fully audited: SEO/mobile/security checks, public business contacts & social profiles, 0-100 lead score and improvement opportunities. Skipped (robots.txt) or unreachable sites are free.',
      priceUsd: SITE_AUDITED_PRICE_USD,
      tierPricesUsd: { FREE: SITE_AUDITED_PRICE_USD, BRONZE: SITE_AUDITED_PRICE_USD, SILVER: 0.0036, GOLD: 0.0032 },
    },
  ],
  syntheticEvents: {
    'apify-actor-start': 'Recommended: keep enabled (covers cold-start compute).',
    'apify-default-dataset-item': 'Remove or disable — results are already paid for via site-audited.',
  },
  freeTierEventsPerRun: FREE_TIER_EVENTS_PER_RUN,
  minimalMaxTotalChargeUsd: 0.02,
  passPlatformCostsToUsers: false,
  example: '1,000 sites = 1,000 x $0.004 = $4.00 (creator keeps 80% minus platform usage)',
});
