// iStock - Main Application Router, Shell, Global Filters & Navigation

import { appStore } from './services/store.js';
import { initEnvConfig } from './config/env.js';
import { addDays, escapeHTML, formatIDRInput, todayWIB } from './utils/format.js';
import { icon } from './components/icons.js';
import { closeModal, openModal, showToast } from './components/ui.js';

import { renderDashboardPage } from './pages/dashboard.js';
import { renderInventoryPage } from './pages/inventory.js';
import { renderSalesPage } from './pages/sales.js';
import { renderSettlementsPage } from './pages/settlements.js';
import { renderExpensesPage } from './pages/expenses.js';
import { renderTransfersPage } from './pages/transfers.js';
import { renderAccountsPage } from './pages/accounts.js';
import { renderReportsPage } from './pages/reports.js';
import { renderSettingsPage } from './pages/settings.js';
import { renderStockOpnamePage } from './pages/stockOpname.js';
import { renderResellerPage } from './pages/reseller.js';
import { renderLoginPage } from './pages/login.js';

const STAFF_ALLOWED_PAGES = new Set(['dashboard', 'inventory', 'stockOpname', 'sales', 'reseller']);

const PAGE_META = {
  dashboard: { title: 'Dashboard', sub: 'Ringkasan stok, penjualan, dan performa toko iPhone.' },
  inventory: { title: 'Inventory & Stok Unit', sub: 'Pelacakan iPhone individual berbasis 4 digit IMEI & status kesiapan' },
  stockOpname: { title: 'Stock Opname (SO)', sub: 'Audit fisik unit iPhone dengan scan cepat 4 digit IMEI & berita acara' },
  sales: { title: 'Penjualan, Barter & Pembayaran', sub: 'Penjualan normal, tukar tambah/barter, draft, arsip lunas & bukti PDF' },
  settlements: { title: 'Pencairan Dana Platform', sub: 'Cair otomatis H+1 atau ceklis manual jika dana sudah masuk lebih cepat' },
  expenses: { title: 'Pengeluaran Operasional', sub: 'Biaya operasional toko dengan form modal rapi dan CRUD lengkap' },
  transfers: { title: 'Mutasi Saldo Antar Akun', sub: 'Transfer internal antar kas, bank, dan e-wallet' },
  accounts: { title: 'Kas & Rekening', sub: 'Saldo per akun, aliran masuk/keluar e-wallet & bank, modal & prive' },
  reports: { title: 'Laporan Keuangan', sub: 'Penjualan, Arus Kas, Laba Rugi, Neraca & Unduh PDF Lengkap beserta Foto Stok' },
  settings: { title: 'Pengaturan Sistem', sub: 'Identitas bisnis, keuangan awal, cabang, model & warna, platform H+1, pengguna & backup cloud' },
  reseller: { title: 'Workspace Reseller', sub: 'List barang, ceklis sampai toko (BC & IMEI), inventory kesiapan, penjualan customer & utang PJ/Supplier.' },
};

const RESELLER_META = {
  dashboard: { title: 'Dashboard Reseller', sub: 'Ringkasan nilai modal barang, status OTW & kesiapan stok, utang PJ/Supplier, dan keuntungan penjualan.' },
  active: { title: 'List Barang Reseller', sub: 'Input pengiriman per No. Resi (bisa gabung resi existing atau buat resi baru), ceklis sampai toko per No. Resi + tanggal sampai, lalu input BC & IMEI.' },
  inventory: { title: 'Inventory Reseller', sub: 'Daftar unit Reseller lengkap dengan No. Resi, Tanggal Sampai, BC/Non-BC, IMEI 1/2, dan status kesiapan (OTW, Siap Jual, Belum Siap Jual, Maintenance).' },
  sales: { title: 'Penjualan Barang Reseller', sub: 'Catat penjualan ke customer untuk unit berstatus Siap Jual, pantau pembayaran, piutang & keuntungan per unit.' },
  stockOpname: { title: 'Stock Opname (SO) Reseller', sub: 'Audit fisik unit HP Reseller yang sudah sampai toko dengan scan / input cepat IMEI & berita acara.' },
  debts: { title: 'Utang PJ & Supplier', sub: 'Akumulasi otomatis tagihan Supplier (dari Harga Take) dan PJ (dari Pajak) serta pembayaran utang per akumulasi.' },
  expenses: { title: 'Pengeluaran Toko / Reseller', sub: 'Catat pengeluaran operasional toko & bayar biaya pengiriman (ongkir) per No. Resi dari Kas & Rekening Reseller.' },
  transfers: { title: 'Mutasi Saldo Reseller', sub: 'Transfer saldo internal antar kas, bank, dan e-wallet khusus Workspace Reseller (terpisah dari Toko).' },
  accounts: { title: 'Kas & Rekening Reseller', sub: 'Saldo per rekening khusus Reseller, buku mutasi masuk/keluar, modal, pinjaman & prive terpisah dari Toko.' },
  finance: { title: 'Laba Rugi & Neraca Reseller', sub: 'Laporan keuntungan bersih (Laba Rugi), keuntungan yang bisa diambil (Neraca), dan unduh PDF.' },
  summary: { title: 'Rekap & Laporan Reseller', sub: 'Analisis volume unit, akumulasi Harga Take, Pajak, Biaya Pengiriman, Harga Modal, dan keuntungan per Tipper, PJ, Supplier & Customer.' },
  settings: { title: 'Pengaturan Reseller', sub: 'Kelola daftar akun Kas & Rekening khusus Reseller (terpisah dari Toko) serta master PJ, Tipper & Supplier.' },
};

const routerState = {
  workspace: 'toko', // 'toko' | 'reseller'
  page: 'dashboard',
  subPage: '',
  lastTokoPage: 'dashboard',
  lastTokoSubPage: '',
  lastResellerSubPage: 'dashboard',
  workspaceJustSwitched: false,
  openSubMenus: {
    inventory: false,
    reports: false,
  },
  params: {},
  sidebarOpen: false,
  filters: {
    startDate: addDays(todayWIB(), -30),
    endDate: todayWIB(),
    storeId: '',
  },
};

function navigate(page, subPage = '', params = {}) {
  const prevWs = routerState.workspace;
  let resolvedSub = subPage;
  let resolvedParams = { ...(params || {}) };
  if (page === 'reseller') {
    if (resolvedSub === 'po') {
      resolvedSub = 'active';
      resolvedParams.statusSub = 'otw';
    } else if (resolvedSub === 'landing') {
      resolvedSub = 'inventory';
      resolvedParams.statusFilter = 'AVAILABLE';
    } else if (resolvedSub === 'sold') {
      resolvedSub = 'sales';
    }
    routerState.workspace = 'reseller';
    routerState.page = 'reseller';
    routerState.subPage = resolvedSub || routerState.lastResellerSubPage || 'dashboard';
    routerState.lastResellerSubPage = routerState.subPage;
  } else {
    routerState.workspace = 'toko';
    routerState.page = page;
    routerState.subPage = resolvedSub;
    routerState.lastTokoPage = page;
    routerState.lastTokoSubPage = resolvedSub;
    if (page === 'inventory' && resolvedSub !== 'receive') {
      routerState.openSubMenus.inventory = true;
    }
    if (page === 'reports') {
      routerState.openSubMenus.reports = true;
    }
  }
  routerState.workspaceJustSwitched = prevWs !== routerState.workspace;
  routerState.params = resolvedParams;
  routerState.sidebarOpen = false;
  renderApp();
}

function renderApp() {
  const root = document.getElementById('app');
  if (!root) return;

  const engine = appStore.engine;

  // 1. Show clean branded loading screen during initial boot / refresh so stale/empty numbers NEVER flash
  if (appStore.isBootstrapping) {
    root.innerHTML = `
      <div style="min-height:100vh;width:100%;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg);">
        <div style="max-width:380px;width:100%;background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:34px 28px;text-align:center;box-shadow:0 12px 36px rgba(15,23,42,0.07);">
          <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:14px;background:var(--tint);margin:0 auto 16px;">
            <div style="width:24px;height:24px;border-radius:50%;border:2.5px solid #BFDBFE;border-top-color:var(--primary);animation:spin 0.75s linear infinite;"></div>
          </div>
          <div style="font-weight:700;font-size:16px;color:var(--text);letter-spacing:-0.01em;margin-bottom:6px;">Menyiapkan Ruang Kerja...</div>
          <div style="font-size:13px;color:var(--muted);line-height:1.55;">Mohon tunggu sebentar, sedang memuat data terbaru untuk Anda.</div>
          <div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:center;gap:7px;font-size:12px;color:var(--muted);">
            <img src="assets/img/daysheet-logo.png" alt="DaySheet" width="16" height="16" />
            <span>Powered by <strong style="color:var(--text);">daysheet.id</strong></span>
          </div>
        </div>
      </div>
    `;
    return;
  }

  // 2. Render modern Login screen if not authenticated
  if (!appStore.isAuthenticated()) {
    renderLoginPage(root, engine);
    return;
  }

  // 3. Hard gate in cloud mode: NEVER show an empty/unhydrated local dashboard if cloud pull failed!
  if (appStore.authSession?.mode === 'supabase' && !appStore._cloudHydrated) {
    root.innerHTML = `
      <div style="min-height:100vh;width:100%;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg);">
        <div style="max-width:440px;width:100%;background:var(--surface);border:1px solid #FDE68A;border-radius:18px;padding:32px 26px;text-align:center;box-shadow:0 12px 36px rgba(15,23,42,0.07);">
          <div style="font-weight:700;font-size:17px;color:#92400E;margin-bottom:8px;">Koneksi ke Server Terputus</div>
          <div style="font-size:13px;color:var(--muted);line-height:1.6;margin-bottom:20px;">
            ${escapeHTML(appStore.cloudHydrationError || 'Gagal memuat data terbaru dari server.')}<br />
            Silakan periksa koneksi internet Anda lalu coba muat ulang. Data Anda tetap aman tersimpan.
          </div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-retry-cloud-hydrate-gate">Coba Muat Ulang</button>
            <button type="button" class="btn btn-secondary" id="btn-relogin-cloud-gate">Masuk Ulang</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector('#btn-retry-cloud-hydrate-gate')?.addEventListener('click', async () => {
      const btn = root.querySelector('#btn-retry-cloud-hydrate-gate');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Menghubungkan...';
      }
      const ok = await appStore.pullFromCloudWithRetry(2, { silent: false });
      if (ok) {
        showToast('Data terbaru berhasil dimuat!');
      } else if (appStore.cloudAuthExpired) {
        appStore.logout();
        showToast('Sesi login berakhir. Silakan masuk kembali.', 'error');
      } else {
        showToast('Masih belum dapat terhubung ke server. Cek koneksi internet lalu coba lagi.', 'error');
        renderApp();
      }
    });
    root.querySelector('#btn-relogin-cloud-gate')?.addEventListener('click', () => {
      appStore.logout();
    });
    return;
  }

  const user = engine.getCurrentUser();
  const isMaster = engine.isMaster(user);
  const accessibleStores = engine.getAccessibleStores(user);

  // Enforce strict role navigation: Karyawan can ONLY access sales/stock pages
  if (!isMaster && !STAFF_ALLOWED_PAGES.has(routerState.page)) {
    routerState.page = 'sales';
    routerState.subPage = '';
  }

  // Enforce branch scope if non-master has store filter outside their access
  if (routerState.filters.storeId && !engine.canAccessStore(routerState.filters.storeId, user)) {
    routerState.filters.storeId = accessibleStores.length === 1 ? accessibleStores[0].id : '';
  }
  if (!isMaster && accessibleStores.length === 1) {
    routerState.filters.storeId = accessibleStores[0].id;
  }

  const pendingCount = engine.state.payments.filter((p) => {
    if (p.status !== 'PENDING') return false;
    const sale = engine.state.sales.find((s) => s.id === p.saleId);
    return sale && engine.canAccessStore(sale.storeId, user);
  }).length;

  const today = todayWIB();
  const overdueCount = engine.state.payments.filter((p) => {
    if (p.status !== 'PENDING' || !p.expectedSettlementDate || p.expectedSettlementDate >= today) return false;
    const sale = engine.state.sales.find((s) => s.id === p.saleId);
    return sale && engine.canAccessStore(sale.storeId, user);
  }).length;

  const cleanBrandName = String(engine.state.business.name || 'iStock').replace(/\s*\(Demo\)\s*/gi, '').trim() || engine.state.business.name;
  const cleanUserName = String(user.displayName || 'Pengguna').replace(/\s*\([^)]*\)\s*$/g, '').trim() || user.displayName;
  const isResellerWs = routerState.workspace === 'reseller';
  const rslSub = isResellerWs ? routerState.subPage || 'dashboard' : '';
  const meta = isResellerWs
    ? RESELLER_META[rslSub] || RESELLER_META.dashboard
    : routerState.page === 'inventory' && routerState.subPage === 'receive'
      ? { title: 'Barang Masuk', sub: 'Riwayat penerimaan stok iPhone - klik + Input Barang Masuk untuk mencatat unit baru.' }
      : PAGE_META[routerState.page] || PAGE_META.dashboard;
  const isNav = (p) => routerState.page === p;

  // Live Reseller sidebar counts
  const rslAll = engine.state.resellerOrders || [];
  const rslActiveCount = rslAll.filter((r) => !r.sold).length;
  const rslOtwCount = rslAll.filter((r) => !r.sold && !r.arrivedAtStore).length;
  const rslSoldCount = rslAll.filter((r) => r.sold).length;
  const rslDebtSummary = engine.getResellerDebtSummary();
  const rslUnpaidDebtCount = rslDebtSummary.totals.unpaidPartyCount;
  const rslUnpaidShipCount = engine.getResellerShippingSummary().totals.unpaidResiCount;
  const rslExpenseCount = (engine.state.resellerExpenses || []).length;
  const rslDraftSoCount = (engine.state.resellerStockOpnames || []).filter((o) => o.status === 'DRAFT').length;

  const animClass = routerState.workspaceJustSwitched ? 'ws-fade-in' : '';
  routerState.workspaceJustSwitched = false;

  const resellerSidebarHTML = `
    <div class="nav-group">
      <div class="nav-group-label">Ringkasan</div>
      <button type="button" class="nav-item ${rslSub === 'dashboard' ? 'active' : ''}" data-nav="reseller" data-sub="dashboard">
        ${icon('dashboard', 16)} <span>Dashboard</span>
      </button>
    </div>

    <div class="nav-group">
      <div class="nav-group-label">Operasional Reseller</div>
      <button type="button" class="nav-item ${rslSub === 'active' ? 'active' : ''}" data-nav="reseller" data-sub="active">
        ${icon('layers', 16)} <span>List Barang</span>
        ${rslOtwCount > 0 ? `<span class="nav-badge" title="${rslOtwCount} unit masih OTW">${rslOtwCount}</span>` : rslActiveCount > 0 ? `<span class="nav-badge">${rslActiveCount}</span>` : ''}
      </button>
      <button type="button" class="nav-item ${rslSub === 'inventory' ? 'active' : ''}" data-nav="reseller" data-sub="inventory">
        ${icon('smartphone', 16)} <span>Inventory</span>
        ${rslActiveCount > 0 ? `<span class="nav-badge">${rslActiveCount}</span>` : ''}
      </button>
      <button type="button" class="nav-item ${rslSub === 'sales' ? 'active' : ''}" data-nav="reseller" data-sub="sales">
        ${icon('shoppingBag', 16)} <span>Penjualan Barang</span>
        ${rslSoldCount > 0 ? `<span class="nav-badge">${rslSoldCount}</span>` : ''}
      </button>
      <button type="button" class="nav-item ${rslSub === 'stockOpname' ? 'active' : ''}" data-nav="reseller" data-sub="stockOpname">
        ${icon('clipboardCheck', 16)} <span>Stock Opname (SO)</span>
        ${rslDraftSoCount > 0 ? `<span class="nav-badge">${rslDraftSoCount}</span>` : ''}
      </button>
    </div>

    <div class="nav-group">
      <div class="nav-group-label">Keuangan &amp; Laporan</div>
      <button type="button" class="nav-item ${rslSub === 'expenses' ? 'active' : ''}" data-nav="reseller" data-sub="expenses">
        ${icon('receipt', 16)} <span>Pengeluaran</span>
        ${
          rslUnpaidShipCount > 0
            ? `<span class="nav-badge danger" title="${rslUnpaidShipCount} resi ongkir belum dibayar">${rslUnpaidShipCount}</span>`
            : rslExpenseCount > 0
              ? `<span class="nav-badge">${rslExpenseCount}</span>`
              : ''
        }
      </button>
      <button type="button" class="nav-item ${rslSub === 'transfers' ? 'active' : ''}" data-nav="reseller" data-sub="transfers">
        ${icon('arrowsLR', 16)} <span>Mutasi Saldo</span>
      </button>
      <button type="button" class="nav-item ${rslSub === 'accounts' ? 'active' : ''}" data-nav="reseller" data-sub="accounts">
        ${icon('wallet', 16)} <span>Kas &amp; Rekening</span>
      </button>
      <button type="button" class="nav-item ${rslSub === 'debts' ? 'active' : ''}" data-nav="reseller" data-sub="debts">
        ${icon('layers', 16)} <span>Utang PJ &amp; Supplier</span>
        ${rslUnpaidDebtCount > 0 ? `<span class="nav-badge danger">${rslUnpaidDebtCount}</span>` : ''}
      </button>
      <button type="button" class="nav-item ${rslSub === 'finance' ? 'active' : ''}" data-nav="reseller" data-sub="finance">
        ${icon('trendingUp', 16)} <span>Laba Rugi &amp; Neraca</span>
      </button>
      <button type="button" class="nav-item ${rslSub === 'summary' ? 'active' : ''}" data-nav="reseller" data-sub="summary">
        ${icon('barChart', 16)} <span>Rekap &amp; Laporan</span>
      </button>
    </div>

    <div class="nav-group">
      <div class="nav-group-label">Konfigurasi</div>
      <button type="button" class="nav-item ${rslSub === 'settings' ? 'active' : ''}" data-nav="reseller" data-sub="settings">
        ${icon('settings', 16)} <span>Pengaturan</span>
      </button>
    </div>
  `;

  const tokoSidebarHTML = `
    <div class="nav-group">
      <div class="nav-group-label">Ringkasan</div>
      <button type="button" class="nav-item ${isNav('dashboard') ? 'active' : ''}" data-nav="dashboard">
        ${icon('dashboard', 16)} <span>Dashboard</span>
      </button>
    </div>

    <div class="nav-group">
      <div class="nav-group-label">Operasional</div>
      <button type="button" class="nav-item ${isNav('inventory') && routerState.subPage !== 'receive' ? 'active' : ''}" data-toggle-menu="inventory" data-default-sub="list" aria-expanded="${Boolean(routerState.openSubMenus.inventory)}">
        ${icon('smartphone', 16)} <span>Inventory</span>
        <span class="nav-chevron ${routerState.openSubMenus.inventory ? 'open' : ''}">${icon('chevronDown', 14)}</span>
      </button>
      ${
        routerState.openSubMenus.inventory
          ? `<div class="nav-sub-list">
              <button type="button" class="nav-sub-item ${isNav('inventory') && (!routerState.subPage || routerState.subPage === 'list') ? 'active' : ''}" data-nav="inventory" data-sub="list">Daftar Unit</button>
              <button type="button" class="nav-sub-item ${isNav('inventory') && routerState.subPage === 'movements' ? 'active' : ''}" data-nav="inventory" data-sub="movements">Riwayat Perpindahan</button>
            </div>`
          : ''
      }
      ${
        isMaster
          ? `<button type="button" class="nav-item ${isNav('inventory') && routerState.subPage === 'receive' ? 'active' : ''}" data-nav="inventory" data-sub="receive">
              ${icon('box', 16)} <span>Barang Masuk</span>
            </button>`
          : ''
      }
      <button type="button" class="nav-item ${isNav('sales') ? 'active' : ''}" data-nav="sales">
        ${icon('shoppingBag', 16)} <span>Penjualan &amp; Barter</span>
      </button>
      <button type="button" class="nav-item ${isNav('stockOpname') ? 'active' : ''}" data-nav="stockOpname">
        ${icon('clipboardCheck', 16)} <span>Stock Opname (SO)</span>
      </button>
      ${
        isMaster
          ? `<button type="button" class="nav-item ${isNav('settlements') ? 'active' : ''}" data-nav="settlements">
              ${icon('clock', 16)} <span>Pencairan Dana</span>
              ${pendingCount > 0 ? `<span class="nav-badge ${overdueCount > 0 ? 'danger' : ''}">${pendingCount}</span>` : ''}
            </button>`
          : ''
      }
    </div>

    ${
      isMaster
        ? `<div class="nav-group">
            <div class="nav-group-label">Keuangan</div>
            <button type="button" class="nav-item ${isNav('expenses') ? 'active' : ''}" data-nav="expenses">
              ${icon('receipt', 16)} <span>Pengeluaran</span>
            </button>
            <button type="button" class="nav-item ${isNav('transfers') ? 'active' : ''}" data-nav="transfers">
              ${icon('arrowsLR', 16)} <span>Mutasi Saldo</span>
            </button>
            <button type="button" class="nav-item ${isNav('accounts') ? 'active' : ''}" data-nav="accounts">
              ${icon('wallet', 16)} <span>Kas &amp; Rekening</span>
            </button>
            <button type="button" class="nav-item ${isNav('reports') ? 'active' : ''}" data-toggle-menu="reports" data-default-sub="sales" aria-expanded="${Boolean(routerState.openSubMenus.reports)}">
              ${icon('barChart', 16)} <span>Laporan Keuangan</span>
              <span class="nav-chevron ${routerState.openSubMenus.reports ? 'open' : ''}">${icon('chevronDown', 14)}</span>
            </button>
            ${
              routerState.openSubMenus.reports
                ? `<div class="nav-sub-list">
                    <button type="button" class="nav-sub-item ${isNav('reports') && (!routerState.subPage || routerState.subPage === 'sales') ? 'active' : ''}" data-nav="reports" data-sub="sales">Laporan Penjualan</button>
                    <button type="button" class="nav-sub-item ${isNav('reports') && routerState.subPage === 'cashflow' ? 'active' : ''}" data-nav="reports" data-sub="cashflow">Arus Kas</button>
                    <button type="button" class="nav-sub-item ${isNav('reports') && routerState.subPage === 'pnl' ? 'active' : ''}" data-nav="reports" data-sub="pnl">Laba Rugi</button>
                    <button type="button" class="nav-sub-item ${isNav('reports') && routerState.subPage === 'balance' ? 'active' : ''}" data-nav="reports" data-sub="balance">Neraca</button>
                  </div>`
                : ''
            }
          </div>

          <div class="nav-group">
            <div class="nav-group-label">Konfigurasi</div>
            <button type="button" class="nav-item ${isNav('settings') ? 'active' : ''}" data-nav="settings" data-sub="${appStore.masterApprovals.pendingCount > 0 ? 'users' : 'business'}">
              ${icon('settings', 16)} <span>Pengaturan</span>
              ${appStore.masterApprovals.pendingCount > 0 ? `<span class="nav-badge danger" title="Pengajuan akun / ganti password menunggu persetujuan Master">${appStore.masterApprovals.pendingCount}</span>` : ''}
            </button>
          </div>`
        : ''
    }
  `;

  // UNIFIED SMOOTH SHELL - Same Sidebar + Topbar Frame, Only Nav & Workspace Content Swap Smoothly!
  root.innerHTML = `
    <div class="sidebar-backdrop ${routerState.sidebarOpen ? 'open' : ''}" id="sidebar-backdrop"></div>
    <aside class="sidebar ${routerState.sidebarOpen ? 'open' : ''}" id="sidebar">
      <div class="sidebar-brand">
        <div class="brand-mark">${isResellerWs ? 'iR' : 'iS'}</div>
        <div class="brand-info">
          <div class="brand-title">${escapeHTML(cleanBrandName)}</div>
          <div class="brand-sub">${isResellerWs ? 'Workspace Reseller' : 'iPhone Store Management'}</div>
        </div>
      </div>

      <nav class="sidebar-nav ${animClass}" aria-label="Navigasi utama">
        ${isResellerWs ? resellerSidebarHTML : tokoSidebarHTML}
      </nav>

      <div class="sidebar-footer">
        <div class="sidebar-user-card">
          <div class="sidebar-user-avatar" id="btn-open-own-profile-av" style="cursor:pointer;" title="Edit Nama & Password Akun Saya">${escapeHTML((cleanUserName || 'U').slice(0, 2).toUpperCase())}</div>
          <div class="sidebar-user-meta" id="btn-open-own-profile" style="cursor:pointer;" title="Klik untuk ganti nama atau password akun Anda">
            <div class="sidebar-user-name">${escapeHTML(cleanUserName)}</div>
            <div class="sidebar-user-role">
              <span class="role-chip ${isMaster ? 'master' : 'staff'}">${isMaster ? 'MASTER' : 'KARYAWAN'}</span>
            </div>
          </div>
          <button type="button" class="btn-logout-icon" id="btn-edit-own-profile" title="Edit Nama & Password Saya" aria-label="Edit Nama & Password Saya">${icon('edit', 14)}</button>
          <button type="button" class="btn-logout-icon" id="btn-logout" title="Keluar dari akun" aria-label="Keluar dari akun">${icon('undo', 15)}</button>
        </div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-left" style="flex:1;min-width:260px;max-width:640px;">
          <button type="button" class="menu-toggle" id="menu-toggle" aria-label="Buka menu">${icon('menu', 18)}</button>
          <div class="workspace-switcher" role="tablist" aria-label="Pilih mode Toko atau Reseller">
            <button type="button" role="tab" aria-selected="${!isResellerWs}" class="ws-tab-btn ${!isResellerWs ? 'active' : ''}" data-ws-switch="toko">
              ${icon('store', 14)} Toko
            </button>
            <button type="button" role="tab" aria-selected="${isResellerWs}" class="ws-tab-btn ${isResellerWs ? 'active' : ''}" data-ws-switch="reseller">
              ${icon('truck', 14)} Reseller
            </button>
          </div>
          <div class="global-search-wrap">
            <span class="global-search-icon">${icon('search', 15)}</span>
            <input type="search" id="global-quick-search" class="global-search-input" placeholder="${isResellerWs ? 'Cari supplier, PJ, tipper, customer, tipe HP, IMEI, no. resi...' : 'Cari IMEI, nama pelanggan, atau nomor transaksi...'}" autocomplete="off" />
            <kbd class="global-search-kbd">Ctrl + K</kbd>
            <div class="global-search-dropdown" id="global-search-results" style="display:none;"></div>
          </div>
        </div>

        <div class="topbar-controls">
          ${
            isResellerWs
              ? `<div class="filter-pill" style="background:var(--tint);border-color:#C7DBFB;color:var(--primary);font-weight:600;font-size:12px;">
                  ${icon('truck', 14)} <span>Inventory, Penjualan &amp; Utang</span>
                </div>`
              : `<label class="filter-pill" title="Filter cabang">
                  ${icon('store', 14)}
                  <select id="global-store-filter">
                    ${user.role === 'owner' || accessibleStores.length > 1 ? '<option value="">Semua Cabang</option>' : ''}
                    ${accessibleStores
                      .map(
                        (s) =>
                          `<option value="${s.id}" ${routerState.filters.storeId === s.id ? 'selected' : ''}>${escapeHTML(s.name)}</option>`
                      )
                      .join('')}
                  </select>
                </label>

                <div class="filter-pill" title="Rentang tanggal periode (Asia/Jakarta)">
                  <input type="date" id="global-start-date" value="${routerState.filters.startDate}" aria-label="Tanggal mulai" />
                  <span style="color:var(--muted);">-</span>
                  <input type="date" id="global-end-date" value="${routerState.filters.endDate}" aria-label="Tanggal akhir" />
                </div>

                ${
                  isMaster
                    ? `<button type="button" class="topbar-icon-btn" id="topbar-bell-btn" title="Pencairan Dana Pending (${pendingCount})">
                        ${icon('bell', 17)}
                        ${pendingCount > 0 ? `<span class="topbar-bell-dot"></span>` : ''}
                      </button>`
                    : ''
                }`
          }
          <div class="topbar-avatar-pill" id="topbar-own-profile-btn" style="cursor:pointer;" title="${escapeHTML(user.displayName)} - Klik untuk edit nama & password">
            ${escapeHTML((user.displayName || 'U').slice(0, 2).toUpperCase())}
          </div>
        </div>
      </header>

      <main class="content-body ${animClass}">
        ${
          appStore.authSession?.mode === 'supabase' && !appStore._cloudHydrated
            ? `<div style="margin-bottom:14px;padding:12px 16px;border-radius:10px;border:1px solid #FDE68A;background:#FFFBEB;color:#92400E;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px;">
                <div>
                  <strong>Menyinkronkan data terbaru...</strong>
                  <span style="margin-left:6px;">${escapeHTML(appStore.cloudHydrationError || 'Sinkronisasi ditahan sementara sampai data terbaru berhasil dimuat.')}</span>
                </div>
                <button type="button" class="btn btn-sm btn-primary" id="btn-retry-cloud-hydrate">Muat Ulang Data</button>
              </div>`
            : ''
        }
        ${
          !isMaster && accessibleStores.length === 0 && engine.state.stores.some((s) => s.isActive)
            ? `<div style="margin-bottom:14px;padding:12px 16px;border-radius:10px;border:1px solid #FECACA;background:#FEF2F2;color:#991B1B;font-size:13px;line-height:1.5;">
                <strong>Cabang Akun Belum Ditugaskan:</strong> Akun Anda belum memiliki akses ke cabang aktif yang ada di database (atau cabang lama akun Anda sudah diganti). Minta <strong>Master / Owner</strong> untuk menetapkan cabang Anda di menu <strong>Pengaturan → Akun &amp; Hak Akses</strong> agar stok dan transaksi cabang tampil.
              </div>`
            : ''
        }
        <div class="page-heading-block">
          <h1>${escapeHTML(meta.title)}</h1>
          <div class="page-subtitle">${escapeHTML(meta.sub)}</div>
        </div>
        <div id="page-content"></div>
      </main>

      <footer class="copyright-bar-wrap no-print" aria-label="Copyright">
        <div class="copyright-pill">
          <img src="assets/img/daysheet-logo.png" alt="DaySheet" width="18" height="18" />
          <span>Copyright &copy; ${new Date().getFullYear()} by <span class="brand-accent">daysheet.id</span></span>
        </div>
      </footer>
    </div>
  `;

  // Wire navigation & global controls
  root.querySelector('#btn-retry-cloud-hydrate')?.addEventListener('click', async () => {
    const ok = await appStore.pullFromCloudWithRetry(2, { silent: false });
    if (ok) showToast('Data terbaru berhasil dimuat!');
    else showToast('Masih belum dapat terhubung ke server. Cek koneksi internet lalu coba lagi.', 'error');
  });

  root.querySelectorAll('[data-toggle-menu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const menuKey = btn.dataset.toggleMenu;
      const defaultSub = btn.dataset.defaultSub || '';
      const isCurrentlyOnGroup =
        routerState.workspace === 'toko' &&
        routerState.page === menuKey &&
        (menuKey !== 'inventory' || routerState.subPage !== 'receive');

      if (routerState.openSubMenus[menuKey]) {
        // Clicking an already-open expandable parent collapses its sub-menu tree cleanly
        routerState.openSubMenus[menuKey] = false;
        renderApp();
      } else {
        routerState.openSubMenus[menuKey] = true;
        if (!isCurrentlyOnGroup) {
          navigate(menuKey, defaultSub);
        } else {
          renderApp();
        }
      }
    });
  });

  root.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav, btn.dataset.sub || ''));
  });
  root.querySelectorAll('[data-ws-switch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetWs = btn.dataset.wsSwitch;
      if (targetWs === 'reseller') {
        navigate('reseller');
      } else {
        navigate(routerState.lastTokoPage || 'dashboard', routerState.lastTokoSubPage || '');
      }
    });
  });
  root.querySelector('#menu-toggle')?.addEventListener('click', () => {
    routerState.sidebarOpen = !routerState.sidebarOpen;
    renderApp();
  });
  root.querySelector('#sidebar-backdrop')?.addEventListener('click', () => {
    routerState.sidebarOpen = false;
    renderApp();
  });

  root.querySelector('#btn-logout')?.addEventListener('click', async () => {
    await appStore.logout();
    routerState.page = 'dashboard';
    routerState.subPage = '';
    showToast('Anda telah keluar dari akun');
  });

  const openOwnProfileModal = () => {
    const cur = engine.getCurrentUser();
    if (!cur) return;
    const curIsMaster = engine.isMaster(cur);
    const staffNeedsPwApproval = !curIsMaster && Boolean(appStore.approvalPolicy?.requirePasswordApproval);
    openModal({
      title: 'Profil & Password Akun Saya',
      size: 'sm',
      bodyHTML: `
        ${
          staffNeedsPwApproval
            ? `<div style="margin-bottom:12px;padding:10px 12px;border-radius:9px;background:#EFF6FF;border:1px solid #BFDBFE;color:#1E40AF;font-size:12px;line-height:1.45;">
                <strong>Persetujuan Master Aktif:</strong> Jika Anda mengisi Password Baru, pengajuan akan dikirim ke Master terlebih dahulu sebelum password aktif.
              </div>`
            : ''
        }
        <form id="own-profile-modal-form" class="form-grid">
          <div class="form-field full">
            <label>Nama Tampilan <span class="req">*</span></label>
            <input class="input" name="displayName" value="${escapeHTML(cur.displayName || '')}" placeholder="Nama lengkap Anda" required />
          </div>
          <div class="form-field full">
            <label>Email Login <span class="req">*</span></label>
            <input class="input" type="email" name="email" value="${escapeHTML(cur.email || '')}" placeholder="nama@toko.id" required ${!curIsMaster ? 'readonly style="background:var(--surface-subtle);color:var(--muted);"' : ''} />
          </div>
          <div class="form-field full">
            <label>Password Baru (Opsional)</label>
            <input class="input" type="password" name="newPassword" minlength="6" placeholder="Kosongkan jika tidak ganti password" autocomplete="new-password" />
            <span class="field-hint">${staffNeedsPwApproval ? 'Minimal 6 karakter. Memerlukan persetujuan Master.' : 'Minimal 6 karakter. Langsung berlaku untuk login berikutnya.'}</span>
          </div>
          <div class="form-field full">
            <label>Konfirmasi Password Baru</label>
            <input class="input" type="password" name="confirmPassword" minlength="6" placeholder="Ulangi password baru" autocomplete="new-password" />
          </div>
          ${
            staffNeedsPwApproval
              ? `<div class="form-field full">
                  <label>Alasan Ganti Password (opsional)</label>
                  <input class="input" name="reason" maxlength="200" placeholder="Contoh: Pergantian berkala / keamanan akun" />
                </div>`
              : ''
          }
        </form>
      `,
      footerHTML: `
        <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
        <button type="submit" form="own-profile-modal-form" class="btn btn-primary" id="own-profile-save-btn">${icon('checkCircle', 14)} Simpan Profil</button>
      `,
      onMount: (panel) => {
        panel.querySelector('#own-profile-modal-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const displayName = String(fd.get('displayName') || '').trim();
          const email = String(fd.get('email') || '').trim().toLowerCase();
          const newPassword = String(fd.get('newPassword') || '').trim();
          const confirmPassword = String(fd.get('confirmPassword') || '').trim();
          const reason = String(fd.get('reason') || '').trim();
          if (newPassword && newPassword !== confirmPassword) {
            showToast('Konfirmasi password baru tidak cocok', 'error');
            return;
          }
          const saveBtn = panel.querySelector('#own-profile-save-btn');
          if (saveBtn) saveBtn.disabled = true;
          try {
            const res = await appStore.updateOwnAccount({ displayName, email, newPassword, reason });
            closeModal();
            if (res?.passwordPending) {
              showToast(res.message || 'Pengajuan ganti password dikirim ke Master untuk disetujui.');
            } else {
              showToast(newPassword ? 'Nama & password akun Anda berhasil diperbarui' : 'Profil akun Anda berhasil diperbarui');
            }
          } catch (err) {
            showToast(err.message, 'error');
            if (saveBtn) saveBtn.disabled = false;
          }
        });
      },
    });
  };

  root.querySelector('#btn-edit-own-profile')?.addEventListener('click', openOwnProfileModal);
  root.querySelector('#btn-open-own-profile')?.addEventListener('click', openOwnProfileModal);
  root.querySelector('#btn-open-own-profile-av')?.addEventListener('click', openOwnProfileModal);
  root.querySelector('#topbar-own-profile-btn')?.addEventListener('click', openOwnProfileModal);

  root.querySelector('#topbar-bell-btn')?.addEventListener('click', () => navigate('settlements'));

  // Global Quick Search (IMEI, Customer, Sale Number)
  const gSearchInput = root.querySelector('#global-quick-search');
  const gSearchBox = root.querySelector('#global-search-results');
  const runGlobalSearch = (raw) => {
    const q = String(raw || '').trim().toLowerCase();
    if (!q || !gSearchBox) {
      if (gSearchBox) gSearchBox.style.display = 'none';
      return;
    }

    if (isResellerWs) {
      const rslHits = (engine.state.resellerOrders || [])
        .filter((r) => `${r.orderCode} ${r.batchCode} ${r.namaSeller} ${r.customerName} ${r.tipeHp} ${r.warna} ${r.imei1} ${r.imei2} ${r.noResi || ''} ${r.pj} ${r.namaTipper}`.toLowerCase().includes(q))
        .slice(0, 6);
      if (rslHits.length === 0) {
        gSearchBox.innerHTML = `<div class="gsearch-empty">Tidak ditemukan unit reseller untuk "${escapeHTML(raw)}"</div>`;
        gSearchBox.style.display = 'block';
        return;
      }
      gSearchBox.innerHTML = `
        <div class="gsearch-group-lbl">Unit Reseller</div>
        ${rslHits
          .map(
            (r) => `<button type="button" class="gsearch-item" data-gsearch-nav="reseller" data-gsearch-sub="${r.sold ? 'sales' : 'inventory'}">
              <div><strong>${escapeHTML(r.tipeHp)} ${escapeHTML(r.kapasitas || '')}</strong> · ${escapeHTML(r.customerName || r.namaSeller || '-')}</div>
              <span class="mono" style="color:var(--primary);font-weight:700;">${escapeHTML(r.imei1 || r.orderCode)}</span>
            </button>`
          )
          .join('')}
      `;
      gSearchBox.style.display = 'block';
      gSearchBox.querySelectorAll('[data-gsearch-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          gSearchBox.style.display = 'none';
          navigate(btn.dataset.gsearchNav, btn.dataset.gsearchSub || '');
        });
      });
      return;
    }

    const unitHits = engine.state.inventoryUnits
      .filter((u) => engine.canAccessStore(u.currentStoreId, user))
      .filter((u) => `${u.modelName} ${u.storage} ${u.color} ${u.imei1} ${u.imei2}`.toLowerCase().includes(q))
      .slice(0, 4);
    const saleHits = engine.state.sales
      .filter((s) => engine.canAccessStore(s.storeId, user))
      .filter((s) => `${s.saleNumber} ${s.customerName} ${s.customerPhone || ''}`.toLowerCase().includes(q))
      .slice(0, 4);

    if (unitHits.length === 0 && saleHits.length === 0) {
      gSearchBox.innerHTML = `<div class="gsearch-empty">Tidak ditemukan hasil untuk "${escapeHTML(raw)}"</div>`;
      gSearchBox.style.display = 'block';
      return;
    }

    gSearchBox.innerHTML = `
      ${
        unitHits.length > 0
          ? `<div class="gsearch-group-lbl">Unit Inventory</div>
             ${unitHits
               .map(
                 (u) => `<button type="button" class="gsearch-item" data-gsearch-nav="inventory" data-gsearch-sub="list">
                   <div><strong>${escapeHTML(u.modelName)} ${escapeHTML(u.storage)}</strong> · ${escapeHTML(u.color)}</div>
                   <span class="mono" style="color:var(--primary);font-weight:700;">IMEI ${escapeHTML(u.imei1)}</span>
                 </button>`
               )
               .join('')}`
          : ''
      }
      ${
        saleHits.length > 0
          ? `<div class="gsearch-group-lbl">Transaksi Penjualan</div>
             ${saleHits
               .map(
                 (s) => `<button type="button" class="gsearch-item" data-gsearch-nav="sales">
                   <div><strong>${escapeHTML(s.saleNumber)}</strong> · ${escapeHTML(s.customerName)}</div>
                   <span style="font-size:11.5px;color:var(--muted);">${escapeHTML(s.saleDate)}</span>
                 </button>`
               )
               .join('')}`
          : ''
      }
    `;
    gSearchBox.style.display = 'block';
    gSearchBox.querySelectorAll('[data-gsearch-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        gSearchBox.style.display = 'none';
        navigate(btn.dataset.gsearchNav, btn.dataset.gsearchSub || '');
      });
    });
  };
  gSearchInput?.addEventListener('input', (e) => runGlobalSearch(e.target.value));
  gSearchInput?.addEventListener('blur', () => setTimeout(() => { if (gSearchBox) gSearchBox.style.display = 'none'; }, 180));

  root.querySelector('#global-store-filter')?.addEventListener('change', (e) => {
    routerState.filters.storeId = e.target.value;
    renderApp();
  });
  root.querySelector('#global-start-date')?.addEventListener('change', (e) => {
    routerState.filters.startDate = e.target.value;
    renderApp();
  });
  root.querySelector('#global-end-date')?.addEventListener('change', (e) => {
    routerState.filters.endDate = e.target.value;
    renderApp();
  });

  // Render active page
  const pageRoot = root.querySelector('#page-content');
  const ctx = {
    engine,
    filters: routerState.filters,
    subPage: routerState.subPage,
    params: routerState.params,
    navigate,
  };

  switch (routerState.page) {
    case 'inventory':
      renderInventoryPage(pageRoot, ctx);
      break;
    case 'stockOpname':
      renderStockOpnamePage(pageRoot, ctx);
      break;
    case 'sales':
      renderSalesPage(pageRoot, ctx);
      break;
    case 'settlements':
      renderSettlementsPage(pageRoot, ctx);
      break;
    case 'expenses':
      renderExpensesPage(pageRoot, ctx);
      break;
    case 'transfers':
      renderTransfersPage(pageRoot, ctx);
      break;
    case 'accounts':
      renderAccountsPage(pageRoot, ctx);
      break;
    case 'reports':
      renderReportsPage(pageRoot, ctx);
      break;
    case 'settings':
      renderSettingsPage(pageRoot, ctx);
      break;
    case 'reseller':
      renderResellerPage(pageRoot, ctx);
      break;
    default:
      renderDashboardPage(pageRoot, ctx);
      break;
  }
}

let lastCheckedAutoSettleDate = '';
function checkAutoSettlements() {
  const today = todayWIB();
  if (lastCheckedAutoSettleDate === today) return;
  lastCheckedAutoSettleDate = today;
  const settled = appStore.engine.processAutoSettlements(today);
  if (settled.length > 0) {
    showToast(`${settled.length} pencairan platform jatuh tempo otomatis cair ke rekening rencana`);
  }
}

// Ctrl + K global search shortcut
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      const inp = document.getElementById('global-quick-search');
      if (inp) {
        e.preventDefault();
        inp.focus();
        inp.select();
      }
    }
  });
}

// Global live auto-formatting for all IDR numeric inputs (e.g. 12000 -> 12.000)
if (typeof document !== 'undefined') {
  document.addEventListener(
    'input',
    (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      if (!el.classList.contains('num') || el.readOnly || el.type === 'number') return;

      const start = el.selectionStart ?? el.value.length;
      const digitsBeforeCaret = el.value.slice(0, start).replace(/\D/g, '').length;
      const formatted = formatIDRInput(el.value);
      if (formatted === el.value) return;

      el.value = formatted;
      // Restore caret position right after the same digit count
      let seen = 0;
      let nextPos = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        if (/\d/.test(formatted[i])) seen++;
        if (seen >= digitsBeforeCaret) {
          nextPos = digitsBeforeCaret === 0 ? 0 : i + 1;
          break;
        }
      }
      try {
        el.setSelectionRange(nextPos, nextPos);
      } catch {
        // ignore if input doesn't support selectionRange
      }
    },
    true
  );
}

appStore.subscribe(() => renderApp());

async function bootstrap() {
  renderApp(); // Show clean "Mengambil Database dari Supabase..." loader immediately
  await initEnvConfig();
  await appStore.refreshPublicApprovalPolicy({ silent: true });
  await appStore.finishBootstrap();
  renderApp();
  if (appStore.cloudAuthExpired) {
    showToast('Sesi login telah berakhir. Silakan masuk kembali untuk melanjutkan.', 'error');
  }
  if (appStore.isAuthenticated()) {
    const cur = appStore.engine.getCurrentUser();
    if (cur && appStore.engine.isMaster(cur)) {
      appStore.refreshMasterApprovals({ silent: false });
    }
  }
  if (appStore.lastAutoSettledCount > 0) {
    showToast(`${appStore.lastAutoSettledCount} pencairan platform jatuh tempo otomatis cair ke rekening rencana`);
    appStore.lastAutoSettledCount = 0;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (appStore.hasPendingCloudWrite()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

bootstrap();
setInterval(checkAutoSettlements, 60 * 60 * 1000);
setInterval(() => {
  if (appStore.isAuthenticated()) {
    const cur = appStore.engine.getCurrentUser();
    if (cur && appStore.engine.isMaster(cur)) {
      appStore.refreshMasterApprovals({ silent: false });
    }
  }
}, 60 * 1000);

// Live multi-device cloud refresh (only when idle & no modal is open so active edits are never interrupted)
const triggerSafeCloudRefresh = () => {
  if (!appStore.isAuthenticated()) return;
  if (appStore.authSession?.mode === 'supabase' && !appStore._cloudHydrated) {
    appStore.pullFromCloud({ silent: false }).catch(() => {});
    return;
  }
  const hasOpenModal = Boolean(document.getElementById('modal-root')?.innerHTML.trim());
  const hasOpenPopup = Boolean(document.getElementById('crud-popup-root')?.innerHTML.trim());
  if (hasOpenModal || hasOpenPopup) return;
  appStore.syncFromCloudIfNewer();
};
setInterval(triggerSafeCloudRefresh, 25 * 1000);
setInterval(() => {
  if (appStore.isAuthenticated() && appStore.authSession?.mode === 'supabase' && !appStore._cloudHydrated) {
    appStore.pullFromCloud({ silent: false }).catch(() => {});
  }
}, 8 * 1000);
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') triggerSafeCloudRefresh();
  });
}
