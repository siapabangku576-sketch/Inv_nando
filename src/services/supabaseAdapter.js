// ============================================================================
// iStock — Supabase REST, Auth & Cloud State Sync Adapter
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

  async _request(path, { method = 'GET', body = null, token = null, extraHeaders = {} } = {}) {
    const cfg = this._config();
    const res = await fetch(`${cfg.url}${path}`, {
      method,
      headers: this._headers({ token, extra: extraHeaders }),
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const msg = json?.error_description || json?.msg || json?.message || text || `HTTP ${res.status}`;
      const err = new Error(`Supabase error (${res.status}): ${msg}`);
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
      const localRes = await fetch('/api/supabase/health');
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
    // Try local dev server auto-confirm bridge first so registration works instantly without email verification wait
    if (typeof window !== 'undefined' && (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost')) {
      try {
        const res = await fetch('/api/supabase/admin-register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password, displayName, role, storeIds }),
        });
        if (res.ok) {
          return await res.json();
        }
        const errJson = await res.json().catch(() => ({}));
        if (res.status === 400 || res.status === 422) {
          throw new Error(errJson.error || 'Email sudah terdaftar atau data tidak valid.');
        }
      } catch (err) {
        if (err && /sudah terdaftar|already|registered|minimal 6/i.test(err.message)) {
          throw err;
        }
        // Fallback to direct public Supabase signup if local bridge unavailable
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

  async pullCloudState(accessToken = null) {
    const token = accessToken || this.getStoredSession()?.accessToken;
    if (!token) return null;
    try {
      const rows = await this._request(
        `/rest/v1/istock_cloud_state?workspace_key=eq.${WORKSPACE_KEY}&select=state_json,updated_at&limit=1`,
        { token }
      );
      if (Array.isArray(rows) && rows[0]?.state_json) {
        return {
          state: rows[0].state_json,
          updatedAt: rows[0].updated_at,
        };
      }
      return null;
    } catch (err) {
      // Table not created yet (404 / PGRST205) -> return null gracefully
      if (err.status === 404 || err.code === 'PGRST205') return null;
      throw err;
    }
  }

  async pushCloudState(state, accessToken = null) {
    const session = this.getStoredSession();
    const token = accessToken || session?.accessToken;
    if (!token || !state) return false;
    try {
      await this._request('/rest/v1/istock_cloud_state?on_conflict=workspace_key', {
        method: 'POST',
        token,
        extraHeaders: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: {
          workspace_key: WORKSPACE_KEY,
          business_name: state.business?.name || 'iStock Indonesia',
          schema_version: state.schemaVersion || 3,
          state_json: state,
          updated_by: session?.user?.id || null,
          updated_at: new Date().toISOString(),
        },
      });
      return true;
    } catch (err) {
      if (err.status === 404 || err.code === 'PGRST205') return false;
      throw err;
    }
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
