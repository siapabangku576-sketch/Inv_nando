// Lightweight zero-dependency static HTTP server + secure local Supabase admin bridge (.env only)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApprovalApi, verifyCaller, verifyMaster } from './cloudflare/approvalHandler.js';
import { handleBackupSyncApi } from './cloudflare/backupHandler.js';
import {
  buildSecurityHeaders,
  buildSecurityTxtBody,
  checkPublicRateLimit,
  isAllowedRequestOrigin,
  isForbiddenStaticPath,
  ROBOTS_TXT_BODY,
} from './cloudflare/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);

// Load local .env safely (zero external deps; secret key NEVER leaves this server process)
function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  const vars = {};
  if (!fs.existsSync(envPath)) return vars;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    vars[key] = val;
    if (!process.env[key]) process.env[key] = val;
  }
  return vars;
}

const dotEnv = loadDotEnv();
const SB_URL = (process.env.SUPABASE_URL || dotEnv.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/i, '').replace(/\/$/, '');
const SB_PUB = process.env.SUPABASE_PUBLISHABLE_KEY || dotEnv.SUPABASE_PUBLISHABLE_KEY || '';
const SB_SECRET = process.env.SUPABASE_SECRET_KEY || dotEnv.SUPABASE_SECRET_KEY || '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildSecurityHeaders({ isHttps: false, isApi: true }),
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, urlPath) {
  if (
    !isAllowedRequestOrigin({
      method: req.method,
      originHeader: req.headers.origin || '',
      requestHost: req.headers.host || `127.0.0.1:${PORT}`,
      requestProtocol: 'http:',
    })
  ) {
    return sendJson(res, 403, { error: 'Origin permintaan tidak diizinkan.' });
  }

  if (
    req.method === 'POST' &&
    (urlPath === '/api/auth/request-registration' || urlPath === '/api/auth/request-password-change')
  ) {
    const clientIp = req.socket?.remoteAddress || 'local';
    const rl = checkPublicRateLimit(`${urlPath}:${clientIp}`, { maxRequests: 12, windowMs: 10 * 60 * 1000 });
    if (!rl.allowed) {
      return sendJson(res, 429, { error: 'Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar.' });
    }
  }

  if (req.method === 'GET' && urlPath === '/api/config') {
    return sendJson(res, 200, {
      mode: SB_URL && SB_PUB ? 'supabase' : 'local',
      supabaseUrl: SB_URL,
      supabaseAnonKey: SB_PUB,
    });
  }

  if (!SB_URL || !SB_SECRET) {
    return sendJson(res, 503, { error: 'SUPABASE_URL atau SUPABASE_SECRET_KEY belum dikonfigurasi di .env server.' });
  }

  // 0A. Protected Cloud Sync & Rolling Backup Snapshot routes
  if (
    urlPath === '/api/supabase/sync-push' ||
    urlPath === '/api/supabase/sync-pull' ||
    urlPath === '/api/supabase/backups' ||
    urlPath.startsWith('/api/supabase/backups/')
  ) {
    try {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
      const body = req.method === 'POST' ? await readBody(req) : null;
      const result = await handleBackupSyncApi({
        method: req.method,
        urlPath,
        authHeader: req.headers.authorization || '',
        body,
        query: urlObj.searchParams,
        sbUrl: SB_URL,
        sbPub: SB_PUB,
        sbSecret: SB_SECRET,
      });
      if (result) return sendJson(res, result.status, result.data);
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // 0. Master Approval Policy & Account/Password Request routes
  if (
    urlPath.startsWith('/api/auth/') ||
    urlPath === '/api/supabase/approvals' ||
    urlPath === '/api/supabase/approval-policy' ||
    urlPath === '/api/supabase/approvals/review'
  ) {
    try {
      const body = req.method === 'POST' ? await readBody(req) : null;
      const result = await handleApprovalApi({
        method: req.method,
        urlPath,
        authHeader: req.headers.authorization || '',
        body,
        sbUrl: SB_URL,
        sbPub: SB_PUB,
        sbSecret: SB_SECRET,
      });
      if (result) return sendJson(res, result.status, result.data);
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // 1. Health & Schema check (authenticated callers only; never leak internal schema publicly)
  if (req.method === 'GET' && urlPath === '/api/supabase/health') {
    try {
      const auth = await verifyCaller(req.headers.authorization || '', SB_URL, SB_PUB, SB_SECRET);
      if (!auth.ok) return sendJson(res, auth.status, { error: auth.error });

      const [authRes, specRes] = await Promise.all([
        fetch(`${SB_URL}/auth/v1/settings`, { headers: { apikey: SB_PUB || SB_SECRET } }),
        fetch(`${SB_URL}/rest/v1/`, { headers: { apikey: SB_SECRET } }),
      ]);
      const spec = specRes.ok ? await specRes.json() : {};
      const paths = Object.keys(spec.paths || {});
      return sendJson(res, 200, {
        ok: authRes.ok && specRes.ok,
        authReady: authRes.ok,
        hasCloudStateTable: paths.includes('/istock_cloud_state'),
        hasProfilesTable: paths.includes('/app_user_profiles'),
      });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  // 2. Auto-confirmed user creation via Supabase Auth Admin API (Master-only!)
  if (req.method === 'POST' && urlPath === '/api/supabase/admin-register') {
    try {
      const auth = await verifyMaster(req.headers.authorization || '', SB_URL, SB_PUB, SB_SECRET);
      if (!auth.ok) return sendJson(res, auth.status, { error: auth.error });
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const displayName = String(body.displayName || '').trim() || email.split('@')[0];
      const role = body.role === 'owner' ? 'owner' : 'staff';
      const storeIds = Array.isArray(body.storeIds) ? body.storeIds : [];

      if (!email || password.length < 6) {
        return sendJson(res, 400, { error: 'Email wajib diisi dan password minimal 6 karakter.' });
      }

      const r = await fetch(`${SB_URL}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          apikey: SB_SECRET,
          Authorization: `Bearer ${SB_SECRET}`,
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
        return sendJson(res, r.status, {
          error: json.msg || json.message || json.error_description || `Gagal membuat akun Supabase (${r.status})`,
        });
      }
      return sendJson(res, 200, { ok: true, id: json.id, email: json.email });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // 3. Update existing user's display name, email, role, or password in Supabase Auth (server-side only!)
  if (req.method === 'POST' && urlPath === '/api/supabase/admin-update-user') {
    try {
      const caller = await verifyCaller(req.headers.authorization || '', SB_URL, SB_PUB, SB_SECRET);
      if (!caller.ok) return sendJson(res, caller.status, { error: caller.error });
      const callerIsMaster = caller.user.role === 'owner';

      const body = await readBody(req);
      const currentEmail = String(body.currentEmail || body.email || '').trim().toLowerCase();
      const nextEmail = String(body.email || currentEmail).trim().toLowerCase();
      const password = String(body.password || '').trim();
      const displayName = String(body.displayName || '').trim();
      const role = callerIsMaster ? (body.role === 'owner' ? 'owner' : body.role === 'staff' ? 'staff' : undefined) : undefined;
      const storeIds = callerIsMaster && Array.isArray(body.storeIds) ? body.storeIds : undefined;

      if (!currentEmail && !body.userId) {
        return sendJson(res, 400, { error: 'Email atau ID akun wajib disertakan.' });
      }
      if (password && password.length < 6) {
        return sendJson(res, 400, { error: 'Password baru minimal 6 karakter.' });
      }

      const adminHeaders = {
        apikey: SB_SECRET,
        Authorization: `Bearer ${SB_SECRET}`,
        'Content-Type': 'application/json',
      };

      let targetId = '';
      if (!callerIsMaster) {
        if (body.userId && String(body.userId) !== caller.user.id) {
          return sendJson(res, 403, { error: 'Anda hanya dapat mengubah profil akun Anda sendiri.' });
        }
        if (currentEmail && currentEmail !== caller.user.email) {
          return sendJson(res, 403, { error: 'Anda hanya dapat mengubah profil akun Anda sendiri.' });
        }
        targetId = caller.user.id;
      } else if (body.userId && /^[0-9a-f-]{36}$/i.test(String(body.userId))) {
        targetId = String(body.userId);
      } else if (currentEmail) {
        const listRes = await fetch(`${SB_URL}/auth/v1/admin/users?page=1&per_page=200`, { headers: adminHeaders });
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
          return sendJson(res, 403, { error: 'Hanya Master yang berwenang membuat akun baru.' });
        }
        if (!nextEmail || !password) {
          return sendJson(res, 200, { ok: true, synced: false });
        }
        const createRes = await fetch(`${SB_URL}/auth/v1/admin/users`, {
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
          return sendJson(res, createRes.status, {
            error: created.msg || created.message || 'Gagal menyinkronkan akun ke server.',
          });
        }
        return sendJson(res, 200, { ok: true, synced: true, id: created.id, email: created.email });
      }

      const updatePayload = { email_confirm: true };
      if (nextEmail) updatePayload.email = nextEmail;
      if (password) updatePayload.password = password;
      if (Object.keys(userMeta).length > 0) updatePayload.user_metadata = userMeta;

      const updRes = await fetch(`${SB_URL}/auth/v1/admin/users/${targetId}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify(updatePayload),
      });
      const updated = await updRes.json().catch(() => ({}));
      if (!updRes.ok) {
        return sendJson(res, updRes.status, {
          error: updated.msg || updated.message || 'Gagal memperbarui akun di server.',
        });
      }
      const profilePatch = {};
      if (nextEmail) profilePatch.email = nextEmail;
      if (displayName) profilePatch.display_name = displayName;
      if (role) profilePatch.role = role;
      if (storeIds) profilePatch.assigned_store_ids = role === 'owner' ? [] : storeIds;
      if (Object.keys(profilePatch).length > 0) {
        await fetch(`${SB_URL}/rest/v1/app_user_profiles?id=eq.${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify(profilePatch),
        }).catch(() => {});
      }
      return sendJson(res, 200, { ok: true, synced: true, id: updated.id, email: updated.email });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

const server = http.createServer((req, res) => {
  let urlPath = '/';
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400, buildSecurityHeaders({ isHttps: false }));
    res.end('Bad Request');
    return;
  }

  if (req.method === 'GET' && urlPath === '/robots.txt') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      ...buildSecurityHeaders({ isHttps: false }),
    });
    res.end(ROBOTS_TXT_BODY);
    return;
  }

  if (req.method === 'GET' && urlPath === '/.well-known/security.txt') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      ...buildSecurityHeaders({ isHttps: false }),
    });
    res.end(buildSecurityTxtBody(req.headers.host || `127.0.0.1:${PORT}`));
    return;
  }

  if (urlPath === '/api/config' || urlPath.startsWith('/api/supabase/') || urlPath.startsWith('/api/auth/')) {
    handleApi(req, res, urlPath).catch((err) => sendJson(res, 500, { error: err.message }));
    return;
  }

  // Block sensitive dotfiles, *.sql, /supabase/*, server files & path traversal!
  if (isForbiddenStaticPath(urlPath)) {
    res.writeHead(403, buildSecurityHeaders({ isHttps: false }));
    res.end('Forbidden');
    return;
  }

  let filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);

  // Prevent path traversal
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403, buildSecurityHeaders({ isHttps: false }));
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, buildSecurityHeaders({ isHttps: false }));
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
    ...buildSecurityHeaders({ isHttps: false }),
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`iStock running at http://127.0.0.1:${PORT}`);
  if (SB_URL) console.log(`Supabase bridge configured for ${SB_URL}`);
});
