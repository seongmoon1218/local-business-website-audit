# Sample output

`sample-output.json` / `sample-output.csv` are produced by `npm run sample`, which runs the real audit engine (`src/auditor.js`) against the local mock HTTP server in `test/helpers/mock-server.js` (no public internet). Hostnames are therefore `127.0.0.1:<ephemeral port>` — on the Apify platform, real website URLs appear there instead.

| # | Mock site | What it demonstrates | Result |
|---|---|---|---|
| 1 | `/good` | Healthy site: full SEO meta, Dentist JSON-LD, contacts + socials + contact form, contact subpage merged, robots/sitemap OK; plain HTTP only | `leadScore 71 (B)`, 1 opportunity (`no-https`) |
| 2 | `/rich` | Fake emails/phones filtered, 8 phone formats normalized, 6 social platforms, newsletter vs contact form, Organization-only JSON-LD | `leadScore 76 (B)`, 2 opportunities |
| 3 | `/poor` | Missing title/meta/viewport/JSON-LD/canonical/og:image, no contacts, no robots/sitemap, 2 H1s | `leadScore 46 (D)`, 19 opportunities |
| 4 | `/broken` | HTTP 404 — availability lead | `statusCode 404`, `http-error` first |
| 5 | `/redirect` | 302 → `/good`, `redirectChain` recorded | same as #1, `finalUrl` updated |
| 6 | robots-disallowed site | `auditStatus: "skipped"`, `skipReason: "robots_disallowed"`, `chargeable: false` | free (no `site-audited` event) |
| 7 | `/slow?ms=3000` with 300 ms timeout | `auditStatus: "error"`, `error.code: "TIMEOUT"` | free |
| 8 | `http://169.254.169.254/latest/meta-data/` | SSRF guard blocks cloud metadata | `error.code: "SSRF_BLOCKED"`, free |

## Live example

`live-example-com.json` is a real audit of the prefilled URL `https://example.com` (public internet, no loopback allowed): `auditStatus: audited`, HTTP 200, HTTPS, 577-byte page, `leadScore 49`, 15 opportunities (no meta description, no H1, no JSON-LD, no HSTS, no contact channels, …).
