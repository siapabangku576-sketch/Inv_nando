// ============================================================================
// iStock — Browser Storage, Auth Session & Supabase Cloud Sync Store Service
// Persists state to LocalStorage for instant UI responsiveness and automatically
// synchronizes state & auth sessions with Supabase PostgreSQL when connected.
// ============================================================================

import { createEmptyState, IStockEngine } from './engine.js';
import { createCleanSettingsState, createDemoState } from './demoSeed.js';
import { supabaseAdapter } from './supabaseAdapter.js';
import { todayWIB } from '../utils/format.js';

const STORAGE_KEY = 'istock_state_v1';
const AUTH_SESSION_KEY = 'istock_auth_session_v1';

class AppStore {
  constructor() {
    this.listeners = new Set();
    this.engine = null;
    this.authSession = null;
    this.lastAutoSettledCount = 0;
    this.cloudSyncStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'schema_missing' | 'error'
    this.lastCloudSyncAt = null;
    this._syncTimer = null;
    this.init();
  }

  init() {
    let loaded = null;
    let migratedFromLegacy = false;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.business && Array.isArray(parsed.journalEntries)) {
            loaded = parsed;
            if ((parsed.schemaVersion || 1) < 4) {
              migratedFromLegacy = true;
            }
          }
        }
      }
    } catch {
      loaded = null;
    }

    const initialState = loaded || createCleanSettingsState();
    this.engine = new IStockEngine(initialState, (nextState) => {
      this._persist(nextState);
      this._scheduleCloudPush(nextState);
      this._emit();
    });
    if (migratedFromLegacy) {
      // One-time clean reset to schemaVersion 4: empty all operational data while preserving all Settings
      this.engine.clearDatabaseKeepSettings({ preserveOpeningFinance: !this.engine.state.isDemo });
      this._persist(this.engine.state);
    }
    this.lastAutoSettledCount = this.engine.processAutoSettlements(todayWIB()).length;
    if (!loaded) {
      this._persist(this.engine.state);
    }

    // Restore auth session if valid
    this.authSession = this._loadAuthSession();
    if (this.authSession?.userId) {
      const exists = this.engine.state.users.find((u) => u.id === this.authSession.userId && u.isActive);
      if (exists) {
        this.engine.state.currentUserId = exists.id;
        // Background cloud refresh if logged in with Supabase
        if (this.authSession.mode === 'supabase' && supabaseAdapter.isSupabaseMode()) {
          this.pullFromCloud({ silent: true });
        }
      } else {
        this.authSession = null;
        this._saveAuthSession(null);
      }
    }
  }

  isAuthenticated() {
    return Boolean(this.authSession?.userId);
  }

  _loadAuthSession() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(AUTH_SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      }
    } catch {
      return null;
    }
    return null;
  }

  _saveAuthSession(session) {
    try {
      if (typeof localStorage !== 'undefined') {
        if (session) localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
        else localStorage.removeItem(AUTH_SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }

  _scheduleCloudPush(state) {
    if (!supabaseAdapter.isSupabaseMode() || this.authSession?.mode !== 'supabase') return;
    if (this._syncTimer) clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => {
      this.pushToCloud(state, { silent: true });
    }, 800);
  }

  async pullFromCloud({ silent = false } = {}) {
    if (!supabaseAdapter.isSupabaseMode()) return false;
    try {
      this.cloudSyncStatus = 'syncing';
      const cloud = await supabaseAdapter.pullCloudState();
      if (cloud?.state && cloud.state.business && Array.isArray(cloud.state.journalEntries)) {
        const activeUid = this.authSession?.userId || this.engine.state.currentUserId;
        this.engine.state = cloud.state;
        const needsCleanMigration = (this.engine.state.schemaVersion || 1) < 4;
        if (needsCleanMigration) {
          this.engine.clearDatabaseKeepSettings({ preserveOpeningFinance: !this.engine.state.isDemo });
        }
        // Ensure active Supabase user exists in restored state
        const sbSession = supabaseAdapter.getStoredSession();
        if (sbSession?.user) {
          const synced = this.engine.syncExternalAuthUser(sbSession.user);
          this.engine.state.currentUserId = synced.id;
          if (this.authSession) {
            this.authSession.userId = synced.id;
            this._saveAuthSession(this.authSession);
          }
        } else if (activeUid && this.engine.state.users.some((u) => u.id === activeUid)) {
          this.engine.state.currentUserId = activeUid;
        }
        this._persist(this.engine.state);
        if (needsCleanMigration) {
          await supabaseAdapter.pushCloudState(this.engine.state);
        }
        this.cloudSyncStatus = 'synced';
        this.lastCloudSyncAt = cloud.updatedAt || new Date().toISOString();
        if (!silent) this._emit();
        return true;
      }
      // Cloud row not yet initialized — seed cloud with current state
      const pushed = await supabaseAdapter.pushCloudState(this.engine.state);
      this.cloudSyncStatus = pushed ? 'synced' : 'schema_missing';
      if (pushed) this.lastCloudSyncAt = new Date().toISOString();
      return pushed;
    } catch (err) {
      this.cloudSyncStatus = 'error';
      if (!silent) throw err;
      return false;
    }
  }

  async pushToCloud(state = null, { silent = false } = {}) {
    if (!supabaseAdapter.isSupabaseMode()) return false;
    try {
      this.cloudSyncStatus = 'syncing';
      const ok = await supabaseAdapter.pushCloudState(state || this.engine.state);
      this.cloudSyncStatus = ok ? 'synced' : 'schema_missing';
      if (ok) this.lastCloudSyncAt = new Date().toISOString();
      return ok;
    } catch (err) {
      this.cloudSyncStatus = 'error';
      if (!silent) throw err;
      return false;
    }
  }

  async login(email, password, { deferEmit = false, authMode = 'auto' } = {}) {
    this._suppressEmit = Boolean(deferEmit);
    try {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const useCloud = authMode !== 'local' && supabaseAdapter.isSupabaseMode();

      if (useCloud) {
        try {
          const sbSession = await supabaseAdapter.signInWithPassword(email, password);
          const synced = this.engine.syncExternalAuthUser(sbSession.user);
          this.authSession = { userId: synced.id, mode: 'supabase', email: synced.email, loggedInAt: new Date().toISOString() };
          this._saveAuthSession(this.authSession);
          // Pull latest cloud data (or initialize cloud table if empty)
          await this.pullFromCloud({ silent: true });
          const finalUser = this.engine.getCurrentUser();
          if (!deferEmit) this._emit();
          return finalUser;
        } catch (sbErr) {
          // Automatic fallback: allow signing into active local accounts (e.g. master@istock.id / staff)
          const hasLocalPass = this.engine.state.users.some(
            (u) => (u.email || '').toLowerCase() === cleanEmail && u.isActive && u.passwordHash && u.passwordSalt
          );
          if (!hasLocalPass) {
            throw sbErr;
          }
          const localUser = this.engine.authenticateUser(email, password);
          this.authSession = { userId: localUser.id, mode: 'local', email: localUser.email, loggedInAt: new Date().toISOString() };
          this._saveAuthSession(this.authSession);
          if (!deferEmit) this._emit();
          return localUser;
        }
      }

      const user = this.engine.authenticateUser(email, password);
      this.authSession = { userId: user.id, mode: 'local', email: user.email, loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
      if (!deferEmit) this._emit();
      return user;
    } finally {
      this._suppressEmit = false;
    }
  }

  async register({ displayName, email, password, role = 'staff', storeIds = [] }, { deferEmit = false, authMode = 'auto' } = {}) {
    this._suppressEmit = Boolean(deferEmit);
    try {
      const useCloud = authMode !== 'local' && supabaseAdapter.isSupabaseMode();
      if (useCloud) {
        await supabaseAdapter.signUp({ email, password, displayName, role, storeIds });
        let sbSession;
        try {
          sbSession = await supabaseAdapter.signInWithPassword(email, password);
        } catch (err) {
          if (/confirm|not confirmed/i.test(err.message)) {
            throw new Error('Akun berhasil dibuat di Supabase! Silakan konfirmasi email Anda terlebih dahulu (atau matikan Confirm Email di Supabase Auth).');
          }
          throw err;
        }
        const synced = this.engine.syncExternalAuthUser({
          ...sbSession.user,
          displayName: displayName || sbSession.user.displayName,
          role,
          storeIds,
        });
        this.authSession = { userId: synced.id, mode: 'supabase', email: synced.email, loggedInAt: new Date().toISOString() };
        this._saveAuthSession(this.authSession);
        await this.pullFromCloud({ silent: true });
        const finalUser = this.engine.getCurrentUser();
        if (!deferEmit) this._emit();
        return finalUser;
      }

      const user = this.engine.registerPublicAccount({ displayName, email, password, role, storeIds });
      this.authSession = { userId: user.id, mode: 'local', email: user.email, loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
      if (!deferEmit) this._emit();
      return user;
    } finally {
      this._suppressEmit = false;
    }
  }

  commitAuthView() {
    this._suppressEmit = false;
    this._emit();
  }

  async logout() {
    if (this._syncTimer) {
      clearTimeout(this._syncTimer);
      this._syncTimer = null;
    }
    if (supabaseAdapter.isSupabaseMode()) {
      await supabaseAdapter.signOut();
    }
    this.authSession = null;
    this._saveAuthSession(null);
    this._emit();
  }

  _persist(state) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch (err) {
      console.warn('Gagal menyimpan state ke LocalStorage:', err);
    }
  }

  _emit() {
    if (this._suppressEmit) return;
    for (const fn of this.listeners) {
      try {
        fn(this.engine);
      } catch (err) {
        console.error(err);
      }
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  loadDemoDataset() {
    const demo = createDemoState();
    this.engine = new IStockEngine(demo, (nextState) => {
      this._persist(nextState);
      this._scheduleCloudPush(nextState);
      this._emit();
    });
    this.lastAutoSettledCount = this.engine.processAutoSettlements(todayWIB()).length;
    this._persist(this.engine.state);
    this._scheduleCloudPush(this.engine.state);
    if (!this.authSession) {
      this.authSession = { userId: this.engine.state.currentUserId, mode: 'local', loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
    }
    this._emit();
  }

  clearDatabaseKeepSettings({ preserveOpeningFinance = false } = {}) {
    this.engine.clearDatabaseKeepSettings({ preserveOpeningFinance });
    this._persist(this.engine.state);
    this._scheduleCloudPush(this.engine.state);
    this._emit();
  }

  resetToCleanBusiness(businessName = 'Bisnis iPhone Saya') {
    const clean = createEmptyState({ businessName, isDemo: false });
    this.engine = new IStockEngine(clean, (nextState) => {
      this._persist(nextState);
      this._scheduleCloudPush(nextState);
      this._emit();
    });
    this._persist(this.engine.state);
    this._scheduleCloudPush(this.engine.state);
    if (!this.authSession) {
      this.authSession = { userId: this.engine.state.currentUserId, mode: 'local', loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
    }
    this._emit();
  }
}

export const appStore = new AppStore();
