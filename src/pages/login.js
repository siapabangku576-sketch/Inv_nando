// Login & Register view aligned to Clearday DESIGN.md and anti-slop craft rules.

import { escapeHTML } from '../utils/format.js';
import { icon } from '../components/icons.js';
import { closeModal, openModal, showToast } from '../components/ui.js';
import { appStore } from '../services/store.js';
import { UNSOLD_UNIT_STATUSES } from '../services/engine.js';

let authTab = 'login';

export function playAuthLoadingTransition({ user, businessName }) {
  return new Promise((resolve) => {
    const root = document.getElementById('auth-transition-root');
    if (!root) {
      resolve();
      return;
    }

    const isMaster = user?.role === 'owner';
    const cleanName = String(user?.displayName || 'Pengguna').replace(/\s*\([^)]*\)\s*$/g, '').trim() || 'Pengguna';
    const cleanBiz = String(businessName || 'iStock').replace(/\s*\(Demo\)\s*/gi, '').trim() || 'iStock';
    const steps = isMaster
      ? [
          'Memverifikasi kredensial akun...',
          'Memuat stok IMEI, penjualan, dan saldo rekening...',
          'Menyiapkan ruang kerja Master...',
        ]
      : [
          'Memverifikasi akses cabang...',
          'Memuat daftar unit Siap Jual...',
          'Menyiapkan ruang kerja penjualan...',
        ];

    root.innerHTML = `
      <div class="auth-loader-overlay" id="auth-loader-overlay" role="status" aria-live="polite">
        <div class="auth-loader-card">
          <div class="auth-loader-logo">iS</div>
          <span class="role-chip ${isMaster ? 'master' : 'staff'}">${isMaster ? 'MASTER' : 'KARYAWAN'}</span>
          <h2 class="auth-loader-title">Selamat datang, ${escapeHTML(cleanName)}</h2>
          <p class="auth-loader-step" id="auth-loader-step">${escapeHTML(steps[0])}</p>
          <div class="auth-loader-bar-track">
            <div class="auth-loader-bar-fill" id="auth-loader-bar-fill"></div>
          </div>
          <div class="auth-loader-brand">
            <img src="assets/img/daysheet-logo.png" alt="DaySheet" width="18" height="18" />
            <span>${escapeHTML(cleanBiz)} · <strong>daysheet.id</strong></span>
          </div>
        </div>
      </div>
    `;

    const stepEl = root.querySelector('#auth-loader-step');
    const barEl = root.querySelector('#auth-loader-bar-fill');
    const overlayEl = root.querySelector('#auth-loader-overlay');

    requestAnimationFrame(() => {
      if (barEl) barEl.style.width = '38%';
    });

    setTimeout(() => {
      if (stepEl) stepEl.textContent = steps[1];
      if (barEl) barEl.style.width = '76%';
    }, 360);

    setTimeout(() => {
      if (stepEl) stepEl.textContent = steps[2];
      if (barEl) barEl.style.width = '100%';
      resolve();
    }, 760);

    setTimeout(() => {
      overlayEl?.classList.add('fade-out');
      setTimeout(() => {
        root.innerHTML = '';
      }, 260);
    }, 1040);
  });
}

export function renderLoginPage(root, engine) {
  const stores = engine.state.stores.filter((s) => s.isActive);

  const cleanBizName = String(engine.state.business.name || 'iStock Indonesia').replace(/\s*\(Demo\)\s*/gi, '').trim() || engine.state.business.name;
  const activeStockCount = engine.state.inventoryUnits.filter((u) => UNSOLD_UNIT_STATUSES.includes(u.status)).length;
  const totalImeiCount = engine.state.inventoryUnits.reduce((sum, u) => sum + 1 + (u.imei2 ? 1 : 0), 0);
  const activeSalesCount = engine.state.sales.filter((s) => s.status === 'ACTIVE').length;

  root.innerHTML = `
    <div class="auth-shell">
      <section class="auth-hero" aria-label="Ringkasan sistem iStock">
        <div class="auth-hero-top">
          <div class="auth-brand-row">
            <div class="brand-mark auth-brand-mark">iS</div>
            <div>
              <div class="auth-brand-title">${escapeHTML(cleanBizName)}</div>
              <div class="auth-brand-sub">iPhone Store Management System</div>
            </div>
          </div>

          <div class="auth-hero-stage">
            <div class="auth-hero-left-col">
              <h1 class="auth-hero-headline">
                Kelola stok IMEI, penjualan, barter &amp; keuangan
                <span class="hl-accent">lebih rapi.</span>
              </h1>

              <p class="auth-hero-desc">
                Satu ruang kerja untuk pelacakan unit iPhone 4 digit IMEI, transaksi penjualan &amp; tukar tambah, bukti pembayaran PDF, hingga laporan neraca yang selalu seimbang.
              </p>

              <dl class="auth-cap-list">
                <div class="auth-cap-item">
                  <dt>${icon('box', 15)} Stok &amp; IMEI</dt>
                  <dd>Status Siap Jual, Maintenance, dan Stock Opname cepat.</dd>
                </div>
                <div class="auth-cap-item">
                  <dt>${icon('shoppingBag', 15)} Penjualan &amp; PDF</dt>
                  <dd>Multi-pembayaran, cicilan, dan kirim bukti PDF ke WhatsApp.</dd>
                </div>
                <div class="auth-cap-item">
                  <dt>${icon('repeat', 15)} Barter / Tukar Tambah</dt>
                  <dd>Selisih dana masuk &amp; keluar tercatat otomatis ke rekening.</dd>
                </div>
                <div class="auth-cap-item">
                  <dt>${icon('barChart', 15)} Akuntansi Seimbang</dt>
                  <dd>Arus kas, laba rugi, dan neraca terhitung otomatis.</dd>
                </div>
              </dl>
            </div>

            <div class="auth-hero-phone-col" aria-hidden="true">
              <div class="auth-phone-stage">
                <img
                  src="assets/img/hero-iphones.png?v=4"
                  alt=""
                  width="476"
                  height="612"
                  fetchpriority="high"
                  class="auth-phone-img"
                />
                <div class="auth-phone-contact"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="auth-hero-bottom">
          <div class="auth-stats-strip">
            <div class="auth-stat-item">
              <div class="auth-stat-val num">${activeStockCount.toLocaleString('id-ID')}</div>
              <div class="auth-stat-lbl">Unit Aktif</div>
            </div>
            <div class="auth-stat-item">
              <div class="auth-stat-val num">${totalImeiCount.toLocaleString('id-ID')}</div>
              <div class="auth-stat-lbl">IMEI Tercatat</div>
            </div>
            <div class="auth-stat-item">
              <div class="auth-stat-val num">${activeSalesCount.toLocaleString('id-ID')}</div>
              <div class="auth-stat-lbl">Transaksi Aktif</div>
            </div>
          </div>
        </div>
      </section>

      <section class="auth-panel-wrap" aria-label="Autentikasi pengguna">
        <div class="auth-card-col">
          <div class="auth-card">
            <div class="auth-tabs" role="tablist">
              <button type="button" role="tab" aria-selected="${authTab === 'login'}" class="auth-tab-btn ${authTab === 'login' ? 'active' : ''}" data-auth-tab="login">
                ${icon('user', 15)} Masuk Akun
              </button>
              <button type="button" role="tab" aria-selected="${authTab === 'register'}" class="auth-tab-btn ${authTab === 'register' ? 'active' : ''}" data-auth-tab="register">
                ${icon('userPlus', 15)} Daftar Akun Baru
              </button>
            </div>

            ${
              authTab === 'login'
                ? `<div class="auth-card-head">
                    <h2>Masuk ke ${escapeHTML(cleanBizName)}</h2>
                    <p>Gunakan email dan password akun Anda untuk melanjutkan.</p>
                  </div>

                  <form id="login-form" class="auth-form">
                    <div class="form-field">
                      <label for="login-email">Email Akun <span class="req">*</span></label>
                      <div class="auth-input-wrap">
                        <span class="auth-input-icon">${icon('mail', 16)}</span>
                        <input class="input auth-input" type="email" name="email" id="login-email" placeholder="nama@toko.id" autocomplete="username" required />
                      </div>
                    </div>
                    <div class="form-field">
                      <label for="login-password">Password <span class="req">*</span></label>
                      <div class="auth-input-wrap">
                        <span class="auth-input-icon">${icon('lock', 16)}</span>
                        <input class="input auth-input has-toggle" type="password" name="password" id="login-password" placeholder="Masukkan password" autocomplete="current-password" required />
                        <button type="button" class="auth-pass-toggle" id="toggle-login-pass" aria-label="Tampilkan atau sembunyikan password">
                          ${icon('eye', 16)}
                        </button>
                      </div>
                    </div>
                    <div style="display:flex;justify-content:flex-end;margin:-6px 0 4px;">
                      <button type="button" id="btn-forgot-password" style="border:none;background:transparent;color:var(--primary);font:inherit;font-size:12px;font-weight:600;cursor:pointer;padding:2px 0;">
                        Lupa password? Atur ulang
                      </button>
                    </div>
                    <button type="submit" class="btn btn-primary auth-submit" id="login-submit-btn">
                      ${icon('logIn', 16)} <span>Masuk ke Dashboard</span>
                    </button>
                  </form>`
                : `<div class="auth-card-head">
                    <h2>Daftar Akun Baru</h2>
                    <p>Buat akun baru dan tentukan hak akses cabang Anda.</p>
                  </div>

                  <form id="register-form" class="auth-form">
                    <div class="form-field">
                      <label for="reg-name">Nama Lengkap <span class="req">*</span></label>
                      <div class="auth-input-wrap">
                        <span class="auth-input-icon">${icon('user', 16)}</span>
                        <input class="input auth-input" id="reg-name" name="displayName" placeholder="Nama lengkap pengguna" required />
                      </div>
                    </div>
                    <div class="form-field">
                      <label for="reg-email">Email Akun <span class="req">*</span></label>
                      <div class="auth-input-wrap">
                        <span class="auth-input-icon">${icon('mail', 16)}</span>
                        <input class="input auth-input" id="reg-email" type="email" name="email" placeholder="nama@toko.id" required />
                      </div>
                    </div>
                    <div class="form-field">
                      <label for="reg-password">Password (min. 6 karakter) <span class="req">*</span></label>
                      <div class="auth-input-wrap">
                        <span class="auth-input-icon">${icon('lock', 16)}</span>
                        <input class="input auth-input has-toggle" type="password" name="password" id="reg-password" minlength="6" placeholder="Minimal 6 karakter" required />
                        <button type="button" class="auth-pass-toggle" id="toggle-reg-pass" aria-label="Tampilkan atau sembunyikan password">
                          ${icon('eye', 16)}
                        </button>
                      </div>
                    </div>
                    <div class="form-field">
                      <label for="reg-role">Hak Akses <span class="req">*</span></label>
                      <select class="input" name="role" id="reg-role">
                        <option value="staff">Karyawan (Fokus Penjualan &amp; Stok Cabang)</option>
                        <option value="owner">Master / Owner (Akses Penuh Keuangan &amp; Pengaturan)</option>
                      </select>
                    </div>
                    ${
                      stores.length > 0
                        ? `<div class="form-field" id="reg-stores-wrap">
                            <label>Cabang yang Diakses (Khusus Karyawan)</label>
                            <div class="auth-stores-tray">
                              ${stores
                                .map(
                                  (s) => `<label class="auth-store-check">
                                    <input type="checkbox" name="storeIds" value="${s.id}" checked /> ${escapeHTML(s.name)}
                                  </label>`
                                )
                                .join('')}
                            </div>
                          </div>`
                        : ''
                    }
                    <button type="submit" class="btn btn-primary auth-submit" id="reg-submit-btn">
                      ${icon('checkCircle', 16)} <span>Daftar &amp; Masuk</span>
                    </button>
                  </form>`
            }
          </div>

          <div class="auth-right-foot">
            <img src="assets/img/daysheet-logo.png" alt="DaySheet" width="18" height="18" />
            <span>Copyright &copy; ${new Date().getFullYear()} by <strong>daysheet.id</strong></span>
            <span>·</span>
            <button type="button" id="btn-clear-browser-cache" style="border:none;background:transparent;color:var(--primary);font:inherit;font-weight:600;cursor:pointer;padding:0;text-decoration:underline;">Bersihkan Cache</button>
          </div>
        </div>
      </section>
    </div>
  `;

  root.querySelector('#btn-forgot-password')?.addEventListener('click', () => {
    const prefillEmail = root.querySelector('#login-email')?.value || '';
    openModal({
      title: 'Atur Ulang Password Akun',
      size: 'sm',
      bodyHTML: `
        <form id="forgot-pass-form" class="form-grid">
          <div class="form-field full">
            <label>Email Akun Terdaftar <span class="req">*</span></label>
            <input class="input" type="email" name="email" value="${escapeHTML(prefillEmail)}" placeholder="nama@email.com" required />
          </div>
          <div class="form-field full">
            <label>Password Baru (min. 6 karakter) <span class="req">*</span></label>
            <input class="input" type="password" name="newPassword" minlength="6" placeholder="Masukkan password baru" required autocomplete="new-password" />
          </div>
          <div class="form-field full">
            <label>Konfirmasi Password Baru <span class="req">*</span></label>
            <input class="input" type="password" name="confirmPassword" minlength="6" placeholder="Ulangi password baru" required autocomplete="new-password" />
          </div>
        </form>
      `,
      footerHTML: `
        <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
        <button type="submit" form="forgot-pass-form" class="btn btn-primary" id="forgot-pass-submit">Simpan Password Baru</button>
      `,
      onMount: (panel) => {
        panel.querySelector('#forgot-pass-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.target);
          const email = String(fd.get('email') || '').trim().toLowerCase();
          const newPassword = String(fd.get('newPassword') || '').trim();
          const confirmPassword = String(fd.get('confirmPassword') || '').trim();
          if (newPassword !== confirmPassword) {
            showToast('Konfirmasi password baru tidak cocok', 'error');
            return;
          }
          const btn = panel.querySelector('#forgot-pass-submit');
          if (btn) btn.disabled = true;
          try {
            await appStore.resetPasswordByEmail(email, newPassword);
            closeModal();
            const emailInput = root.querySelector('#login-email');
            const passInput = root.querySelector('#login-password');
            if (emailInput) emailInput.value = email;
            if (passInput) passInput.value = newPassword;
            showToast('Password berhasil diubah! Klik "Masuk ke Dashboard" sekarang.');
          } catch (err) {
            showToast(err.message, 'error');
            if (btn) btn.disabled = false;
          }
        });
      },
    });
  });

  root.querySelector('#btn-clear-browser-cache')?.addEventListener('click', () => {
    try {
      localStorage.removeItem('istock_env_config_v1');
      localStorage.removeItem('istock_supabase_session_v1');
      localStorage.removeItem('istock_auth_session_v1');
      localStorage.removeItem('istock_state_v1');
      localStorage.removeItem('istock_cache_epoch');
      sessionStorage.clear();
    } catch {
      // ignore
    }
    showToast('Cache browser dibersihkan. Memuat ulang...');
    setTimeout(() => window.location.reload(), 300);
  });

  root.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      authTab = btn.dataset.authTab;
      renderLoginPage(root, engine);
    });
  });

  const wirePassToggle = (btnId, inputId) => {
    const btn = root.querySelector(`#${btnId}`);
    const inp = root.querySelector(`#${inputId}`);
    btn?.addEventListener('click', () => {
      if (!inp) return;
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      btn.innerHTML = showing ? icon('eye', 16) : icon('eyeOff', 16);
    });
  };
  wirePassToggle('toggle-login-pass', 'login-password');
  wirePassToggle('toggle-reg-pass', 'reg-password');

  root.querySelectorAll('[data-fill-email]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emailIn = root.querySelector('#login-email');
      const passIn = root.querySelector('#login-password');
      if (emailIn) emailIn.value = btn.dataset.fillEmail;
      passIn?.focus();
    });
  });

  const regRole = root.querySelector('#reg-role');
  const regStoresWrap = root.querySelector('#reg-stores-wrap');
  regRole?.addEventListener('change', () => {
    if (regStoresWrap) regStoresWrap.style.display = regRole.value === 'owner' ? 'none' : 'flex';
  });

  root.querySelector('#login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = root.querySelector('#login-submit-btn');
    const origHTML = btn?.innerHTML || '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="btn-spinner"></span><span>Memverifikasi...</span>`;
    }
    try {
      const user = await appStore.login(fd.get('email'), fd.get('password'), { deferEmit: true });
      await playAuthLoadingTransition({ user, businessName: engine.state.business.name });
      appStore.commitAuthView();
    } catch (err) {
      showToast(err.message, 'error');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHTML;
      }
    }
  });

  root.querySelector('#register-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = root.querySelector('#reg-submit-btn');
    const origHTML = btn?.innerHTML || '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="btn-spinner"></span><span>Membuat Akun...</span>`;
    }
    try {
      const user = await appStore.register(
        {
          displayName: fd.get('displayName'),
          email: fd.get('email'),
          password: fd.get('password'),
          role: fd.get('role'),
          storeIds: fd.getAll('storeIds'),
        },
        { deferEmit: true }
      );
      await playAuthLoadingTransition({ user, businessName: engine.state.business.name });
      appStore.commitAuthView();
    } catch (err) {
      showToast(err.message, 'error');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHTML;
      }
    }
  });
}
