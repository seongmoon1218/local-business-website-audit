/**
 * Local mock HTTP server used by the automated tests.
 * Listens on 127.0.0.1 with an ephemeral port (never touches the public internet).
 */

import http from 'node:http';
import zlib from 'node:zlib';

// "한글 식당" encoded in EUC-KR (for charset detection tests)
const EUCKR_HANGUL = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb, 0x20, 0xbd, 0xc4, 0xb4, 0xe7]);

export const SAFE_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export const GZIP_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Gzipped Bakery in Uiwang — Fresh Bread Daily</title>
  <meta name="description" content="Neighborhood bakery in Uiwang with fresh sourdough, cakes and coffee every morning.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="https://gzip-bakery.example/">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Bakery","name":"Gzip Bakery","telephone":"031-555-0123"}</script>
</head>
<body>
  <h1>Fresh bread every morning</h1>
  <p>Call 031-555-0123 or email <a href="mailto:orders@gzipbakery.net">orders@gzipbakery.net</a>.</p>
</body>
</html>`;

function goodHtml(base) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Kim Dental Clinic — Family Dentist in Uiwang</title>
  <meta name="description" content="Family and cosmetic dentistry in Uiwang: implants, braces and same-day appointments. Book online today.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="${base}/good">
  <meta property="og:title" content="Kim Dental Clinic">
  <meta property="og:description" content="Family dentist in Uiwang">
  <meta property="og:image" content="${base}/img/clinic.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"Dentist","name":"Kim Dental Clinic","telephone":"+82-31-555-0100","email":"hello@kimdental.co.kr","address":{"@type":"PostalAddress","addressLocality":"Uiwang","addressCountry":"KR"}}
  </script>
</head>
<body>
  <h1>Family Dentistry in Uiwang</h1>
  <img src="/img/clinic.jpg" alt="Clinic reception">
  <a href="mailto:hello@kimdental.co.kr">hello@kimdental.co.kr</a>
  <a href="tel:+82-31-555-0100">+82 31-555-0100</a>
  <a href="https://www.instagram.com/kimdental_clinic/">Instagram</a>
  <a href="https://www.facebook.com/kimdentalclinic">Facebook</a>
  <a href="https://blog.naver.com/kimdental">Naver Blog</a>
  <a href="/good/contact">Contact us</a>
  <p>Open Mon-Fri 9:00-18:00. Call 031-555-0100.</p>
  <form action="/good/contact" method="post">
    <input type="text" name="name" placeholder="Your name">
    <input type="email" name="email" placeholder="Email">
    <textarea name="message"></textarea>
    <button>Send</button>
  </form>
</body>
</html>`;
}

function goodContactHtml(base) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Contact — Kim Dental Clinic</title>
  <meta name="description" content="Contact Kim Dental Clinic in Uiwang by phone, email or the online form.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
  <h1>Contact us</h1>
  <p>Email: <a href="mailto:contact@kimdental.co.kr">contact@kimdental.co.kr</a></p>
  <p>Front desk: 031-555-0199</p>
  <a href="https://www.linkedin.com/company/kim-dental-clinic/">LinkedIn</a>
  <p><a href="${base}/good">Back to home</a></p>
</body>
</html>`;
}

function richHtml(base) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Rich Biz — Industrial Supply in Busan</title>
  <meta name="description" content="Industrial tools and safety supplies delivered across Korea.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="${base}/rich">
  <meta property="og:image" content="${base}/rich/og.png">
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"Organization","name":"Rich Biz","email":"press@richbiz.com","telephone":"031-777-8000"}
  </script>
</head>
<body>
  <h1>Industrial supply since 1998</h1>
  <a href="mailto:info@richbiz.com?subject=Quote">Email us</a>
  <a href="mailto:sales@richbiz.com, support@richbiz.com">Sales &amp; support</a>
  <a href="tel:+1 (415) 555-0132">Call the US office</a>
  <a href="tel:02-1234-5678">Korean office</a>

  <p>Contact: owner@richbiz.co.kr, info@richbiz.com, your@email.com, logo@2x.png, test@example.com, no-reply@richbiz.com.
     Dates: 2026-12-27. Biz registration: 123-45-67890. Fax: 02-999-8888.</p>
  <p>Other phones: (415) 555-0199, 031-777-8888, 1588-4321, +44 20 7946 0958.</p>

  <a href="https://www.facebook.com/sharer/sharer.php?u=x">Share on Facebook</a>
  <a href="https://twitter.com/intent/tweet?text=x">Tweet</a>
  <a href="https://www.linkedin.com/shareArticle?url=x">Share on LinkedIn</a>

  <a href="https://www.instagram.com/richbiz/">Instagram</a>
  <a href="https://www.facebook.com/richbiz">Facebook</a>
  <a href="https://www.linkedin.com/company/rich-biz">LinkedIn</a>
  <a href="https://www.youtube.com/@richbiz">YouTube</a>
  <a href="https://x.com/richbiz">X</a>
  <a href="https://www.tiktok.com/@richbiz">TikTok</a>
  <a href="https://www.instagram.com/p/abc123/">An Instagram post</a>

  <a href="/rich/contact-us">Contact us</a>

  <form action="/rich/contact-us" method="post">
    <input type="text" name="name">
    <input type="email" name="email">
    <textarea name="message"></textarea>
    <button>Send</button>
  </form>
  <form class="newsletter" action="/subscribe">
    <input type="email" name="email">
    <button>Subscribe to our newsletter</button>
  </form>
</body>
</html>`;
}

function richContactHtml() {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Contact Rich Biz</title><meta name="viewport" content="width=device-width"></head>
<body>
  <h1>Contact Rich Biz</h1>
  <p>Press: <a href="mailto:press@richbiz.com">press@richbiz.com</a></p>
  <p>Mobile: 010-2222-3333</p>
  <a href="https://blog.naver.com/richbiz">Blog</a>
</body>
</html>`;
}

function poorHtml() {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
  <h1>Welcome to our shop</h1>
  <h1>Best prices</h1>
  <p>We are a local shop. Call us on 2026-12-27 for details.</p>
  <img src="/a.jpg">
</body>
</html>`;
}

/**
 * Start a mock HTTP server on 127.0.0.1.
 *
 * @param {object} [options]
 * @param {string|null} [options.robotsTxt]   undefined = default robots with sitemap; null = 404; string = exact body
 * @param {string|null} [options.sitemapXml]  undefined = default urlset with 3 URLs; null = 404; string = exact body
 * @param {boolean} [options.robotsAsHtml]    return an HTML page with status 200 for /robots.txt (SPA soft-404)
 */
export async function startMockServer(options = {}) {
  const state = {
    requests: [],
    inFlight: 0,
    peakInFlight: 0,
    slowInFlight: 0,
    slowPeakInFlight: 0,
    baseUrl: '',
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname;
    state.requests.push({ method: req.method, path: pathname + url.search, pathname, headers: req.headers });
    state.inFlight += 1;
    state.peakInFlight = Math.max(state.peakInFlight, state.inFlight);
    const isSlow = pathname === '/slow';
    if (isSlow) {
      state.slowInFlight += 1;
      state.slowPeakInFlight = Math.max(state.slowPeakInFlight, state.slowInFlight);
    }
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      state.inFlight -= 1;
      if (isSlow) state.slowInFlight -= 1;
    };
    res.on('finish', release);
    res.on('close', release);
    res.on('error', () => {});

    const base = state.baseUrl;

    const send = (status, body, contentType, extraHeaders = {}) => {
      if (res.writableEnded || res.destroyed) return;
      const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
      res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': buf.length, ...extraHeaders });
      res.end(buf);
    };
    const sendHtml = (body, extraHeaders = {}, status = 200) => send(status, body, 'text/html; charset=utf-8', extraHeaders);
    const sendText = (status, body, contentType = 'text/plain; charset=utf-8') => send(status, body, contentType);

    switch (pathname) {
      case '/robots.txt': {
        if (options.robotsTxt === null) return sendText(404, 'Not found');
        if (options.robotsAsHtml) return sendHtml('<!doctype html><html><head><title>App</title></head><body>SPA</body></html>');
        if (typeof options.robotsTxt === 'string') return sendText(200, options.robotsTxt);
        return sendText(200, `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
      }
      case '/sitemap.xml': {
        if (options.sitemapXml === null) return sendText(404, 'Not found');
        if (typeof options.sitemapXml === 'string') return sendText(200, options.sitemapXml, 'application/xml; charset=utf-8');
        return sendText(
          200,
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${base}/good</loc></url>\n  <url><loc>${base}/good/contact</loc></url>\n  <url><loc>${base}/rich</loc></url>\n</urlset>\n`,
          'application/xml; charset=utf-8',
        );
      }
      case '/good':
        return sendHtml(goodHtml(base), SAFE_HEADERS);
      case '/good/contact':
        return sendHtml(goodContactHtml(base), SAFE_HEADERS);
      case '/rich':
        return sendHtml(richHtml(base), SAFE_HEADERS);
      case '/rich/contact-us':
        return sendHtml(richContactHtml(), SAFE_HEADERS);
      case '/poor':
        return sendHtml(poorHtml(), { 'X-Powered-By': 'mock' });
      case '/broken':
        return sendHtml('<!doctype html><html lang="en"><head><title>Not Found</title></head><body><h1>404</h1></body></html>', {}, 404);
      case '/error':
        return sendHtml('<!doctype html><html lang="en"><head><title>Server Error</title></head><body><h1>500</h1></body></html>', {}, 500);
      case '/noindex':
        return sendHtml(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hidden page</title><meta name="description" content="A page hidden from search engines."><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex,nofollow"></head><body><h1>Hidden</h1></body></html>',
          SAFE_HEADERS,
        );
      case '/no-html':
        return send(200, JSON.stringify({ ok: true }), 'application/json');
      case '/private/page':
        return sendHtml('<!doctype html><html lang="en"><head><title>Private</title></head><body><h1>Private area</h1></body></html>');
      case '/slow': {
        const ms = Number(url.searchParams.get('ms') ?? 50);
        setTimeout(() => {
          sendHtml('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Slow page</title><meta name="description" content="Slow but working page."><meta name="viewport" content="width=device-width"></head><body><h1>Slow</h1></body></html>', SAFE_HEADERS);
        }, ms);
        return undefined;
      }
      case '/huge': {
        if (res.writableEnded) return undefined;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.write('<!doctype html><html lang="en"><head><title>Huge page</title></head><body>');
        const chunk = `<p>${'x'.repeat(60000)}</p>`;
        for (let i = 0; i < 80; i += 1) {
          if (res.destroyed || res.writableEnded) break;
          res.write(chunk);
        }
        res.end('</body></html>');
        return undefined;
      }
      case '/gzip': {
        const gz = zlib.gzipSync(Buffer.from(GZIP_HTML, 'utf8'));
        return send(200, gz, 'text/html; charset=utf-8', { 'Content-Encoding': 'gzip', ...SAFE_HEADERS });
      }
      case '/euckr': {
        const body = Buffer.concat([
          Buffer.from('<!doctype html><html lang="ko"><head><meta charset="euc-kr"><title>', 'ascii'),
          EUCKR_HANGUL,
          Buffer.from('</title><meta name="viewport" content="width=device-width"></head><body><h1>', 'ascii'),
          EUCKR_HANGUL,
          Buffer.from('</h1></body></html>', 'ascii'),
        ]);
        return send(200, body, 'text/html; charset=euc-kr');
      }
      case '/redirect':
        res.writeHead(302, { Location: `${base}/good` });
        return res.end();
      case '/redirect-meta':
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        return res.end();
      case '/redirect-private':
        res.writeHead(302, { Location: 'http://10.0.0.1/' });
        return res.end();
      case '/redirect-loop':
        res.writeHead(302, { Location: `${base}/redirect-loop` });
        return res.end();
      default:
        return sendText(404, 'Not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  state.baseUrl = `http://127.0.0.1:${port}`;

  return {
    server,
    port,
    baseUrl: state.baseUrl,
    get requests() {
      return state.requests;
    },
    get peakInFlight() {
      return state.peakInFlight;
    },
    get slowPeakInFlight() {
      return state.slowPeakInFlight;
    },
    resetStats() {
      state.requests = [];
      state.peakInFlight = 0;
      state.slowPeakInFlight = 0;
      state.inFlight = 0;
      state.slowInFlight = 0;
    },
    async close() {
      await new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      });
    },
  };
}
