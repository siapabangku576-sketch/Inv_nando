// Page: Settings — Clean 2-Column Clearday Settings Console (Modal-First CRUD, Zero Inline Form Clutter)

import {
  downloadTextFile,
  escapeHTML,
  formatDateID,
  formatDateTimeID,
  formatIDR,
  formatIDRInput,
  parseIDR,
  todayWIB,
} from '../utils/format.js';
import { icon } from '../components/icons.js';
import {
  activeStatusBadge,
  closeModal,
  openConfirmDialog,
  openModal,
  openSavePreviewModal,
  showToast,
} from '../components/ui.js';
import { appStore } from '../services/store.js';
import { supabaseAdapter } from '../services/supabaseAdapter.js';

const SETTINGS_GROUPS = [
  {
    label: 'Umum & Keuangan',
    items: [
      { id: 'business', label: 'Identitas Bisnis', icon: 'store' },
      { id: 'opening', label: 'Keuangan Awal', icon: 'wallet' },
    ],
  },
  {
    label: 'Master Data',
    items: [
      { id: 'stores', label: 'Cabang Toko', icon: 'layers' },
      { id: 'products', label: 'Model & Warna', icon: 'smartphone' },
      { id: 'dropdowns', label: 'Dropdown & Asal Unit', icon: 'truck' },
      { id: 'platforms', label: 'Platform H+1 & Metode', icon: 'clock' },
      { id: 'accounts', label: 'Kas & Rekening', icon: 'arrowsLR' },
      { id: 'categories', label: 'Kategori Biaya', icon: 'receipt' },
    ],
  },
  {
    label: 'Akses & Sistem',
    items: [
      { id: 'users', label: 'Akun & Hak Akses', icon: 'user' },
      { id: 'backup', label: 'Backup & Sistem', icon: 'shield' },
    ],
  },
];

const ALL_TAB_IDS = new Set(SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.id)));

const ACC_TYPE_LABEL = {
  cash: 'Kas Toko',
  bank: 'Rekening Bank',
  main_bank: 'Rekening Utama',
  ewallet: 'E-Wallet',
  other: 'Lainnya',
};

export function renderSettingsPage(container, ctx) {
  const { engine, subPage = 'business', navigate } = ctx;
  const isOwner = engine.getCurrentUser()?.role === 'owner';
  const activeTab = ALL_TAB_IDS.has(subPage) ? subPage : 'business';

  if (!isOwner) {
    container.innerHTML = `<div class="alert alert-warning">${icon('shield', 18)}<div>Pengaturan sistem &amp; master data hanya dapat diakses oleh peran <strong>Master / Owner</strong>.</div></div>`;
    return;
  }

  container.innerHTML = `
    <div class="settings-shell">
      <nav class="settings-nav" aria-label="Kategori Pengaturan">
        ${SETTINGS_GROUPS.map(
          (g) => `
            <div class="settings-nav-group">
              <div class="settings-nav-group-label">${escapeHTML(g.label)}</div>
              ${g.items
                .map(
                  (t) => `<button type="button" class="settings-nav-item ${activeTab === t.id ? 'active' : ''}" data-set-tab="${t.id}">
                    ${icon(t.icon, 15)} <span>${escapeHTML(t.label)}</span>
                    ${t.id === 'users' && appStore.masterApprovals.pendingCount > 0 ? `<span class="nav-badge danger" style="margin-left:auto;">${appStore.masterApprovals.pendingCount}</span>` : ''}
                  </button>`
                )
                .join('')}
            </div>
          `
        ).join('')}
      </nav>
      <div class="settings-panel" id="settings-body"></div>
    </div>
  `;

  container.querySelectorAll('[data-set-tab]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('settings', btn.dataset.setTab));
  });

  const body = container.querySelector('#settings-body');
  switch (activeTab) {
    case 'opening':
      renderOpeningFinanceTab(body, engine);
      break;
    case 'stores':
      renderStoresTab(body, engine);
      break;
    case 'products':
      renderProductsTab(body, engine);
      break;
    case 'dropdowns':
      renderDropdownsTab(body, engine);
      break;
    case 'platforms':
      renderPlatformsTab(body, engine);
      break;
    case 'accounts':
      renderAccountsSettingsTab(body, engine);
      break;
    case 'categories':
      renderCategoriesTab(body, engine);
      break;
    case 'users':
      renderUsersTab(body, engine);
      break;
    case 'backup':
      renderBackupAuditTab(body, engine);
      break;
    default:
      renderBusinessTab(body, engine);
      break;
  }
}

/* =========================================================================
   1. IDENTITAS BISNIS
   ========================================================================= */
function renderBusinessTab(container, engine) {
  const b = engine.state.business;
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Identitas Bisnis &amp; Kebijakan Kas</div>
          <div class="card-desc">Informasi toko yang tampil pada kuitansi PDF pembayaran dan laporan resmi.</div>
        </div>
      </div>
      <div class="card-body">
        <form id="biz-form" class="form-grid">
          <div class="form-field">
            <label>Nama Bisnis / Toko <span class="req">*</span></label>
            <input class="input" name="name" value="${escapeHTML(b.name)}" required />
          </div>
          <div class="form-field">
            <label>Kontak / Telepon</label>
            <input class="input" name="contact" value="${escapeHTML(b.contact || '')}" placeholder="08xx-xxxx-xxxx" />
          </div>
          <div class="form-field full">
            <label>Alamat Kantor / Pusat</label>
            <input class="input" name="address" value="${escapeHTML(b.address || '')}" placeholder="Alamat lengkap toko pusat" />
          </div>
          <div class="form-field full">
            <label class="checkbox-card" style="background:var(--surface-subtle);border-color:var(--border);">
              <input type="checkbox" name="allowNegativeCash" ${b.allowNegativeCash ? 'checked' : ''} />
              <span>Izinkan saldo kas/rekening bernilai negatif (overdraft) — biarkan nonaktif untuk kontrol kas ketat.</span>
            </label>
          </div>
          <div class="form-field full" style="align-items:flex-end;">
            <button type="submit" class="btn btn-primary">${icon('checkCircle', 15)} Simpan Identitas Bisnis</button>
          </div>
        </form>
      </div>
    </div>
  `;

  container.querySelector('#biz-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      engine.updateBusiness({
        name: fd.get('name'),
        contact: fd.get('contact'),
        address: fd.get('address'),
        allowNegativeCash: fd.get('allowNegativeCash') === 'on',
      });
      showToast('Identitas bisnis berhasil diperbarui');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* =========================================================================
   2. KEUANGAN AWAL SEBELUM SISTEM
   ========================================================================= */
function renderOpeningFinanceTab(container, engine) {
  const accounts = engine.state.accounts.filter((a) => a.isActive);
  const saved = engine.state.openingFinance || {};
  const cutoffDate = saved.cutoffDate || engine.state.createdAt || todayWIB();

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Keuangan Awal Sebelum Memakai Sistem</div>
          <div class="card-desc">Masukkan saldo kas, bank, e-wallet, persediaan, piutang &amp; utang awal. Selisih bersih dicatat otomatis sebagai Modal Awal (Neraca Rp0).</div>
        </div>
      </div>
      <div class="card-body">
        <form id="opening-finance-form">
          <div class="form-section">
            <div class="form-section-title">${icon('wallet', 15)} 1. Tanggal Cutoff &amp; Saldo Awal Akun Kas / Bank / E-Wallet</div>
            <div class="form-grid cols-2">
              <div class="form-field">
                <label>Tanggal Cutoff Saldo Awal <span class="req">*</span></label>
                <input class="input" type="date" name="cutoffDate" value="${cutoffDate}" required />
              </div>
              <div class="form-field">
                <label>Catatan Pembukuan Awal</label>
                <input class="input" name="notes" value="${escapeHTML(saved.notes || '')}" placeholder="Contoh: Saldo penutupan manual sebelum iStock" />
              </div>
              ${accounts
                .map(
                  (a) => `<div class="form-field">
                    <label>${escapeHTML(a.name)} <span style="color:var(--muted);font-weight:400;">(${ACC_TYPE_LABEL[a.type] || a.type})</span></label>
                    <input class="input num" name="acc_${a.id}" inputmode="numeric" value="${formatIDRInput(a.openingBalance || 0)}" />
                  </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="form-section">
            <div class="form-section-title">${icon('barChart', 15)} 2. Aset &amp; Kewajiban Awal Lainnya (Opsional)</div>
            <div class="form-grid cols-3">
              <div class="form-field">
                <label>Nilai Persediaan Awal Tambahan (IDR)</label>
                <input class="input num" name="openingInventoryValue" inputmode="numeric" value="${formatIDRInput(saved.openingInventoryValue || 0)}" />
              </div>
              <div class="form-field">
                <label>Piutang Pelanggan Awal (IDR)</label>
                <input class="input num" name="openingReceivable" inputmode="numeric" value="${formatIDRInput(saved.openingReceivable || 0)}" />
              </div>
              <div class="form-field">
                <label>Utang Usaha / Supplier Awal (IDR)</label>
                <input class="input num" name="openingPayable" inputmode="numeric" value="${formatIDRInput(saved.openingPayable || 0)}" />
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">${icon('eye', 15)} Pratinjau &amp; Simpan Keuangan Awal</button>
          </div>
        </form>
      </div>
    </div>
  `;

  container.querySelector('#opening-finance-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const accBalances = accounts.map((a) => ({
      accountId: a.id,
      name: a.name,
      amount: parseIDR(fd.get(`acc_${a.id}`)),
    }));
    const invVal = parseIDR(fd.get('openingInventoryValue'));
    const recVal = parseIDR(fd.get('openingReceivable'));
    const payVal = parseIDR(fd.get('openingPayable'));
    const totalCash = accBalances.reduce((s, x) => s + x.amount, 0);
    const netModal = totalCash + invVal + recVal - payVal;

    openSavePreviewModal({
      title: 'Pratinjau Keuangan Awal',
      rows: [
        { label: 'Tanggal Cutoff', value: formatDateID(fd.get('cutoffDate')) },
        ...accBalances.map((x) => ({ label: `Saldo Awal ${x.name}`, value: formatIDR(x.amount), num: true })),
        { label: 'Persediaan Awal Tambahan', value: formatIDR(invVal), num: true },
        { label: 'Piutang Awal', value: formatIDR(recVal), num: true },
        { label: 'Utang Usaha Awal', value: formatIDR(payVal), num: true },
        { label: 'Total Modal Awal Bersih', value: formatIDR(netModal), num: true, highlight: true },
      ],
      onConfirm: () => {
        try {
          engine.saveOpeningFinances({
            cutoffDate: fd.get('cutoffDate'),
            accountBalances: accBalances.map(({ accountId, amount }) => ({ accountId, amount })),
            openingInventoryValue: invVal,
            openingReceivable: recVal,
            openingPayable: payVal,
            notes: fd.get('notes'),
          });
          showToast('Keuangan awal berhasil disimpan dan langsung masuk ke Laporan Keuangan');
        } catch (err) {
          showToast(err.message, 'error');
        }
      },
    });
  });
}

/* =========================================================================
   3. CABANG TOKO (Modal-First CRUD)
   ========================================================================= */
function renderStoresTab(container, engine) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Daftar Cabang Toko (${engine.state.stores.length})</div>
          <div class="card-desc">Kelola lokasi cabang penyimpanan stok dan penjualan.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-store">${icon('plus', 14)} Tambah Cabang</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kode</th><th>Nama Cabang</th><th>Telepon &amp; Alamat</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
          <tbody>
            ${engine.state.stores
              .map(
                (s) => `<tr>
                  <td class="mono" style="font-weight:700;">${escapeHTML(s.code || '-')}</td>
                  <td><strong>${escapeHTML(s.name)}</strong></td>
                  <td>
                    <div>${escapeHTML(s.address || '-')}</div>
                    ${s.phone ? `<div style="font-size:11.5px;color:var(--muted);">${escapeHTML(s.phone)}</div>` : ''}
                  </td>
                  <td>${activeStatusBadge(s.isActive)}</td>
                  <td class="col-actions">
                    <div class="action-group">
                      <button type="button" class="act-btn act-icon act-edit" data-edit-store="${s.id}" title="Edit Cabang">${icon('edit', 14)}</button>
                      <button type="button" class="act-btn act-neutral" data-toggle-store="${s.id}">${s.isActive ? 'Nonaktif' : 'Aktif'}</button>
                      <button type="button" class="act-btn act-icon act-danger" data-del-store="${s.id}" title="Hapus Cabang">${icon('trash', 14)}</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-open-add-store')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Cabang Toko',
      size: 'sm',
      bodyHTML: `
        <form id="add-store-modal-form" class="form-grid">
          <div class="form-field full"><label>Nama Cabang <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: Cabang Surabaya" required /></div>
          <div class="form-field"><label>Kode Cabang</label><input class="input mono" name="code" placeholder="SBY" maxlength="6" /></div>
          <div class="form-field"><label>Telepon</label><input class="input" name="phone" placeholder="031-xxxx" /></div>
          <div class="form-field full"><label>Alamat Lengkap</label><input class="input" name="address" placeholder="Alamat cabang" /></div>
        </form>
      `,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-store-modal-form" class="btn btn-primary">${icon('plus', 14)} Simpan Cabang</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-store-modal-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            engine.addStore({ name: fd.get('name'), code: fd.get('code'), phone: fd.get('phone'), address: fd.get('address') });
            closeModal();
            showToast('Cabang baru berhasil ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelectorAll('[data-edit-store]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = engine.state.stores.find((x) => x.id === btn.dataset.editStore);
      if (!s) return;
      openModal({
        title: `Edit Cabang — ${s.name}`,
        size: 'sm',
        bodyHTML: `
          <form id="edit-store-form" class="form-grid">
            <div class="form-field full"><label>Nama Cabang *</label><input class="input" name="name" value="${escapeHTML(s.name)}" required /></div>
            <div class="form-field"><label>Kode</label><input class="input mono" name="code" value="${escapeHTML(s.code || '')}" maxlength="6" /></div>
            <div class="form-field"><label>Telepon</label><input class="input" name="phone" value="${escapeHTML(s.phone || '')}" /></div>
            <div class="form-field full"><label>Alamat</label><input class="input" name="address" value="${escapeHTML(s.address || '')}" /></div>
          </form>
        `,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-store-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-store-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            try {
              engine.updateStore(s.id, { name: fd.get('name'), code: fd.get('code'), phone: fd.get('phone'), address: fd.get('address') });
              closeModal();
              showToast('Cabang diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  container.querySelectorAll('[data-toggle-store]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = engine.state.stores.find((x) => x.id === btn.dataset.toggleStore);
      if (!s) return;
      try {
        engine.updateStore(s.id, { isActive: !s.isActive });
        showToast(`Status cabang "${s.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-del-store]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = engine.state.stores.find((x) => x.id === btn.dataset.delStore);
      if (!s) return;
      openConfirmDialog({
        title: `Hapus Cabang ${s.name}?`,
        message: 'Cabang yang belum memiliki transaksi atau stok akan dihapus permanen.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteStore(s.id);
            showToast(`Cabang "${s.name}" berhasil dihapus`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

/* =========================================================================
   4. MODEL & WARNA IPHONE (Modal-First CRUD)
   ========================================================================= */
function renderProductsTab(container, engine) {
  const colors = engine.state.iphoneColors || [];
  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Master Model iPhone (${engine.state.productModels.length})</div>
            <div class="card-desc">Pilihan otomatis di dropdown Model iPhone.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-model">${icon('plus', 14)} Model</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama Model</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
            <tbody>
              ${engine.state.productModels
                .map(
                  (m) => `<tr>
                    <td><strong>${escapeHTML(m.name)}</strong></td>
                    <td>${activeStatusBadge(m.isActive)}</td>
                    <td class="col-actions">
                      <div class="action-group">
                        <button type="button" class="act-btn act-icon act-edit" data-edit-model="${m.id}" title="Edit Model">${icon('edit', 14)}</button>
                        <button type="button" class="act-btn act-neutral" data-toggle-model="${m.id}">${m.isActive ? 'Nonaktif' : 'Aktif'}</button>
                        <button type="button" class="act-btn act-icon act-danger" data-del-model="${m.id}" title="Hapus Model">${icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Master Warna iPhone (${colors.length})</div>
            <div class="card-desc">Pilihan warna + swatch di seluruh combobox.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-color">${icon('plus', 14)} Warna</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Warna</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
            <tbody>
              ${colors
                .map(
                  (c) => `<tr>
                    <td>
                      <span style="display:inline-flex;align-items:center;gap:8px;font-weight:600;">
                        <span class="combobox-swatch" style="background:${escapeHTML(c.hex || '#64748B')};width:14px;height:14px;"></span>
                        ${escapeHTML(c.name)}
                      </span>
                    </td>
                    <td>${activeStatusBadge(c.isActive)}</td>
                    <td class="col-actions">
                      <div class="action-group">
                        <button type="button" class="act-btn act-icon act-edit" data-edit-color="${c.id}" title="Edit Warna">${icon('edit', 14)}</button>
                        <button type="button" class="act-btn act-neutral" data-toggle-color="${c.id}">${c.isActive ? 'Nonaktif' : 'Aktif'}</button>
                        <button type="button" class="act-btn act-icon act-danger" data-del-color="${c.id}" title="Hapus Warna">${icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-open-add-model')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Master Model iPhone',
      size: 'sm',
      bodyHTML: `<form id="add-mdl-form"><div class="form-field"><label>Nama Model <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: iPhone 16e / iPhone 17 Pro" required /></div></form>`,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-mdl-form" class="btn btn-primary">Simpan Model</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-mdl-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          try {
            engine.addProductModel({ name: new FormData(e.target).get('name') });
            closeModal();
            showToast('Model iPhone ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelector('#btn-open-add-color')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Master Warna iPhone',
      size: 'sm',
      bodyHTML: `
        <form id="add-clr-form" class="form-grid">
          <div class="form-field full"><label>Nama Warna <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: Desert Titanium / Ultramarine" required /></div>
          <div class="form-field full"><label>Warna Swatch</label><input type="color" name="hex" value="#1257E3" style="width:64px;height:40px;border:1px solid var(--border-strong);border-radius:8px;padding:2px;cursor:pointer;" /></div>
        </form>
      `,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-clr-form" class="btn btn-primary">Simpan Warna</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-clr-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            engine.addIphoneColor({ name: fd.get('name'), hex: fd.get('hex') });
            closeModal();
            showToast('Warna iPhone ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelectorAll('[data-edit-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = (engine.state.iphoneColors || []).find((x) => x.id === btn.dataset.editColor);
      if (!c) return;
      openModal({
        title: 'Edit Warna iPhone',
        size: 'sm',
        bodyHTML: `
          <form id="edit-clr-form" class="form-grid">
            <div class="form-field full"><label>Nama Warna *</label><input class="input" name="name" value="${escapeHTML(c.name)}" required /></div>
            <div class="form-field full"><label>Kode Warna Swatch</label><input type="color" name="hex" value="${escapeHTML(c.hex || '#64748B')}" style="width:64px;height:40px;border:1px solid var(--border-strong);border-radius:8px;padding:2px;" /></div>
          </form>
        `,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-clr-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-clr-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            try {
              engine.updateIphoneColor(c.id, { name: fd.get('name'), hex: fd.get('hex') });
              closeModal();
              showToast('Warna diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = (engine.state.iphoneColors || []).find((x) => x.id === btn.dataset.toggleColor);
      if (!c) return;
      try {
        engine.updateIphoneColor(c.id, { isActive: !c.isActive });
        showToast(`Status warna "${c.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-del-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = (engine.state.iphoneColors || []).find((x) => x.id === btn.dataset.delColor);
      if (!c) return;
      openConfirmDialog({
        title: `Hapus Warna ${c.name}?`,
        message: 'Warna akan dihapus dari pilihan master.',
        confirmLabel: 'Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteIphoneColor(c.id);
            showToast('Warna dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-edit-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = engine.state.productModels.find((x) => x.id === btn.dataset.editModel);
      if (!m) return;
      openModal({
        title: 'Edit Model iPhone',
        size: 'sm',
        bodyHTML: `<form id="edit-mdl-form"><div class="form-field"><label>Nama Model *</label><input class="input" name="name" value="${escapeHTML(m.name)}" required /></div></form>`,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-mdl-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-mdl-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            try {
              engine.updateProductModel(m.id, { name: new FormData(ev.target).get('name') });
              closeModal();
              showToast('Model diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = engine.state.productModels.find((x) => x.id === btn.dataset.toggleModel);
      if (!m) return;
      try {
        engine.toggleProductModel(m.id, !m.isActive);
        showToast(`Status model "${m.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-del-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = engine.state.productModels.find((x) => x.id === btn.dataset.delModel);
      openConfirmDialog({
        title: `Hapus Model ${m?.name || ''}?`,
        message: 'Model iPhone ini akan dihapus permanen dari master produk.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteProductModel(btn.dataset.delModel);
            showToast('Model iPhone berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

/* =========================================================================
   5. PLATFORM H+1 & METODE PEMBAYARAN (Modal-First CRUD)
   ========================================================================= */
function renderPlatformsTab(container, engine) {
  const pltName = (id) => engine.state.platforms.find((p) => p.id === id)?.name || '-';
  const pmName = (id) => engine.state.paymentMethods.find((m) => m.id === id)?.name || '-';

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Platform &amp; Aturan Cair H+1 (${engine.state.platforms.length})</div>
            <div class="card-desc">Atur platform seperti Akulaku, Shopee, Tokopedia yang cair H+1 atau langsung.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-plt">${icon('plus', 14)} Platform</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Platform</th><th>Pencairan</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
            <tbody>
              ${engine.state.platforms
                .map(
                  (p) => `<tr>
                    <td><strong>${escapeHTML(p.name)}</strong></td>
                    <td><span class="badge ${p.requiresSettlement ? 'badge-warning' : 'badge-success'}">${p.requiresSettlement ? `Pending H+${p.settlementDays}` : 'Langsung H+0'}</span></td>
                    <td>${activeStatusBadge(p.isActive)}</td>
                    <td class="col-actions">
                      <div class="action-group">
                        <button type="button" class="act-btn act-icon act-edit" data-edit-plt="${p.id}" title="Edit Platform">${icon('edit', 14)}</button>
                        <button type="button" class="act-btn act-neutral" data-toggle-plt="${p.id}">${p.isActive ? 'Nonaktif' : 'Aktif'}</button>
                        <button type="button" class="act-btn act-icon act-danger" data-del-plt="${p.id}" title="Hapus Platform">${icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Metode Pembayaran (${engine.state.paymentMethods.length})</div>
            <div class="card-desc">Tunai, Transfer, QRIS, PayLater, E-Wallet, dll.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-pm">${icon('plus', 14)} Metode</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Metode</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
            <tbody>
              ${engine.state.paymentMethods
                .map(
                  (m) => `<tr>
                    <td><strong>${escapeHTML(m.name)}</strong></td>
                    <td>${activeStatusBadge(m.isActive)}</td>
                    <td class="col-actions">
                      <div class="action-group">
                        <button type="button" class="act-btn act-icon act-edit" data-edit-pm="${m.id}" title="Edit Metode">${icon('edit', 14)}</button>
                        <button type="button" class="act-btn act-neutral" data-toggle-pm="${m.id}">${m.isActive ? 'Nonaktif' : 'Aktif'}</button>
                        <button type="button" class="act-btn act-icon act-danger" data-del-pm="${m.id}" title="Hapus Metode">${icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Aturan Kombinasi Pencairan (${engine.state.settlementRules.length})</div>
          <div class="card-desc">Override khusus bila kombinasi Platform × Metode tertentu cair H+1 atau langsung.</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-open-add-rule">${icon('plus', 14)} Tambah Aturan</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Platform</th><th>Metode Pembayaran</th><th>Kebijakan Cair</th><th class="col-actions">Aksi</th></tr></thead>
          <tbody>
            ${engine.state.settlementRules
              .map(
                (r) => `<tr>
                  <td><strong>${escapeHTML(pltName(r.platformId))}</strong></td>
                  <td>${escapeHTML(pmName(r.paymentMethodId))}</td>
                  <td><span class="badge ${r.requiresSettlement ? 'badge-warning' : 'badge-success'}">${r.requiresSettlement ? `Pending (Estimasi H+${r.settlementDays})` : 'Langsung Cair (H+0)'}</span></td>
                  <td class="col-actions">
                    <div class="action-group">
                      <button type="button" class="act-btn act-icon act-edit" data-edit-rule="${r.id}" title="Edit Aturan">${icon('edit', 14)}</button>
                      <button type="button" class="act-btn act-icon act-danger" data-del-rule="${r.id}" title="Hapus Aturan">${icon('trash', 14)}</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('') || '<tr><td colspan="4" style="color:var(--muted);text-align:center;padding:20px;">Belum ada aturan kombinasi khusus.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-open-add-plt')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Platform & Aturan Pencairan',
      size: 'sm',
      bodyHTML: `
        <form id="add-plt-modal" class="form-grid">
          <div class="form-field full"><label>Nama Platform <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: Akulaku / Kredivo / Blibli" required /></div>
          <div class="form-field full"><label>Estimasi Cair (Hari, misal 1 untuk H+1)</label><input class="input" type="number" min="0" name="settlementDays" value="1" /></div>
          <div class="form-field full">
            <label class="checkbox-card"><input type="checkbox" name="requiresSettlement" checked /> <span>Dana tertahan dulu (Pending H+1 / otomatis cair)</span></label>
          </div>
        </form>
      `,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-plt-modal" class="btn btn-primary">Simpan Platform</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-plt-modal')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            engine.addPlatform({
              name: fd.get('name'),
              requiresSettlement: fd.get('requiresSettlement') === 'on',
              settlementDays: Number(fd.get('settlementDays') || 0),
            });
            closeModal();
            showToast('Platform baru ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelector('#btn-open-add-pm')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Metode Pembayaran',
      size: 'sm',
      bodyHTML: `<form id="add-pm-modal"><div class="form-field"><label>Nama Metode <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: Akulaku / GoPay / DANA / Kredivo" required /></div></form>`,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-pm-modal" class="btn btn-primary">Simpan Metode</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-pm-modal')?.addEventListener('submit', (e) => {
          e.preventDefault();
          try {
            engine.addPaymentMethod({ name: new FormData(e.target).get('name') });
            closeModal();
            showToast('Metode pembayaran ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelector('#btn-open-add-rule')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Aturan Kombinasi Pencairan',
      size: 'sm',
      bodyHTML: `
        <form id="add-rule-modal" class="form-grid">
          <div class="form-field full">
            <label>Platform</label>
            <select class="input" name="platformId">${engine.state.platforms.map((p) => `<option value="${p.id}">${escapeHTML(p.name)}</option>`).join('')}</select>
          </div>
          <div class="form-field full">
            <label>Metode Pembayaran</label>
            <select class="input" name="paymentMethodId">${engine.state.paymentMethods.map((m) => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join('')}</select>
          </div>
          <div class="form-field">
            <label>Status Pencairan</label>
            <select class="input" name="requiresSettlement"><option value="1">Pending (H+N)</option><option value="0">Langsung (H+0)</option></select>
          </div>
          <div class="form-field">
            <label>Estimasi Hari (H+)</label>
            <input class="input" type="number" min="0" name="settlementDays" value="1" />
          </div>
        </form>
      `,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-rule-modal" class="btn btn-primary">Simpan Aturan</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-rule-modal')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            engine.setSettlementRule({
              platformId: fd.get('platformId'),
              paymentMethodId: fd.get('paymentMethodId'),
              requiresSettlement: fd.get('requiresSettlement') === '1',
              settlementDays: Number(fd.get('settlementDays') || 0),
            });
            closeModal();
            showToast('Aturan pencairan disimpan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelectorAll('[data-edit-plt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = engine.state.platforms.find((x) => x.id === btn.dataset.editPlt);
      if (!p) return;
      openModal({
        title: `Edit Platform — ${p.name}`,
        size: 'sm',
        bodyHTML: `
          <form id="edit-plt-form" class="form-grid">
            <div class="form-field full"><label>Nama Platform *</label><input class="input" name="name" value="${escapeHTML(p.name)}" required /></div>
            <div class="form-field full"><label>Estimasi Cair (Hari)</label><input class="input" type="number" min="0" name="settlementDays" value="${p.settlementDays || 0}" /></div>
            <div class="form-field full"><label class="checkbox-card"><input type="checkbox" name="requiresSettlement" ${p.requiresSettlement ? 'checked' : ''} /> <span>Memerlukan pencairan (Pending H+N)</span></label></div>
          </form>
        `,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-plt-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-plt-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            try {
              engine.updatePlatform(p.id, {
                name: fd.get('name'),
                requiresSettlement: fd.get('requiresSettlement') === 'on',
                settlementDays: Number(fd.get('settlementDays') || 0),
              });
              closeModal();
              showToast('Platform diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-plt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = engine.state.platforms.find((x) => x.id === btn.dataset.togglePlt);
      if (!p) return;
      try {
        engine.updatePlatform(p.id, { isActive: !p.isActive });
        showToast(`Status platform "${p.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-del-plt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = engine.state.platforms.find((x) => x.id === btn.dataset.delPlt);
      openConfirmDialog({
        title: `Hapus Platform ${p?.name || ''}?`,
        message: 'Platform ini akan dihapus permanen dari master platform.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deletePlatform(btn.dataset.delPlt);
            showToast('Platform berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-edit-pm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = engine.state.paymentMethods.find((x) => x.id === btn.dataset.editPm);
      if (!m) return;
      openModal({
        title: 'Edit Metode Pembayaran',
        size: 'sm',
        bodyHTML: `<form id="edit-pm-form"><div class="form-field"><label>Nama Metode *</label><input class="input" name="name" value="${escapeHTML(m.name)}" required /></div></form>`,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-pm-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-pm-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            try {
              engine.updatePaymentMethod(m.id, { name: new FormData(ev.target).get('name') });
              closeModal();
              showToast('Metode pembayaran diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-pm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = engine.state.paymentMethods.find((x) => x.id === btn.dataset.togglePm);
      if (!m) return;
      try {
        engine.togglePaymentMethod(m.id, !m.isActive);
        showToast(`Status metode "${m.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-del-pm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = engine.state.paymentMethods.find((x) => x.id === btn.dataset.delPm);
      openConfirmDialog({
        title: `Hapus Metode ${m?.name || ''}?`,
        message: 'Metode pembayaran ini akan dihapus permanen.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deletePaymentMethod(btn.dataset.delPm);
            showToast('Metode pembayaran berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-edit-rule]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = engine.state.settlementRules.find((x) => x.id === btn.dataset.editRule);
      if (!r) return;
      openModal({
        title: `Edit Aturan — ${pltName(r.platformId)} × ${pmName(r.paymentMethodId)}`,
        size: 'sm',
        bodyHTML: `
          <form id="edit-rule-modal" class="form-grid">
            <div class="form-field full">
              <label>Status Pencairan</label>
              <select class="input" name="requiresSettlement">
                <option value="1" ${r.requiresSettlement ? 'selected' : ''}>Pending (H+N)</option>
                <option value="0" ${!r.requiresSettlement ? 'selected' : ''}>Langsung Cair (H+0)</option>
              </select>
            </div>
            <div class="form-field full">
              <label>Estimasi Hari (H+)</label>
              <input class="input" type="number" min="0" name="settlementDays" value="${r.settlementDays || 0}" />
            </div>
          </form>
        `,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-rule-modal" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-rule-modal')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            try {
              engine.setSettlementRule({
                platformId: r.platformId,
                paymentMethodId: r.paymentMethodId,
                requiresSettlement: fd.get('requiresSettlement') === '1',
                settlementDays: Number(fd.get('settlementDays') || 0),
              });
              closeModal();
              showToast('Aturan pencairan diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  container.querySelectorAll('[data-del-rule]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmDialog({
        title: 'Hapus Aturan Pencairan?',
        message: 'Aturan khusus platform × metode pembayaran ini akan dihapus.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteSettlementRule(btn.dataset.delRule);
            showToast('Aturan pencairan berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

/* =========================================================================
   6. KAS & REKENING (Modal-First CRUD)
   ========================================================================= */
function renderAccountsSettingsTab(container, engine) {
  const storeName = (id) => (id ? engine.state.stores.find((s) => s.id === id)?.name || '-' : 'Pusat / Semua Cabang');
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Daftar Akun Kas, Bank &amp; E-Wallet (${engine.state.accounts.length})</div>
          <div class="card-desc">Kelola rekening bank, kas toko, dan e-wallet (DANA, OVO, GoPay, ShopeePay).</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-acc">${icon('plus', 14)} Tambah Akun</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nama Akun</th><th>Jenis</th><th>Cabang</th><th class="num">Saldo Saat Ini</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
          <tbody>
            ${engine.state.accounts
              .map(
                (a) => `<tr>
                  <td><strong>${escapeHTML(a.name)}</strong></td>
                  <td><span class="badge badge-neutral">${escapeHTML(ACC_TYPE_LABEL[a.type] || a.type)}</span></td>
                  <td style="font-size:12.5px;color:var(--muted);">${escapeHTML(storeName(a.storeId))}</td>
                  <td class="num" style="font-weight:700;">${formatIDR(engine.getAccountBalance(a.id))}</td>
                  <td>${activeStatusBadge(a.isActive)}</td>
                  <td class="col-actions">
                    <div class="action-group">
                      <button type="button" class="act-btn act-icon act-edit" data-edit-acc="${a.id}" title="Edit Akun">${icon('edit', 14)}</button>
                      <button type="button" class="act-btn act-neutral" data-toggle-acc="${a.id}">${a.isActive ? 'Nonaktif' : 'Aktif'}</button>
                      <button type="button" class="act-btn act-icon act-danger" data-del-acc="${a.id}" title="Hapus Akun">${icon('trash', 14)}</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-open-add-acc')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Akun Kas / Rekening / E-Wallet',
      size: 'sm',
      bodyHTML: `
        <form id="add-acc-modal" class="form-grid">
          <div class="form-field full"><label>Nama Akun <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: BCA Operasional / DANA Bisnis" required /></div>
          <div class="form-field">
            <label>Jenis Akun</label>
            <select class="input" name="type">
              <option value="cash">Kas Toko</option>
              <option value="bank">Rekening Bank</option>
              <option value="main_bank">Rekening Utama</option>
              <option value="ewallet">E-Wallet</option>
              <option value="other">Lainnya</option>
            </select>
          </div>
          <div class="form-field">
            <label>Cabang Terkait</label>
            <select class="input" name="storeId">
              <option value="">Pusat / Semua Cabang</option>
              ${engine.state.stores.map((s) => `<option value="${s.id}">${escapeHTML(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field"><label>Saldo Awal (IDR)</label><input class="input num" name="openingBalance" inputmode="numeric" value="0" /></div>
          <div class="form-field"><label>Tanggal Saldo Awal</label><input class="input" type="date" name="openingDate" value="${todayWIB()}" /></div>
        </form>
      `,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-acc-modal" class="btn btn-primary">${icon('plus', 14)} Simpan Akun</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-acc-modal')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            engine.addAccount({
              name: fd.get('name'),
              type: fd.get('type'),
              storeId: fd.get('storeId') || null,
              openingBalance: parseIDR(fd.get('openingBalance')),
              openingDate: fd.get('openingDate'),
            });
            closeModal();
            showToast('Akun kas/rekening berhasil ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelectorAll('[data-edit-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = engine.state.accounts.find((x) => x.id === btn.dataset.editAcc);
      if (!a) return;
      openModal({
        title: `Edit Akun — ${a.name}`,
        size: 'sm',
        bodyHTML: `
          <form id="edit-acc-form" class="form-grid">
            <div class="form-field full"><label>Nama Akun *</label><input class="input" name="name" value="${escapeHTML(a.name)}" required /></div>
            <div class="form-field full">
              <label>Jenis Akun</label>
              <select class="input" name="type">
                <option value="cash" ${a.type === 'cash' ? 'selected' : ''}>Kas Toko</option>
                <option value="bank" ${a.type === 'bank' ? 'selected' : ''}>Rekening Bank</option>
                <option value="main_bank" ${a.type === 'main_bank' ? 'selected' : ''}>Rekening Utama</option>
                <option value="ewallet" ${a.type === 'ewallet' ? 'selected' : ''}>E-Wallet</option>
                <option value="other" ${a.type === 'other' ? 'selected' : ''}>Lainnya</option>
              </select>
            </div>
            <div class="form-field full">
              <label>Cabang Terkait</label>
              <select class="input" name="storeId">
                <option value="" ${!a.storeId ? 'selected' : ''}>Pusat / Semua Cabang</option>
                ${engine.state.stores.map((s) => `<option value="${s.id}" ${a.storeId === s.id ? 'selected' : ''}>${escapeHTML(s.name)}</option>`).join('')}
              </select>
            </div>
          </form>
        `,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-acc-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-acc-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            try {
              engine.updateAccount(a.id, { name: fd.get('name'), type: fd.get('type'), storeId: fd.get('storeId') || null });
              closeModal();
              showToast('Akun diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = engine.state.accounts.find((x) => x.id === btn.dataset.toggleAcc);
      if (!a) return;
      try {
        engine.toggleAccount(a.id, !a.isActive);
        showToast(`Status akun "${a.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-del-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = engine.state.accounts.find((x) => x.id === btn.dataset.delAcc);
      if (!a) return;
      openConfirmDialog({
        title: `Hapus Akun ${a.name}?`,
        message: 'Akun kas/rekening yang belum digunakan dalam transaksi akan dihapus permanen.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteAccount(a.id);
            showToast(`Akun "${a.name}" berhasil dihapus`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

/* =========================================================================
   7. KATEGORI PENGELUARAN (Modal-First CRUD)
   ========================================================================= */
function renderCategoriesTab(container, engine) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Kategori Pengeluaran Operasional (${engine.state.expenseCategories.length})</div>
          <div class="card-desc">Pos biaya untuk klasifikasi pengeluaran pada Laporan Laba Rugi.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-cat">${icon('plus', 14)} Tambah Kategori</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nama Kategori</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
          <tbody>
            ${engine.state.expenseCategories
              .map(
                (c) => `<tr>
                  <td><strong>${escapeHTML(c.name)}</strong></td>
                  <td>${activeStatusBadge(c.isActive)}</td>
                  <td class="col-actions">
                    <div class="action-group">
                      <button type="button" class="act-btn act-icon act-edit" data-edit-cat="${c.id}" title="Edit Kategori">${icon('edit', 14)}</button>
                      <button type="button" class="act-btn act-neutral" data-toggle-cat="${c.id}">${c.isActive ? 'Nonaktif' : 'Aktif'}</button>
                      <button type="button" class="act-btn act-icon act-danger" data-del-cat="${c.id}" title="Hapus Kategori">${icon('trash', 14)}</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-open-add-cat')?.addEventListener('click', () => {
    openModal({
      title: 'Tambah Kategori Pengeluaran',
      size: 'sm',
      bodyHTML: `<form id="add-cat-modal"><div class="form-field"><label>Nama Kategori <span class="req">*</span></label><input class="input" name="name" placeholder="Contoh: Ekspedisi &amp; Ongkir" required /></div></form>`,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-cat-modal" class="btn btn-primary">Simpan</button>`,
      onMount: (panel) => {
        panel.querySelector('#add-cat-modal')?.addEventListener('submit', (e) => {
          e.preventDefault();
          try {
            engine.addExpenseCategory({ name: new FormData(e.target).get('name') });
            closeModal();
            showToast('Kategori pengeluaran ditambahkan');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = engine.state.expenseCategories.find((x) => x.id === btn.dataset.editCat);
      if (!c) return;
      openModal({
        title: 'Edit Kategori Pengeluaran',
        size: 'sm',
        bodyHTML: `<form id="edit-cat-form"><div class="form-field"><label>Nama Kategori *</label><input class="input" name="name" value="${escapeHTML(c.name)}" required /></div></form>`,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-cat-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-cat-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            try {
              engine.updateExpenseCategory(c.id, { name: new FormData(ev.target).get('name') });
              closeModal();
              showToast('Kategori diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = engine.state.expenseCategories.find((x) => x.id === btn.dataset.toggleCat);
      if (!c) return;
      try {
        engine.toggleExpenseCategory(c.id, !c.isActive);
        showToast(`Status kategori "${c.name}" diubah`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-del-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = engine.state.expenseCategories.find((x) => x.id === btn.dataset.delCat);
      openConfirmDialog({
        title: `Hapus Kategori ${c?.name || ''}?`,
        message: 'Kategori pengeluaran ini akan dihapus permanen.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteExpenseCategory(btn.dataset.delCat);
            showToast('Kategori berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

/* =========================================================================
   8. PENGGUNA & HAK AKSES (Modal-First CRUD, Dipisah Master vs Karyawan)
   ========================================================================= */
let approvalQueueFilter = 'PENDING'; // 'PENDING' | 'HISTORY'

function renderUsersTab(container, engine) {
  const currentUser = engine.getCurrentUser();
  const storeName = (id) => engine.state.stores.find((s) => s.id === id)?.name || id;
  const masterUsers = engine.state.users.filter((u) => u.role === 'owner');
  const staffUsers = engine.state.users.filter((u) => u.role !== 'owner');

  if (!appStore.masterApprovals.attempted && !appStore.masterApprovals.loading) {
    appStore.refreshMasterApprovals({ silent: false });
  }

  const policy = appStore.approvalPolicy || { registrationEnabled: true, requirePasswordApproval: true };
  const allRequests = appStore.masterApprovals.requests || [];
  const pendingReqs = allRequests.filter((r) => r.status === 'PENDING');
  const historyReqs = allRequests.filter((r) => r.status !== 'PENDING');
  const shownReqs = approvalQueueFilter === 'HISTORY' ? historyReqs : pendingReqs;

  const renderRequestRows = (list) => {
    if (appStore.masterApprovals.loading && !appStore.masterApprovals.loaded) {
      return '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:20px;">Memuat antrean pengajuan dari server...</td></tr>';
    }
    if (appStore.masterApprovals.error) {
      return `<tr><td colspan="5" style="color:var(--danger);text-align:center;padding:18px;">${escapeHTML(appStore.masterApprovals.error)}</td></tr>`;
    }
    if (list.length === 0) {
      return `<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:20px;">${
        approvalQueueFilter === 'HISTORY'
          ? 'Belum ada riwayat pengajuan yang selesai diproses.'
          : 'Tidak ada pengajuan pendaftaran akun atau ganti password yang menunggu persetujuan.'
      }</td></tr>`;
    }
    return list
      .map((r) => {
        const isReg = r.type === 'REGISTER';
        const typeBadge = isReg
          ? '<span class="badge badge-info">Daftar Akun</span>'
          : '<span class="badge badge-warning">Ganti Password</span>';
        const statusBadge =
          r.status === 'PENDING'
            ? '<span class="badge badge-warning">Menunggu Master</span>'
            : r.status === 'APPROVED'
              ? '<span class="badge badge-success">Disetujui</span>'
              : '<span class="badge badge-danger">Ditolak</span>';
        const sourceText = isReg
          ? 'Pengajuan Halaman Login'
          : r.source === 'profile'
            ? 'Profil Karyawan'
            : 'Lupa Password (Login)';

        return `<tr>
          <td>
            ${typeBadge}
            <div style="font-size:11px;color:var(--muted);margin-top:4px;">${escapeHTML(sourceText)}</div>
          </td>
          <td>
            <strong>${escapeHTML(r.displayName || '-')}</strong>
            <div class="mono" style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.email || '-')}</div>
            ${r.reason ? `<div style="font-size:11.5px;color:var(--ink-soft);margin-top:3px;">Catatan: ${escapeHTML(r.reason)}</div>` : ''}
          </td>
          <td style="font-size:12px;color:var(--muted);white-space:nowrap;">
            ${r.createdAt ? escapeHTML(formatDateTimeID(r.createdAt)) : '-'}
          </td>
          <td>
            ${statusBadge}
            ${
              r.status !== 'PENDING'
                ? `<div style="font-size:11px;color:var(--muted);margin-top:4px;">
                    Oleh: <strong>${escapeHTML(r.reviewedByName || 'Master')}</strong>
                    ${isReg && r.status === 'APPROVED' ? ` · ${r.assignedRole === 'owner' ? 'Master' : 'Karyawan'}` : ''}
                    ${r.reviewNote ? `<div>"${escapeHTML(r.reviewNote)}"</div>` : ''}
                  </div>`
                : ''
            }
          </td>
          <td class="col-actions">
            ${
              r.status === 'PENDING'
                ? `<div class="action-group">
                    <button type="button" class="btn btn-primary btn-sm" style="padding:4px 10px;font-size:12px;" data-approve-req="${escapeHTML(r.id)}" title="Setujui pengajuan">${icon('checkCircle', 13)} Setujui</button>
                    <button type="button" class="act-btn act-danger" data-reject-req="${escapeHTML(r.id)}" title="Tolak pengajuan">Tolak</button>
                  </div>`
                : `<span style="font-size:11.5px;color:var(--muted);">${r.reviewedAt ? escapeHTML(formatDateTimeID(r.reviewedAt)) : 'Selesai'}</span>`
            }
          </td>
        </tr>`;
      })
      .join('');
  };

  const renderUserRows = (list) =>
    list.length === 0
      ? '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:18px;">Belum ada akun pada kelompok ini.</td></tr>'
      : list
          .map(
            (u) => `<tr>
              <td>
                <strong>${escapeHTML(u.displayName)}</strong>${u.id === engine.state.currentUserId ? ' <span class="badge badge-info" style="font-size:10px;padding:1px 6px;">Anda</span>' : ''}
                <div class="mono" style="font-size:11.5px;color:var(--muted);">${escapeHTML(u.email || '-')}</div>
              </td>
              <td>
                ${
                  u.role === 'owner'
                    ? '<span class="badge badge-primary">Master (Penuh)</span>'
                    : '<span class="badge badge-success">Karyawan (Penjualan)</span>'
                }
              </td>
              <td>${u.role === 'owner' ? '<strong>Seluruh Cabang</strong>' : (u.storeIds || []).map((sid) => `<span class="badge badge-neutral" style="margin:2px 3px 2px 0;">${escapeHTML(storeName(sid))}</span>`).join('') || '-'}</td>
              <td>${activeStatusBadge(u.isActive)}</td>
              <td class="col-actions">
                <div class="action-group">
                  <button type="button" class="act-btn act-icon act-edit" data-edit-usr="${u.id}" title="Edit Akun & Password">${icon('edit', 14)}</button>
                  ${u.id !== engine.state.currentUserId ? `<button type="button" class="act-btn act-neutral" data-toggle-usr="${u.id}">${u.isActive ? 'Nonaktif' : 'Aktif'}</button>` : ''}
                  ${u.id !== engine.state.currentUserId ? `<button type="button" class="act-btn act-icon act-danger" data-del-usr="${u.id}" title="Hapus Akun">${icon('trash', 14)}</button>` : ''}
                </div>
              </td>
            </tr>`
          )
          .join('');

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <div class="card-title">Kontrol Persetujuan Master (ON / OFF)</div>
          <div class="card-desc">Atur apakah pendaftaran akun baru &amp; ganti password wajib melalui persetujuan Master.</div>
        </div>
        <span class="badge ${policy.registrationEnabled ? 'badge-success' : 'badge-neutral'}">
          Pendaftaran: ${policy.registrationEnabled ? 'ON' : 'OFF'}
        </span>
      </div>
      <div class="card-body">
        <div class="approval-policy-list">
          <div class="approval-policy-row">
            <div>
              <div class="approval-policy-title">Pendaftaran Akun Baru (Berdasarkan Persetujuan Master)</div>
              <div class="approval-policy-desc">
                <strong>ON:</strong> Form "Ajukan Akun Baru" tampil di halaman login; akun masuk antrean dan baru aktif setelah disetujui Master (Master menentukan Hak Akses &amp; Cabang).
                <strong>OFF:</strong> Pendaftaran mandiri di halaman login ditutup sepenuhnya.
              </div>
            </div>
            <button type="button" class="approval-switch-btn ${policy.registrationEnabled ? 'is-on' : ''}" id="btn-toggle-reg-policy" role="switch" aria-checked="${Boolean(policy.registrationEnabled)}">
              <span class="switch-track"><span class="switch-thumb"></span></span>
              <span>${policy.registrationEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div class="approval-policy-row">
            <div>
              <div class="approval-policy-title">Persetujuan Master untuk Ganti / Reset Password</div>
              <div class="approval-policy-desc">
                <strong>ON:</strong> Setiap pengajuan Lupa Password di halaman login maupun ganti password oleh Karyawan wajib disetujui Master dulu sebelum aktif (Master sendiri tetap bisa ganti password langsung).
                <strong>OFF:</strong> Ganti / reset password langsung diproses tanpa antrean.
              </div>
            </div>
            <button type="button" class="approval-switch-btn ${policy.requirePasswordApproval ? 'is-on' : ''}" id="btn-toggle-pw-policy" role="switch" aria-checked="${Boolean(policy.requirePasswordApproval)}">
              <span class="switch-track"><span class="switch-thumb"></span></span>
              <span>${policy.requirePasswordApproval ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <div class="card-title" style="display:flex;align-items:center;gap:8px;">
            Antrean Pengajuan Persetujuan Master
            ${pendingReqs.length > 0 ? `<span class="badge badge-danger">${pendingReqs.length} Menunggu</span>` : '<span class="badge badge-success">Semua Terproses</span>'}
          </div>
          <div class="card-desc">Tinjau pengajuan pendaftaran akun baru (tentukan role &amp; cabang) dan pengajuan ganti password.</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <div class="segmented" style="display:inline-flex;gap:4px;">
            <button type="button" class="btn btn-sm ${approvalQueueFilter === 'PENDING' ? 'btn-primary' : 'btn-secondary'}" data-req-filter="PENDING">
              Menunggu (${pendingReqs.length})
            </button>
            <button type="button" class="btn btn-sm ${approvalQueueFilter === 'HISTORY' ? 'btn-primary' : 'btn-secondary'}" data-req-filter="HISTORY">
              Riwayat (${historyReqs.length})
            </button>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-refresh-approvals">${icon('repeat', 14)} Segarkan</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Jenis</th>
              <th>Pemohon &amp; Email</th>
              <th>Waktu Pengajuan</th>
              <th>Status</th>
              <th class="col-actions">Aksi Master</th>
            </tr>
          </thead>
          <tbody>${renderRequestRows(shownReqs)}</tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <div class="card-title">Akun Saya (Ganti Nama &amp; Password Master)</div>
          <div class="card-desc">Ubah nama tampilan, email login, atau password akun Anda sendiri langsung dari sini.</div>
        </div>
        <span class="badge badge-primary">Master Aktif</span>
      </div>
      <div class="card-body">
        <form id="my-master-profile-form" class="form-grid cols-2">
          <div class="form-field">
            <label>Nama Tampilan <span class="req">*</span></label>
            <input class="input" name="displayName" value="${escapeHTML(currentUser?.displayName || '')}" placeholder="Nama lengkap Anda" required />
          </div>
          <div class="form-field">
            <label>Email Login <span class="req">*</span></label>
            <input class="input" type="email" name="email" value="${escapeHTML(currentUser?.email || '')}" placeholder="email@toko.id" required />
          </div>
          <div class="form-field">
            <label>Password Baru (Opsional)</label>
            <input class="input" type="password" name="newPassword" minlength="6" placeholder="Kosongkan jika tidak ganti password" autocomplete="new-password" />
          </div>
          <div class="form-field">
            <label>Konfirmasi Password Baru</label>
            <input class="input" type="password" name="confirmPassword" minlength="6" placeholder="Ulangi password baru" autocomplete="new-password" />
          </div>
          <div class="form-field full" style="align-items:flex-end;">
            <button type="submit" class="btn btn-primary" id="btn-save-my-master-profile">${icon('checkCircle', 15)} Simpan Perubahan Akun Saya</button>
          </div>
        </form>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
      <div>
        <div style="font-size:15px;font-weight:700;">Manajemen Akun &amp; Pembatasan Cabang</div>
        <div style="font-size:12.5px;color:var(--muted);">Master melihat seluruh keuangan; Karyawan hanya fokus penjualan &amp; stok cabang terpilih.</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btn-open-add-user">${icon('plus', 14)} Buat Akun Baru</button>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <div class="card-title">Akun Master / Owner (${masterUsers.length})</div>
          <div class="card-desc">Akses penuh ke seluruh cabang, modal, pengeluaran, laporan &amp; pengaturan.</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nama &amp; Email</th><th>Hak Akses</th><th>Cakupan Cabang</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
          <tbody>${renderUserRows(masterUsers)}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Akun Karyawan / Admin Penjualan (${staffUsers.length})</div>
          <div class="card-desc">Fokus penjualan, barter, kuitansi PDF &amp; Stock Opname (modal &amp; pengeluaran disembunyikan).</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nama &amp; Email</th><th>Hak Akses</th><th>Cabang Ditugaskan</th><th>Status</th><th class="col-actions">Aksi</th></tr></thead>
          <tbody>${renderUserRows(staffUsers)}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-toggle-reg-policy')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const next = !policy.registrationEnabled;
      await appStore.updateApprovalPolicy({ registrationEnabled: next });
      showToast(
        next
          ? 'Pendaftaran akun baru (dengan persetujuan Master) diaktifkan (ON)'
          : 'Pendaftaran akun baru dari halaman login dinonaktifkan (OFF)'
      );
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });

  container.querySelector('#btn-toggle-pw-policy')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const next = !policy.requirePasswordApproval;
      await appStore.updateApprovalPolicy({ requirePasswordApproval: next });
      showToast(
        next
          ? 'Persetujuan Master untuk ganti / reset password diaktifkan (ON)'
          : 'Persetujuan Master untuk ganti / reset password dinonaktifkan (OFF)'
      );
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });

  container.querySelectorAll('[data-req-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      approvalQueueFilter = btn.dataset.reqFilter === 'HISTORY' ? 'HISTORY' : 'PENDING';
      renderUsersTab(container, engine);
    });
  });

  container.querySelector('#btn-refresh-approvals')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    await appStore.refreshMasterApprovals({ silent: false, force: true });
    if (appStore.masterApprovals.error) {
      showToast(appStore.masterApprovals.error, 'error');
    } else {
      showToast('Daftar pengajuan persetujuan diperbarui');
    }
  });

  container.querySelectorAll('[data-approve-req]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const req = allRequests.find((x) => x.id === btn.dataset.approveReq);
      if (!req) return;
      if (req.type === 'REGISTER') {
        openModal({
          title: `Setujui Pendaftaran — ${req.displayName}`,
          size: 'sm',
          bodyHTML: `
            <form id="approve-reg-modal-form" class="form-grid">
              <div class="form-field full">
                <label>Email Akun</label>
                <input class="input mono" value="${escapeHTML(req.email)}" readonly style="background:var(--surface-subtle);" />
              </div>
              <div class="form-field full">
                <label>Nama Tampilan <span class="req">*</span></label>
                <input class="input" name="displayName" value="${escapeHTML(req.displayName || '')}" required />
              </div>
              <div class="form-field full">
                <label>Tentukan Hak Akses (Role) <span class="req">*</span></label>
                <select class="input" name="role" id="approve-reg-role">
                  <option value="staff" selected>Karyawan (Fokus Penjualan &amp; Stok Cabang)</option>
                  <option value="owner">Master / Owner (Akses Penuh Keuangan &amp; Pengaturan)</option>
                </select>
              </div>
              <div class="form-field full" id="approve-reg-stores-wrap">
                <label>Cabang yang Dibuka untuk Akun Ini</label>
                <div style="display:flex;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--surface-subtle);">
                  ${engine.state.stores
                    .map(
                      (s) =>
                        `<label style="display:inline-flex;align-items:center;gap:6px;font-weight:500;"><input type="checkbox" name="storeIds" value="${s.id}" checked /> ${escapeHTML(s.name)}</label>`
                    )
                    .join('') || '<span style="font-size:12px;color:var(--muted);">Belum ada cabang aktif</span>'}
                </div>
              </div>
              <div class="form-field full">
                <label>Catatan Persetujuan (opsional)</label>
                <input class="input" name="reviewNote" placeholder="Contoh: Disetujui sebagai Admin Cabang" />
              </div>
            </form>
          `,
          footerHTML: `
            <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
            <button type="submit" form="approve-reg-modal-form" class="btn btn-primary" id="btn-confirm-approve-reg">${icon('checkCircle', 14)} Setujui &amp; Aktifkan Akun</button>
          `,
          onMount: (panel) => {
            const roleSel = panel.querySelector('#approve-reg-role');
            const storesWrap = panel.querySelector('#approve-reg-stores-wrap');
            roleSel?.addEventListener('change', () => {
              if (storesWrap) storesWrap.style.display = roleSel.value === 'owner' ? 'none' : 'flex';
            });
            panel.querySelector('#approve-reg-modal-form')?.addEventListener('submit', async (ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.target);
              const submitBtn = panel.querySelector('#btn-confirm-approve-reg');
              if (submitBtn) submitBtn.disabled = true;
              try {
                await appStore.reviewAccountRequest({
                  id: req.id,
                  action: 'APPROVE',
                  displayName: String(fd.get('displayName') || '').trim(),
                  role: fd.get('role'),
                  storeIds: fd.getAll('storeIds'),
                  reviewNote: String(fd.get('reviewNote') || '').trim(),
                });
                closeModal();
                showToast(`Akun ${req.email} berhasil disetujui & aktif di Supabase!`);
              } catch (err) {
                showToast(err.message, 'error');
                if (submitBtn) submitBtn.disabled = false;
              }
            });
          },
        });
      } else {
        openModal({
          title: `Setujui Ganti Password — ${req.displayName}`,
          size: 'sm',
          bodyHTML: `
            <form id="approve-pw-modal-form" class="form-grid">
              <div class="form-field full">
                <div style="padding:10px 12px;border-radius:9px;background:#EFF6FF;border:1px solid #BFDBFE;color:#1E40AF;font-size:12.5px;line-height:1.5;">
                  Password baru yang diajukan oleh <strong>${escapeHTML(req.displayName)}</strong> (<span class="mono">${escapeHTML(req.email)}</span>) akan langsung diterapkan dan aktif untuk login.
                </div>
              </div>
              ${req.reason ? `<div class="form-field full"><label>Alasan Pemohon</label><div style="font-size:12.5px;color:var(--ink);">${escapeHTML(req.reason)}</div></div>` : ''}
              <div class="form-field full">
                <label>Catatan Persetujuan Master (opsional)</label>
                <input class="input" name="reviewNote" placeholder="Contoh: Sudah dikonfirmasi via WhatsApp" />
              </div>
            </form>
          `,
          footerHTML: `
            <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
            <button type="submit" form="approve-pw-modal-form" class="btn btn-primary" id="btn-confirm-approve-pw">${icon('checkCircle', 14)} Setujui &amp; Terapkan Password</button>
          `,
          onMount: (panel) => {
            panel.querySelector('#approve-pw-modal-form')?.addEventListener('submit', async (ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.target);
              const submitBtn = panel.querySelector('#btn-confirm-approve-pw');
              if (submitBtn) submitBtn.disabled = true;
              try {
                await appStore.reviewAccountRequest({
                  id: req.id,
                  action: 'APPROVE',
                  reviewNote: String(fd.get('reviewNote') || '').trim(),
                });
                closeModal();
                showToast(`Password baru untuk ${req.email} telah disetujui & diterapkan!`);
              } catch (err) {
                showToast(err.message, 'error');
                if (submitBtn) submitBtn.disabled = false;
              }
            });
          },
        });
      }
    });
  });

  container.querySelectorAll('[data-reject-req]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const req = allRequests.find((x) => x.id === btn.dataset.rejectReq);
      if (!req) return;
      openModal({
        title: `Tolak Pengajuan — ${req.displayName}`,
        size: 'sm',
        bodyHTML: `
          <form id="reject-req-modal-form" class="form-grid">
            <div class="form-field full">
              <div style="font-size:13px;color:var(--ink-soft);">
                Anda akan menolak pengajuan <strong>${req.type === 'REGISTER' ? 'Pendaftaran Akun' : 'Ganti Password'}</strong> untuk <strong class="mono">${escapeHTML(req.email)}</strong>.
              </div>
            </div>
            <div class="form-field full">
              <label>Alasan Penolakan (opsional)</label>
              <input class="input" name="reviewNote" placeholder="Contoh: Tidak dikenal / belum konfirmasi ke Master" />
            </div>
          </form>
        `,
        footerHTML: `
          <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
          <button type="submit" form="reject-req-modal-form" class="btn btn-danger" id="btn-confirm-reject-req">Tolak Pengajuan</button>
        `,
        onMount: (panel) => {
          panel.querySelector('#reject-req-modal-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            const submitBtn = panel.querySelector('#btn-confirm-reject-req');
            if (submitBtn) submitBtn.disabled = true;
            try {
              await appStore.reviewAccountRequest({
                id: req.id,
                action: 'REJECT',
                reviewNote: String(fd.get('reviewNote') || '').trim(),
              });
              closeModal();
              showToast(`Pengajuan ${req.email} telah ditolak`);
            } catch (err) {
              showToast(err.message, 'error');
              if (submitBtn) submitBtn.disabled = false;
            }
          });
        },
      });
    });
  });

  container.querySelector('#my-master-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const displayName = String(fd.get('displayName') || '').trim();
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const newPassword = String(fd.get('newPassword') || '').trim();
    const confirmPassword = String(fd.get('confirmPassword') || '').trim();
    if (newPassword && newPassword !== confirmPassword) {
      showToast('Konfirmasi password baru tidak cocok', 'error');
      return;
    }
    const btn = container.querySelector('#btn-save-my-master-profile');
    if (btn) btn.disabled = true;
    try {
      await appStore.updateOwnAccount({ displayName, email, newPassword });
      showToast(newPassword ? 'Nama & password akun Anda berhasil diperbarui' : 'Profil akun Anda berhasil diperbarui');
    } catch (err) {
      showToast(err.message, 'error');
      if (btn) btn.disabled = false;
    }
  });

  container.querySelector('#btn-open-add-user')?.addEventListener('click', () => {
    openModal({
      title: 'Buat Akun Master / Karyawan Cabang',
      bodyHTML: `
        <form id="add-user-modal" class="form-grid">
          <div class="form-field"><label>Nama Lengkap <span class="req">*</span></label><input class="input" name="displayName" placeholder="Contoh: Rina Admin Kemang" required /></div>
          <div class="form-field"><label>Email Login <span class="req">*</span></label><input class="input" type="email" name="email" placeholder="nama@toko.id" required /></div>
          <div class="form-field"><label>Password Login <span class="req">*</span></label><input class="input" type="password" name="password" minlength="6" placeholder="Min. 6 karakter" required /></div>
          <div class="form-field">
            <label>Hak Akses (Role)</label>
            <select class="input" name="role" id="add-usr-role">
              <option value="staff">Karyawan (Fokus Penjualan Cabang)</option>
              <option value="owner">Master (Owner / Akses Penuh)</option>
            </select>
          </div>
          <div class="form-field full" id="add-usr-stores-wrap">
            <label>Cabang yang Dibuka untuk Karyawan Ini</label>
            <div style="display:flex;gap:12px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--surface-subtle);">
              ${engine.state.stores
                .map(
                  (s) =>
                    `<label style="display:inline-flex;align-items:center;gap:6px;font-weight:500;"><input type="checkbox" name="storeIds" value="${s.id}" checked /> ${escapeHTML(s.name)}</label>`
                )
                .join('')}
            </div>
          </div>
        </form>
      `,
      footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="add-user-modal" class="btn btn-primary">${icon('plus', 14)} Buat Akun</button>`,
      onMount: (panel) => {
        const roleSel = panel.querySelector('#add-usr-role');
        const storesWrap = panel.querySelector('#add-usr-stores-wrap');
        roleSel?.addEventListener('change', () => {
          if (storesWrap) storesWrap.style.display = roleSel.value === 'owner' ? 'none' : 'flex';
        });
        panel.querySelector('#add-user-modal')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await appStore.createAccountWithCloudSync({
              displayName: fd.get('displayName'),
              email: fd.get('email'),
              password: fd.get('password'),
              role: fd.get('role'),
              storeIds: fd.getAll('storeIds'),
            });
            closeModal();
            showToast('Akun baru berhasil dibuat');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  container.querySelectorAll('[data-edit-usr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = engine.state.users.find((x) => x.id === btn.dataset.editUsr);
      if (!u) return;
      openModal({
        title: `Edit Akun — ${u.displayName}`,
        size: 'sm',
        bodyHTML: `
          <form id="edit-usr-form" class="form-grid">
            <div class="form-field full"><label>Nama Lengkap *</label><input class="input" name="displayName" value="${escapeHTML(u.displayName)}" required /></div>
            <div class="form-field full"><label>Email Login *</label><input class="input" type="email" name="email" value="${escapeHTML(u.email || '')}" required /></div>
            <div class="form-field full"><label>Reset Password Baru (opsional)</label><input class="input" type="password" name="password" minlength="6" placeholder="Kosongkan jika tidak ganti" /></div>
            <div class="form-field full">
              <label>Hak Akses</label>
              <select class="input" name="role">
                <option value="staff" ${u.role !== 'owner' ? 'selected' : ''}>Karyawan (Fokus Penjualan)</option>
                <option value="owner" ${u.role === 'owner' ? 'selected' : ''}>Master (Owner / Akses Penuh)</option>
              </select>
            </div>
            <div class="form-field full">
              <label>Cabang yang Dibuka (Khusus Karyawan)</label>
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                ${engine.state.stores
                  .map(
                    (s) =>
                      `<label style="display:inline-flex;align-items:center;gap:6px;"><input type="checkbox" name="storeIds" value="${s.id}" ${(u.storeIds || []).includes(s.id) ? 'checked' : ''} /> ${escapeHTML(s.name)}</label>`
                  )
                  .join('')}
              </div>
            </div>
          </form>
        `,
        footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Batal</button><button type="submit" form="edit-usr-form" class="btn btn-primary">Simpan</button>`,
        onMount: (panel) => {
          panel.querySelector('#edit-usr-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            try {
              await appStore.updateAccountWithCloudSync(u.id, {
                displayName: fd.get('displayName'),
                email: fd.get('email'),
                password: fd.get('password'),
                role: fd.get('role'),
                storeIds: fd.getAll('storeIds'),
              });
              closeModal();
              showToast('Akun pengguna berhasil diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
  container.querySelectorAll('[data-toggle-usr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = engine.state.users.find((x) => x.id === btn.dataset.toggleUsr);
      if (!u) return;
      try {
        const nextActive = !u.isActive;
        engine.updateUser(u.id, { isActive: nextActive });
        showToast(`Akun "${u.displayName}" ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-del-usr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = engine.state.users.find((x) => x.id === btn.dataset.delUsr);
      if (!u) return;
      openConfirmDialog({
        title: `Hapus Akun ${u.displayName}?`,
        message: 'Akun ini tidak akan bisa login lagi. Lanjutkan?',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteUser(u.id);
            showToast('Akun pengguna dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

/* =========================================================================
   9. BACKUP CLOUD OTOMATIS, PROTEKSI DB, AUDIT LOG & SUPABASE
   ========================================================================= */
const SNAP_KIND_BADGE = {
  DAILY: '<span class="badge badge-info">Otomatis Harian</span>',
  AUTO: '<span class="badge badge-neutral">Otomatis Rolling</span>',
  MANUAL: '<span class="badge badge-primary">Backup Manual</span>',
  PRE_RESTORE: '<span class="badge badge-warning">Sebelum Restore</span>',
  PRE_RESET: '<span class="badge badge-danger">Sebelum Reset</span>',
};

function renderBackupAuditTab(container, engine) {
  const isCloudConnected = supabaseAdapter.isSupabaseMode();
  if (isCloudConnected && !appStore.cloudBackups.attempted && !appStore.cloudBackups.loading) {
    appStore.refreshCloudBackups({ silent: false });
  }

  const snaps = appStore.cloudBackups.snapshots || [];
  const revNum = Number(engine.state.syncRevision || appStore.cloudBackups.current?.syncRevision || 0);

  const renderSnapRows = () => {
    if (appStore.cloudBackups.loading && !appStore.cloudBackups.loaded) {
      return '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px;">Memuat riwayat backup otomatis dari Supabase...</td></tr>';
    }
    if (appStore.cloudBackups.error) {
      return `<tr><td colspan="4" style="text-align:center;color:var(--danger);padding:18px;">${escapeHTML(appStore.cloudBackups.error)}</td></tr>`;
    }
    if (snaps.length === 0) {
      return '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px;">Belum ada snapshot cloud. Klik <strong>Buat Backup Cloud Sekarang</strong> atau sistem akan membuat backup otomatis saat ada transaksi baru.</td></tr>';
    }
    return snaps
      .map((s) => {
        const sum = s.summary || {};
        return `<tr>
          <td style="white-space:nowrap;font-size:12px;">
            <strong>${s.createdAt ? escapeHTML(formatDateTimeID(s.createdAt)) : '-'}</strong>
            ${s.createdBy ? `<div style="font-size:11px;color:var(--muted);">Oleh: ${escapeHTML(s.createdBy)}</div>` : ''}
          </td>
          <td>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
              ${SNAP_KIND_BADGE[s.kind] || '<span class="badge badge-neutral">Snapshot</span>'}
              ${s.syncRevision ? `<span class="mono" style="font-size:11px;color:var(--muted);">Rev #${s.syncRevision}</span>` : ''}
            </div>
            <div style="font-weight:600;font-size:12.5px;">${escapeHTML(s.label || s.key)}</div>
          </td>
          <td style="font-size:12px;color:var(--ink-soft);">
            <div><strong>${sum.units || 0}</strong> Unit · <strong>${sum.sales || 0}</strong> Penjualan · <strong>${sum.reseller || 0}</strong> Reseller</div>
            <div style="font-size:11.5px;color:var(--muted);">${sum.so || 0} SO · ${sum.expenses || 0} Pengeluaran · ${sum.journals || 0} Jurnal</div>
          </td>
          <td class="col-actions">
            <div class="action-group">
              <button type="button" class="act-btn act-neutral" data-snap-dl="${escapeHTML(s.key)}" title="Unduh Backup JSON">${icon('download', 13)} JSON</button>
              <button type="button" class="btn btn-primary btn-sm" style="padding:4px 10px;font-size:12px;" data-snap-restore="${escapeHTML(s.key)}" title="Pulihkan database ke snapshot ini">${icon('undo', 13)} Pulihkan</button>
              <button type="button" class="act-btn act-icon act-danger" data-snap-del="${escapeHTML(s.key)}" title="Hapus Snapshot">${icon('trash', 13)}</button>
            </div>
          </td>
        </tr>`;
      })
      .join('');
  };

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;border-color:#86EFAC;background:#F0FDF4;">
      <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
        <div style="display:flex;align-items:flex-start;gap:12px;">
          <div style="color:#15803D;margin-top:2px;">${icon('shield', 20)}</div>
          <div>
            <div style="font-weight:700;font-size:14px;color:#14532D;">Proteksi Database Anti-Hilang &amp; Backup Otomatis Aktif</div>
            <div style="font-size:12.5px;color:#166534;line-height:1.5;margin-top:2px;">
              <strong>1) Anti-Timpa Kosong:</strong> Browser kosong/baru tidak bisa menimpa DB cloud.
              <strong>2) Anti-Tab Lama (Revisi #${revNum}):</strong> Tab lama otomatis menarik data terbaru jika ada input dari perangkat lain.
              <strong>3) Auto-Backup Harian &amp; Rolling:</strong> Hingga 14 backup harian + 10 snapshot terakhir tersimpan otomatis di Supabase.
            </div>
          </div>
        </div>
        <span class="badge badge-success">Aman &amp; Terlindungi</span>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Backup Lokal (File JSON) &amp; Reset</div>
            <div class="card-desc">Unduh file cadangan ke komputer/HP atau pulihkan dari file JSON (otomatis backup dulu sebelum restore).</div>
          </div>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-export-json">${icon('download', 14)} Unduh Backup JSON</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              ${icon('upload', 14)} Pulihkan dari File JSON
              <input type="file" id="input-import-json" accept="application/json" style="display:none;" />
            </label>
          </div>
          <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-danger btn-sm" id="btn-clear-keep-settings">Kosongkan Data (Simpan Pengaturan)</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-clean">Reset Total Semua</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Sinkronisasi Cloud Supabase</div>
            <div class="card-desc">Data tersinkron otomatis ke Supabase dengan kunci revisi &amp; cadangan otomatis.</div>
          </div>
          <span class="badge ${isCloudConnected ? 'badge-success' : 'badge-neutral'}">${isCloudConnected ? 'Online Aktif' : 'Siap Online'}</span>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div style="font-size:12.5px;color:var(--muted);">
            ${
              appStore.lastCloudSyncAt
                ? `Sinkronisasi terakhir: <strong>${formatDateTimeID(appStore.lastCloudSyncAt)}</strong> · Revisi <strong>#${revNum}</strong>`
                : 'Klik <strong>Tarik Data Cloud</strong> atau <strong>Simpan ke Cloud</strong> untuk sinkronisasi manual.'
            }
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-pull-sb">${icon('download', 13)} Tarik Data Terbaru</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-sync-sb">${icon('repeat', 13)} Simpan ke Cloud</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-test-sb">Uji Koneksi</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-sb-sql">${icon('copy', 13)} Salin SQL Schema</button>
          </div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <div class="card-title">Riwayat Backup Cloud Otomatis &amp; Manual (${snaps.length})</div>
          <div class="card-desc">Cadangan otomatis harian (14 hari), cadangan otomatis sebelum perubahan (10 terakhir), &amp; backup manual Master di Supabase.</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" id="btn-create-cloud-backup">${icon('plus', 14)} Buat Backup Cloud Sekarang</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-refresh-cloud-backups">${icon('repeat', 14)} Segarkan</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Waktu Backup (WIB)</th>
              <th>Jenis &amp; Label</th>
              <th>Ringkasan Isi Data</th>
              <th class="col-actions">Aksi</th>
            </tr>
          </thead>
          <tbody>${renderSnapRows()}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Audit Log Aktivitas (${engine.state.auditLogs.length})</div>
          <div class="card-desc">40 aktivitas terakhir yang tercatat oleh sistem.</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Waktu (WIB)</th><th>Pengguna</th><th>Aksi</th><th>Entitas</th><th>Ringkasan Data</th></tr></thead>
          <tbody>
            ${engine.state.auditLogs
              .slice(0, 40)
              .map(
                (log) => `<tr>
                  <td style="white-space:nowrap;">${formatDateTimeID(log.createdAt)}</td>
                  <td><strong>${escapeHTML(log.userName)}</strong></td>
                  <td><span class="badge badge-neutral">${escapeHTML(log.action)}</span></td>
                  <td>${escapeHTML(log.entityType)}</td>
                  <td class="mono" style="font-size:11.5px;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(JSON.stringify(log.afterData || log.beforeData || {}))}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-create-cloud-backup')?.addEventListener('click', () => {
    openModal({
      title: 'Buat Backup Cloud ke Supabase Sekarang',
      size: 'sm',
      bodyHTML: `
        <form id="create-cloud-backup-form" class="form-grid">
          <div class="form-field full">
            <label>Nama / Catatan Backup</label>
            <input class="input" name="label" placeholder="Contoh: Backup Tutup Buku / Sebelum Edit Stok" value="Backup Manual (${todayWIB()})" required />
            <span class="field-hint">Snapshot tersimpan permanen di cloud Supabase dan bisa diunduh atau dipulihkan 1-klik kapan saja.</span>
          </div>
        </form>
      `,
      footerHTML: `
        <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
        <button type="submit" form="create-cloud-backup-form" class="btn btn-primary" id="btn-confirm-cloud-backup">${icon('checkCircle', 14)} Simpan Backup Cloud</button>
      `,
      onMount: (panel) => {
        panel.querySelector('#create-cloud-backup-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.target);
          const btn = panel.querySelector('#btn-confirm-cloud-backup');
          if (btn) btn.disabled = true;
          try {
            const res = await appStore.createCloudBackup(String(fd.get('label') || '').trim());
            closeModal();
            showToast(res?.message || 'Backup cloud berhasil disimpan di Supabase!');
          } catch (err) {
            showToast(err.message, 'error');
            if (btn) btn.disabled = false;
          }
        });
      },
    });
  });

  container.querySelector('#btn-refresh-cloud-backups')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    await appStore.refreshCloudBackups({ silent: false, force: true });
    if (appStore.cloudBackups.error) showToast(appStore.cloudBackups.error, 'error');
    else showToast('Daftar backup cloud diperbarui');
  });

  container.querySelectorAll('[data-snap-dl]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.snapDl;
      btn.disabled = true;
      try {
        const res = await appStore.downloadCloudBackup(key);
        const filename = `istock-${key.replace(/^__snap_/, '')}.json`;
        downloadTextFile(filename, JSON.stringify(res.backupPayload, null, 2), 'application/json');
        showToast(`File backup ${filename} berhasil diunduh`);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll('[data-snap-restore]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.snapRestore;
      const snap = snaps.find((x) => x.key === key);
      openConfirmDialog({
        title: `Pulihkan Database dari Backup?`,
        message: `Database aktif akan dikembalikan ke "${snap?.label || key}" (${snap?.createdAt ? formatDateTimeID(snap.createdAt) : ''}). Kondisi database saat ini akan otomatis dicadangkan terlebih dahulu sebelum dipulihkan.`,
        confirmLabel: 'Ya, Pulihkan Sekarang',
        onConfirm: async () => {
          try {
            const res = await appStore.restoreCloudBackup(key);
            showToast(res?.message || 'Database berhasil dipulihkan dari snapshot cloud!');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-snap-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.snapDel;
      const snap = snaps.find((x) => x.key === key);
      openConfirmDialog({
        title: 'Hapus Snapshot Backup?',
        message: `Snapshot "${snap?.label || key}" akan dihapus dari riwayat backup cloud (tidak memengaruhi database utama).`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: async () => {
          try {
            await appStore.deleteCloudBackup(key);
            showToast('Snapshot backup dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelector('#btn-export-json')?.addEventListener('click', () => {
    downloadTextFile(`istock-backup-${todayWIB()}.json`, engine.exportBackupJSON(), 'application/json');
    showToast('Backup JSON berhasil diunduh');
  });

  container.querySelector('#input-import-json')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      openConfirmDialog({
        title: 'Pulihkan Backup JSON?',
        message: 'Database saat ini akan otomatis dicadangkan ke cloud terlebih dahulu, lalu seluruh data diganti dengan isi file backup dan langsung disinkronkan ke Supabase (neraca diverifikasi otomatis).',
        confirmLabel: 'Ya, Pulihkan',
        onConfirm: async () => {
          try {
            await appStore.importBackupAndSync(String(reader.result));
            showToast('Backup berhasil dipulihkan, terverifikasi seimbang & tersinkron ke cloud!');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    };
    reader.readAsText(file);
  });

  container.querySelector('#btn-clear-keep-settings')?.addEventListener('click', () => {
    openConfirmDialog({
      title: 'Kosongkan Semua Data Kecuali Pengaturan?',
      message: 'Sebelum dikosongkan, sistem otomatis membuat snapshot cadangan di cloud! Seluruh data stok IMEI, penjualan, barter, reseller, pencairan dana, pengeluaran, mutasi, stock opname, jurnal & audit log akan dikosongkan. Semua Pengaturan tetap aman.',
      confirmLabel: 'Ya, Kosongkan Data',
      danger: true,
      onConfirm: () => {
        appStore.clearDatabaseKeepSettings({ preserveOpeningFinance: false });
        showToast('Database transaksi dikosongkan (cadangan sebelum reset tersimpan otomatis di Cloud Backup).');
      },
    });
  });

  container.querySelector('#btn-reset-clean')?.addEventListener('click', () => {
    openConfirmDialog({
      title: 'Reset ke Bisnis Kosong?',
      message: 'Semua data akan dikosongkan (cadangan sebelum reset otomatis tersimpan di Cloud Backup).',
      confirmLabel: 'Reset Bersih',
      danger: true,
      onConfirm: () => {
        appStore.resetToCleanBusiness(engine.state.business?.name || 'iStock Store');
        showToast('Sistem direset ke data bisnis kosong');
      },
    });
  });

  container.querySelector('#btn-pull-sb')?.addEventListener('click', async () => {
    try {
      const ok = await appStore.pullFromCloud({ silent: false });
      if (ok) showToast('Data terbaru berhasil ditarik dari cloud Supabase!');
      else showToast('Belum ada data di cloud Supabase.', 'warning');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#btn-test-sb')?.addEventListener('click', async () => {
    try {
      const res = await supabaseAdapter.testConnection();
      showToast(res.message, res.dbReady ? 'success' : 'warning');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#btn-copy-sb-sql')?.addEventListener('click', async () => {
    try {
      const r = await fetch('supabase/SETUP_ALL_IN_ONE.sql');
      if (!r.ok) throw new Error('File SQL setup tidak ditemukan');
      const sql = await r.text();
      await navigator.clipboard.writeText(sql);
      showToast('SQL Setup disalin! Tempel & klik Run di SQL Editor.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#btn-sync-sb')?.addEventListener('click', async () => {
    try {
      const ok = await appStore.pushToCloud(engine.state, { silent: false });
      if (ok) {
        await appStore.refreshCloudBackups({ silent: true, force: true });
        showToast('Data berhasil disinkronkan ke server cloud!');
      } else {
        showToast('Sinkronisasi dilindungi: data cloud terbaru sudah ditarik ke layar Anda.', 'warning');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* =========================================================================
   MASTER DROPDOWN: PJ, TIPPER & SUPPLIER
   ========================================================================= */
function renderDropdownsTab(container, engine) {
  const unitOrigins = [...new Set([
    ...(engine.state.unitOrigins || []),
    ...(engine.state.inventoryUnits || []).map((u) => u.originType).filter(Boolean),
  ])];

  const storageOptions = [...new Set([
    ...(engine.state.storageOptions || []),
    ...(engine.state.inventoryUnits || []).map((u) => u.storage).filter(Boolean),
  ])];

  const pjs = [...new Set([
    ...(engine.state.resellerPjs || []),
    ...(engine.state.resellerOrders || []).map((r) => r.pj).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b));

  const tippers = [...new Set([
    ...(engine.state.resellerTippers || []),
    ...(engine.state.resellerOrders || []).map((r) => r.namaTipper).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b));

  const suppliers = [...new Set([
    ...(engine.state.resellerSuppliers || []),
    ...(engine.state.resellerOrders || []).map((r) => r.namaSeller).filter(Boolean),
    ...(engine.state.inventoryUnits || []).map((u) => u.supplierName).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b));

  const renderMasterListCard = ({ idPrefix, title, desc, placeholder, btnLabel, items, emptyText }) => `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">${escapeHTML(title)} (${items.length})</div>
          <div class="card-desc">${escapeHTML(desc)}</div>
        </div>
      </div>
      <div class="card-body">
        <form class="set-dd-form" data-dd-add="${idPrefix}" style="display:flex;gap:8px;margin-bottom:14px;">
          <input class="input" name="itemName" placeholder="${escapeHTML(placeholder)}" required />
          <button type="submit" class="btn btn-primary btn-sm" style="white-space:nowrap;">${icon('plus', 14)} ${escapeHTML(btnLabel)}</button>
        </form>
        ${
          items.length === 0
            ? `<div style="font-size:12.5px;color:var(--muted);padding:12px 14px;border:1px dashed var(--border-strong);border-radius:var(--radius-md);background:var(--background);">${escapeHTML(emptyText)}</div>`
            : `<div class="table-wrap">
                <table>
                  <thead><tr><th>Nama</th><th class="col-actions">Aksi</th></tr></thead>
                  <tbody>
                    ${items
                      .map(
                        (name) => `<tr>
                          <td><strong>${escapeHTML(name)}</strong></td>
                          <td class="col-actions">
                            <div class="action-group">
                              <button type="button" class="act-btn act-icon act-edit" data-dd-edit="${idPrefix}" data-dd-val="${escapeHTML(name)}" title="Ubah Nama">${icon('edit', 14)}</button>
                              <button type="button" class="act-btn act-icon act-danger" data-dd-del="${idPrefix}" data-dd-val="${escapeHTML(name)}" title="Hapus dari Daftar">${icon('trash', 14)}</button>
                            </div>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    </div>
  `;

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <div class="grid-2">
        ${renderMasterListCard({
          idPrefix: 'origin',
          title: 'Dropdown Jenis / Asal Unit (iBox, Inter, Cukai)',
          desc: 'Pilihan asal/garansi unit yang muncul di Form Barang Masuk, Edit Unit & Filter Inventory.',
          placeholder: 'Tambah jenis baru (misal: iBox, Inter, Cukai, Digimap)...',
          btnLabel: 'Tambah Jenis',
          items: unitOrigins,
          emptyText: 'Belum ada jenis unit. Tambahkan iBox, Inter, atau Cukai di atas.',
        })}

        ${renderMasterListCard({
          idPrefix: 'storage',
          title: 'Dropdown Kapasitas Internal',
          desc: 'Pilihan kapasitas penyimpanan iPhone yang dipakai di Barang Masuk, Barter & Reseller.',
          placeholder: 'Tambah kapasitas (misal: 128 GB, 256 GB, 1 TB)...',
          btnLabel: 'Tambah Kapasitas',
          items: storageOptions,
          emptyText: 'Belum ada daftar kapasitas internal.',
        })}
      </div>

      ${renderMasterListCard({
        idPrefix: 'pj',
        title: 'Dropdown PJ (Penanggung Jawab)',
        desc: 'Daftar pilihan PJ yang otomatis muncul di form Input & Edit List Barang Reseller.',
        placeholder: 'Ketik nama PJ baru...',
        btnLabel: 'Tambah PJ',
        items: pjs,
        emptyText: 'Belum ada data PJ. Tambahkan nama PJ di kolom atas.',
      })}

      ${renderMasterListCard({
        idPrefix: 'tipper',
        title: 'Dropdown Tipper / Pembawa HP',
        desc: 'Daftar pilihan Tipper / pembawa barang yang muncul di Workspace Reseller.',
        placeholder: 'Ketik nama Tipper / Pembawa baru...',
        btnLabel: 'Tambah Tipper',
        items: tippers,
        emptyText: 'Belum ada data Tipper. Tambahkan nama Tipper di kolom atas.',
      })}

      ${renderMasterListCard({
        idPrefix: 'supplier',
        title: 'Dropdown Supplier / Seller',
        desc: 'Daftar Supplier / Seller yang otomatis muncul di form Reseller dan Barang Masuk Toko.',
        placeholder: 'Ketik nama Supplier / Seller baru...',
        btnLabel: 'Tambah Supplier',
        items: suppliers,
        emptyText: 'Belum ada data Supplier. Tambahkan nama Supplier di kolom atas.',
      })}
    </div>
  `;

  const addHandlers = {
    origin: (v) => engine.addUnitOrigin(v),
    storage: (v) => engine.addStorageOption(v),
    pj: (v) => engine.addResellerPj(v),
    tipper: (v) => engine.addResellerTipper(v),
    supplier: (v) => engine.addResellerSupplier(v),
  };
  const updateHandlers = {
    origin: (o, n) => engine.updateUnitOrigin(o, n),
    storage: (o, n) => engine.updateStorageOption(o, n),
    pj: (o, n) => engine.updateResellerPj(o, n),
    tipper: (o, n) => engine.updateResellerTipper(o, n),
    supplier: (o, n) => engine.updateResellerSupplier(o, n),
  };
  const deleteHandlers = {
    origin: (v) => engine.deleteUnitOrigin(v),
    storage: (v) => engine.deleteStorageOption(v),
    pj: (v) => engine.deleteResellerPj(v),
    tipper: (v) => engine.deleteResellerTipper(v),
    supplier: (v) => engine.deleteResellerSupplier(v),
  };
  const labelMap = {
    origin: 'Jenis / Asal Unit',
    storage: 'Kapasitas Internal',
    pj: 'PJ',
    tipper: 'Tipper',
    supplier: 'Supplier',
  };

  container.querySelectorAll('[data-dd-add]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const kind = form.dataset.ddAdd;
      const val = String(new FormData(form).get('itemName') || '').trim();
      if (!val) return;
      try {
        addHandlers[kind](val);
        showToast(`${labelMap[kind]} "${val}" ditambahkan ke dropdown`);
        renderDropdownsTab(container, engine);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-dd-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.ddEdit;
      const oldVal = btn.dataset.ddVal;
      openModal({
        title: `Ubah Nama ${labelMap[kind]}`,
        size: 'sm',
        bodyHTML: `
          <form id="dd-edit-form" class="form-grid">
            <div class="form-field full">
              <label>Nama ${labelMap[kind]} <span class="req">*</span></label>
              <input class="input" name="newName" value="${escapeHTML(oldVal)}" required />
            </div>
          </form>
        `,
        footerHTML: `
          <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
          <button type="submit" form="dd-edit-form" class="btn btn-primary">Simpan Perubahan</button>
        `,
        onMount: (panel) => {
          panel.querySelector('#dd-edit-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const newVal = String(new FormData(e.target).get('newName') || '').trim();
            try {
              updateHandlers[kind](oldVal, newVal);
              closeModal();
              showToast(`${labelMap[kind]} diubah menjadi "${newVal}"`);
              renderDropdownsTab(container, engine);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  container.querySelectorAll('[data-dd-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.ddDel;
      const val = btn.dataset.ddVal;
      openConfirmDialog({
        title: `Hapus ${labelMap[kind]} "${val}"?`,
        message: `Pilihan "${val}" akan dihapus dari daftar dropdown master (data transaksi lama tetap aman).`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            deleteHandlers[kind](val);
            showToast(`${labelMap[kind]} "${val}" dihapus dari dropdown`);
            renderDropdownsTab(container, engine);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}
