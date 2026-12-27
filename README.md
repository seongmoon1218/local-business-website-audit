# Local Business Website Audit + Contact & Social Lead Qualifier

[![▶ Try for free on Apify](https://img.shields.io/badge/%E2%96%B6%20Try%20for%20free%20on%20Apify-2f7d32?style=for-the-badge&logo=apify&logoColor=white)](https://apify.com/feedtools-kr/local-business-website-audit)
[![Price — $0.004/site](https://img.shields.io/badge/price-%240.004%2Fsite-blue?style=flat-square)](https://apify.com/feedtools-kr/local-business-website-audit)
[![Free plan — first 25 sites free](https://img.shields.io/badge/free%20plan-first%2025%20sites%20free-brightgreen?style=flat-square)](https://apify.com/feedtools-kr/local-business-website-audit)

**▶ Try for free on Apify: https://apify.com/feedtools-kr/local-business-website-audit** — first 25 audited sites free for Apify free-plan users, then **$0.004/site**. The demo input is prefilled with `https://example.com`.

## Related Tools (by FeedTools)

- **[Product Feed Validator & Auto-Fix (Google Merchant / Meta)](https://apify.com/feedtools-kr/product-feed-validator)** — validate CSV/TSV/JSON product feeds against 34 Google Merchant Center / Meta rules and auto-fix safe formatting errors. Also on [RapidAPI](https://rapidapi.com/seongmoon1218/api/product-feed-validator1).
- **[Shopify & WooCommerce Catalog Auditor](https://apify.com/feedtools-kr/shopify-woocommerce-catalog-auditor)** — audit public Shopify/WooCommerce catalogs for data quality, SEO, policies and price/stock changes.
- **[Local Business Website Audit](https://apify.com/feedtools-kr/local-business-website-audit)** — this Actor: SEO, mobile, security and contactability audit with a 0–100 lead score.

**Published demo tasks:** [Audit example.com](https://apify.com/feedtools-kr/local-business-website-audit/examples/audit-example-com-free-lead-seo-demo) · [4-product Google Merchant feed](https://apify.com/feedtools-kr/product-feed-validator/examples/google-merchant-center-4-product-demo-validation) · [Allbirds Shopify catalog](https://apify.com/feedtools-kr/shopify-woocommerce-catalog-auditor/examples/allbirds-shopify-catalog-health-demo)

**Audit local business websites for SEO, mobile, security and contactability problems — extract the public business email, phone and social profiles — and get a 0–100 Lead Quality Score with ready-to-send improvement opportunities.**

Turn a list of local business URLs (restaurants, dentists, salons, contractors, clinics, shops, agencies…) into a prioritized sales lead list for web-design, SEO, local-marketing and security offers. No Google Maps scraping, no proxies, no API keys, no login — just the public websites you point it at.

> **Why this Actor?** Generic "contact extractors" stop at an email address. This Actor answers **"who can I reach, and why should I contact them right now?"** — mobile viewport missing, no LocalBusiness schema, no HTTPS, no meta description, slow homepage, missing contact paths — each turned into a concrete sales angle.

---

## What you get (one dataset item per website)

| Area | Fields |
|---|---|
| **Result** | `url`, `finalUrl`, `domain`, `auditStatus` (`audited` / `skipped` / `error`), `ok`, `statusCode`, `isHttps`, `responseTimeMs`, `pageSizeBytes`, `contentType`, `redirectChain`, `pagesAudited` |
| **SEO / technical audit** | `seo.title`, `seo.metaDescription`, `seo.h1[]`, `seo.h1Count`, `seo.viewport` / `hasViewport` / `viewportResponsive`, `seo.canonical`, `seo.ogImage`, `seo.ogTitle`, `seo.ogDescription`, `seo.twitterCard`, `seo.lang`, `seo.metaRobots` / `noindex`, `seo.jsonLd` (count, valid/invalid, `@type` list, `hasLocalBusinessSchema`), `seo.imagesCount` / `imagesMissingAlt`, `seo.internalLinks` / `externalLinks` |
| **Security** | `security.https`, `hsts`, `contentSecurityPolicy`, `xContentTypeOptions`, `xFrameOptions`, `referrerPolicy`, `server` |
| **Site files** | `robotsTxt` (exists, statusCode, allowsHomepage, matchedRule, sitemaps[]), `sitemap` (exists, type `urlset`/`sitemapindex`, urlCount) |
| **Public business contacts** | `contacts.emails[]`, `contacts.phones[]`, `contacts.socials.{instagram, facebook, linkedin, youtube, x, tiktok}`, `contacts.socialProfiles[]`, `contacts.hasContactForm`, `contacts.hasNewsletterForm`, plus flattened `primaryEmail`, `primaryPhone`, `socialCount` |
| **Lead scoring** | `leadScore` (0–100), `leadGrade` (A–F), `websiteHealthScore` (0–100), `scoreBreakdown`, `leadSummary`, `topOpportunity`, `opportunityCount` |
| **Sales actions** | `opportunities[]` — `{ code, category, priority, impact, title, detail, salesAngle }` sorted by impact, `warnings[]` — `{ code, severity, message }` |
| **Run status** | `chargeable`, `skipped`, `skipReason`, `error { code, message }`, `auditedAt`, `actorVersion` |

Dataset CSV export is built into Apify (Dataset → Export → CSV), and a ready CSV is included at [`examples/sample-output.csv`](examples/sample-output.csv).

---

## Quick start

1. Press **Try for free** — the input is prefilled with a real, working URL (`https://example.com`).
2. Replace it with the websites of the local businesses you want to audit (one URL per line).
3. Run. Open the **Leads** view in the Output tab, or export the dataset as JSON/CSV.

```json
{
  "startUrls": [
    { "url": "https://example.com" },
    { "url": "https://another-local-business.com" }
  ],
  "maxContactPages": 1,
  "respectRobotsTxt": true
}
```

### Input parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `startUrls` | array (requestListSources) | `https://example.com` (prefill) | Homepage URLs to audit. Plain strings or `{ "url": "..." }` objects. Duplicates are removed. Up to 5,000 URLs per run. |
| `maxContactPages` | integer 0–3 | `1` | How many linked Contact / About pages to check per site for extra public contacts and contact forms (`0` = homepage only). |
| `respectRobotsTxt` | boolean | `true` | When on, URLs disallowed by `robots.txt` are skipped (`auditStatus: "skipped"`, not charged). |
| `requestTimeoutSecs` | integer 3–60 | `15` | Deadline per request (redirects included). Slow sites become `TIMEOUT` error records (not charged). |
| `maxResponseKb` | integer 64–10240 | `2048` | Response size cap (decompressed). Larger pages are truncated and flagged (`response-truncated`). |
| `maxConcurrency` | integer 1–20 | `5` | Parallel websites. Keep at 3–5 to stay polite to small business servers. |

---

## Example output (real record, trimmed)

Mock website from the test suite, 1 opportunity (plain HTTP only) — see [`examples/sample-output.json`](examples/sample-output.json) for complete records covering a healthy site, a contact-rich site, a poor site, a 404, a redirect, a robots.txt skip and two errors. [`examples/live-example-com.json`](examples/live-example-com.json) is a real audit of the prefilled `https://example.com` URL (HTTP 200, HTTPS, 15 opportunities found).

```json
{
  "url": "http://127.0.0.1:34373/good",
  "finalUrl": "http://127.0.0.1:34373/good",
  "domain": "127.0.0.1",
  "auditStatus": "audited",
  "ok": true,
  "statusCode": 200,
  "isHttps": false,
  "responseTimeMs": 5,
  "pageSizeBytes": 1714,
  "contentType": "text/html; charset=utf-8",
  "title": "Kim Dental Clinic — Family Dentist in Uiwang",
  "metaDescription": "Family and cosmetic dentistry in Uiwang: implants, braces and same-day appointments. Book online today.",
  "leadScore": 71,
  "leadGrade": "B",
  "websiteHealthScore": 88,
  "leadSummary": "Reachable via email (hello@kimdental.co.kr), phone (+82315550100), 3 social profile(s), contact form. Top fixes: Move the site to HTTPS.",
  "primaryEmail": "hello@kimdental.co.kr",
  "primaryPhone": "+82315550100",
  "socialCount": 3,
  "socialProfiles": [
    "https://instagram.com/kimdental_clinic",
    "https://facebook.com/kimdentalclinic",
    "https://linkedin.com/company/kim-dental-clinic"
  ],
  "topOpportunity": "Move the site to HTTPS",
  "opportunityCount": 1,
  "scoreBreakdown": { "contactabilityScore": 50, "opportunityScore": 14, "baselineScore": 7, "total": 71 },
  "seo": {
    "title": "Kim Dental Clinic — Family Dentist in Uiwang",
    "titleLength": 41,
    "metaDescription": "Family and cosmetic dentistry in Uiwang: implants, braces and same-day appointments. Book online today.",
    "metaDescriptionLength": 109,
    "h1": ["Family Dentistry in Uiwang"],
    "h1Count": 1,
    "viewport": "width=device-width, initial-scale=1",
    "hasViewport": true,
    "viewportResponsive": true,
    "canonical": "http://127.0.0.1:34373/good",
    "ogImage": "http://127.0.0.1:34373/img/clinic.jpg",
    "ogTitle": "Kim Dental Clinic",
    "ogDescription": "Family dentist in Uiwang",
    "twitterCard": "summary_large_image",
    "lang": "en",
    "metaRobots": null,
    "noindex": false,
    "jsonLd": {
      "count": 1,
      "validCount": 1,
      "invalidCount": 0,
      "types": ["Dentist"],
      "hasLocalBusinessSchema": true,
      "hasOrganizationSchema": false
    },
    "imagesCount": 1,
    "imagesMissingAlt": 0,
    "internalLinks": 1,
    "externalLinks": 3
  },
  "security": {
    "https": false,
    "hsts": false,
    "contentSecurityPolicy": true,
    "xContentTypeOptions": true,
    "xFrameOptions": true,
    "referrerPolicy": true,
    "server": null
  },
  "contacts": {
    "emails": ["hello@kimdental.co.kr", "contact@kimdental.co.kr"],
    "phones": ["+82315550100", "0315550100", "0315550199"],
    "socials": {
      "instagram": ["https://instagram.com/kimdental_clinic"],
      "facebook": ["https://facebook.com/kimdentalclinic"],
      "linkedin": ["https://linkedin.com/company/kim-dental-clinic"],
      "youtube": [],
      "x": [],
      "tiktok": []
    },
    "socialProfiles": [
      "https://instagram.com/kimdental_clinic",
      "https://facebook.com/kimdentalclinic",
      "https://linkedin.com/company/kim-dental-clinic"
    ],
    "socialCount": 3,
    "hasContactForm": true,
    "hasNewsletterForm": false,
    "contactForms": 1,
    "newsletterForms": 0
  },
  "robotsTxt": {
    "url": "http://127.0.0.1:34373/robots.txt",
    "exists": true,
    "statusCode": 200,
    "allowsHomepage": true,
    "matchedRule": null,
    "sitemaps": ["http://127.0.0.1:34373/sitemap.xml"]
  },
  "sitemap": { "url": "http://127.0.0.1:34373/sitemap.xml", "exists": true, "statusCode": 200, "type": "urlset", "urlCount": 3 },
  "pagesAudited": [
    { "url": "http://127.0.0.1:34373/good", "role": "homepage", "statusCode": 200, "responseTimeMs": 5, "ok": true },
    { "url": "http://127.0.0.1:34373/good/contact", "role": "contact", "statusCode": 200, "responseTimeMs": 2, "ok": true }
  ],
  "redirectChain": [],
  "warnings": [
    { "code": "no-https", "severity": "high", "message": "Site is served over plain HTTP (no TLS)." }
  ],
  "opportunities": [
    {
      "code": "no-https",
      "category": "security",
      "priority": "high",
      "impact": 14,
      "title": "Move the site to HTTPS",
      "detail": "The homepage is served over plain HTTP. Browsers show a \"Not secure\" warning and HTTPS is a confirmed ranking signal.",
      "salesAngle": "No HTTPS: browsers flag the site as \"Not secure\" — offer an SSL install + 301 redirect migration."
    }
  ],
  "error": null,
  "skipped": false,
  "skipReason": null,
  "chargeable": true,
  "auditedAt": "2026-12-27T05:25:04.812Z",
  "actorVersion": "0.1.0"
}
```

### Audit status values

| `auditStatus` | Meaning | Charged? |
|---|---|---|
| `audited` | A homepage HTTP response was received and the record (with score) produced — includes 4xx/5xx sites (flagged as availability leads). | ✅ 1 × `site-audited` |
| `skipped` | `robots.txt` disallows crawling the URL (`skipReason: "robots_disallowed"`). | ❌ free |
| `error` | Unreachable, timed out, DNS failure, blocked by the SSRF guard, too many redirects or invalid URL. `error.code` explains why. | ❌ free |

---

## How the Lead Quality Score works

`leadScore` = **contactability (max 50)** + **opportunity (max 40)** + **baseline (max 10)**, clamped to 0–100.

| Component | Points |
|---|---|
| **Contactability (50)** | Public email found **18** (+4 if 2+ emails) · phone **10** (+2 if 2+ phones) · social profiles **3 each, max 9** · contact form **3** · a Contact/About subpage audited **4** |
| **Opportunity (40)** | Sum of `impact` of all detected `opportunities`, capped at 40 — weak sites with many fixable issues score higher |
| **Baseline (10)** | HTTP 2xx **4** · HTTPS **3** · `<title>` present **1** · `<h1>` present **1** · homepage faster than 1.5 s **1** |

**Grades:** A ≥ 80 (hot lead) · B 65–79 (good lead) · C 50–64 (warm) · D 30–49 (weak) · F < 30 (not qualified / error).

`websiteHealthScore` (0–100) measures the site itself: `100 − penalties` for detected issues (e.g. HTTP error −45, noindex −15, no HTTPS −12, missing title −12, missing viewport −12, missing meta description −6, no JSON-LD −6, slow −6, no HSTS −4, …), clamped to 0–100.

A high `leadScore` means *easy to reach + plenty to fix* — exactly the businesses a web/SEO agency should call this week. Sort the dataset by `leadScore` and start at the top.

### Opportunities (sales actions)

Every issue produces both a technical warning and (where relevant) a sales-ready opportunity, sorted by `impact`:

| Code | Category | Priority | Impact | Sales angle |
|---|---|---|---|---|
| `http-error` | availability | high | 15 | Homepage returns HTTP 4xx/5xx — emergency fix / rebuild |
| `no-https` | security | high | 14 | "Not secure" warning, no TLS — SSL migration |
| `noindex` | seo | high | 12 | Site blocked from Google by a noindex tag |
| `missing-viewport` | mobile | high | 12 | Not mobile-friendly — responsive redesign |
| `missing-title` | seo | high | 10 | No page title — quick SEO win |
| `missing-meta-description` | seo | high | 8 | Google writes the snippet — SEO copywriting |
| `missing-json-ld` | seo | medium | 8 | No LocalBusiness schema — local SEO / AI answers |
| `missing-h1` | seo | medium | 6 | No clear headline |
| `slow-response` | performance | medium | 6 | Homepage took > 2.5 s — performance tune-up |
| `viewport-not-responsive` | mobile | medium | 6 | Viewport missing `width=device-width` |
| `no-local-business-schema` | seo | medium | 5 | JSON-LD exists but not LocalBusiness |
| `no-email` | conversion | medium | 5 | No public email — contact-path fix |
| `no-phone` | conversion | medium | 4 | No click-to-call number |
| `missing-canonical` | seo | medium | 4 | Duplicate-content risk |
| `missing-og-image` | social | medium | 4 | Blank social link previews |
| `missing-hsts` | security | medium | 4 | HTTPS without HSTS (HTTPS sites only) |
| `invalid-json-ld` | seo | medium | 4 | Broken structured data |
| `missing-sitemap` | seo | low | 3 | No sitemap.xml |
| `no-social` | social | low | 3 | No social profile links |
| `no-contact-form` | conversion | low | 3 | No lead-capture form |
| `title-too-long` / `meta-description-too-long` | seo | low | 2 | Truncated in Google |
| `multiple-h1` | seo | low | 2 | Heading structure cleanup |
| `missing-robots-txt` | seo | low | 2 | No robots.txt |
| `missing-csp` | security | low | 2 | No Content-Security-Policy |
| `images-missing-alt` | accessibility | low | 2 | Images without alt text |
| `no-contact-page` | conversion | low | 2 | No dedicated contact page |
| `missing-x-content-type-options` | security | low | 1 | Missing nosniff header |
| `missing-lang` | accessibility | low | 1 | `<html lang>` missing |

Warning-only codes: `non-html-response`, `response-truncated`.

---

## What the extractor accepts and rejects

**Emails** — from `mailto:` links, JSON-LD `email`, and visible page text (scripts/styles ignored). Deduplicated, lower-cased. Filtered out: placeholder addresses (`your@email.com`, `name@domain.com`, `test@example.com`), asset false positives (`logo@2x.png`, `icon@3x.webp`), no-reply/postmaster addresses, hashed/UUID locals, and known analytics domains.

**Phones** — from `tel:` links and visible text. Recognizes international (`+82 31-555-0100`, `+1 (415) 555-0132`, `+44 20 7946 0958`), Korean landline/mobile (`02-1234-5678`, `031-777-8888`, `010-2222-3333`), Korean toll-free (`1588-4321`) and North American formats. Normalized to digits (`+` kept for international), deduplicated. Fax numbers, dates (`2026-12-27`) and Korean business registration numbers (`123-45-67890`) are rejected.

**Social profiles** — Instagram, Facebook, LinkedIn, YouTube, X (Twitter), TikTok links found on the page. Canonicalized (`https://instagram.com/handle`), deduplicated; share/intent/widget links (`facebook.com/sharer`, `twitter.com/intent`, `linkedin.com/shareArticle`), post/video URLs and platform root links are removed.

**Contact pages** — by default one linked Contact/About page (English or Korean: contact, about, 문의, 연락처, 고객센터, 회사소개, 오시는길…) is fetched and its contacts merged (respecting `robots.txt`).

---

## Safety, Privacy & Legal Notes

**Built-in safety guards (all on by default):**

- **SSRF guard** — only `http://` and `https://`. Loopback, private (RFC1918), link-local/cloud-metadata (`169.254.169.254`), CGNAT, multicast, documentation and reserved IPv4/IPv6 ranges are rejected, including IPv4-mapped IPv6 and decimal/hex-encoded IPs. Hostnames are resolved once, every resolved address is verified, and the connection is pinned to the validated address (DNS-rebinding safe). **Every redirect hop is re-validated.**
- **Timeouts** — a hard deadline per request across redirects (`requestTimeoutSecs`, default 15 s).
- **Response size cap** — decompressed bodies are capped (`maxResponseKb`, default 2 MB) and truncated safely.
- **Concurrency limit** — `maxConcurrency` (default 5) bounds parallel requests.
- **robots.txt respected by default** — disallowed URLs are skipped, reported and not charged. `robots.txt` is parsed per RFC 9309 (specific user-agent group overrides `*`, longest match wins, wildcard + `$` support). Our bot identifies itself as `LocalBizAuditBot/1.0`.
- **Public business contacts only** — the Actor reads what the business itself publishes on its pages (mailto/tel links, visible text, JSON-LD, social links). It does not guess personal addresses, does not use data brokers or login-walled sources, does not scrape Google Maps or search results, and does not store page content.

**Your responsibilities as the user:**

- Only audit websites you are allowed to access. The Actor respects `robots.txt` by default — turning that off is your decision and responsibility.
- Contact data extracted from public websites is still personal/business data in many jurisdictions (GDPR, UK PECR, Korea PIPA, CAN-SPAM, CASL…). Use it lawfully: B2B research, with a legitimate interest basis, honoring opt-outs and local solicitation rules. **No automated bulk email/outreach is performed by this Actor.**
- Results are automated best-effort checks of the homepage (plus one Contact/About page). They are not a full crawl, a security penetration test, or legal/compliance advice. Verify before making claims to a prospect.
- "Google", "LocalBusiness schema" etc. are referenced descriptively; this Actor is not affiliated with or endorsed by Google.

---

## Pricing — Pay-Per-Event

| Event | Price | When it is charged |
|---|---|---|
| `site-audited` *(primary)* | **$0.004 per site** | Once per website that was actually audited (an HTTP response was received and a scored record was written to the dataset). |
| Skipped / unreachable / invalid URLs | **$0** | Never charged. |

- **1,000 websites = $4.00** — priced for bulk local-business lead lists.
- **Free tier:** users on Apify's free plan get the **first 25 `site-audited` events of each run free** (code-enforced via `APIFY_USER_IS_PAYING`), then $0.004/site — enough to test on ~25 real businesses at no cost.
- You can also cap spending with Apify's **max cost per run** setting; once the limit is reached the Actor stops scheduling new sites.
- Suggested tier prices for paid plans: Bronze $0.004 · Silver $0.0036 (−10%) · Gold $0.0032 (−20%). See [`docs/MONETIZATION.md`](docs/MONETIZATION.md).
- Revenue share: you keep 80% of event revenue minus Apify platform usage (compute/storage). This Actor uses no proxies and no external paid APIs, so platform cost per audit is a fraction of a cent.

The `SUMMARY` key in the default key-value store contains run statistics (`audited`, `skipped`, `failed`, `averageLeadScore`, `hotLeads`, `chargedEvents`, `freeEventsUsed`, `chargeLimitReached`, pricing info).

---

## Call it from API, CLI or AI agents

```bash
# Apify CLI
apify call feedtools-kr/local-business-website-audit \
  --input '{"startUrls":[{"url":"https://example.com"}],"maxContactPages":1}'

# or with a saved input file
apify call feedtools-kr/local-business-website-audit --input-file input.json
```

```bash
# REST API (replace <TOKEN> with your Apify API token)
curl -X POST "https://api.apify.com/v2/acts/feedtools-kr~local-business-website-audit/run-sync-get-dataset-items?token=<TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"startUrls":[{"url":"https://example.com"}]}'
```

Export CSV from the dataset endpoint: `GET /v2/datasets/{datasetId}/items?format=csv&token=<TOKEN>`.

The Actor also works as an **MCP tool** in Apify's MCP server / AI agent integrations (standard input schema + dataset schema with field descriptions).

---

## Local development & tests

Requires **Node.js 22** (built-in `fetch`, `node:test`, `TextDecoder` with EUC-KR).

```bash
npm install
npm test      # 58 automated tests against a local mock HTTP server (no internet needed)
npm run sample  # regenerates examples/sample-output.json and examples/sample-output.csv
npm start     # runs src/main.js locally with Apify SDK local storage (./storage)
```

The test suite covers: SSRF guard (IPv4/IPv6 ranges, DNS rebinding mix, decimal/hex IPs, redirect-to-metadata), robots.txt parsing/precedence/wildcards + HTML soft-404s, email/phone/social filters, scoring math, a healthy site, a poor site, a contact-rich site, 404/500 pages, timeouts, connection refused, oversize truncation, gzip decompression, EUC-KR decoding, redirects/loops, concurrency limit + ordering, input validation/clamping, Actor config/schema consistency, and a full end-to-end run of `src/main.js` including pay-per-event charging and the free tier.

```
.actor/actor.json          Actor definition (name, version, memory, schemas)
.actor/input_schema.json   Input UI + validation (prefilled with a working URL)
.actor/dataset_schema.json Output JSON Schema + Leads / Contacts / Issues views
src/main.js                Apify entry point (input → audit → dataset → charge → SUMMARY)
src/auditor.js             Audit engine (SEO, security, contacts, scoring, concurrency pool)
src/safe-http.js           SSRF-safe HTTP client (IP classification, pinned DNS, redirects, limits)
src/robots.js              robots.txt parser + matcher
src/extractors.js          Email / phone / social / JSON-LD / form / contact-page extractors
src/scoring.js             Issue catalog, lead score, website health, opportunities
src/input.js               Input normalization + option clamping
src/pricing.js             PPE event constants + monetization checklist
scripts/generate-sample.js Produces examples/sample-output.{json,csv} from mock sites
test/                      node:test suite (58 tests) + mock server helper
examples/                  Real sample output (JSON + CSV) + live example.com audit
docs/TEST_RESULTS.txt      Full output of the last `npm test` run
docs/DEPLOYMENT.md         Step-by-step deploy guide (apify push / GitHub integration)
docs/MONETIZATION.md       Console pricing setup for site-audited ($0.004, 25 free)
Dockerfile                 apify/actor-node:22 runtime image
```

---

## Deploy (3 steps, ~5 minutes)

1. **Install Apify CLI and log in** — `npm install -g apify-cli` then `apify login` (or open Apify Console).
2. **Push the Actor** — from this folder run `apify push` (creates/updates `feedtools-kr/local-business-website-audit` and builds the Docker image). Alternatively connect the GitHub repo in Apify Console → Actor → Settings → Source → Git repository.
3. **Publish & monetize** — in Console → Actor → Publishing: add categories, set **Pay per event** with the primary event `site-audited` at **$0.004**, keep `apify-actor-start`, remove `apify-default-dataset-item`, set minimum max-cost per run $0.02, finish monetization, then **Publish to Store**.

Detailed checklist with verification commands: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

---

## FAQ

**Does it scrape Google Maps or search results?** No. You provide the websites. This keeps the Actor fast, cheap and low-risk.

**What about JavaScript-heavy sites?** The Actor uses plain HTTP + Cheerio (no browser), so SPA content rendered only in the browser may be missing. Most local business sites are server-rendered HTML — that is the target.

**Why is my site `skipped`?** Its `robots.txt` disallows `LocalBizAuditBot` or `*` for that path. Skipped sites are free. Set `respectRobotsTxt: false` only if you are permitted to.

**Are error/4xx sites charged?** Yes when an HTTP response was received and a record was produced (the broken status is itself the lead signal); network errors, timeouts, SSRF blocks and robots skips are free.

**How accurate are emails/phones?** They come straight from the business's public pages. Fake/placeholder addresses, asset names, fax numbers, dates and registration numbers are filtered, but always verify before sending anything.

**Korean sites?** Yes — EUC-KR/UTF-8 decoding and Korean phone formats, address links and contact-page names (문의, 연락처, 고객센터, 회사소개, 오시는길) are supported.

---

## Changelog

- **0.1** — Initial release: homepage + linked Contact/About page audit, SEO/mobile/security checks, public business contact & social extraction, 0–100 lead score + opportunities, SSRF guard, robots.txt, pay-per-event `site-audited` ($0.004, 25 free per run for free-plan users).

MIT licensed. Built by feedtools-kr.
