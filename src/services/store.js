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
const CACHE_EPOCH_KEY = 'istock_cache_epoch';
const CACHE_EPOCH = '2026-12-14-v5';

class AppStore {
  constructor() {
    this.listeners = new Set();
    this.engine = null;
    this.authSession = null;
    this.lastAutoSettledCount = 0;
    this.cloudSyncStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'schema_missing' | 'error'
    this.lastCloudSyncAt = null;
    this._syncTimer = null;
    this._cloudHydrated = false;
    this._lastSyncedRevision = null;
    this._pushInFlight = false;
    this._pushQueued = false;
    this._queuedPushOpts = { allowEmptyOverwrite: false, force: false, explicitMutation: false };
    this.cloudBackups = {
      current: null,
      snapshots: [],
      loaded: false,
      attempted: false,
      loading: false,
      error: '',
    };
    this.approvalPolicy = {
      registrationEnabled: true,
      requirePasswordApproval: true,
      loaded: false,
      updatedAt: null,
      updatedBy: '',
    };
    this.masterApprovals = {
      pendingCount: 0,
      requests: [],
      loaded: false,
      attempted: false,
      loading: false,
      error: '',
    };
    this.init();
  }

  init() {
    // One-time cleanup of stale auth/env browser cache when app build upgrades
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(CACHE_EPOCH_KEY) !== CACHE_EPOCH) {
        localStorage.removeItem('istock_env_config_v1');
        localStorage.removeItem('istock_supabase_session_v1');
        localStorage.removeItem(AUTH_SESSION_KEY);
        localStorage.setItem(CACHE_EPOCH_KEY, CACHE_EPOCH);
      }
    } catch {
      // ignore
    }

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
      this._scheduleCloudPush(nextState, { explicitMutation: true });
      this._emit();
    });
    if (migratedFromLegacy) {
      // Non-destructive upgrade to schemaVersion 4 (NEVER auto-wipe existing data!)
      this.engine.state.schemaVersion = 4;
      this.engine.normalizeState();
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
      } else {
        this._cloudHydrated = false;
        this._lastSyncedRevision = null;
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

  _scheduleCloudPush(state, { allowEmptyOverwrite = false, force = false, explicitMutation = false } = {}) {
    if (!supabaseAdapter.isSupabaseMode()) return;
    if (this.authSession && this.authSession.mode !== 'supabase' && supabaseAdapter.getStoredSession()?.accessToken) {
      this.authSession = { ...this.authSession, mode: 'supabase' };
      this._saveAuthSession(this.authSession);
    }
    if (this.authSession?.mode !== 'supabase') return;
    if (!this._cloudHydrated && !allowEmptyOverwrite && !force) {
      // Queue push so it flushes automatically once hydration finishes instead of silently dropping!
      this._pushQueued = true;
      this._queuedPushOpts = {
        allowEmptyOverwrite: this._queuedPushOpts.allowEmptyOverwrite || allowEmptyOverwrite,
        force: this._queuedPushOpts.force || force,
        explicitMutation: this._queuedPushOpts.explicitMutation || explicitMutation,
      };
      return;
    }
    if (this._pushInFlight) {
      this._pushQueued = true;
      this._queuedPushOpts = {
        allowEmptyOverwrite: this._queuedPushOpts.allowEmptyOverwrite || allowEmptyOverwrite,
        force: this._queuedPushOpts.force || force,
        explicitMutation: this._queuedPushOpts.explicitMutation || explicitMutation,
      };
      return;
    }
    if (this._syncTimer) clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => {
      this._syncTimer = null;
      this.pushToCloud(this.engine.state, { silent: true, allowEmptyOverwrite, force, explicitMutation });
    }, 450);
  }

  async pullFromCloud({ silent = false } = {}) {
    if (!supabaseAdapter.isSupabaseMode()) return false;
    try {
      this.cloudSyncStatus = 'syncing';
      const cloud = await supabaseAdapter.pullCloudState();
      if (cloud?.exists && cloud.state && cloud.state.business && Array.isArray(cloud.state.journalEntries)) {
        const activeUid = this.authSession?.userId || this.engine.state.currentUserId;
        this.engine.state = cloud.state;
        if ((this.engine.state.schemaVersion || 1) < 4) {
          this.engine.state.schemaVersion = 4;
        }
        this.engine.normalizeState();
        this._lastSyncedRevision = Number(this.engine.state.syncRevision || 0);
        // Ensure active Supabase user exists in restored state WITHOUT triggering premature cloud push
        const sbSession = supabaseAdapter.getStoredSession();
        if (sbSession?.user) {
          const synced = this.engine.syncExternalAuthUser(sbSession.user, { silent: true });
          this.engine.state.currentUserId = synced.id;
          if (this.authSession) {
            this.authSession.userId = synced.id;
            this._saveAuthSession(this.authSession);
          }
        } else if (activeUid && this.engine.state.users.some((u) => u.id === activeUid)) {
          this.engine.state.currentUserId = activeUid;
        }
        this._persist(this.engine.state);
        this._cloudHydrated = true;
        this.cloudSyncStatus = 'synced';
        this.lastCloudSyncAt = cloud.updatedAt || new Date().toISOString();
        if (!silent) this._emit();
        return true;
      }
      // ONLY seed cloud if PostgREST explicitly confirmed 0 rows (exists === false), never on auth/network null!
      if (cloud && cloud.exists === false) {
        const res = await supabaseAdapter.pushCloudState(this.engine.state, null, { allowEmptyOverwrite: true });
        const pushed = Boolean(res && res.ok !== false);
        if (res?.syncRevision) {
          this.engine.state.syncRevision = res.syncRevision;
          this._lastSyncedRevision = res.syncRevision;
        }
        this._cloudHydrated = pushed;
        this.cloudSyncStatus = pushed ? 'synced' : 'schema_missing';
        if (pushed) this.lastCloudSyncAt = res?.updatedAt || new Date().toISOString();
        return pushed;
      }
      this.cloudSyncStatus = 'schema_missing';
      return false;
    } catch (err) {
      this.cloudSyncStatus = 'error';
      if (!silent) throw err;
      return false;
    }
  }

  async syncFromCloudIfNewer() {
    if (!this.isAuthenticated() || !supabaseAdapter.isSupabaseMode()) return false;
    if (this._pushInFlight || this._pushQueued || this._syncTimer) return false;
    try {
      const cloud = await supabaseAdapter.pullCloudState();
      if (!cloud?.exists || !cloud.state || !cloud.state.business || !Array.isArray(cloud.state.journalEntries)) {
        return false;
      }
      const remoteRev = Number(cloud.syncRevision || cloud.state.syncRevision || 0);
      const localRev = Number(this._lastSyncedRevision || this.engine.state.syncRevision || 0);
      const remoteCount = supabaseAdapter.countOperationalRecords(cloud.state);
      const localCount = supabaseAdapter.countOperationalRecords(this.engine.state);
      if (remoteRev > localRev || (remoteCount > 0 && localCount === 0)) {
        this.engine.state = cloud.state;
        this.engine.normalizeState();
        this._lastSyncedRevision = remoteRev;
        const sbSession = supabaseAdapter.getStoredSession();
        if (sbSession?.user) {
          const synced = this.engine.syncExternalAuthUser(sbSession.user, { silent: true });
          this.engine.state.currentUserId = synced.id;
        }
        this._persist(this.engine.state);
        this._cloudHydrated = true;
        this.cloudSyncStatus = 'synced';
        this.lastCloudSyncAt = cloud.updatedAt || new Date().toISOString();
        this._emit();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async pushToCloud(state = null, { silent = false, allowEmptyOverwrite = false, force = false, explicitMutation = false } = {}) {
    if (!supabaseAdapter.isSupabaseMode()) return false;
    if (this._pushInFlight) {
      this._pushQueued = true;
      this._queuedPushOpts = {
        allowEmptyOverwrite: this._queuedPushOpts.allowEmptyOverwrite || allowEmptyOverwrite,
        force: this._queuedPushOpts.force || force,
        explicitMutation: this._queuedPushOpts.explicitMutation || explicitMutation,
      };
      return true;
    }

    // If not yet hydrated (e.g. slow initial pull), verify cloud state safely before pushing
    if (!this._cloudHydrated && !allowEmptyOverwrite && !force) {
      try {
        const remote = await supabaseAdapter.pullCloudState();
        const remoteCount = remote?.exists ? supabaseAdapter.countOperationalRecords(remote.state) : 0;
        const localCount = supabaseAdapter.countOperationalRecords(state || this.engine.state);
        if (remote?.exists && remoteCount > 0 && localCount === 0 && !explicitMutation) {
          await this.pullFromCloud({ silent: false });
          return false;
        }
        this._lastSyncedRevision = Number(remote?.state?.syncRevision || 0);
        this._cloudHydrated = true;
      } catch {
        // Proceed with server-side sync-push which enforces locks authoritatively
        this._cloudHydrated = true;
      }
    }

    this._pushInFlight = true;
    try {
      this.cloudSyncStatus = 'syncing';
      const targetState = state || this.engine.state;
      const result = await supabaseAdapter.pushCloudState(targetState, null, {
        expectedRevision: this._lastSyncedRevision,
        allowEmptyOverwrite,
        force,
        explicitMutation,
      });
      if (result && result.conflict) {
        // Protected by Anti-Empty or Anti-Stale Lock: pull the real cloud state instead of overwriting it!
        if (result.remoteState && result.remoteState.business && Array.isArray(result.remoteState.journalEntries)) {
          this.engine.state = result.remoteState;
          this.engine.normalizeState();
          this._lastSyncedRevision = Number(result.remoteRevision || this.engine.state.syncRevision || 0);
          const sbSession = supabaseAdapter.getStoredSession();
          if (sbSession?.user) {
            const synced = this.engine.syncExternalAuthUser(sbSession.user, { silent: true });
            this.engine.state.currentUserId = synced.id;
          }
          this._persist(this.engine.state);
          this._cloudHydrated = true;
          this.cloudSyncStatus = 'synced';
          this.lastCloudSyncAt = result.remoteUpdatedAt || new Date().toISOString();
          this._emit();
        } else {
          await this.pullFromCloud({ silent: false });
        }
        return false;
      }
      if (result && result.ok) {
        if (result.syncRevision) {
          this.engine.state.syncRevision = result.syncRevision;
          this._lastSyncedRevision = result.syncRevision;
          this._persist(this.engine.state);
        }
        this.cloudSyncStatus = 'synced';
        this.lastCloudSyncAt = result.updatedAt || new Date().toISOString();
        return true;
      }
      this.cloudSyncStatus = 'schema_missing';
      return false;
    } catch (err) {
      this.cloudSyncStatus = 'error';
      if (!silent) throw err;
      return false;
    } finally {
      this._pushInFlight = false;
      if (this._pushQueued) {
        const nextOpts = { ...this._queuedPushOpts };
        this._pushQueued = false;
        this._queuedPushOpts = { allowEmptyOverwrite: false, force: false, explicitMutation: false };
        setTimeout(() => {
          this.pushToCloud(this.engine.state, { silent: true, ...nextOpts });
        }, 120);
      }
    }
  }

  async refreshCloudBackups({ silent = false, force = false } = {}) {
    const cur = this.engine?.getCurrentUser?.();
    if (!cur || !this.engine.isMaster(cur)) return this.cloudBackups;
    if (this.cloudBackups.loading && !force) return this.cloudBackups;
    this.cloudBackups.loading = true;
    this.cloudBackups.error = '';
    try {
      const res = await supabaseAdapter.fetchCloudBackups();
      this.cloudBackups = {
        current: res?.current || null,
        snapshots: Array.isArray(res?.snapshots) ? res.snapshots : [],
        loaded: true,
        attempted: true,
        loading: false,
        error: '',
      };
      if (!silent) this._emit();
      return this.cloudBackups;
    } catch (err) {
      this.cloudBackups.loading = false;
      this.cloudBackups.attempted = true;
      this.cloudBackups.error = err.message || 'Gagal memuat daftar backup cloud.';
      if (!silent) this._emit();
      return this.cloudBackups;
    }
  }

  async createCloudBackup(label = '') {
    const res = await supabaseAdapter.createCloudBackup({
      label,
      state: this.engine.state,
    });
    await this.refreshCloudBackups({ silent: true, force: true });
    this._emit();
    return res;
  }

  async downloadCloudBackup(key) {
    return supabaseAdapter.downloadCloudBackup(key);
  }

  async restoreCloudBackup(key) {
    if (this._syncTimer) {
      clearTimeout(this._syncTimer);
      this._syncTimer = null;
    }
    const res = await supabaseAdapter.restoreCloudBackup(key);
    if (res?.restoredState) {
      this.engine.state = res.restoredState;
      this.engine.normalizeState();
      this._lastSyncedRevision = Number(res.syncRevision || this.engine.state.syncRevision || 0);
      const sbSession = supabaseAdapter.getStoredSession();
      if (sbSession?.user) {
        const synced = this.engine.syncExternalAuthUser(sbSession.user, { silent: true });
        this.engine.state.currentUserId = synced.id;
      }
      this._persist(this.engine.state);
      this._cloudHydrated = true;
      this.cloudSyncStatus = 'synced';
      this.lastCloudSyncAt = res.updatedAt || new Date().toISOString();
    }
    await this.refreshCloudBackups({ silent: true, force: true });
    this._emit();
    return res;
  }

  async deleteCloudBackup(key) {
    await supabaseAdapter.deleteCloudBackup(key);
    await this.refreshCloudBackups({ silent: true, force: true });
    this._emit();
  }

  async importBackupAndSync(jsonString) {
    // Save safety cloud backup before applying uploaded JSON restore
    if (supabaseAdapter.isSupabaseMode() && this.authSession?.mode === 'supabase') {
      await supabaseAdapter
        .createCloudBackup({ label: `Cadangan Sebelum Restore File JSON`, state: this.engine.state })
        .catch(() => {});
    }
    this.engine.importBackupJSON(jsonString);
    this._persist(this.engine.state);
    this._cloudHydrated = true;
    if (supabaseAdapter.isSupabaseMode() && this.authSession?.mode === 'supabase') {
      await this.pushToCloud(this.engine.state, { silent: false, force: true, allowEmptyOverwrite: true });
      await this.refreshCloudBackups({ silent: true, force: true });
    }
    this._emit();
  }

  async login(email, password, { deferEmit = false } = {}) {
    this._suppressEmit = Boolean(deferEmit);
    try {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPass = String(password || '');
      if (!cleanEmail || !rawPass) {
        throw new Error('Email dan password wajib diisi.');
      }

      if (supabaseAdapter.isSupabaseMode()) {
        try {
          if (this._syncTimer) {
            clearTimeout(this._syncTimer);
            this._syncTimer = null;
          }
          this._cloudHydrated = false;
          const sbSession = await supabaseAdapter.signInWithPassword(cleanEmail, rawPass);
          const synced = this.engine.syncExternalAuthUser(sbSession.user, { silent: true });
          this.authSession = { userId: synced.id, mode: 'supabase', email: synced.email, loggedInAt: new Date().toISOString() };
          this._saveAuthSession(this.authSession);
          await this.pullFromCloud({ silent: true });
          const finalUser = this.engine.getCurrentUser();
          if (this.engine.isMaster(finalUser)) {
            this.refreshMasterApprovals({ silent: true });
          } else {
            this.refreshPublicApprovalPolicy({ silent: true });
          }
          if (!deferEmit) this._emit();
          return finalUser;
        } catch (sbErr) {
          // Seamless fallback: if account exists & password matches in app users, authenticate and sync to online auth
          const localMatch = this.engine.state.users.find(
            (u) => (u.email || '').toLowerCase() === cleanEmail && u.isActive && u.passwordHash && u.passwordSalt
          );
          if (!localMatch) {
            throw new Error(
              /tidak sesuai|belum terkonfirmasi|terlalu banyak/i.test(sbErr.message)
                ? sbErr.message
                : 'Email atau password tidak sesuai. Periksa kembali akun Anda.'
            );
          }
          const user = this.engine.authenticateUser(cleanEmail, rawPass);
          this.authSession = { userId: user.id, mode: 'online', email: user.email, loggedInAt: new Date().toISOString() };
          this._saveAuthSession(this.authSession);
          // Background best-effort sync so next login on any device works seamlessly with Supabase Auth too
          supabaseAdapter
            .updateUserAccount({
              currentEmail: user.email,
              email: user.email,
              displayName: user.displayName,
              password: rawPass,
              role: user.role,
              storeIds: user.storeIds || [],
              isSelf: false,
            })
            .then(async (res) => {
              if (res?.synced) {
                try {
                  const sbSession = await supabaseAdapter.signInWithPassword(user.email, rawPass);
                  if (sbSession?.accessToken) {
                    this.authSession = { ...this.authSession, mode: 'supabase' };
                    this._saveAuthSession(this.authSession);
                    this.pullFromCloud({ silent: true });
                  }
                } catch {
                  // keep active session
                }
              }
            })
            .catch(() => {});
          if (!deferEmit) this._emit();
          return user;
        }
      }

      const user = this.engine.authenticateUser(cleanEmail, rawPass);
      this.authSession = { userId: user.id, mode: 'online', email: user.email, loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
      if (!deferEmit) this._emit();
      return user;
    } finally {
      this._suppressEmit = false;
    }
  }

  async register({ displayName, email, password, role = 'staff', storeIds = [] }, { deferEmit = false } = {}) {
    this._suppressEmit = Boolean(deferEmit);
    try {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (supabaseAdapter.isSupabaseMode()) {
        await supabaseAdapter.signUp({ email: cleanEmail, password, displayName, role, storeIds });
        let sbSession;
        try {
          sbSession = await supabaseAdapter.signInWithPassword(cleanEmail, password);
        } catch (err) {
          if (/confirm|terkonfirmasi/i.test(err.message)) {
            throw new Error('Akun berhasil dibuat! Silakan konfirmasi email Anda terlebih dahulu.');
          }
          throw err;
        }
        const synced = this.engine.syncExternalAuthUser({
          ...sbSession.user,
          displayName: displayName || sbSession.user.displayName,
          role,
          storeIds,
          password,
        });
        this.authSession = { userId: synced.id, mode: 'supabase', email: synced.email, loggedInAt: new Date().toISOString() };
        this._saveAuthSession(this.authSession);
        await this.pullFromCloud({ silent: true });
        const finalUser = this.engine.getCurrentUser();
        if (!deferEmit) this._emit();
        return finalUser;
      }

      const user = this.engine.registerPublicAccount({ displayName, email: cleanEmail, password, role, storeIds });
      this.authSession = { userId: user.id, mode: 'online', email: user.email, loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
      if (!deferEmit) this._emit();
      return user;
    } finally {
      this._suppressEmit = false;
    }
  }

  async refreshPublicApprovalPolicy({ silent = false } = {}) {
    try {
      const res = await supabaseAdapter.getPublicApprovalPolicy();
      const changed =
        !this.approvalPolicy.loaded ||
        this.approvalPolicy.registrationEnabled !== Boolean(res.registrationEnabled) ||
        this.approvalPolicy.requirePasswordApproval !== Boolean(res.requirePasswordApproval);
      this.approvalPolicy = {
        ...this.approvalPolicy,
        registrationEnabled: Boolean(res.registrationEnabled),
        requirePasswordApproval: Boolean(res.requirePasswordApproval),
        loaded: true,
      };
      if (changed && !silent) this._emit();
      return this.approvalPolicy;
    } catch {
      return this.approvalPolicy;
    }
  }

  async refreshMasterApprovals({ silent = false, force = false } = {}) {
    const cur = this.engine?.getCurrentUser?.();
    if (!cur || !this.engine.isMaster(cur)) return this.masterApprovals;
    if (this.masterApprovals.loading && !force) return this.masterApprovals;

    const prevSig = JSON.stringify({
      reg: this.approvalPolicy.registrationEnabled,
      pw: this.approvalPolicy.requirePasswordApproval,
      cnt: this.masterApprovals.pendingCount,
      err: this.masterApprovals.error,
      ids: (this.masterApprovals.requests || []).map((r) => `${r.id}:${r.status}`).join(','),
    });

    this.masterApprovals.loading = true;
    this.masterApprovals.error = '';
    try {
      const res = await supabaseAdapter.fetchMasterApprovals();
      if (res?.policy) {
        this.approvalPolicy = {
          registrationEnabled: Boolean(res.policy.registrationEnabled),
          requirePasswordApproval: Boolean(res.policy.requirePasswordApproval),
          loaded: true,
          updatedAt: res.policy.updatedAt || null,
          updatedBy: res.policy.updatedBy || '',
        };
      }
      this.masterApprovals = {
        pendingCount: Number(res?.pendingCount || 0),
        requests: Array.isArray(res?.requests) ? res.requests : [],
        loaded: true,
        attempted: true,
        loading: false,
        error: '',
      };
      const nextSig = JSON.stringify({
        reg: this.approvalPolicy.registrationEnabled,
        pw: this.approvalPolicy.requirePasswordApproval,
        cnt: this.masterApprovals.pendingCount,
        err: '',
        ids: this.masterApprovals.requests.map((r) => `${r.id}:${r.status}`).join(','),
      });
      if (!silent && (force || prevSig !== nextSig)) this._emit();
      return this.masterApprovals;
    } catch (err) {
      const errMsg = err.message || 'Gagal memuat antrean persetujuan.';
      this.masterApprovals.loading = false;
      this.masterApprovals.attempted = true;
      this.masterApprovals.error = errMsg;
      const nextSig = JSON.stringify({
        reg: this.approvalPolicy.registrationEnabled,
        pw: this.approvalPolicy.requirePasswordApproval,
        cnt: this.masterApprovals.pendingCount,
        err: errMsg,
        ids: (this.masterApprovals.requests || []).map((r) => `${r.id}:${r.status}`).join(','),
      });
      if (!silent && (force || prevSig !== nextSig)) this._emit();
      return this.masterApprovals;
    }
  }

  async updateApprovalPolicy(patch) {
    const next = {
      registrationEnabled:
        typeof patch.registrationEnabled === 'boolean'
          ? patch.registrationEnabled
          : this.approvalPolicy.registrationEnabled,
      requirePasswordApproval:
        typeof patch.requirePasswordApproval === 'boolean'
          ? patch.requirePasswordApproval
          : this.approvalPolicy.requirePasswordApproval,
    };
    const res = await supabaseAdapter.updateMasterApprovalPolicy(next);
    if (res?.policy) {
      this.approvalPolicy = {
        registrationEnabled: Boolean(res.policy.registrationEnabled),
        requirePasswordApproval: Boolean(res.policy.requirePasswordApproval),
        loaded: true,
        updatedAt: res.policy.updatedAt || new Date().toISOString(),
        updatedBy: res.policy.updatedBy || '',
      };
    }
    this._emit();
    return this.approvalPolicy;
  }

  async submitRegistrationRequest({ displayName, email, password, reason = '' }) {
    return supabaseAdapter.requestRegistration({
      displayName: String(displayName || '').trim(),
      email: String(email || '').trim().toLowerCase(),
      password: String(password || ''),
      reason: String(reason || '').trim(),
    });
  }

  async reviewAccountRequest({ id, action, displayName, role, storeIds, reviewNote = '' }) {
    const res = await supabaseAdapter.reviewMasterApproval({
      id,
      action,
      displayName,
      role,
      storeIds,
      reviewNote,
    });
    if (action === 'APPROVE' && res?.createdUser) {
      this.engine.syncExternalAuthUser({
        id: res.createdUser.id,
        email: res.createdUser.email,
        displayName: res.createdUser.displayName,
        role: res.createdUser.role,
        storeIds: res.createdUser.storeIds || [],
      });
      this._scheduleCloudPush(this.engine.state);
    }
    await this.refreshMasterApprovals({ silent: true });
    this._emit();
    return res;
  }

  async updateOwnAccount({ displayName, email, newPassword = '', reason = '' }) {
    const current = this.engine.getCurrentUser();
    if (!current) throw new Error('Sesi akun tidak ditemukan');
    const isMaster = this.engine.isMaster(current);
    const prevEmail = current.email || '';
    const cleanNewPass = String(newPassword || '').trim();

    // Non-Master (Karyawan) changing password while Master Password Approval is ON -> submit approval request
    if (!isMaster && cleanNewPass) {
      if (!this.approvalPolicy.loaded) {
        await this.refreshPublicApprovalPolicy({ silent: true });
      }
      if (this.approvalPolicy.requirePasswordApproval) {
        // Save profile name/email changes immediately (without changing password)
        const updated = this.engine.updateOwnProfile({
          displayName,
          email,
          password: '',
        });
        if (this.authSession) {
          this.authSession = { ...this.authSession, email: updated.email };
          this._saveAuthSession(this.authSession);
        }
        await supabaseAdapter.updateUserAccount({
          userId: updated.id,
          currentEmail: prevEmail,
          email: updated.email,
          displayName: updated.displayName,
          password: '',
          role: updated.role,
          storeIds: updated.storeIds || [],
          isSelf: true,
        });
        const pwRes = await supabaseAdapter.requestPasswordChange({
          email: updated.email,
          displayName: updated.displayName,
          newPassword: cleanNewPass,
          reason: reason || 'Pengajuan ganti password dari profil karyawan',
          source: 'profile',
        });
        this._scheduleCloudPush(this.engine.state);
        return {
          user: updated,
          passwordPending: Boolean(pwRes?.pending),
          message: pwRes?.message || 'Pengajuan ganti password dikirim ke Master untuk disetujui.',
        };
      }
    }

    const updated = this.engine.updateOwnProfile({
      displayName,
      email,
      password: cleanNewPass,
    });
    if (this.authSession) {
      this.authSession = { ...this.authSession, email: updated.email };
      this._saveAuthSession(this.authSession);
    }
    await supabaseAdapter.updateUserAccount({
      userId: updated.id,
      currentEmail: prevEmail,
      email: updated.email,
      displayName: updated.displayName,
      password: cleanNewPass,
      role: updated.role,
      storeIds: updated.storeIds || [],
      isSelf: true,
    });
    this._scheduleCloudPush(this.engine.state);
    return { user: updated, passwordPending: false };
  }

  async resetPasswordByEmail(email, newPassword, { reason = '', source = 'login' } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(newPassword || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Masukkan alamat email akun yang valid.');
    }
    if (cleanPass.length < 6) {
      throw new Error('Password baru minimal harus 6 karakter.');
    }

    const res = await supabaseAdapter.requestPasswordChange({
      email: cleanEmail,
      newPassword: cleanPass,
      reason: String(reason || '').trim(),
      source,
    });

    if (!res?.pending) {
      const existing = this.engine.state.users.find((u) => (u.email || '').toLowerCase() === cleanEmail);
      if (existing) {
        this.engine.updateUserPasswordDirect(existing.id, cleanPass);
      }
    }

    return {
      ok: true,
      pending: Boolean(res?.pending),
      email: cleanEmail,
      message:
        res?.message ||
        (res?.pending
          ? 'Pengajuan ganti password dikirim. Menunggu persetujuan Master.'
          : 'Password berhasil diperbarui.'),
    };
  }

  async createAccountWithCloudSync({ displayName, email, password, role = 'staff', storeIds = [] }) {
    const created = this.engine.addUser({ displayName, email, password, role, storeIds });
    if (supabaseAdapter.isSupabaseMode()) {
      await supabaseAdapter
        .updateUserAccount({
          currentEmail: created.email,
          email: created.email,
          displayName: created.displayName,
          password,
          role: created.role,
          storeIds: created.storeIds || [],
          isSelf: false,
        })
        .catch(() => {});
    }
    this._scheduleCloudPush(this.engine.state);
    return created;
  }

  async updateAccountWithCloudSync(userId, patch) {
    const existing = this.engine.state.users.find((u) => u.id === userId);
    const prevEmail = existing?.email || '';
    const isSelf = userId === this.engine.state.currentUserId;
    const updated = this.engine.updateUser(userId, patch);
    if (isSelf && this.authSession) {
      this.authSession = { ...this.authSession, email: updated.email };
      this._saveAuthSession(this.authSession);
    }
    if (supabaseAdapter.isSupabaseMode()) {
      await supabaseAdapter
        .updateUserAccount({
          userId: updated.id,
          currentEmail: prevEmail,
          email: updated.email,
          displayName: updated.displayName,
          password: patch.password || '',
          role: updated.role,
          storeIds: updated.storeIds || [],
          isSelf,
        })
        .catch(() => {});
    }
    this._scheduleCloudPush(this.engine.state);
    return updated;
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
    this.masterApprovals = {
      pendingCount: 0,
      requests: [],
      loaded: false,
      attempted: false,
      loading: false,
      error: '',
    };
    this._cloudHydrated = false;
    this._lastSyncedRevision = null;
    this.cloudBackups = {
      current: null,
      snapshots: [],
      loaded: false,
      attempted: false,
      loading: false,
      error: '',
    };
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
    this._scheduleCloudPush(this.engine.state, { allowEmptyOverwrite: true });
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
    this._scheduleCloudPush(this.engine.state, { allowEmptyOverwrite: true });
    if (!this.authSession) {
      this.authSession = { userId: this.engine.state.currentUserId, mode: 'local', loggedInAt: new Date().toISOString() };
      this._saveAuthSession(this.authSession);
    }
    this._emit();
  }
}

export const appStore = new AppStore();
