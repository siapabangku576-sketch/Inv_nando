// Shared Security Headers, Anti-CSRF Origin Validation, Rate Limiting & Safe Robots/Security Routes
// Used by BOTH Cloudflare Worker (cloudflare/worker.js) and local server (server.mjs).

export function buildCspHeader({ isHttps = true } = {}) {
  const directives = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://*.supabase.co",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  if (isHttps) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

export function buildSecurityHeaders({ isHttps = true, isApi = false } = {}) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Permitted-Cross-Domain-Policies': 'none',
  };
  if (isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains; preload';
  }
  if (!isApi) {
    headers['Content-Security-Policy'] = buildCspHeader({ isHttps });
  } else {
    headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'";
  }
  return headers;
}

export function applySecurityHeaders(headersObj, opts = {}) {
  const sec = buildSecurityHeaders(opts);
  for (const [k, v] of Object.entries(sec)) {
    headersObj.set(k, v);
  }
  return headersObj;
}

/**
 * Block cross-site CSRF POSTs when an Origin header is present and does not match this host's origin.
 */
export function isAllowedRequestOrigin({ method, originHeader, requestHost, requestProtocol = 'https:' }) {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const origin = String(originHeader || '').trim();
  if (!origin) return true; // Non-browser / same-origin fetch without Origin header
  try {
    const parsed = new URL(origin);
    const expectedHost = String(requestHost || '').toLowerCase();
    if (parsed.host.toLowerCase() === expectedHost) return true;
    // Allow local dev loopback equivalence
    if (
      requestProtocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
      ['localhost', '127.0.0.1'].includes(expectedHost.split(':')[0])
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Block sensitive paths that must NEVER be served publicly (dotfiles, SQL schemas, tests, server code).
 */
export function isForbiddenStaticPath(urlPath) {
  const raw = String(urlPath || '');
  const clean = raw.toLowerCase();
  // Allow RFC 9116 /.well-known/security.txt explicitly
  if (clean === '/.well-known/security.txt') return false;
  if (clean.includes('..') || clean.includes('\\') || clean.includes('\0')) return true;
  const segments = clean.split('/').filter(Boolean);
  if (segments.some((seg) => seg.startsWith('.'))) return true;
  if (
    clean.endsWith('.sql') ||
    clean.endsWith('.env') ||
    clean.endsWith('.map') ||
    clean.endsWith('.bak') ||
    clean.endsWith('.log') ||
    clean.startsWith('/supabase/') ||
    clean.startsWith('/cloudflare/') ||
    clean.startsWith('/scripts/') ||
    clean.startsWith('/tests/') ||
    clean === '/server.mjs' ||
    clean === '/package.json' ||
    clean === '/package-lock.json' ||
    clean === '/wrangler.jsonc'
  ) {
    return true;
  }
  return false;
}

// Lightweight per-isolate sliding-window rate limiter for public auth submission routes
const rateBuckets = new Map();

export function checkPublicRateLimit(key, { maxRequests = 12, windowMs = 10 * 60 * 1000 } = {}) {
  const now = Date.now();
  const bucketKey = String(key || 'anon');
  const existing = rateBuckets.get(bucketKey) || [];
  const fresh = existing.filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxRequests) {
    rateBuckets.set(bucketKey, fresh);
    return { allowed: false, retryAfterSec: Math.ceil((windowMs - (now - fresh[0])) / 1000) };
  }
  fresh.push(now);
  rateBuckets.set(bucketKey, fresh);
  // Keep map bounded
  if (rateBuckets.size > 1000) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey) rateBuckets.delete(oldestKey);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export const ROBOTS_TXT_BODY = [
  '# Private internal store inventory & accounting portal',
  'User-agent: *',
  'Disallow: /',
  '',
].join('\n');

export function buildSecurityTxtBody(host = 'istock.siapabangku576.workers.dev') {
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  return [
    `Canonical: https://${host}/.well-known/security.txt`,
    'Preferred-Languages: id, en',
    `Expires: ${expires}`,
    '# Private internal retail ERP application — not affiliated with Apple Inc.',
    '',
  ].join('\n');
}
