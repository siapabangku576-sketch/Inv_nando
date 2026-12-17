import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker.js';
import { handleApprovalApi } from '../cloudflare/approvalHandler.js';
import {
  buildSecurityHeaders,
  isAllowedRequestOrigin,
  isForbiddenStaticPath,
} from '../cloudflare/security.js';
import { sanitizeImageDataUrl, toCSV } from '../src/utils/format.js';

const MOCK_ENV = {
  SUPABASE_URL: 'https://mock.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_mock',
  SUPABASE_SECRET_KEY: 'sb_secret_mock',
  ASSETS: {
    async fetch() {
      return new Response('<!doctype html><html><body>ok</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
  },
};

test('Security Hardening: Anti-Takeover, Anti-CSRF, Anti-XSS, Headers & Anti-Phishing', async (t) => {
  await t.test('1. Worker attaches strict CSP, HSTS, X-Frame-Options, X-Robots-Tag on HTML & serves robots.txt', async () => {
    const htmlRes = await worker.fetch(new Request('https://iphonehome.store/'), MOCK_ENV, {});
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(htmlRes.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(htmlRes.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
    assert.match(htmlRes.headers.get('Strict-Transport-Security') || '', /max-age=31536000/);
    assert.match(htmlRes.headers.get('Content-Security-Policy') || '', /script-src 'self'/);
    assert.match(htmlRes.headers.get('Content-Security-Policy') || '', /form-action 'self'/);
    assert.match(htmlRes.headers.get('Content-Security-Policy') || '', /frame-ancestors 'none'/);

    const robotsRes = await worker.fetch(new Request('https://iphonehome.store/robots.txt'), MOCK_ENV, {});
    assert.equal(robotsRes.status, 200);
    assert.match(await robotsRes.text(), /Disallow: \//);

    const secRes = await worker.fetch(new Request('https://iphonehome.store/.well-known/security.txt'), MOCK_ENV, {});
    assert.equal(secRes.status, 200);
    assert.match(await secRes.text(), /Canonical: https:\/\/iphonehome\.store\/\.well-known\/security\.txt/);
  });

  await t.test('2. Blocks sensitive paths (.env, *.sql, /supabase/*, server.mjs, traversal)', async () => {
    for (const p of [
      '/.env',
      '/supabase/SETUP_ALL_IN_ONE.sql',
      '/supabase/LOCK_ANTI_WIPE.sql',
      '/server.mjs',
      '/package.json',
      '/wrangler.jsonc',
      '/cloudflare/worker.js',
      '/../.env',
    ]) {
      assert.equal(isForbiddenStaticPath(p), true, `Expected ${p} to be blocked`);
      const res = await worker.fetch(new Request(`https://iphonehome.store${p}`), MOCK_ENV, {});
      assert.equal(res.status, 403, `Expected 403 for ${p}`);
    }
  });

  await t.test('3. Blocks cross-origin CSRF POST requests from external domains', async () => {
    assert.equal(
      isAllowedRequestOrigin({
        method: 'POST',
        originHeader: 'https://evil-phishing.example',
        requestHost: 'iphonehome.store',
        requestProtocol: 'https:',
      }),
      false
    );
    const res = await worker.fetch(
      new Request('https://iphonehome.store/api/supabase/admin-update-user', {
        method: 'POST',
        headers: { Origin: 'https://evil-phishing.example', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'master@iphonehome.store', password: 'hacked' }),
      }),
      MOCK_ENV,
      {}
    );
    assert.equal(res.status, 403);
  });

  await t.test('4. Blocks unauthenticated POST /api/supabase/admin-update-user and GET /api/supabase/health', async () => {
    const updRes = await worker.fetch(
      new Request('https://iphonehome.store/api/supabase/admin-update-user', {
        method: 'POST',
        headers: { Origin: 'https://iphonehome.store', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'master@iphonehome.store', password: 'hacked', role: 'owner' }),
      }),
      MOCK_ENV,
      {}
    );
    assert.equal(updRes.status, 401);

    const healthRes = await worker.fetch(
      new Request('https://iphonehome.store/api/supabase/health'),
      MOCK_ENV,
      {}
    );
    assert.equal(healthRes.status, 401);
  });

  await t.test('5. Blocks non-Master staff from modifying another account via admin-update-user', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('/auth/v1/user')) {
        return new Response(
          JSON.stringify({ id: 'staff-uuid-1', email: 'staff@iphonehome.store', user_metadata: { role: 'staff' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/rest/v1/app_user_profiles')) {
        return new Response(
          JSON.stringify([{ id: 'staff-uuid-1', role: 'staff', display_name: 'Staff' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const res = await worker.fetch(
        new Request('https://iphonehome.store/api/supabase/admin-update-user', {
          method: 'POST',
          headers: {
            Origin: 'https://iphonehome.store',
            Authorization: 'Bearer staff-jwt',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ currentEmail: 'master@iphonehome.store', password: 'hacked', role: 'owner' }),
        }),
        MOCK_ENV,
        {}
      );
      assert.equal(res.status, 403);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test('6. Unauthenticated forgot-password NEVER overwrites password even if requirePasswordApproval=false', async () => {
    const origFetch = globalThis.fetch;
    let adminPasswordPutCalled = false;
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      const m = (opts.method || 'GET').toUpperCase();
      if (u.includes('/auth/v1/admin/users?')) {
        return new Response(
          JSON.stringify({ users: [{ id: 'owner-1', email: 'master@iphonehome.store', user_metadata: { role: 'owner' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/auth/v1/admin/users/owner-1') && m === 'PUT') {
        adminPasswordPutCalled = true;
        return new Response(JSON.stringify({ id: 'owner-1' }), { status: 200 });
      }
      if (u.includes('/rest/v1/istock_cloud_state') && m === 'GET') {
        return new Response(
          JSON.stringify([{ state_json: { policy: { registrationEnabled: true, requirePasswordApproval: false }, requests: [] } }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 201 });
    };
    try {
      const res = await handleApprovalApi({
        method: 'POST',
        urlPath: '/api/auth/request-password-change',
        authHeader: '',
        body: { email: 'master@iphonehome.store', newPassword: 'attacker-password', source: 'login' },
        sbUrl: 'https://mock.supabase.co',
        sbPub: 'sb_pub',
        sbSecret: 'sb_sec',
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.pending, true);
      assert.equal(adminPasswordPutCalled, false);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test('7. sanitizeImageDataUrl blocks XSS/SVG/javascript URLs and toCSV neutralizes formula injection', () => {
    assert.equal(sanitizeImageDataUrl('javascript:alert(1)'), '');
    assert.equal(sanitizeImageDataUrl('data:image/svg+xml;base64,PHN2Zy8+'), '');
    assert.equal(sanitizeImageDataUrl('data:image/png;base64,abc" onerror="alert(1)'), '');
    assert.equal(
      sanitizeImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
      'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    );

    const csv = toCSV(['Nama', 'Nominal'], [['=CMD|calc', 1500000]]);
    assert.match(csv, /'=CMD\|calc/);
    assert.ok(buildSecurityHeaders({ isHttps: true })['Content-Security-Policy'].includes("object-src 'none'"));
  });
});
