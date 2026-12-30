// ============================================================================
// iStock - Supabase REST, Auth & Cloud State Sync Adapter
// Supports modern Supabase Publishable Keys (sb_publishable_*) and legacy Anon JWTs.
// Never stores or accepts service_role / sb_secret_* keys in frontend code.
// ============================================================================

import { getEnvConfig, normalizeSupabaseUrl } from '../config/env.js';

const SB_SESSION_KEY = 'istock_supabase_session_v1';
const WORKSPACE_KEY = 'default';

export class SupabaseAdapter {
  _config() {
    const cfg = getEnvConfig();
    const url = normalizeSupabaseUrl(cfg.supabaseUrl);
    if (!url || !cfg.supabaseAnonKey) {
      throw new Error('Konfigurasi Supabase URL dan Publishable Key belum diisi di menu Pengaturan');
    }
    return {
      url,
      anonKey: cfg.supabaseAnonKey.trim(),
      mode: cfg.mode,
    };
  }

  isSupabaseMode() {
    const cfg = getEnvConfig();
    return cfg.mode === 'supabase' && Boolean(normalizeSupabaseUrl(cfg.supabaseUrl)) && Boolean(cfg.supabaseAnonKey);
  }

  _headers({ token = null, extra = {} } = {}) {
    const cfg = this._config();
    const headers = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
      ...extra,
    };
    // Modern sb_publishable_* keys must NOT be sent as Authorization: Bearer (only real JWTs!)
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (cfg.anonKey.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${cfg.anonKey}`;
    }
    return headers;
  }

  getStoredSession() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(SB_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  saveSession(session) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (session) localStorage.setItem(SB_SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SB_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  }

  _formatFriendlyError(status, rawMsg) {
    const msg = String(rawMsg || '').trim();
    if (/invalid login credentials/i.test(msg)) {
      return 'Email atau password tidak sesuai. Periksa kembali akun Anda.';
    }
    if (/email not confirmed/i.test(msg)) {
      return 'Email akun belum terkonfirmasi. Silakan cek kotak masuk email Anda.';
    }
    if (/already registered|already exists|duplicate/i.test(msg)) {
      return 'Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.';
    }
    if (/password.*(6|short|weak|length)/i.test(msg)) {
      return 'Password minimal harus terdiri dari 6 karakter.';
    }
    if (/rate limit|too many/i.test(msg)) {
      return 'Terlalu banyak percobaan dalam waktu singkat. Coba lagi sebentar.';
    }
    if (/invalid email|unable to validate email/i.test(msg)) {
      return 'Format alamat email tidak valid.';
    }
    if (/new password should be different/i.test(msg)) {
      return 'Password baru tidak boleh sama dengan password lama.';
    }
    return msg || `Permintaan gagal diproses (HTTP ${status}).`;
  }

  async _request(path, { method = 'GET', body = null, token = null, extraHeaders = {}, _retried = false } = {}) {
    const cfg = this._config();
    const res = await fetch(`${cfg.url}${path}`, {
      method,
      headers: this._headers({ token, extra: extraHeaders }),
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && token && !_retried && !path.startsWith('/auth/v1/token')) {
      const refreshed = await this.refreshSession();
      if (refreshed?.accessToken) {
        return this._request(path, { method, body, token: refreshed.accessToken, extraHeaders, _retried: true });
      }
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const rawMsg = json?.error_description || json?.msg || json?.message || text || '';
      const err = new Error(this._formatFriendlyError(res.status, rawMsg));
      err.status = res.status;
      err.code = json?.code || '';
      throw err;
    }
    return json;
  }

  async testConnection() {
    const cfg = this._config();
    // 1. Verify Supabase Auth endpoint with Publishable Key
    const authRes = await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.anonKey },
    });
    if (!authRes.ok) {
      throw new Error(`Koneksi Supabase Auth gagal (HTTP ${authRes.status}). Periksa URL & Publishable Key.`);
    }

    // 2. Check whether database sync tables exist (prefer local server health bridge if available, else REST probe)
    let hasCloudStateTable = false;
    let hasProfilesTable = false;
    try {
      const localRes = await fetch('/api/supabase/health', {
        cache: 'no-store',
        headers: this._bridgeHeaders(),
      });
      if (localRes.ok) {
        const info = await localRes.json();
        hasCloudStateTable = Boolean(info.hasCloudStateTable);
        hasProfilesTable = Boolean(info.hasProfilesTable);
        return {
          ok: true,
          authReady: true,
          dbReady: hasCloudStateTable,
          hasCloudStateTable,
          hasProfilesTable,
          url: cfg.url,
          message: hasCloudStateTable
            ? 'Terhubung ke Supabase Auth & Database siap sinkronisasi!'
            : 'Terhubung ke Supabase Auth! Jalankan SQL Setup di Supabase SQL Editor untuk mengaktifkan sinkronisasi database.',
        };
      }
    } catch {
      // fallback to direct REST probe when deployed statically
    }

    const session = this.getStoredSession();
    const restRes = await fetch(`${cfg.url}/rest/v1/istock_cloud_state?select=workspace_key&limit=1`, {
      headers: this._headers({ token: session?.accessToken || null }),
    });
    hasCloudStateTable = restRes.ok || restRes.status === 401 || restRes.status === 403;
    return {
      ok: true,
      authReady: true,
      dbReady: hasCloudStateTable,
      hasCloudStateTable,
      hasProfilesTable: hasCloudStateTable,
      url: cfg.url,
      message: hasCloudStateTable
        ? 'Terhubung ke Supabase Auth & Database!'
        : 'Terhubung ke Supabase Auth! Tabel istock_cloud_state belum dibuat di Supabase SQL Editor.',
    };
  }

  async signInWithPassword(email, password) {
    const data = await this._request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: String(email || '').trim().toLowerCase(), password },
    });
    const accessToken = data.access_token;
    const authUser = data.user;
    let profile = null;
    try {
      const rows = await this._request(`/rest/v1/app_user_profiles?id=eq.${authUser.id}&select=*`, {
        token: accessToken,
      });
      profile = Array.isArray(rows) ? rows[0] : null;
    } catch {
      profile = null;
    }

    const metaRole = authUser.user_metadata?.role;
    const resolvedRole = profile?.role ? (profile.role === 'owner' ? 'owner' : 'staff') : metaRole === 'owner' ? 'owner' : 'staff';
    const resolvedStores = Array.isArray(profile?.assigned_store_ids)
      ? profile.assigned_store_ids
      : Array.isArray(authUser.user_metadata?.store_ids)
        ? authUser.user_metadata.store_ids
        : [];

    const session = {
      accessToken,
      refreshToken: data.refresh_token,
      user: {
        id: authUser.id,
        email: authUser.email,
        displayName: profile?.display_name || authUser.user_metadata?.display_name || authUser.email,
        role: resolvedRole,
        storeIds: resolvedStores,
      },
    };
    this.saveSession(session);
    return session;
  }

  async signUp({ email, password, displayName, role = 'staff', storeIds = [] }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    // Try server / Worker auto-confirm bridge first so registration works instantly without email verification wait
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/api/supabase/admin-register', {
          method: 'POST',
          headers: this._bridgeHeaders(),
          body: JSON.stringify({ email: cleanEmail, password, displayName, role, storeIds }),
        });
        if (res.ok) {
          return await res.json();
        }
        const errJson = await res.json().catch(() => ({}));
        if (res.status === 400 || res.status === 422) {
          throw new Error(this._formatFriendlyError(res.status, errJson.error || 'Email sudah terdaftar atau data tidak valid.'));
        }
      } catch (err) {
        if (err && /sudah terdaftar|already|registered|minimal 6|tidak valid/i.test(err.message)) {
          throw err;
        }
        // Fallback to direct public signup if bridge endpoint is unavailable
      }
    }

    const data = await this._request('/auth/v1/signup', {
      method: 'POST',
      body: {
        email: cleanEmail,
        password,
        data: { display_name: displayName, role, store_ids: storeIds },
      },
    });
    return data;
  }

  async updateUserAccount({ userId = null, currentEmail = '', email = '', displayName = '', password = '', role = undefined, storeIds = undefined, isSelf = false } = {}) {
    if (!this.isSupabaseMode()) return { ok: true, synced: false };
    const cleanCurrentEmail = String(currentEmail || email || '').trim().toLowerCase();
    const cleanNextEmail = String(email || cleanCurrentEmail).trim().toLowerCase();
    const cleanPassword = String(password || '').trim();
    const cleanName = String(displayName || '').trim();

    // 1. If editing own account with an active Supabase Auth token, update via /auth/v1/user directly
    const session = this.getStoredSession();
    if (isSelf && session?.accessToken) {
      const payload = {};
      if (cleanNextEmail && cleanNextEmail !== String(session.user?.email || '').toLowerCase()) {
        payload.email = cleanNextEmail;
      }
      if (cleanPassword) payload.password = cleanPassword;
      const meta = {};
      if (cleanName) meta.display_name = cleanName;
      if (role) meta.role = role;
      if (Array.isArray(storeIds)) meta.store_ids = storeIds;
      if (Object.keys(meta).length > 0) payload.data = meta;

      if (Object.keys(payload).length > 0) {
        try {
          const updated = await this._request('/auth/v1/user', {
            method: 'PUT',
            token: session.accessToken,
            body: payload,
          });
          this.saveSession({
            ...session,
            user: {
              ...session.user,
              email: updated?.email || cleanNextEmail || session.user?.email,
              displayName: cleanName || session.user?.displayName,
              ...(role ? { role } : {}),
              ...(Array.isArray(storeIds) ? { storeIds } : {}),
            },
          });
          // Best-effort sync to app_user_profiles
          if (session.user?.id && cleanName) {
            this._request(`/rest/v1/app_user_profiles?id=eq.${session.user.id}`, {
              method: 'PATCH',
              token: session.accessToken,
              body: { display_name: cleanName },
            }).catch(() => {});
          }
          return { ok: true, synced: true };
        } catch {
          // Fall through to admin bridge below
        }
      }
    }

    // 2. Use server / Worker admin update bridge (syncs password/name/email cleanly without confirmation email delay)
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/api/supabase/admin-update-user', {
          method: 'POST',
          headers: this._bridgeHeaders(),
          body: JSON.stringify({
            userId,
            currentEmail: cleanCurrentEmail,
            email: cleanNextEmail,
            displayName: cleanName,
            password: cleanPassword,
            role,
            storeIds,
          }),
        });
        if (res.ok) {
          const out = await res.json().catch(() => ({ ok: true, synced: true }));
          if (isSelf && session?.user) {
            this.saveSession({
              ...session,
              user: {
                ...session.user,
                email: cleanNextEmail || session.user.email,
                displayName: cleanName || session.user.displayName,
              },
            });
          }
          return out;
        }
      } catch {
        // Non-fatal on static host without server bridge
      }
    }
    return { ok: true, synced: false };
  }

  async signOut() {
    const session = this.getStoredSession();
    if (session?.accessToken && this.isSupabaseMode()) {
      try {
        await this._request('/auth/v1/logout', { method: 'POST', token: session.accessToken });
      } catch {
        // ignore network logout failure
      }
    }
    this.saveSession(null);
  }

  countOperationalRecords(state) {
    if (!state || typeof state !== 'object') return 0;
    return (
      (state.inventoryUnits?.length || 0) +
      (state.sales?.length || 0) +
      (state.payments?.length || 0) +
      (state.expenses?.length || 0) +
      (state.transfers?.length || 0) +
      (state.capitalTransactions?.length || 0) +
      (state.stockOpnames?.length || 0) +
      (state.resellerOrders?.length || 0) +
      (state.resellerDebtPayments?.length || 0) +
      (state.resellerShippingPayments?.length || 0) +
      (state.resellerWithdrawals?.length || 0) +
      (state.resellerExpenses?.length || 0) +
      (state.resellerStockOpnames?.length || 0) +
      (state.resellerTransfers?.length || 0) +
      (state.resellerCapitalTransactions?.length || 0) +
      (state.barters?.length || 0) +
      (state.journalEntries?.length || 0)
    );
  }

  async pullCloudState(accessToken = null) {
    const token = accessToken || this.getStoredSession()?.accessToken;
    if (!token) {
      const err = new Error('Sesi login tidak ditemukan atau sudah berakhir.');
      err.status = 401;
      throw err;
    }

    // 1. Prefer server-side sync-pull bridge (auto-refreshes JWT & immune to browser RLS/header quirks)
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await this._bridgeRequest('/api/supabase/sync-pull');
        if (res && typeof res.exists === 'boolean') {
          return {
            exists: res.exists,
            authoritative: true,
            state: res.state || null,
            updatedAt: res.updatedAt || null,
            syncRevision: Number(res.syncRevision || res.state?.syncRevision || 0),
          };
        }
      } catch (err) {
        // Propagate 401 immediately so expired session redirects to Login cleanly (never renders empty DB!)
        if (err.status === 401) throw err;
        // Only fall back to direct PostgREST when running on static hosting without Worker API (404)
        if (err.status !== 404) throw err;
      }
    }

    try {
      const rows = await this._request(
        `/rest/v1/istock_cloud_state?workspace_key=eq.${WORKSPACE_KEY}&select=state_json,updated_at&limit=1`,
        { token }
      );
      if (Array.isArray(rows) && rows[0]?.state_json) {
        return {
          exists: true,
          authoritative: false,
          state: rows[0].state_json,
          updatedAt: rows[0].updated_at,
          syncRevision: Number(rows[0].state_json?.syncRevision || 0),
        };
      }
      // NEVER treat an unverified PostgREST empty array as authoritative "DB doesn't exist" (could be RLS/token glitch)
      return { exists: false, authoritative: false, state: null, updatedAt: null, syncRevision: 0 };
    } catch (err) {
      // Table not created yet (404 / PGRST205) -> return null gracefully
      if (err.status === 404 || err.code === 'PGRST205') return null;
      throw err;
    }
  }

  async pushCloudState(
    state,
    accessToken = null,
    {
      expectedRevision = null,
      allowEmptyOverwrite = false,
      force = false,
      explicitMutation = false,
      initialSeedOnly = false,
      explicitResetConfirm = '',
    } = {}
  ) {
    const session = this.getStoredSession();
    const token = accessToken || session?.accessToken;
    if (!token || !state) return false;

    // 1. Protected Server Sync Bridge (/api/supabase/sync-push):
    //    Enforces ALL 6 Locks (Unhydrated Template, Mandatory Revision, Anti-Empty, Workspace ID, Anti-Mass-Drop, Anti-Stale) + Auto-Snapshots!
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const doBridgePush = async (retried = false) => {
        const res = await fetch('/api/supabase/sync-push', {
          method: 'POST',
          cache: 'no-store',
          headers: this._bridgeHeaders(),
          body: JSON.stringify({
            state,
            expectedRevision,
            allowEmptyOverwrite,
            force,
            explicitMutation,
            initialSeedOnly,
            explicitResetConfirm,
          }),
        });
        if (res.status === 401 && !retried) {
          const refreshed = await this.refreshSession();
          if (refreshed?.accessToken) return doBridgePush(true);
        }
        const json = await res.json().catch(() => ({}));
        if (res.status === 409) {
          return {
            ok: false,
            conflict: true,
            code: json.code || 'STALE_REVISION',
            error: json.error || 'Konflik sinkronisasi cloud.',
            remoteState: json.remoteState || null,
            remoteRevision: json.remoteRevision || 0,
            remoteUpdatedAt: json.remoteUpdatedAt || null,
          };
        }
        if (res.ok) {
          return {
            ok: true,
            syncRevision: json.syncRevision || state.syncRevision || 1,
            updatedAt: json.updatedAt || new Date().toISOString(),
          };
        }
        // Only fall back to direct REST when running on purely static hosting where /api/* does not exist (404)
        if (res.status === 404) return null;
        throw new Error(json.error || `Gagal sinkronisasi ke cloud (HTTP ${res.status})`);
      };

      const bridgeOut = await doBridgePush(false);
      if (bridgeOut !== null) return bridgeOut;
    }

    // 2. Static-host fallback only (never reached on Cloudflare Worker; enforces full Anti-Empty/Unhydrated guards)
    if (state.isUnhydratedTemplate === true && !initialSeedOnly && !force) {
      return { ok: false, conflict: true, code: 'UNHYDRATED_TEMPLATE' };
    }
    try {
      const localCount = this.countOperationalRecords(state);
      const remote = await this.pullCloudState(token).catch(() => null);
      if (remote?.exists && remote.state) {
        const remoteCount = this.countOperationalRecords(remote.state);
        const sameBiz = Boolean(remote.state.business?.id && state.business?.id && remote.state.business.id === state.business.id);
        const isExplicitReset = allowEmptyOverwrite && explicitResetConfirm === 'RESET_DB';
        const intentionalLastDel = explicitMutation && sameBiz && remoteCount <= 10;
        if (
          initialSeedOnly ||
          (remoteCount > 0 && localCount === 0 && !isExplicitReset && !intentionalLastDel) ||
          (remoteCount > 0 && !sameBiz && !force && !isExplicitReset) ||
          (remoteCount >= 6 && localCount < Math.floor(remoteCount * 0.5) && !force && !isExplicitReset)
        ) {
          console.warn('[iStock] Blocked unsafe overwrite of non-empty cloud database.');
          return {
            ok: false,
            conflict: true,
            code: 'BLOCKED_UNSAFE_OVERWRITE',
            remoteState: remote.state,
            remoteRevision: Number(remote.state.syncRevision || 0),
            remoteUpdatedAt: remote.updatedAt,
          };
        }
      }

      const nextRev = Math.max(Number(remote?.state?.syncRevision || 0), Number(state.syncRevision || 0)) + 1;
      state.syncRevision = nextRev;
      const now = new Date().toISOString();
      await this._request('/rest/v1/istock_cloud_state?on_conflict=workspace_key', {
        method: 'POST',
        token,
        extraHeaders: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: {
          workspace_key: WORKSPACE_KEY,
          business_name: state.business?.name || 'iStock Indonesia',
          schema_version: state.schemaVersion || 4,
          state_json: state,
          updated_by: session?.user?.id || null,
          updated_at: now,
        },
      });
      return { ok: true, syncRevision: nextRev, updatedAt: now };
    } catch (err) {
      if (err.status === 404 || err.code === 'PGRST205') return false;
      throw err;
    }
  }

  _bridgeHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getStoredSession()?.accessToken;
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  async refreshSession() {
    const session = this.getStoredSession();
    if (!session?.refreshToken || !this.isSupabaseMode()) return null;
    try {
      const cfg = this._config();
      const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (!data?.access_token) return null;
      const nextSession = {
        ...session,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || session.refreshToken,
      };
      this.saveSession(nextSession);
      return nextSession;
    } catch {
      return null;
    }
  }

  async _bridgeRequest(url, { method = 'GET', body = null, _retried = false } = {}) {
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: this._bridgeHeaders(),
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !_retried) {
      const refreshed = await this.refreshSession();
      if (refreshed?.accessToken) {
        return this._bridgeRequest(url, { method, body, _retried: true });
      }
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error || `Permintaan gagal diproses (HTTP ${res.status}).`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async getPublicApprovalPolicy() {
    return this._bridgeRequest('/api/auth/public-policy');
  }

  async requestRegistration({ displayName, email, password, reason = '' }) {
    return this._bridgeRequest('/api/auth/request-registration', {
      method: 'POST',
      body: { displayName, email, password, reason },
    });
  }

  async requestPasswordChange({ email, newPassword, reason = '', source = 'login', displayName = '' }) {
    return this._bridgeRequest('/api/auth/request-password-change', {
      method: 'POST',
      body: { email, newPassword, reason, source, displayName },
    });
  }

  async fetchMasterApprovals() {
    return this._bridgeRequest('/api/supabase/approvals');
  }

  async updateMasterApprovalPolicy({ registrationEnabled, requirePasswordApproval }) {
    return this._bridgeRequest('/api/supabase/approval-policy', {
      method: 'POST',
      body: { registrationEnabled, requirePasswordApproval },
    });
  }

  async reviewMasterApproval({ id, action, displayName, role, storeIds, reviewNote = '' }) {
    return this._bridgeRequest('/api/supabase/approvals/review', {
      method: 'POST',
      body: { id, action, displayName, role, storeIds, reviewNote },
    });
  }

  async fetchCloudBackups() {
    return this._bridgeRequest('/api/supabase/backups');
  }

  async createCloudBackup({ label = '', state = null } = {}) {
    return this._bridgeRequest('/api/supabase/backups/create', {
      method: 'POST',
      body: { label, state },
    });
  }

  async downloadCloudBackup(key) {
    return this._bridgeRequest(`/api/supabase/backups/download?key=${encodeURIComponent(key)}`);
  }

  async restoreCloudBackup(key) {
    return this._bridgeRequest('/api/supabase/backups/restore', {
      method: 'POST',
      body: { key },
    });
  }

  async deleteCloudBackup(key) {
    return this._bridgeRequest('/api/supabase/backups/delete', {
      method: 'POST',
      body: { key },
    });
  }

  async callRpc(fnName, params = {}, accessToken = null) {
    return this._request(`/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      body: params,
      token: accessToken || this.getStoredSession()?.accessToken || null,
    });
  }
}

export const supabaseAdapter = new SupabaseAdapter();
