/**
 * Public business contact / social / structure extractors.
 *
 * Only information the business itself publishes on its own pages is read:
 * mailto:/tel: links, visible page text, JSON-LD blocks, social profile links.
 * No external services, no personal-data guessing.
 */

const ASSET_TLDS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'css', 'js', 'mjs', 'map', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'eot',
  'pdf', 'zip', 'mp4', 'mp3', 'avif', 'bmp', 'tif', 'tiff', 'webm', 'xml', 'json', 'html', 'htm', 'txt', 'php', 'asp', 'jsp',
]);

const PLACEHOLDER_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'example.edu', 'domain.com', 'yourdomain.com', 'yoursite.com', 'your-website.com',
  'website.com', 'email.com', 'test.com', 'sample.com', 'company.com', 'mysite.com', 'sitename.com', 'placeholder.com', 'site.com',
  'yourcompany.com', 'yourbusiness.com', 'mydomain.com', 'domain.tld', 'site.tld', 'name.com',
]);

const PLACEHOLDER_LOCALS = new Set([
  'yourname', 'your.name', 'your', 'name', 'username', 'user', 'email', 'you', 'firstname', 'lastname', 'first.last', 'john',
  'jane', 'john.doe', 'johndoe', 'test', 'sample', 'fullname', 'name.surname', 'your-email', 'youremail', 'yournamehere',
  'user.name', 'firstname.lastname', 'name@', 'someone', 'somebody', 'abc',
]);

const EMAIL_RE =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}(?![A-Za-z0-9-])/g;

/** True when the address looks like a real, usable business email. */
export function isValidBusinessEmail(raw) {
  const email = String(raw ?? '').trim().toLowerCase();
  if (!email || email.length > 254) return false;
  if (!/^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(email)) {
    return false;
  }
  const at = email.indexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const tld = domain.slice(domain.lastIndexOf('.') + 1);

  if (local.length > 64 || local.includes('..')) return false;
  if (ASSET_TLDS.has(tld)) return false; // logo@2x.png, icon@3x.webp, sprite@2x.svg ...
  if (['tld', 'example', 'invalid', 'localhost', 'test', 'local', 'internal'].includes(tld)) return false;
  if (PLACEHOLDER_DOMAINS.has(domain)) return false;
  if (domain === 'sentry.io' || domain.endsWith('.sentry.io') || domain.endsWith('.wixpress.com')) return false;
  if (PLACEHOLDER_LOCALS.has(local)) return false;
  if (/^[0-9a-f]{24,}$/.test(local)) return false; // hashed identifiers
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(local)) return false; // UUID
  if (/^(?:noreply|no-reply|donotreply|do-not-reply|postmaster|abuse|webmaster)$/.test(local)) return false; // not usable for outreach
  return true;
}

/** Visible page text with script/style/noscript/svg removed. */
export function visibleText($) {
  const root = $('body').length ? $('body').clone() : $.root().clone();
  root.find('script, style, noscript, template, svg').remove();
  return root.text().replace(/\s+/g, ' ').trim();
}

/**
 * Extract public business emails from mailto: links and visible text.
 * mailto: addresses rank first, then those found in text. Deduplicated.
 * @returns {string[]}
 */
export function extractEmails($) {
  const found = new Map(); // email -> priority

  const add = (raw, priority) => {
    let value = String(raw ?? '').trim();
    if (!value) return;
    value = value.replace(/^mailto:/i, '');
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep raw */
    }
    value = value.split('?')[0];
    for (const part of value.split(/[,;]/)) {
      const addr = part.trim().replace(/^<|>$/g, '').toLowerCase();
      if (!isValidBusinessEmail(addr)) continue;
      if (!found.has(addr) || priority < found.get(addr)) found.set(addr, priority);
    }
  };

  $('a[href]').each((_, el) => {
    const href = String($(el).attr('href') ?? '').trim();
    if (/^mailto:/i.test(href)) add(href, 1);
  });

  const text = visibleText($);
  EMAIL_RE.lastIndex = 0;
  let m;
  while ((m = EMAIL_RE.exec(text)) !== null) {
    const before = text.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
    if (/(?:example|sample|placeholder)\s*[:：]\s*$/i.test(before)) continue;
    add(m[0], 2);
  }

  return [...found.entries()].sort((a, b) => a[1] - b[1]).map(([email]) => email);
}

/* -------------------------------------------------------------------------- */
/* Phone numbers                                                              */
/* -------------------------------------------------------------------------- */

const PHONE_PATTERNS = [
  // International: +1 415-555-0132, +82 2-123-4567, +44 (0)20 7946 0958
  { kind: 'intl', re: /(?<![\d+])\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d(?:[\s.-]?\d){6,12}(?!\d)/g },
  // Korean landline / mobile: 02-1234-5678, 031-123-4567, 010-1234-5678
  { kind: 'kr', re: /(?<![\d-])0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}(?![\d-])/g },
  // Korean representative / toll-free: 1588-1234, 1899-1234
  { kind: 'kr-tollfree', re: /(?<![\d-])1[5-9]\d{2}[-.\s]\d{4}(?![\d-])/g },
  // North American style: (415) 555-0132 or 415-555-0132 or 415.555.0132
  { kind: 'na', re: /(?<![\d-])\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}(?![\d-])/g },
];

/**
 * Normalize a phone-like string to digits (international numbers keep a leading +).
 * Returns null when it does not look like a phone number (dates, registration numbers, too short/long).
 */
export function normalizePhone(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/^tel:/i, '');
  try {
    s = decodeURIComponent(s);
  } catch {
    /* keep raw */
  }
  s = s.trim();
  if (!s) return null;
  // Dates like 2026-12-27 and Korean business registration numbers 123-45-67890 are not phones.
  if (/^\s*(?:19|20)\d{2}[-./](?:0?[1-9]|1[0-2])[-./](?:0?[1-9]|[12]\d|3[01])\s*$/.test(s)) return null;
  if (/^\s*\d{3}\s*-\s*\d{2}\s*-\s*\d{5}\s*$/.test(s)) return null;

  const plus = s.startsWith('+');
  const digits = s.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  if (plus) return `+${digits}`;
  if (digits.length > 12) return null;
  if (/^(19|20)\d{6}$/.test(digits)) return null;
  if (/^0{5,}/.test(digits)) return null;
  return digits;
}

/**
 * Extract phones from tel: links first, then from visible text.
 * @returns {string[]} normalized phone numbers, deduplicated
 */
export function extractPhones($) {
  const found = new Map(); // canonical -> priority
  const add = (raw, priority) => {
    const norm = normalizePhone(raw);
    if (!norm) return;
    if (!found.has(norm) || priority < found.get(norm)) found.set(norm, priority);
  };

  $('a[href]').each((_, el) => {
    const href = String($(el).attr('href') ?? '').trim();
    if (/^tel:/i.test(href)) add(href, 1);
  });

  let working = visibleText($);
  for (const { kind, re } of PHONE_PATTERNS) {
    re.lastIndex = 0;
    const spans = [];
    let m;
    while ((m = re.exec(working)) !== null) {
      const before = working.slice(Math.max(0, m.index - 16), m.index).toLowerCase();
      if (/fax|팩스/.test(before)) continue;
      const prev = m.index > 0 ? working[m.index - 1] : '';
      if (kind !== 'intl' && /[0-9A-Za-z]/.test(prev)) continue;
      spans.push([m.index, m.index + m[0].length]);
      add(m[0], kind === 'intl' ? 2 : 3);
    }
    // Blank matched spans so shorter patterns cannot re-match part of a longer number.
    if (spans.length) {
      const chars = working.split('');
      for (const [start, end] of spans) {
        for (let i = start; i < end; i += 1) chars[i] = ' ';
      }
      working = chars.join('');
    }
  }

  return [...found.entries()].sort((a, b) => a[1] - b[1]).map(([phone]) => phone);
}

/* -------------------------------------------------------------------------- */
/* Social profiles                                                            */
/* -------------------------------------------------------------------------- */

const HOST_ALIASES = {
  'm.facebook.com': 'facebook.com',
  'fb.com': 'facebook.com',
  'www.facebook.com': 'facebook.com',
  'www.instagram.com': 'instagram.com',
  'www.linkedin.com': 'linkedin.com',
  'www.youtube.com': 'youtube.com',
  'youtu.be': 'youtube.com',
  'www.twitter.com': 'x.com',
  'twitter.com': 'x.com',
  'mobile.twitter.com': 'x.com',
  'www.x.com': 'x.com',
  'www.tiktok.com': 'tiktok.com',
};

const SOCIAL_RULES = {
  instagram: {
    hosts: ['instagram.com'],
    reject: [/^\/(?:p|reel|reels|explore|accounts|stories|tv|direct|developer|about|legal|privacy|terms|emails|challenge)(?:\/|$)/i, /^\/?$/],
  },
  facebook: {
    hosts: ['facebook.com'],
    reject: [
      /^\/(?:sharer|sharer\.php|share|share\.php|dialog|plugins|login|login\.php|help|policies|policy\.php|groups|events|watch|marketplace|photo|photos|permalink\.php|story\.php|video|videos|reel|reels|tr)(?:\/|$|\?)/i,
      /^\/?$/,
    ],
  },
  linkedin: {
    hosts: ['linkedin.com'],
    reject: [/^\/(?:shareArticle|sharing|cws\/share|feed|jobs|learning|posts|pulse|login|signup|help|emails)(?:\/|$)/i, /^\/?$/],
    require: [/^\/(?:in|company|school|showcase)\//i],
  },
  youtube: {
    hosts: ['youtube.com'],
    reject: [/^\/(?:watch|results|embed|shorts|live|playlist|feed|attribution_link|redirect|about|t)(?:\/|$)/i, /^\/?$/],
    require: [/^\/(?:@|channel\/|c\/|user\/)/i],
  },
  x: {
    hosts: ['x.com'],
    reject: [/^\/(?:home|explore|i|intent|share|search|settings|login|signup|logout|hashtag|messages|notifications|tos|privacy|account)(?:\/|$)/i, /^\/?$/],
  },
  tiktok: {
    hosts: ['tiktok.com'],
    reject: [/^\/(?:tag|discover|music|foryou|following|live|upload|share|embed|search)(?:\/|$)/i, /^\/?$/],
    require: [/^\/@[^/]+/i],
  },
};

export function emptySocials() {
  return { instagram: [], facebook: [], linkedin: [], youtube: [], x: [], tiktok: [] };
}

/**
 * Extract social profile links (Instagram, Facebook, LinkedIn, YouTube, X, TikTok).
 * Share/intent/widget URLs and post links are filtered out; results are canonicalized.
 *
 * @returns {{instagram: string[], facebook: string[], linkedin: string[], youtube: string[], x: string[], tiktok: string[]}}
 */
export function extractSocials($, baseUrl) {
  const result = emptySocials();
  const seen = new Set();

  $('a[href]').each((_, el) => {
    const href = String($(el).attr('href') ?? '').trim();
    if (!href || href.startsWith('#') || /^(?:javascript|data|mailto|tel):/i.test(href)) return;
    let u;
    try {
      u = new URL(href, baseUrl);
    } catch {
      return;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    const host = u.hostname.toLowerCase();
    const canonicalHost = HOST_ALIASES[host] || host;
    const platform = Object.keys(SOCIAL_RULES).find((key) => SOCIAL_RULES[key].hosts.includes(canonicalHost));
    if (!platform) return;

    const rules = SOCIAL_RULES[platform];
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    if (rules.reject.some((re) => re.test(pathname))) return;
    if (rules.require && !rules.require.some((re) => re.test(`${pathname}`))) return;

    let url = `https://${canonicalHost}${pathname === '/' ? '' : pathname}`;
    if (platform === 'facebook' && /^\/profile\.php$/i.test(pathname)) {
      const id = u.searchParams.get('id');
      if (!id) return;
      url += `?id=${encodeURIComponent(id)}`;
    }
    if (seen.has(url)) return;
    seen.add(url);
    result[platform].push(url);
  });

  return result;
}

/* -------------------------------------------------------------------------- */
/* JSON-LD                                                                    */
/* -------------------------------------------------------------------------- */

const LOCAL_BUSINESS_RE =
  /(?:LocalBusiness|AutomotiveBusiness|AutoRepair|AutoWash|EntertainmentBusiness|FinancialService|FoodEstablishment|HealthAndBeautyBusiness|HomeAndConstructionBusiness|HospitalityBusiness|LegalService|LodgingBusiness|MedicalBusiness|ProfessionalService|RealEstateAgent|SportsActivityLocation|Store|Dentist|Physician|AccountingService|Attorney|Electrician|Plumber|HVACBusiness|GeneralContractor|RoofingContractor|Locksmith|MovingCompany|HousePainter|BeautySalon|HairSalon|NailSalon|DaySpa|ExerciseGym|Restaurant|CafeOrCoffeeShop|BarOrPub|Bakery|GroceryStore|ClothingStore|Florist|HardwareStore|BookStore|PetStore|VeterinaryCare|TravelAgency|ChildCare|DryCleaningOrLaundry|InternetCafe|SelfStorage|ShoppingCenter|TouristInformationCenter|RadioStation)$/;

/**
 * Parse every <script type="application/ld+json"> block.
 * @returns {{count: number, validCount: number, invalidCount: number, types: string[], emails: string[], phones: string[], hasLocalBusinessSchema: boolean, hasOrganizationSchema: boolean}}
 */
export function extractJsonLd($) {
  const types = [];
  const typeSet = new Set();
  const emails = [];
  const phones = [];
  let count = 0;
  let validCount = 0;
  let invalidCount = 0;

  const walk = (node) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const rawType = node['@type'];
    for (const t of Array.isArray(rawType) ? rawType : rawType ? [rawType] : []) {
      if (typeof t !== 'string') continue;
      const clean = t.replace(/^https?:\/\/schema\.org\//i, '').trim();
      if (clean && !typeSet.has(clean)) {
        typeSet.add(clean);
        types.push(clean);
      }
    }
    if (typeof node.email === 'string') emails.push(node.email.replace(/^mailto:/i, ''));
    if (typeof node.telephone === 'string') phones.push(node.telephone);
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') walk(value);
    }
  };

  $('script[type="application/ld+json"]').each((_, el) => {
    count += 1;
    const raw = $(el)
      .text()
      .trim()
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .trim();
    if (!raw) {
      invalidCount += 1;
      return;
    }
    try {
      const data = JSON.parse(raw);
      validCount += 1;
      walk(data);
    } catch {
      invalidCount += 1;
    }
  });

  return {
    count,
    validCount,
    invalidCount,
    types,
    emails: [...new Set(emails.filter((e) => isValidBusinessEmail(e)).map((e) => e.toLowerCase()))],
    phones: [...new Set(phones.map((p) => normalizePhone(p)).filter(Boolean))],
    hasLocalBusinessSchema: types.some((t) => LOCAL_BUSINESS_RE.test(t)),
    hasOrganizationSchema: types.some((t) => /^(?:Organization|Corporation|NGO|EducationalOrganization|GovernmentOrganization)$/i.test(t)),
  };
}

/* -------------------------------------------------------------------------- */
/* Forms                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Detect contact and newsletter forms.
 * @returns {{forms: number, contactForms: number, newsletterForms: number, hasContactForm: boolean, hasNewsletterForm: boolean}}
 */
export function extractForms($) {
  let forms = 0;
  let contactForms = 0;
  let newsletterForms = 0;

  $('form').each((_, el) => {
    forms += 1;
    const form = $(el);
    const action = String(form.attr('action') ?? '').toLowerCase();
    const formHtml = String(form.html() ?? '').toLowerCase();
    const formText = form.text().toLowerCase();

    let hasEmail = false;
    let hasMessage = false;
    let hasName = false;
    let hasPassword = false;

    form.find('input, textarea, select').each((__, inp) => {
      const tag = (inp.tagName || inp.name || '').toLowerCase();
      const type = String($(inp).attr('type') ?? '').toLowerCase();
      const meta = `${$(inp).attr('name') ?? ''} ${$(inp).attr('id') ?? ''} ${$(inp).attr('placeholder') ?? ''}`.toLowerCase();
      if (type === 'password') hasPassword = true;
      if (type === 'email' || /e-?mail|메일|이메일/.test(meta)) hasEmail = true;
      if (tag === 'textarea' || /message|msg|content|inquiry|enquiry|question|comment|문의|내용|상담/.test(meta)) hasMessage = true;
      if (/name|이름|성명|company|회사/.test(meta)) hasName = true;
    });

    const newsletterHint = /newsletter|subscribe|구독|뉴스레터/.test(`${action} ${formHtml.slice(0, 2000)} ${formText}`);
    const contactHint = /contact|문의|상담|inquiry|enquiry|get-?in-?touch/.test(`${action} ${formText}`);

    if (hasPassword) return; // login / signup form
    if (newsletterHint && !hasMessage && !contactHint) newsletterForms += 1;
    else if (hasMessage || (hasEmail && (hasName || hasMessage)) || contactHint || action.startsWith('mailto:')) contactForms += 1;
  });

  return {
    forms,
    contactForms,
    newsletterForms,
    hasContactForm: contactForms > 0,
    hasNewsletterForm: newsletterForms > 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Contact / About page discovery                                             */
/* -------------------------------------------------------------------------- */

const CONTACT_PATH_RE =
  /(?:^|\/)(?:contact|contact-us|contactus|contact_us|contacto|kontakt|about|about-us|aboutus|about_us|company|team|support|help|location|locations|find-us|visit|hours|contact\.html|연락처|연락|문의|상담|고객센터|오시는길|회사소개|소개|찾아오시는길)(?:\/|\.html?|\.php|\.asp|\.aspx|\.jsp|$)/i;

const CONTACT_TEXT_RE = /^(?:contact(?:\s+us)?|get\s+in\s+touch|about(?:\s+us)?|our\s+team|find\s+us|visit\s+us|문의(?:하기)?|연락처|고객센터|상담|회사\s*소개|오시는\s*길|찾아오시는\s*길|소개)$/i;

const CONTACT_BLOCKLIST_RE = /(?:logout|log-out|signout|sign-out|login|log-in|signin|sign-in|cart|checkout|account|wp-login|wp-admin|search|tag\/|category\/|privacy|terms|policy|cookie)/i;

const NON_PAGE_EXT_RE = /\.(?:pdf|jpe?g|png|gif|webp|svg|ico|css|js|zip|mp4|mp3|docx?|xlsx?|pptx?|xml|json)$/i;

function siteKey(hostname) {
  return hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Find up to `max` internal Contact/About pages linked from the page.
 * @returns {string[]} absolute URLs, most relevant first
 */
export function findContactPages($, baseUrl, max = 1) {
  if (!max || max <= 0) return [];
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const baseKey = siteKey(base.hostname);
  const homeNoHash = `${base.pathname.replace(/\/+$/, '') || '/'}`;
  const candidates = [];
  const seen = new Set();

  $('a[href]').each((index, el) => {
    const href = String($(el).attr('href') ?? '').trim();
    if (!href || href.startsWith('#') || /^(?:javascript|mailto|tel|data):/i.test(href)) return;
    let u;
    try {
      u = new URL(href, base);
    } catch {
      return;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    if (siteKey(u.hostname) !== baseKey) return;
    u.hash = '';
    const pathNoSlash = u.pathname.replace(/\/+$/, '') || '/';
    if (pathNoSlash === homeNoHash && !u.search) return; // same as homepage
    if (NON_PAGE_EXT_RE.test(u.pathname)) return;
    if (CONTACT_BLOCKLIST_RE.test(u.pathname)) return;

    const linkText = String($(el).text() ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    const inPath = CONTACT_PATH_RE.test(u.pathname);
    const inText = linkText.length > 0 && linkText.length <= 40 && CONTACT_TEXT_RE.test(linkText);
    if (!inPath && !inText) return;

    const key = `${u.origin}${u.pathname}${u.search}`;
    if (seen.has(key)) return;
    seen.add(key);
    let score = 0;
    if (/contact|문의|연락|상담|고객센터/i.test(`${u.pathname} ${linkText}`)) score += 10;
    if (/about|회사|소개|team|company/i.test(`${u.pathname} ${linkText}`)) score += 5;
    if (inText) score += 2;
    candidates.push({ url: key, score, index });
  });

  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  return candidates.slice(0, max).map((c) => c.url);
}
