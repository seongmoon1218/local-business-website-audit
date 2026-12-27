import test from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import {
  isValidBusinessEmail,
  extractEmails,
  normalizePhone,
  extractPhones,
  extractSocials,
  extractJsonLd,
  extractForms,
  findContactPages,
} from '../src/extractors.js';

const load = (html) => cheerio.load(html);

test('isValidBusinessEmail filters placeholder addresses, asset false positives and no-reply addresses', () => {
  assert.equal(isValidBusinessEmail('info@kimdental.co.kr'), true);
  assert.equal(isValidBusinessEmail('sales.team@shop.co.uk'), true);

  for (const bad of [
    'your@email.com', 'name@domain.com', 'test@example.com', 'logo@2x.png', 'icon@3x.webp', 'sprite@2x.svg',
    'no-reply@shop.com', 'noreply@shop.com', 'user@domain.tld', 'someone@site.internal',
    'not-an-email', 'a@b', '@shop.com', 'info@shop', 'deadbeefdeadbeefdeadbeefdeadbeef@shop.com',
  ]) {
    assert.equal(isValidBusinessEmail(bad), false, `${bad} should be rejected`);
  }
});

test('extractEmails reads mailto links and visible text, skipping scripts and duplicate addresses', () => {
  const $ = load(`<!doctype html><html><head>
    <script>var admin = "script-only@shop.com";</script>
    <style>.x { content: "css-only@shop.com"; }</style>
  </head><body>
    <a href="mailto:Info@Shop.com?subject=Hello">Mail</a>
    <a href="mailto:sales@shop.com, support@shop.com">Sales</a>
    <p>Write to info@shop.com or owner@shop.co.kr. Placeholder: your@email.com. Logo: logo@2x.jpg.</p>
    <p>Email: test@example.com</p>
  </body></html>`);
  const emails = extractEmails($);
  assert.equal(emails[0], 'info@shop.com'); // mailto first
  assert.ok(emails.includes('sales@shop.com'));
  assert.ok(emails.includes('support@shop.com'));
  assert.ok(emails.includes('owner@shop.co.kr'));
  assert.equal(emails.filter((e) => e === 'info@shop.com').length, 1);
  assert.ok(!emails.includes('script-only@shop.com'));
  assert.ok(!emails.includes('css-only@shop.com'));
  assert.ok(!emails.includes('your@email.com'));
  assert.ok(!emails.includes('logo@2x.jpg'));
  assert.ok(!emails.includes('test@example.com'));
});

test('normalizePhone accepts international/domestic formats and rejects dates, registration numbers and short strings', () => {
  assert.equal(normalizePhone('tel:+82-31-555-0100'), '+82315550100');
  assert.equal(normalizePhone('+1 (415) 555-0132'), '+14155550132');
  assert.equal(normalizePhone('031-555-0100'), '0315550100');
  assert.equal(normalizePhone('02-1234-5678'), '0212345678');
  assert.equal(normalizePhone('1588-4321'), '15884321');
  assert.equal(normalizePhone('010-2222-3333'), '01022223333');

  for (const bad of ['2026-12-27', '123-45-67890', '12345', '0000-0000', '+1234567890123456', '']) {
    assert.equal(normalizePhone(bad), null, `${bad} should be rejected`);
  }
});

test('extractPhones prefers tel: links, ignores fax numbers and avoids overlapping matches', () => {
  const $ = load(`<html><body>
    <a href="tel:+1 (415) 555-0132">US office</a>
    <a href="tel:02-1234-5678">KR office</a>
    <p>Phones: (415) 555-0199, 031-777-8888, 1588-4321, +44 20 7946 0958.</p>
    <p>Fax: 02-999-8888. Date: 2026-12-27. Biz reg: 123-45-67890.</p>
  </body></html>`);
  const phones = extractPhones($);
  assert.equal(phones[0], '+14155550132');
  assert.equal(phones[1], '0212345678');
  for (const expected of ['4155550199', '0317778888', '15884321', '+442079460958']) {
    assert.ok(phones.includes(expected), `expected ${expected} in ${JSON.stringify(phones)}`);
  }
  assert.ok(!phones.includes('029998888'), 'fax number must be skipped');
  assert.ok(!phones.includes('1234567890'));
  assert.ok(!phones.includes('20261227'));
  // "+1 (415) 555-0132" must not also produce a bare "4155550132"
  assert.ok(!phones.includes('4155550132'));
});

test('extractSocials canonicalizes profile URLs and drops share/intent/post links', () => {
  const $ = load(`<html><body>
    <a href="https://www.instagram.com/richbiz/">IG</a>
    <a href="https://www.instagram.com/p/abc123/">post</a>
    <a href="https://m.facebook.com/richbiz/">FB</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a>
    <a href="https://www.linkedin.com/company/rich-biz">LI</a>
    <a href="https://www.linkedin.com/shareArticle?url=x">share li</a>
    <a href="https://www.youtube.com/@richbiz">YT</a>
    <a href="https://www.youtube.com/watch?v=123">video</a>
    <a href="https://twitter.com/richbiz">Twitter</a>
    <a href="https://twitter.com/intent/tweet?text=x">tweet</a>
    <a href="https://www.tiktok.com/@richbiz">TT</a>
    <a href="https://www.tiktok.com/tag/busan">tag</a>
    <a href="https://blog.naver.com/richbiz">blog (not tracked)</a>
  </body></html>`);
  const socials = extractSocials($, 'https://richbiz.com/');
  assert.deepEqual(socials.instagram, ['https://instagram.com/richbiz']);
  assert.deepEqual(socials.facebook, ['https://facebook.com/richbiz']);
  assert.deepEqual(socials.linkedin, ['https://linkedin.com/company/rich-biz']);
  assert.deepEqual(socials.youtube, ['https://youtube.com/@richbiz']);
  assert.deepEqual(socials.x, ['https://x.com/richbiz']);
  assert.deepEqual(socials.tiktok, ['https://tiktok.com/@richbiz']);
});

test('extractJsonLd parses @graph/arrays, reports invalid blocks and detects LocalBusiness types', () => {
  const $ = load(`<html><head>
    <script type="application/ld+json">
      {"@context":"https://schema.org","@graph":[
        {"@type":"Organization","name":"Rich Biz","email":"press@richbiz.com","telephone":"031-777-8000"},
        {"@type":["Dentist","LocalBusiness"],"name":"Kim Dental"}
      ]}
    </script>
    <script type="application/ld+json">{ this is not json</script>
    <script type="application/ld+json">{"@type":"WebSite","url":"https://x.com"}</script>
  </head></html>`);
  const jl = extractJsonLd($);
  assert.equal(jl.count, 3);
  assert.equal(jl.validCount, 2);
  assert.equal(jl.invalidCount, 1);
  assert.deepEqual(jl.types, ['Organization', 'Dentist', 'LocalBusiness', 'WebSite']);
  assert.equal(jl.hasLocalBusinessSchema, true);
  assert.equal(jl.hasOrganizationSchema, true);
  assert.deepEqual(jl.emails, ['press@richbiz.com']);
  assert.deepEqual(jl.phones, ['0317778000']);
});

test('extractForms distinguishes contact forms from newsletter and login forms', () => {
  const $ = load(`<html><body>
    <form action="/contact" method="post">
      <input type="text" name="name"><input type="email" name="email"><textarea name="message"></textarea>
    </form>
    <form class="newsletter"><input type="email" name="email"><button>Subscribe to our newsletter</button></form>
    <form action="/login"><input type="email" name="email"><input type="password" name="password"></form>
  </body></html>`);
  const forms = extractForms($);
  assert.equal(forms.forms, 3);
  assert.equal(forms.contactForms, 1);
  assert.equal(forms.newsletterForms, 1);
  assert.equal(forms.hasContactForm, true);
  assert.equal(forms.hasNewsletterForm, true);
});

test('findContactPages picks same-origin contact/about pages with contact pages first', () => {
  const $ = load(`<html><body>
    <a href="/about">About us</a>
    <a href="/contact">Contact</a>
    <a href="/contact">Contact (duplicate)</a>
    <a href="https://other-site.com/contact">External contact</a>
    <a href="/brochure.pdf">Contact brochure PDF</a>
    <a href="/logout">Logout</a>
    <a href="#contact">Jump link</a>
    <a href="mailto:hi@shop.com">Email</a>
  </body></html>`);
  const pages = findContactPages($, 'https://shop.com/', 2);
  assert.deepEqual(pages, ['https://shop.com/contact', 'https://shop.com/about']);
  assert.deepEqual(findContactPages($, 'https://shop.com/', 0), []);
});
