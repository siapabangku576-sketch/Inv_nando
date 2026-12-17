// Runtime environment configuration loaded from server /api/config or user overrides.
// Never store service_role or sb_secret_* keys in browser storage or client code.

const ENV_STORAGE_KEY = 'istock_env_config_v1';

let serverDefaults = {
  mode: 'local',
  supabaseUrl: '',
  supabaseAnonKey: '',
  timezone: 'Asia/Jakarta',
  currency: 'IDR',
};

export function normalizeSupabaseUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

let serverConfigLoaded = false;

export async function initEnvConfig() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return getEnvConfig();
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (res.ok) {
        const cfg = await res.json();
        if (cfg && typeof cfg === 'object') {
          serverConfigLoaded = true;
          serverDefaults = {
            ...serverDefaults,
            mode: cfg.mode === 'supabase' && cfg.supabaseUrl && cfg.supabaseAnonKey ? 'supabase' : 'local',
            supabaseUrl: normalizeSupabaseUrl(cfg.supabaseUrl || ''),
            supabaseAnonKey: String(cfg.supabaseAnonKey || '').trim(),
          };
          // Keep browser env cache aligned with active server config so stale local overrides never break login
          try {
            if (typeof localStorage !== 'undefined' && serverDefaults.mode === 'supabase') {
              localStorage.removeItem(ENV_STORAGE_KEY);
            }
          } catch {
            // ignore
          }
          return getEnvConfig();
        }
      }
      if (res.status === 404) break;
    } catch {
      // retry transient mobile network blips
    }
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  return getEnvConfig();
}

export function getEnvConfig() {
  const defaults = { ...serverDefaults };

  if (typeof window !== 'undefined' && window.__ISTOCK_CONFIG__) {
    Object.assign(defaults, window.__ISTOCK_CONFIG__);
  }

  if (serverConfigLoaded && defaults.mode === 'supabase' && defaults.supabaseUrl && defaults.supabaseAnonKey) {
    return defaults;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(ENV_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...defaults,
          ...parsed,
          supabaseUrl: normalizeSupabaseUrl(parsed.supabaseUrl || defaults.supabaseUrl),
          supabaseAnonKey: String(parsed.supabaseAnonKey || defaults.supabaseAnonKey).trim(),
        };
      }
    }
  } catch {
    // Ignore storage access failures in restricted browsing modes
  }

  return defaults;
}

export function saveEnvConfig(partial) {
  const current = getEnvConfig();
  const next = {
    ...current,
    ...partial,
    supabaseUrl: normalizeSupabaseUrl(partial.supabaseUrl !== undefined ? partial.supabaseUrl : current.supabaseUrl),
    supabaseAnonKey: String(partial.supabaseAnonKey !== undefined ? partial.supabaseAnonKey : current.supabaseAnonKey).trim(),
  };

  if (
    next.supabaseAnonKey &&
    (next.supabaseAnonKey.includes('service_role') || next.supabaseAnonKey.startsWith('sb_secret_'))
  ) {
    throw new Error('Jangan simpan Secret / service_role key di frontend! Gunakan Publishable / Anon key (sb_publishable_...).');
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(ENV_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}
