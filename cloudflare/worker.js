// Cloudflare Worker for iStock: Static Assets + Secure Supabase Admin Bridge
// Environment Variables (set via Cloudflare Dashboard or `wrangler secret put`):
// - SUPABASE_URL
// - SUPABASE_PUBLISHABLE_KEY
// - SUPABASE_SECRET_KEY (keep as encrypted Secret!)

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function normalizeUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

async function handleApi(request, env, urlPath) {
  const sbUrl = normalizeUrl(env.SUPABASE_URL);
  const sbPub = String(env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const sbSecret = String(env.SUPABASE_SECRET_KEY || '').trim();

  if (request.method === 'GET' && urlPath === '/api/config') {
    return jsonResponse({
      mode: sbUrl && sbPub ? 'supabase' : 'local',
      supabaseUrl: sbUrl,
      supabaseAnonKey: sbPub,
    });
  }

  if (!sbUrl || !sbSecret) {
    return jsonResponse(
      { error: 'SUPABASE_URL atau SUPABASE_SECRET_KEY belum dikonfigurasi di Cloudflare Worker Secrets.' },
      503
    );
  }

  if (request.method === 'GET' && urlPath === '/api/supabase/health') {
    try {
      const [authRes, specRes] = await Promise.all([
        fetch(`${sbUrl}/auth/v1/settings`, { headers: { apikey: sbPub || sbSecret } }),
        fetch(`${sbUrl}/rest/v1/`, { headers: { apikey: sbSecret } }),
      ]);
      const spec = specRes.ok ? await specRes.json() : {};
      const paths = Object.keys(spec.paths || {});
      return jsonResponse({
        ok: authRes.ok && specRes.ok,
        supabaseUrl: sbUrl,
        authReady: authRes.ok,
        hasCloudStateTable: paths.includes('/istock_cloud_state'),
        hasProfilesTable: paths.includes('/app_user_profiles'),
        tables: paths.filter((p) => p !== '/'),
      });
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message }, 502);
    }
  }

  if (request.method === 'POST' && urlPath === '/api/supabase/admin-register') {
    try {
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
          r.status
        );
      }
      return jsonResponse({ ok: true, id: json.id, email: json.email });
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  }

  return jsonResponse({ error: 'API route not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const urlPath = decodeURIComponent(url.pathname);

    if (urlPath === '/api/config' || urlPath.startsWith('/api/supabase/')) {
      return handleApi(request, env, urlPath);
    }

    // Block dotfiles if ever requested
    const baseName = urlPath.split('/').pop() || '';
    if (baseName.startsWith('.')) {
      return new Response('Forbidden', { status: 403 });
    }

    if (env.ASSETS) {
      const res = await env.ASSETS.fetch(request);
      if (res.status !== 404) return res;
      // SPA fallback for client routes
      if (request.method === 'GET' && !baseName.includes('.')) {
        return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      }
      return res;
    }

    return new Response('Assets binding not configured', { status: 500 });
  },
};
