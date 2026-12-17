// Cloudflare Worker for iStock: Static Assets + Secure Supabase Admin Bridge
// Environment Variables (set via Cloudflare Dashboard or `wrangler secret put`):
// - SUPABASE_URL
// - SUPABASE_PUBLISHABLE_KEY
// - SUPABASE_SECRET_KEY (keep as encrypted Secret!)

import { handleApprovalApi, verifyCaller, verifyMaster } from './approvalHandler.js';
import { handleBackupSyncApi } from './backupHandler.js';
import {
  applySecurityHeaders,
  buildSecurityHeaders,
  buildSecurityTxtBody,
  checkPublicRateLimit,
  isAllowedRequestOrigin,
  isForbiddenStaticPath,
  ROBOTS_TXT_BODY,
} from './security.js';

function jsonResponse(data, status = 200, { isHttps = true } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildSecurityHeaders({ isHttps, isApi: true }),
    },
  });
}

function normalizeUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

async function handleApi(request, env, urlPath, ctx = null) {
  const urlObj = new URL(request.url);
  const isHttps = urlObj.protocol === 'https:';
  const sbUrl = normalizeUrl(env.SUPABASE_URL);
  const sbPub = String(env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const sbSecret = String(env.SUPABASE_SECRET_KEY || '').trim();

  // Anti-CSRF Origin validation for all state-changing API calls
  if (
    !isAllowedRequestOrigin({
      method: request.method,
      originHeader: request.headers.get('Origin') || '',
      requestHost: urlObj.host,
      requestProtocol: urlObj.protocol,
    })
  ) {
    return jsonResponse({ error: 'Origin permintaan tidak diizinkan.' }, 403, { isHttps });
  }

  // Rate limit public unauthenticated auth submission endpoints
  if (
    request.method === 'POST' &&
    (urlPath === '/api/auth/request-registration' || urlPath === '/api/auth/request-password-change')
  ) {
    const clientIp = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
    const rl = checkPublicRateLimit(`${urlPath}:${clientIp}`, { maxRequests: 12, windowMs: 10 * 60 * 1000 });
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Terlalu banyak permintaan dalam waktu singkat. Silakan coba lagi beberapa menit lagi.' },
        429,
        { isHttps }
      );
    }
  }

  if (request.method === 'GET' && urlPath === '/api/config') {
    return jsonResponse(
      {
        mode: sbUrl && sbPub ? 'supabase' : 'local',
        supabaseUrl: sbUrl,
        supabaseAnonKey: sbPub,
      },
      200,
      { isHttps }
    );
  }

  if (!sbUrl || !sbSecret) {
    return jsonResponse(
      { error: 'SUPABASE_URL atau SUPABASE_SECRET_KEY belum dikonfigurasi di Cloudflare Worker Secrets.' },
      503,
      { isHttps }
    );
  }

  // Handle Protected Cloud Sync & Rolling Backup Snapshot routes
  if (
    urlPath === '/api/supabase/sync-push' ||
    urlPath === '/api/supabase/sync-pull' ||
    urlPath === '/api/supabase/backups' ||
    urlPath.startsWith('/api/supabase/backups/')
  ) {
    try {
      const urlObj = new URL(request.url);
      const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
      const result = await handleBackupSyncApi({
        method: request.method,
        urlPath,
        authHeader: request.headers.get('Authorization') || '',
        body,
        query: urlObj.searchParams,
        sbUrl,
        sbPub,
        sbSecret,
        waitUntil: ctx && typeof ctx.waitUntil === 'function' ? (p) => ctx.waitUntil(p) : null,
      });
      if (result) return jsonResponse(result.data, result.status);
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  }

  // Handle Master Approval Policy & Account/Password Request routes
  if (
    urlPath.startsWith('/api/auth/') ||
    urlPath === '/api/supabase/approvals' ||
    urlPath === '/api/supabase/approval-policy' ||
    urlPath === '/api/supabase/approvals/review'
  ) {
    try {
      const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
      const result = await handleApprovalApi({
        method: request.method,
        urlPath,
        authHeader: request.headers.get('Authorization') || '',
        body,
        sbUrl,
        sbPub,
        sbSecret,
      });
      if (result) return jsonResponse(result.data, result.status);
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  }

  if (request.method === 'GET' && urlPath === '/api/supabase/health') {
    try {
      const auth = await verifyCaller(request.headers.get('Authorization') || '', sbUrl, sbPub, sbSecret);
      if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status, { isHttps });

      const [authRes, specRes] = await Promise.all([
        fetch(`${sbUrl}/auth/v1/settings`, { headers: { apikey: sbPub || sbSecret } }),
        fetch(`${sbUrl}/rest/v1/`, { headers: { apikey: sbSecret } }),
      ]);
      const spec = specRes.ok ? await specRes.json() : {};
      const paths = Object.keys(spec.paths || {});
      return jsonResponse(
        {
          ok: authRes.ok && specRes.ok,
          authReady: authRes.ok,
          hasCloudStateTable: paths.includes('/istock_cloud_state'),
          hasProfilesTable: paths.includes('/app_user_profiles'),
        },
        200,
        { isHttps }
      );
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message }, 502, { isHttps });
    }
  }

  if (request.method === 'POST' && urlPath === '/api/supabase/admin-register') {
    try {
      const auth = await verifyMaster(request.headers.get('Authorization') || '', sbUrl, sbPub, sbSecret);
      if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const displayName = String(body.displayName || '').trim() || email.split('@')[0];
      const role = body.role === 'owner' ? 'owner' : 'staff';
      const storeIds = Array.isArray(body.storeIds) ? body.storeIds : [];

      if (!email || password.length < 6) {
        return jsonResponse({ error: 'Email wajib diisi dan password minimal 6 karakter.' }, 400);
      }

      const r = await fetch(`${sbUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          apikey: sbSecret,
          Authorization: `Bearer ${sbSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
          user_metadata: { display_name: displayName, role, store_ids: storeIds },
        }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        return jsonResponse(
          { error: json.msg || json.message || json.error_description || `Gagal membuat akun Supabase (${r.status})` },
          r.status,
          { isHttps }
        );
      }
      await fetch(`${sbUrl}/rest/v1/app_user_profiles?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: sbSecret,
          Authorization: `Bearer ${sbSecret}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: json.id,
          email,
          display_name: displayName,
          role,
          assigned_store_ids: role === 'owner' ? [] : storeIds,
          is_active: true,
        }),
      }).catch(() => {});
      return jsonResponse({ ok: true, id: json.id, email: json.email }, 200, { isHttps });
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  }

  if (request.method === 'POST' && urlPath === '/api/supabase/admin-update-user') {
    try {
      // CRITICAL AUTH GUARD: Must be authenticated! Non-Master may ONLY update their own profile (no role/branch escalation).
      const caller = await verifyCaller(request.headers.get('Authorization') || '', sbUrl, sbPub, sbSecret);
      if (!caller.ok) return jsonResponse({ error: caller.error }, caller.status, { isHttps });
      const callerIsMaster = caller.user.role === 'owner';

      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return jsonResponse({ error: 'Invalid JSON body' }, 400, { isHttps });
      }
      const currentEmail = String(body.currentEmail || body.email || '').trim().toLowerCase();
      const nextEmail = String(body.email || currentEmail).trim().toLowerCase();
      const password = String(body.password || '').trim();
      const displayName = String(body.displayName || '').trim();
      // Only Master can assign or modify role & storeIds
      const role = callerIsMaster ? (body.role === 'owner' ? 'owner' : body.role === 'staff' ? 'staff' : undefined) : undefined;
      const storeIds = callerIsMaster && Array.isArray(body.storeIds) ? body.storeIds : undefined;

      if (!currentEmail && !body.userId) {
        return jsonResponse({ error: 'Email atau ID akun wajib disertakan.' }, 400, { isHttps });
      }
      if (password && password.length < 6) {
        return jsonResponse({ error: 'Password baru minimal 6 karakter.' }, 400, { isHttps });
      }

      const adminHeaders = {
        apikey: sbSecret,
        Authorization: `Bearer ${sbSecret}`,
        'Content-Type': 'application/json',
      };

      let targetId = '';
      if (!callerIsMaster) {
        // Non-Master is strictly locked to updating their OWN authenticated Supabase Auth UUID
        if (body.userId && String(body.userId) !== caller.user.id) {
          return jsonResponse({ error: 'Anda hanya dapat mengubah profil akun Anda sendiri.' }, 403, { isHttps });
        }
        if (currentEmail && currentEmail !== caller.user.email) {
          return jsonResponse({ error: 'Anda hanya dapat mengubah profil akun Anda sendiri.' }, 403, { isHttps });
        }
        targetId = caller.user.id;
      } else if (body.userId && /^[0-9a-f-]{36}$/i.test(String(body.userId))) {
        targetId = String(body.userId);
      } else if (currentEmail) {
        const listRes = await fetch(`${sbUrl}/auth/v1/admin/users?page=1&per_page=200`, { headers: adminHeaders });
        if (listRes.ok) {
          const listJson = await listRes.json().catch(() => ({}));
          const found = (listJson.users || []).find(
            (u) => String(u.email || '').toLowerCase() === currentEmail || String(u.email || '').toLowerCase() === nextEmail
          );
          if (found?.id) targetId = found.id;
        }
      }

      const userMeta = {};
      if (displayName) userMeta.display_name = displayName;
      if (role) userMeta.role = role;
      if (storeIds) userMeta.store_ids = storeIds;

      if (!targetId) {
        if (!callerIsMaster) {
          return jsonResponse({ error: 'Hanya Master yang berwenang membuat akun baru.' }, 403, { isHttps });
        }
        if (!nextEmail || !password) {
          return jsonResponse({ ok: true, synced: false }, 200, { isHttps });
        }
        const createRes = await fetch(`${sbUrl}/auth/v1/admin/users`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            email: nextEmail,
            password,
            email_confirm: true,
            user_metadata: userMeta,
          }),
        });
        const created = await createRes.json().catch(() => ({}));
        if (!createRes.ok) {
          return jsonResponse(
            { error: created.msg || created.message || 'Gagal menyinkronkan akun ke server.' },
            createRes.status,
            { isHttps }
          );
        }
        await fetch(`${sbUrl}/rest/v1/app_user_profiles?on_conflict=id`, {
          method: 'POST',
          headers: { ...adminHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            id: created.id,
            email: created.email || nextEmail,
            display_name: displayName || nextEmail.split('@')[0],
            role: role || 'staff',
            assigned_store_ids: role === 'owner' ? [] : storeIds || [],
            is_active: true,
          }),
        }).catch(() => {});
        return jsonResponse({ ok: true, synced: true, id: created.id, email: created.email }, 200, { isHttps });
      }

      const updatePayload = { email_confirm: true };
      if (nextEmail) updatePayload.email = nextEmail;
      if (password) updatePayload.password = password;
      if (Object.keys(userMeta).length > 0) updatePayload.user_metadata = userMeta;

      const updRes = await fetch(`${sbUrl}/auth/v1/admin/users/${targetId}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify(updatePayload),
      });
      const updated = await updRes.json().catch(() => ({}));
      if (!updRes.ok) {
        return jsonResponse(
          { error: updated.msg || updated.message || 'Gagal memperbarui akun di server.' },
          updRes.status,
          { isHttps }
        );
      }
      const profilePatch = {};
      if (nextEmail) profilePatch.email = nextEmail;
      if (displayName) profilePatch.display_name = displayName;
      if (role) profilePatch.role = role;
      if (storeIds) profilePatch.assigned_store_ids = role === 'owner' ? [] : storeIds;
      if (Object.keys(profilePatch).length > 0) {
        await fetch(`${sbUrl}/rest/v1/app_user_profiles?id=eq.${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify(profilePatch),
        }).catch(() => {});
      }
      return jsonResponse({ ok: true, synced: true, id: updated.id, email: updated.email }, 200, { isHttps });
    } catch (err) {
      return jsonResponse({ error: err.message }, 500, { isHttps });
    }
  }

  return jsonResponse({ error: 'API route not found' }, 404, { isHttps });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isHttps = url.protocol === 'https:';
    let urlPath = '/';
    try {
      urlPath = decodeURIComponent(url.pathname);
    } catch {
      return new Response('Bad Request', {
        status: 400,
        headers: buildSecurityHeaders({ isHttps }),
      });
    }

    // Serve explicit robots.txt & RFC 9116 security.txt for crawler & abuse-scanner clarity
    if (request.method === 'GET' && urlPath === '/robots.txt') {
      return new Response(ROBOTS_TXT_BODY, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          ...buildSecurityHeaders({ isHttps }),
        },
      });
    }
    if (request.method === 'GET' && urlPath === '/.well-known/security.txt') {
      return new Response(buildSecurityTxtBody(url.host), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          ...buildSecurityHeaders({ isHttps }),
        },
      });
    }

    if (urlPath === '/api/config' || urlPath.startsWith('/api/supabase/') || urlPath.startsWith('/api/auth/')) {
      return handleApi(request, env, urlPath, ctx);
    }

    // Block sensitive paths (.env, dotfiles, *.sql, /supabase/*, server files, path traversal)
    if (isForbiddenStaticPath(urlPath)) {
      return new Response('Forbidden', {
        status: 403,
        headers: buildSecurityHeaders({ isHttps }),
      });
    }

    if (env.ASSETS) {
      const baseName = urlPath.split('/').pop() || '';
      let res = await env.ASSETS.fetch(request);
      if (res.status === 404 && request.method === 'GET' && !baseName.includes('.')) {
        res = await env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      }
      const headers = new Headers(res.headers);
      applySecurityHeaders(headers, { isHttps });
      if (/\.(js|mjs|css|html)$/i.test(baseName) || !baseName.includes('.')) {
        headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      }
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }

    return new Response('Assets binding not configured', {
      status: 500,
      headers: buildSecurityHeaders({ isHttps }),
    });
  },
};
