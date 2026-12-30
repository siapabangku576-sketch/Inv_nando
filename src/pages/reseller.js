// Reseller Workspace: Multi-Card Pengiriman per No. Resi -> Ceklis Sampai Toko per Resi (Tgl Sampai, BC, IMEI) -> Inventory -> Penjualan Customer -> Utang PJ/Supplier -> Laba Rugi & Neraca

import {
  downloadTextFile,
  escapeHTML,
  formatDateID,
  formatIDR,
  formatIDRInput,
  formatPercent,
  parseIDR,
  toCSV,
  todayWIB,
} from '../utils/format.js';
import { icon } from '../components/icons.js';
import { generateResellerFinancePDF, generateResellerReportPDF } from '../components/reportPdf.js';
import { renderResellerStockOpnamePage } from './resellerStockOpname.js';
import {
  renderResellerAccountsPage,
  renderResellerSettingsPage,
  renderResellerTransfersPage,
} from './resellerFinanceOps.js';
import {
  bindPaginationBar,
  bindSortHeaders,
  closeModal,
  emptyStateHTML,
  mountComboboxes,
  openConfirmDialog,
  openModal,
  openSavePreviewModal,
  paginateList,
  paymentStatusBadge,
  renderCombobox,
  renderHorizontalBars,
  renderPaginationBar,
  renderSortHeader,
  showToast,
  sortRowsBy,
} from '../components/ui.js';
import { splitShippingEvenly } from '../services/engine.js';

const PAGE_SIZE = 10;

const listFilter = {
  viewMode: 'resi', // 'resi' | 'unit'
  statusSub: 'all', // 'all' | 'otw' | 'arrived' | 'including_sold'
  bcFilter: '',
  dateFrom: '',
  dateTo: '',
  search: '',
  page: 1,
};
const listSort = { key: 'date', dir: 'desc' };

const invFilter = {
  search: '',
  resi: '',
  model: '',
  storage: '',
  bc: '',
  color: '',
  status: '',
  page: 1,
};
const invSort = { key: 'date', dir: 'desc' };

const salesFilter = {
  viewTab: 'all', // 'all' | 'unpaid' | 'paid'
  search: '',
  dateFrom: '',
  dateTo: '',
  page: 1,
};
const salesSort = { key: 'date', dir: 'desc' };

const debtView = {
  tab: 'supplier', // 'supplier' | 'pj' | 'history'
  search: '',
};

function getResellerMonthRange(offsetMonths = 0) {
  const [yStr, mStr] = todayWIB().split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + offsetMonths, 1));
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    startDate: `${year}-${pad(month)}-01`,
    endDate: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

const defaultFinRange = getResellerMonthRange(0);
const financeView = {
  tab: 'pnl', // 'pnl' | 'balance'
  startDate: defaultFinRange.startDate,
  endDate: defaultFinRange.endDate,
  page: 1,
};

const expenseFilter = {
  tab: 'operational', // 'operational' | 'shipping'
  search: '',
  shipSearch: '',
  category: '',
  dateFrom: '',
  dateTo: '',
  page: 1,
};
const expenseSort = { key: 'date', dir: 'desc' };

const summaryFilter = {
  dateFrom: '',
  dateTo: '',
};

function getResiKey(r) {
  return String(r?.noResi || r?.batchCode || '').trim() || '-';
}

function getStorageOptions(engine) {
  const fromMaster = engine.state.storageOptions || [];
  const fromOrders = (engine.state.resellerOrders || []).map((r) => r.kapasitas).filter(Boolean);
  return [...new Set([...fromMaster, ...fromOrders])];
}

function getPjOptions(engine) {
  const fromMaster = engine.state.resellerPjs || [];
  const fromOrders = (engine.state.resellerOrders || []).map((r) => r.pj).filter(Boolean);
  return [...new Set([...fromMaster, ...fromOrders])].sort((a, b) => a.localeCompare(b));
}

function getTipperOptions(engine) {
  const fromMaster = engine.state.resellerTippers || [];
  const fromOrders = (engine.state.resellerOrders || []).map((r) => r.namaTipper).filter(Boolean);
  return [...new Set([...fromMaster, ...fromOrders])].sort((a, b) => a.localeCompare(b));
}

function getSupplierOptions(engine) {
  const fromMaster = engine.state.resellerSuppliers || [];
  const fromOrders = (engine.state.resellerOrders || []).map((r) => r.namaSeller).filter(Boolean);
  const fromUnits = (engine.state.inventoryUnits || []).map((u) => u.supplierName).filter(Boolean);
  return [...new Set([...fromMaster, ...fromOrders, ...fromUnits])].sort((a, b) => a.localeCompare(b));
}

function getPaymentMethodOptions(engine) {
  const fromMaster = (engine.state.paymentMethods || []).filter((m) => m.isActive).map((m) => m.name);
  const defaults = ['Transfer Bank', 'Tunai', 'QRIS', 'E-Wallet'];
  return [...new Set([...fromMaster, ...defaults])];
}

function renderResellerAccountField(engine, { name = 'accountId', value = '', label = 'Rekening / Kas Reseller', full = false } = {}) {
  const accounts = (engine.state.resellerAccounts || []).filter((a) => a.isActive);
  if (accounts.length === 0) return '';
  const selected = value || accounts[0]?.id || '';
  return `
    <div class="form-field${full ? ' full' : ''}">
      <label>${escapeHTML(label)}</label>
      <select class="input" name="${escapeHTML(name)}">
        <option value="">(Tidak dicatat ke rekening)</option>
        ${accounts
          .map(
            (a) =>
              `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${escapeHTML(a.name)} (${formatIDR(engine.getResellerAccountBalance(a.id))})</option>`
          )
          .join('')}
      </select>
    </div>
  `;
}

function getResellerExpenseCategoryOptions(engine) {
  const defaults = [
    'Operasional Toko',
    'Listrik & WiFi',
    'Gaji / Komisi',
    'Packing & Lakban',
    'Transport / Bensin',
    'Makan & Minum',
    'Servis / Perlengkapan',
    'Sewa Tempat',
    'Lain-lain',
  ];
  const fromToko = (engine.state.expenseCategories || []).filter((c) => c.isActive).map((c) => c.name);
  const fromReseller = (engine.state.resellerExpenses || []).map((e) => e.category).filter(Boolean);
  return [...new Set([...defaults, ...fromToko, ...fromReseller])];
}

function getExistingResiMap(engine) {
  const map = new Map();
  for (const r of engine.state.resellerOrders || []) {
    const key = getResiKey(r);
    if (!key || key === '-') continue;
    const norm = key.toLowerCase();
    const cur = map.get(norm) || {
      noResi: key,
      batchCode: r.batchCode || key,
      unitCount: 0,
      otwCount: 0,
      arrivedCount: 0,
      soldCount: 0,
      shippingTotal: 0,
      shippingSum: 0,
      namaTipper: r.namaTipper || '',
      pj: r.pj || '',
      namaSeller: r.namaSeller || '',
      tanggalKirim: r.tanggalKirim || '',
      tanggalSampai: r.tanggalSampai || '',
      units: [],
    };
    cur.unitCount += 1;
    if (r.sold) cur.soldCount += 1;
    else if (r.arrivedAtStore) cur.arrivedCount += 1;
    else cur.otwCount += 1;
    cur.shippingSum += getBiayaPengiriman(r);
    if (r.biayaPengirimanTotal > cur.shippingTotal) cur.shippingTotal = r.biayaPengirimanTotal;
    if (!cur.tanggalSampai && r.tanggalSampai) cur.tanggalSampai = r.tanggalSampai;
    if (!cur.namaTipper && r.namaTipper) cur.namaTipper = r.namaTipper;
    if (!cur.pj && r.pj) cur.pj = r.pj;
    if (!cur.namaSeller && r.namaSeller) cur.namaSeller = r.namaSeller;
    cur.units.push(r);
    map.set(norm, cur);
  }
  for (const cur of map.values()) {
    if (!cur.shippingTotal) cur.shippingTotal = cur.shippingSum;
  }
  return map;
}

function getHargaModal(r) {
  return Number(r.hargaModal ?? r.hargaTotal ?? (r.hargaBeli || 0) + (r.pajak || 0) + (r.biayaPengiriman ?? r.fee ?? 0));
}

function getBiayaPengiriman(r) {
  return Number(r.biayaPengiriman ?? r.fee ?? 0);
}

function getReadinessStatus(r) {
  if (!r) return 'OTW';
  if (r.sold) return 'SOLD';
  if (!r.arrivedAtStore) return 'OTW';
  if (r.readinessStatus === 'MAINTENANCE' || r.readinessStatus === 'NOT_READY' || r.readinessStatus === 'AVAILABLE') {
    return r.readinessStatus;
  }
  return 'AVAILABLE';
}

function getSalePaymentStatus(r) {
  if (!r?.sold) return 'UNPAID';
  const price = Number(r.hargaJual || 0);
  const paid = Number(r.salePaidAmount || 0);
  if (price > 0 && paid >= price) return 'PAID';
  if (paid > 0) return 'PARTIAL';
  return 'UNPAID';
}

function getSaleRemaining(r) {
  if (!r?.sold) return 0;
  return Math.max(0, Number(r.hargaJual || 0) - Number(r.salePaidAmount || 0));
}

function matchesDateRange(r, from, to) {
  if (!from && !to) return true;
  const dates = [r.tanggalJual, r.tanggalSampai, r.tanggalKirim, (r.createdAt || '').slice(0, 10)].filter(Boolean);
  if (dates.length === 0) return true;
  return dates.some((d) => (!from || d >= from) && (!to || d <= to));
}

function resellerStatusBadge(status) {
  switch (status) {
    case 'OTW':
      return `<span class="badge badge-info">${icon('truck', 12)} OTW</span>`;
    case 'AVAILABLE':
      return `<span class="badge badge-success">${icon('checkCircle', 12)} Siap Jual</span>`;
    case 'MAINTENANCE':
      return `<span class="badge badge-warning">${icon('wrench', 12)} Maintenance</span>`;
    case 'NOT_READY':
      return `<span class="badge badge-neutral">${icon('clock', 12)} Belum Siap Jual</span>`;
    case 'SOLD':
      return `<span class="badge badge-primary">${icon('shoppingBag', 12)} Terjual</span>`;
    default:
      return `<span class="badge badge-neutral">${escapeHTML(status || '-')}</span>`;
  }
}

function bcBadge(r) {
  if (!r.arrivedAtStore) return '';
  return r.isBc
    ? `<span class="badge badge-info" style="font-size:10.5px;padding:1px 7px;">BC</span>`
    : `<span class="badge badge-neutral" style="font-size:10.5px;padding:1px 7px;">Non-BC</span>`;
}

function debtStatusBadge(status) {
  if (status === 'LUNAS') return `<span class="badge badge-success">${icon('checkCircle', 12)} Lunas</span>`;
  if (status === 'SEBAGIAN') return `<span class="badge badge-warning">${icon('clock', 12)} Sebagian</span>`;
  return `<span class="badge badge-danger">${icon('alertTriangle', 12)} Belum Bayar</span>`;
}

function kpiTile({ iconName, tone = 'neutral', label, value, sub, valueClass = '', actionAttr = '', isActive = false }) {
  const tag = actionAttr ? 'button' : 'div';
  const extraAttrs = actionAttr ? `type="button" ${actionAttr}` : '';
  const cls = `kpi-card kpi-clearday${actionAttr ? ' kpi-clickable' : ''}${isActive ? ' kpi-active' : ''}`;
  return `
    <${tag} class="${cls}" ${extraAttrs}>
      <div class="kpi-tray-icon ${tone}">${icon(iconName, 18)}</div>
      <div class="kpi-clearday-body">
        <div class="kpi-label">${escapeHTML(label)}</div>
        <div class="kpi-value num ${valueClass}">${escapeHTML(value)}</div>
        <div class="kpi-sub">${escapeHTML(sub)}</div>
      </div>
    </${tag}>
  `;
}

function exportResellerCSV(list, filename) {
  const headers = [
    'No. Resi',
    'Kode Unit',
    'Tanggal Kirim',
    'Tanggal Sampai Toko',
    'Sampai Toko',
    'BC / Non-BC',
    'Status Kesiapan',
    'Supplier',
    'PJ',
    'Tipper / Pembawa',
    'Tipe HP',
    'Kapasitas',
    'Warna',
    'IMEI 1',
    'IMEI 2',
    'Harga Take',
    'Pajak',
    'Biaya Pengiriman / Unit',
    'Harga Modal',
    'Customer',
    'No. WA Customer',
    'Tanggal Jual',
    'Harga Jual',
    'Keuntungan',
    'Status Pembayaran',
    'Keterangan',
  ];
  const rows = list.map((r) => {
    const modal = getHargaModal(r);
    const shipping = getBiayaPengiriman(r);
    const status = getReadinessStatus(r);
    const statusLabel = {
      OTW: 'OTW',
      AVAILABLE: 'Siap Jual',
      MAINTENANCE: 'Maintenance',
      NOT_READY: 'Belum Siap Jual',
      SOLD: 'Terjual',
    }[status] || status;
    const profit = r.sold && r.hargaJual > 0 ? r.hargaJual - modal : '';
    const payStatus = r.sold ? getSalePaymentStatus(r) : '';
    return [
      getResiKey(r),
      r.orderCode,
      r.tanggalKirim || '',
      r.tanggalSampai || '',
      r.arrivedAtStore ? 'Ya' : 'Belum (OTW)',
      r.arrivedAtStore ? (r.isBc ? 'BC' : 'Non-BC') : '-',
      statusLabel,
      r.namaSeller || '',
      r.pj || '',
      r.namaTipper || '',
      r.tipeHp || '',
      r.kapasitas || '',
      r.warna || '',
      r.arrivedAtStore ? r.imei1 || '' : '',
      r.arrivedAtStore ? r.imei2 || '' : '',
      r.hargaBeli || 0,
      r.pajak || 0,
      shipping,
      modal,
      r.customerName || '',
      r.customerPhone || '',
      r.tanggalJual || '',
      r.sold ? r.hargaJual || 0 : '',
      profit,
      payStatus,
      r.keterangan || '',
    ];
  });
  downloadTextFile(filename, toCSV(headers, rows), 'text/csv;charset=utf-8');
}

export function renderResellerPage(container, ctx) {
  const { engine, subPage = 'dashboard', params = {} } = ctx;
  const allOrders = engine.state.resellerOrders || [];
  const activeSub = subPage || 'dashboard';

  if (activeSub === 'dashboard') {
    renderResellerDashboard(container, ctx, allOrders);
    return;
  }
  if (activeSub === 'inventory') {
    if (params?.statusFilter) {
      invFilter.status = params.statusFilter;
      invFilter.page = 1;
      delete params.statusFilter;
    }
    if (params?.resiFilter) {
      invFilter.resi = params.resiFilter;
      invFilter.page = 1;
      delete params.resiFilter;
    }
    renderResellerInventoryPage(container, ctx, allOrders);
    return;
  }
  if (activeSub === 'sales' || activeSub === 'sold') {
    renderResellerSalesPage(container, ctx, allOrders);
    return;
  }
  if (activeSub === 'stockOpname') {
    renderResellerStockOpnamePage(container, ctx);
    return;
  }
  if (activeSub === 'expenses') {
    if (params?.tab === 'shipping' || params?.tab === 'operational') {
      expenseFilter.tab = params.tab;
      delete params.tab;
    }
    renderResellerExpensesPage(container, ctx);
    return;
  }
  if (activeSub === 'transfers') {
    renderResellerTransfersPage(container, ctx);
    return;
  }
  if (activeSub === 'accounts') {
    renderResellerAccountsPage(container, ctx);
    return;
  }
  if (activeSub === 'settings') {
    renderResellerSettingsPage(container, ctx);
    return;
  }
  if (activeSub === 'debts') {
    if (params?.debtTab) {
      debtView.tab = params.debtTab;
      delete params.debtTab;
    }
    renderResellerDebtsPage(container, ctx);
    return;
  }
  if (activeSub === 'finance') {
    if (params?.financeTab) {
      financeView.tab = params.financeTab;
      delete params.financeTab;
    }
    renderResellerFinancePage(container, ctx);
    return;
  }
  if (activeSub === 'summary') {
    renderResellerSummary(container, ctx, allOrders);
    return;
  }

  if (params?.statusSub) {
    listFilter.statusSub = params.statusSub;
    listFilter.page = 1;
    delete params.statusSub;
  }
  renderResellerListPage(container, ctx, allOrders);
}

// ============================================================================
// 1. DASHBOARD RESELLER
// ============================================================================
function renderResellerDashboard(container, ctx, allOrders) {
  const { engine, navigate } = ctx;
  const user = engine.getCurrentUser();
  const cleanName = String(user?.displayName || 'Admin').replace(/\s*\([^)]*\)\s*$/g, '').trim();
  const debtSummary = engine.getResellerDebtSummary();
  const resiMap = getExistingResiMap(engine);

  const otwOrders = allOrders.filter((r) => getReadinessStatus(r) === 'OTW');
  const readyOrders = allOrders.filter((r) => getReadinessStatus(r) === 'AVAILABLE');
  const maintOrders = allOrders.filter((r) => getReadinessStatus(r) === 'MAINTENANCE');
  const notReadyOrders = allOrders.filter((r) => getReadinessStatus(r) === 'NOT_READY');
  const soldOrders = allOrders.filter((r) => getReadinessStatus(r) === 'SOLD');
  const activeOrders = allOrders.filter((r) => !r.sold);

  const totalModalAktif = activeOrders.reduce((s, r) => s + getHargaModal(r), 0);
  const totalPajakAll = allOrders.reduce((s, r) => s + (r.pajak || 0), 0);
  const totalModalOtw = otwOrders.reduce((s, r) => s + getHargaModal(r), 0);
  const totalOmzetSold = soldOrders.reduce((s, r) => s + (r.hargaJual || 0), 0);
  const bsDash = engine.getResellerBalanceSheet('9999-12-31');
  const totalNetProfit = bsDash.ekuitas.akumulasiKeuntungan;
  const totalExpensesDash = bsDash.ekuitas.totalPengeluaran;

  const recentResis = [...resiMap.values()]
    .sort((a, b) => (b.tanggalKirim || '').localeCompare(a.tanggalKirim || ''))
    .slice(0, 6);

  const topDebts = [
    ...debtSummary.suppliers.filter((x) => x.sisaUtang > 0).map((x) => ({ ...x })),
    ...debtSummary.pjs.filter((x) => x.sisaUtang > 0).map((x) => ({ ...x })),
  ]
    .sort((a, b) => b.sisaUtang - a.sisaUtang)
    .slice(0, 5);

  container.innerHTML = `
    <div class="dash-hero-banner">
      <div class="dash-hero-bg" aria-hidden="true"></div>
      <div class="dash-hero-content">
        <div class="dash-hero-greeting">Halo, ${escapeHTML(cleanName)}</div>
        <div class="dash-hero-sub">Input pengiriman per No. Resi, ceklis sampai toko untuk input BC &amp; IMEI, catat pengeluaran operasional, pantau utang Supplier (Harga Take) &amp; PJ (Pajak), serta cek keuntungan bersih yang bisa diambil.</div>
        <div class="dash-hero-actions">
          <button type="button" class="btn btn-hero-solid" id="rsl-dash-input">${icon('plus', 15)} Input List Barang</button>
          <button type="button" class="btn btn-hero-outline" id="rsl-dash-sell-new">${icon('shoppingBag', 15)} Buat Penjualan</button>
          <button type="button" class="btn btn-hero-outline" id="rsl-dash-expenses">${icon('receipt', 15)} Pengeluaran</button>
          <button type="button" class="btn btn-hero-outline" id="rsl-dash-finance">${icon('trendingUp', 15)} Laba Rugi &amp; Neraca</button>
          <button type="button" class="btn btn-hero-outline" id="rsl-dash-debts">${icon('wallet', 15)} Utang PJ &amp; Supplier</button>
        </div>
      </div>
      <div class="dash-hero-visual" aria-hidden="true">
        <img src="assets/img/hero-iphones.png?v=4" alt="" width="476" height="612" fetchpriority="high" />
      </div>
    </div>

    <div class="kpi-grid cols-3">
      ${kpiTile({
        iconName: 'wallet',
        tone: 'primary',
        label: 'Nilai Modal Aktif',
        value: formatIDR(totalModalAktif),
        sub: `${activeOrders.length} unit aktif · Pajak: ${formatIDR(totalPajakAll)}`,
        actionAttr: `data-rsl-dash-nav="active"`,
      })}
      ${kpiTile({
        iconName: 'truck',
        tone: 'neutral',
        label: 'Unit OTW (Belum Sampai)',
        value: `${otwOrders.length} unit`,
        sub: `${resiMap.size} resi · Modal ${formatIDR(totalModalOtw)}`,
        actionAttr: `data-rsl-dash-inv="OTW"`,
      })}
      ${kpiTile({
        iconName: 'smartphone',
        tone: 'success',
        label: 'Siap Jual di Toko',
        value: `${readyOrders.length} unit`,
        sub: `Maint: ${maintOrders.length} · Blm Siap: ${notReadyOrders.length}`,
        valueClass: 'success',
        actionAttr: `data-rsl-dash-inv="AVAILABLE"`,
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: totalNetProfit < 0 ? 'danger' : 'success',
        label: 'Keuntungan Bersih',
        value: formatIDR(totalNetProfit),
        sub: `${soldOrders.length} terjual · Pengeluaran ${formatIDR(totalExpensesDash)} · Margin ${formatPercent(totalNetProfit, totalOmzetSold)}`,
        valueClass: totalNetProfit < 0 ? 'danger' : 'success',
        actionAttr: `data-rsl-dash-nav="finance"`,
      })}
      ${kpiTile({
        iconName: 'box',
        tone: debtSummary.totals.sisaUtangSupplier > 0 ? 'danger' : 'success',
        label: 'Total Utang Harga Take (Supplier)',
        value: formatIDR(debtSummary.totals.sisaUtangSupplier),
        sub: `Total Take: ${formatIDR(debtSummary.totals.totalUtangSupplier)} · Dibayar: ${formatIDR(debtSummary.totals.totalBayarSupplier)}`,
        valueClass: debtSummary.totals.sisaUtangSupplier > 0 ? 'danger' : 'success',
        actionAttr: `data-rsl-dash-debt-tab="supplier"`,
      })}
      ${kpiTile({
        iconName: 'receipt',
        tone: debtSummary.totals.sisaUtangPj > 0 ? 'warning' : 'success',
        label: 'Total Utang PJ (Pajak)',
        value: formatIDR(debtSummary.totals.sisaUtangPj),
        sub: `Total Pajak: ${formatIDR(debtSummary.totals.totalUtangPj)} · Dibayar: ${formatIDR(debtSummary.totals.totalBayarPj)}`,
        valueClass: debtSummary.totals.sisaUtangPj > 0 ? 'warning' : 'success',
        actionAttr: `data-rsl-dash-debt-tab="pj"`,
      })}
    </div>

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Pengiriman Terbaru (Per No. Resi)</div>
            <div class="card-desc">Ceklis Sampai Toko per No. Resi untuk input tanggal sampai, BC &amp; IMEI seluruh HP di dalamnya</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="rsl-dash-goto-active">Buka List Barang</button>
        </div>
        <div class="card-body" style="padding:0;">
          ${
            recentResis.length === 0
              ? emptyStateHTML('Belum ada pengiriman reseller', 'Klik "Input List Barang" untuk mulai mencatat pengiriman & No. Resi.', 'truck')
              : `<div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Ceklis Sampai</th>
                        <th>No. Resi &amp; Tanggal</th>
                        <th>Isi HP &amp; Tipper</th>
                        <th class="num">Total Modal</th>
                        <th class="num">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${recentResis
                        .map((g) => {
                          const allArrived = g.otwCount === 0;
                          const allSold = g.soldCount === g.unitCount;
                          const totalModal = g.units.reduce((s, r) => s + getHargaModal(r), 0);
                          return `<tr class="${allSold ? 'rsl-row-black' : allArrived ? 'rsl-row-green' : 'rsl-row-white'}">
                            <td style="text-align:center;">
                              ${
                                allSold
                                  ? `<span class="rsl-badge-sold-dark">Laku</span>`
                                  : `<input type="checkbox" class="rsl-check-only" data-rsl-open-resi-arrive="${escapeHTML(g.noResi)}" ${allArrived ? 'checked' : ''} title="Ceklis sampai toko & isi IMEI semua HP di No. Resi ini" />`
                              }
                            </td>
                            <td>
                              <div class="mono" style="font-weight:700;">${escapeHTML(g.noResi)}</div>
                              <div class="rsl-muted" style="font-size:11px;color:var(--muted);">
                                Kirim: ${g.tanggalKirim ? formatDateID(g.tanggalKirim) : '-'}
                                ${g.tanggalSampai ? ` · Sampai: <strong>${formatDateID(g.tanggalSampai)}</strong>` : ''}
                              </div>
                            </td>
                            <td>
                              <div style="font-weight:600;">${g.unitCount} unit HP <span class="rsl-muted" style="font-weight:400;font-size:11.5px;color:var(--muted);">(${g.otwCount} OTW · ${g.arrivedCount} Toko · ${g.soldCount} Laku)</span></div>
                              <div class="rsl-muted" style="font-size:11.5px;color:var(--muted);">${escapeHTML(g.namaTipper || '-')} · Sup: ${escapeHTML(g.namaSeller || '-')}</div>
                            </td>
                            <td class="num" style="font-weight:700;">${formatIDR(totalModal)}</td>
                            <td class="num">
                              <button type="button" class="btn btn-secondary btn-sm" data-rsl-open-resi-btn="${escapeHTML(g.noResi)}" style="height:28px;padding:0 10px;font-size:11.5px;">
                                ${allArrived ? 'IMEI & BC' : 'Ceklis Sampai'}
                              </button>
                            </td>
                          </tr>`;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Sisa Utang PJ &amp; Supplier</div>
              <div class="card-desc">Otomatis: Supplier (Harga Take) · PJ (Pajak)</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-dash-goto-debts">Bayar Utang</button>
          </div>
          <div class="card-body">
            ${
              topDebts.length === 0
                ? emptyStateHTML('Tidak ada sisa utang aktif', 'Semua utang PJ dan Supplier sudah lunas.', 'checkCircle')
                : `<div style="display:flex;flex-direction:column;gap:10px;">
                    ${topDebts
                      .map(
                        (d) => `<div class="rsl-debt-mini-row">
                          <div style="min-width:0;">
                            <div style="font-weight:600;font-size:13px;color:var(--text);">${escapeHTML(d.partyName)}</div>
                            <div style="font-size:11.5px;color:var(--muted);">${d.partyType === 'SUPPLIER' ? 'Supplier (Harga Take)' : 'PJ (Pajak)'} · ${d.unitCount} unit</div>
                          </div>
                          <div style="text-align:right;flex-shrink:0;">
                            <div class="num" style="font-weight:700;color:var(--danger);font-size:13px;">${formatIDR(d.sisaUtang)}</div>
                            <button type="button" class="rsl-assign-btn" data-dash-pay-type="${d.partyType}" data-dash-pay-name="${escapeHTML(d.partyName)}">Bayar</button>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Ringkasan Keuntungan &amp; Posisi</div>
              <div class="card-desc">Keuntungan bersih, stok, dan sisa utang saat ini</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-dash-goto-finance">Lihat Detail</button>
          </div>
          <div class="card-body">
            ${(() => {
              const bs = bsDash;
              const sisa = bs.ekuitas.sisaKeuntunganBisaDitarik;
              return `
                <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
                  <div style="display:flex;justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--border);"><span style="font-weight:700;">Keuntungan yang Bisa Diambil</span><strong class="num" style="font-size:15px;color:${sisa >= 0 ? 'var(--success)' : 'var(--danger)'};">${sisa >= 0 ? '+' : ''}${formatIDR(sisa)}</strong></div>
                  <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Untung Jualan / Pengeluaran</span><strong class="num">${formatIDR(bs.ekuitas.keuntunganPenjualan)} / −${formatIDR(bs.ekuitas.totalPengeluaran)}</strong></div>
                  <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Sudah Diambil / Ditarik</span><strong class="num" style="color:var(--warning);">−${formatIDR(bs.ekuitas.totalDitarik)}</strong></div>
                  <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Stok HP Belum Laku (${bs.counts.otwCount + bs.counts.tokoCount} unit)</span><strong class="num">${formatIDR(bs.aset.persediaanTotal)}</strong></div>
                  <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Utang Take (Sup) / Utang PJ</span><strong class="num" style="color:${bs.liabilitas.totalLiabilitas > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(bs.liabilitas.utangSupplier)} / ${formatIDR(bs.liabilitas.utangPj)}</strong></div>
                </div>
              `;
            })()}
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#rsl-dash-input')?.addEventListener('click', () => openInputListModal(engine));
  container.querySelector('#rsl-dash-sell-new')?.addEventListener('click', () => openCreateResellerSaleModal(engine));
  container.querySelector('#rsl-dash-expenses')?.addEventListener('click', () => navigate('reseller', 'expenses'));
  container.querySelector('#rsl-dash-finance')?.addEventListener('click', () => navigate('reseller', 'finance'));
  container.querySelector('#rsl-dash-debts')?.addEventListener('click', () => navigate('reseller', 'debts'));
  container.querySelector('#rsl-dash-goto-active')?.addEventListener('click', () => navigate('reseller', 'active'));
  container.querySelector('#rsl-dash-goto-debts')?.addEventListener('click', () => navigate('reseller', 'debts'));
  container.querySelector('#rsl-dash-goto-finance')?.addEventListener('click', () => navigate('reseller', 'finance', { financeTab: 'balance' }));

  container.querySelectorAll('[data-rsl-dash-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', btn.dataset.rslDashNav));
  });
  container.querySelectorAll('[data-rsl-dash-debt-tab]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', 'debts', { debtTab: btn.dataset.rslDashDebtTab }));
  });
  container.querySelectorAll('[data-rsl-dash-inv]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', 'inventory', { statusFilter: btn.dataset.rslDashInv }));
  });
  container.querySelectorAll('[data-dash-pay-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openPayDebtModal({ partyType: btn.dataset.dashPayType, partyName: btn.dataset.dashPayName }, engine);
    });
  });

  wireResiArrivalTriggers(container, engine);
}

// ============================================================================
// 2. LIST BARANG RESELLER (Default: Grup Per No. Resi -> Ceklis Sampai & Input Tgl Sampai + IMEI)
// ============================================================================
function renderResellerListPage(container, ctx, allOrders) {
  const { engine, navigate } = ctx;
  const debtSummary = engine.getResellerDebtSummary();
  const shippingSummary = engine.getResellerShippingSummary();
  const shipByResi = new Map(shippingSummary.resiList.map((s) => [s.noResi.toLowerCase(), s]));

  const q = listFilter.search.trim().toLowerCase();
  const dateScopedAll = allOrders.filter((r) => matchesDateRange(r, listFilter.dateFrom, listFilter.dateTo));

  const searched = dateScopedAll.filter((r) => {
    if (listFilter.bcFilter === 'bc' && (!r.arrivedAtStore || !r.isBc)) return false;
    if (listFilter.bcFilter === 'non_bc' && (!r.arrivedAtStore || r.isBc)) return false;
    if (!q) return true;
    const hay = `${getResiKey(r)} ${r.orderCode} ${r.namaSeller} ${r.pj} ${r.namaTipper} ${r.tipeHp} ${r.kapasitas} ${r.warna} ${r.imei1} ${r.imei2} ${r.keterangan || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const activeAll = searched.filter((r) => !r.sold);
  const otwRows = activeAll.filter((r) => !r.arrivedAtStore);
  const arrivedRows = activeAll.filter((r) => r.arrivedAtStore);

  let visible = activeAll;
  if (listFilter.statusSub === 'otw') visible = otwRows;
  else if (listFilter.statusSub === 'arrived') visible = arrivedRows;
  else if (listFilter.statusSub === 'including_sold') visible = searched;

  // Group visible orders by No. Resi for Per-Resi mode
  const resiGroupsMap = new Map();
  for (const r of visible) {
    const key = getResiKey(r);
    const norm = key.toLowerCase();
    if (!resiGroupsMap.has(norm)) {
      resiGroupsMap.set(norm, {
        noResi: key,
        tanggalKirim: r.tanggalKirim || '',
        tanggalSampai: r.tanggalSampai || '',
        tippers: new Set(),
        pjs: new Set(),
        suppliers: new Set(),
        units: [],
      });
    }
    const g = resiGroupsMap.get(norm);
    if (r.namaTipper) g.tippers.add(r.namaTipper);
    if (r.pj) g.pjs.add(r.pj);
    if (r.namaSeller) g.suppliers.add(r.namaSeller);
    if (!g.tanggalSampai && r.tanggalSampai) g.tanggalSampai = r.tanggalSampai;
    if (r.tanggalKirim && (!g.tanggalKirim || r.tanggalKirim > g.tanggalKirim)) g.tanggalKirim = r.tanggalKirim;
    g.units.push(r);
  }
  const resiGroups = [...resiGroupsMap.values()].sort((a, b) =>
    `${b.tanggalKirim || ''}_${b.noResi}`.localeCompare(`${a.tanggalKirim || ''}_${a.noResi}`)
  );

  const sortedUnits = sortRowsBy(visible, listSort, (r, k) => {
    if (k === 'modal') return getHargaModal(r);
    if (k === 'pajak') return r.pajak || 0;
    if (k === 'sampai') return r.tanggalSampai || '';
    return `${r.tanggalKirim || ''}_${r.createdAt || ''}`;
  });
  const pg = paginateList(sortedUnits, listFilter.page, PAGE_SIZE);
  listFilter.page = pg.page;

  const scopedUnsold = dateScopedAll.filter((r) => !r.sold);
  const scopedOtw = scopedUnsold.filter((r) => !r.arrivedAtStore);
  const scopedArrived = scopedUnsold.filter((r) => r.arrivedAtStore);
  const scopedBcCount = scopedArrived.filter((r) => r.isBc).length;

  const sumTakeVisible = visible.reduce((s, r) => s + (r.hargaBeli || 0), 0);
  const sumPajakVisible = visible.reduce((s, r) => s + (r.pajak || 0), 0);
  const sumShippingVisible = visible.reduce((s, r) => s + getBiayaPengiriman(r), 0);
  const sumModalVisible = visible.reduce((s, r) => s + getHargaModal(r), 0);

  const totalModalAktif = scopedUnsold.reduce((s, r) => s + getHargaModal(r), 0);
  const totalPajakPeriode = dateScopedAll.reduce((s, r) => s + (r.pajak || 0), 0);
  const totalShippingPeriode = dateScopedAll.reduce((s, r) => s + getBiayaPengiriman(r), 0);

  container.innerHTML = `
    <div class="kpi-grid">
      ${kpiTile({
        iconName: 'wallet',
        tone: 'primary',
        label: 'Total Harga Modal Aktif',
        value: formatIDR(totalModalAktif),
        sub: `${scopedUnsold.length} unit aktif`,
        actionAttr: `data-list-kpi="all"`,
        isActive: listFilter.statusSub === 'all',
      })}
      ${kpiTile({
        iconName: 'receipt',
        tone: 'neutral',
        label: 'Akumulasi Total Pajak',
        value: formatIDR(totalPajakPeriode),
        sub: `Sisa Utang PJ: ${formatIDR(debtSummary.totals.sisaUtangPj)}`,
        actionAttr: `data-list-goto="debts"`,
      })}
      ${kpiTile({
        iconName: 'truck',
        tone: 'neutral',
        label: 'Unit OTW (Belum Sampai)',
        value: `${scopedOtw.length} unit`,
        sub: 'Ceklis per No. Resi saat tiba',
        actionAttr: `data-list-kpi="otw"`,
        isActive: listFilter.statusSub === 'otw',
      })}
      ${kpiTile({
        iconName: 'checkCircle',
        tone: 'success',
        label: 'Sudah Sampai Toko',
        value: `${scopedArrived.length} unit`,
        sub: `BC: ${scopedBcCount} · Non-BC: ${scopedArrived.length - scopedBcCount}`,
        valueClass: 'success',
        actionAttr: `data-list-kpi="arrived"`,
        isActive: listFilter.statusSub === 'arrived',
      })}
      ${kpiTile({
        iconName: 'box',
        tone: shippingSummary.totals.sisaBelumBayarAll > 0 ? 'warning' : 'neutral',
        label: 'Total Biaya Pengiriman',
        value: formatIDR(totalShippingPeriode),
        sub:
          shippingSummary.totals.sisaBelumBayarAll > 0
            ? `Belum dibayar: ${formatIDR(shippingSummary.totals.sisaBelumBayarAll)} (${shippingSummary.totals.unpaidResiCount} resi)`
            : 'Semua ongkir resi sudah lunas',
        actionAttr: `data-list-goto-shipping="1"`,
      })}
    </div>

    <div class="rsl-viewbar">
      <div class="rsl-viewbar-left">
        <div class="rsl-seg-tabs" role="tablist">
          <button type="button" class="rsl-seg-btn ${listFilter.statusSub === 'all' ? 'active' : ''}" data-list-seg="all">
            Semua Aktif <span class="rsl-seg-count">${activeAll.length}</span>
          </button>
          <button type="button" class="rsl-seg-btn ${listFilter.statusSub === 'otw' ? 'active' : ''}" data-list-seg="otw">
            OTW <span class="rsl-seg-count">${otwRows.length}</span>
          </button>
          <button type="button" class="rsl-seg-btn ${listFilter.statusSub === 'arrived' ? 'active' : ''}" data-list-seg="arrived">
            Sampai Toko <span class="rsl-seg-count">${arrivedRows.length}</span>
          </button>
          <button type="button" class="rsl-seg-btn ${listFilter.statusSub === 'including_sold' ? 'active' : ''}" data-list-seg="including_sold">
            Semua + Terjual <span class="rsl-seg-count">${searched.length}</span>
          </button>
        </div>

        <div class="rsl-seg-tabs" role="tablist" title="Mode tampilan tabel">
          <button type="button" class="rsl-seg-btn ${listFilter.viewMode === 'resi' ? 'active' : ''}" data-list-mode="resi">
            ${icon('box', 13)} Per No. Resi (${resiGroups.length})
          </button>
          <button type="button" class="rsl-seg-btn ${listFilter.viewMode === 'unit' ? 'active' : ''}" data-list-mode="unit">
            ${icon('layers', 13)} Per Unit (${visible.length})
          </button>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="rsl-date-bar">
          ${icon('calendar', 14)}
          <input type="date" id="rsl-date-from" aria-label="Dari tanggal" value="${escapeHTML(listFilter.dateFrom)}" />
          <span>s/d</span>
          <input type="date" id="rsl-date-to" aria-label="Sampai tanggal" value="${escapeHTML(listFilter.dateTo)}" />
          ${
            listFilter.dateFrom || listFilter.dateTo
              ? `<button type="button" id="rsl-date-clear" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
              : ''
          }
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="rsl-download-pdf">${icon('fileText', 14)} Download PDF</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="rsl-search" placeholder="Cari No. Resi, tipper, PJ, supplier, tipe HP, IMEI..." value="${escapeHTML(listFilter.search)}" />
            </div>
            <select class="input" id="rsl-bc-filter" style="width:auto;min-width:130px;">
              <option value="" ${listFilter.bcFilter === '' ? 'selected' : ''}>Semua BC / Non-BC</option>
              <option value="bc" ${listFilter.bcFilter === 'bc' ? 'selected' : ''}>Hanya BC</option>
              <option value="non_bc" ${listFilter.bcFilter === 'non_bc' ? 'selected' : ''}>Hanya Non-BC</option>
            </select>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-export-csv">${icon('download', 14)} Ekspor CSV</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-rsl-goto-inv">${icon('smartphone', 14)} Buka Inventory</button>
            <button type="button" class="btn btn-primary" id="btn-rsl-new-list">${icon('plus', 15)} Input List Barang</button>
          </div>
        </div>
      </div>

      <div class="rsl-color-legend">
        <span style="font-weight:600;color:var(--text);">Alur Per No. Resi:</span>
        <span class="rsl-legend-item"><span class="rsl-swatch white"></span> Putih = OTW (Ceklis No. Resi saat tiba)</span>
        <span class="rsl-legend-item"><span class="rsl-swatch green"></span> Hijau = Sudah Sampai Toko (Tgl Sampai + BC + IMEI 1/2 terisi)</span>
        <span class="rsl-legend-item"><span class="rsl-swatch black"></span> Hitam = Sudah Terjual</span>
      </div>

      ${
        visible.length === 0
          ? emptyStateHTML(
              'Belum ada list barang pada filter ini',
              'Ubah filter atau klik "Input List Barang" untuk menambahkan pengiriman per No. Resi.',
              'truck'
            )
          : listFilter.viewMode === 'resi'
            ? `<div class="rsl-resi-groups-wrap">
                ${resiGroups
                  .map((g) => {
                    const otwCount = g.units.filter((u) => !u.sold && !u.arrivedAtStore).length;
                    const arrivedCount = g.units.filter((u) => !u.sold && u.arrivedAtStore).length;
                    const soldCount = g.units.filter((u) => u.sold).length;
                    const allArrived = otwCount === 0;
                    const allSold = soldCount === g.units.length;
                    const gTake = g.units.reduce((s, u) => s + (u.hargaBeli || 0), 0);
                    const gPajak = g.units.reduce((s, u) => s + (u.pajak || 0), 0);
                    const gShip = g.units.reduce((s, u) => s + getBiayaPengiriman(u), 0);
                    const gModal = g.units.reduce((s, u) => s + getHargaModal(u), 0);
                    const shipInfo = shipByResi.get(g.noResi.toLowerCase());
                    const cardTone = allSold ? 'tone-sold' : allArrived ? 'tone-arrived' : 'tone-otw';

                    return `
                      <div class="rsl-resi-group-card ${cardTone}">
                        <div class="rsl-resi-group-head">
                          <div class="rsl-resi-head-left">
                            <label class="rsl-resi-main-check" title="${allSold ? 'Semua unit sudah terjual' : 'Ceklis No. Resi sampai toko, input tanggal sampai, BC & IMEI seluruh HP di dalamnya'}">
                              <input
                                type="checkbox"
                                class="rsl-check-only"
                                data-rsl-open-resi-arrive="${escapeHTML(g.noResi)}"
                                ${allArrived ? 'checked' : ''}
                                ${allSold ? 'disabled' : ''}
                              />
                              <span class="mono" style="font-weight:700;font-size:13.5px;">No. Resi: ${escapeHTML(g.noResi)}</span>
                            </label>
                            ${
                              allSold
                                ? `<span class="rsl-badge-sold-dark">Semua Terjual</span>`
                                : allArrived
                                  ? `<span class="badge badge-success">${icon('checkCircle', 12)} Sampai Toko ${g.tanggalSampai ? `(${formatDateID(g.tanggalSampai)})` : ''}</span>`
                                  : `<span class="badge badge-info">${icon('truck', 12)} OTW (${otwCount} belum sampai)</span>`
                            }
                            <span class="badge badge-neutral">${g.units.length} HP</span>
                          </div>

                          <div class="rsl-resi-head-actions">
                            ${
                              !allSold
                                ? `<button type="button" class="btn ${allArrived ? 'btn-secondary' : 'btn-primary'} btn-sm" data-rsl-open-resi-btn="${escapeHTML(g.noResi)}">
                                    ${icon(allArrived ? 'edit' : 'checkCircle', 13)} ${allArrived ? 'Input / Edit IMEI & BC' : 'Ceklis Sampai & Isi IMEI'}
                                  </button>`
                                : ''
                            }
                            <button type="button" class="btn btn-secondary btn-sm" data-rsl-edit-ship="${escapeHTML(g.noResi)}">
                              ${icon('truck', 13)} Ongkir: ${formatIDR(gShip)}
                            </button>
                            ${
                              gShip > 0 && shipInfo && shipInfo.sisaBelumBayar > 0
                                ? `<button type="button" class="btn btn-primary btn-sm" data-rsl-pay-ship="${escapeHTML(g.noResi)}" title="Bayar ongkir Resi ini dari Kas & Rekening Reseller">
                                    ${icon('wallet', 13)} Bayar Ongkir
                                  </button>`
                                : gShip > 0
                                  ? `<span class="badge badge-success" style="height:28px;display:inline-flex;align-items:center;gap:4px;">${icon('checkCircle', 12)} Ongkir Lunas</span>`
                                  : ''
                            }
                          </div>
                        </div>

                        <div class="rsl-resi-meta-strip">
                          <span><strong>Tgl Kirim:</strong> ${g.tanggalKirim ? formatDateID(g.tanggalKirim) : '-'}</span>
                          <span><strong>Tgl Sampai:</strong> ${g.tanggalSampai ? formatDateID(g.tanggalSampai) : 'Belum sampai'}</span>
                          <span><strong>Tipper:</strong> ${escapeHTML([...g.tippers].join(', ') || '-')}</span>
                          <span><strong>Supplier (Take):</strong> ${escapeHTML([...g.suppliers].join(', ') || '-')}</span>
                          <span><strong>PJ (Pajak):</strong> ${escapeHTML([...g.pjs].join(', ') || '-')}</span>
                          <span class="num"><strong>Take:</strong> ${formatIDR(gTake)} · <strong>Pajak:</strong> ${formatIDR(gPajak)} · <strong>Modal:</strong> <span style="color:var(--primary);">${formatIDR(gModal)}</span></span>
                        </div>

                        <div class="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                <th>Kode &amp; Unit HP</th>
                                <th>BC &amp; IMEI 1 / 2</th>
                                <th>Supplier &amp; PJ</th>
                                <th class="num">Take / Pajak / Ongkir</th>
                                <th class="num">Harga Modal</th>
                                <th>Status</th>
                                <th class="col-actions">Aksi</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${g.units
                                .map((r) => {
                                  const status = getReadinessStatus(r);
                                  const modal = getHargaModal(r);
                                  const shipping = getBiayaPengiriman(r);
                                  const rowClass = r.sold ? 'rsl-row-black' : r.arrivedAtStore ? 'rsl-row-green' : 'rsl-row-white';
                                  return `<tr class="${rowClass}">
                                    <td>
                                      <div style="font-weight:600;">
                                        ${escapeHTML(r.tipeHp)}${r.kapasitas ? `<span class="rsl-cap-tag">${escapeHTML(r.kapasitas)}</span>` : ''}
                                      </div>
                                      <div class="rsl-muted" style="font-size:11.5px;color:var(--muted);">
                                        ${escapeHTML(r.warna || '-')} · <span class="mono">${escapeHTML(r.orderCode)}</span>
                                      </div>
                                    </td>
                                    <td>
                                      ${
                                        r.arrivedAtStore
                                          ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                               ${bcBadge(r)}
                                               <span class="mono" style="font-size:11.5px;font-weight:600;">I1: ${escapeHTML(r.imei1 || '-')}</span>
                                               ${r.imei2 ? `<span class="mono rsl-muted" style="font-size:11px;color:var(--muted);">I2: ${escapeHTML(r.imei2)}</span>` : ''}
                                             </div>`
                                          : `<div class="rsl-imei-locked">${icon('lock', 11)} Ceklis No. Resi sampai dulu</div>`
                                      }
                                    </td>
                                    <td>
                                      <div style="font-size:12px;">Sup: <strong>${escapeHTML(r.namaSeller || '-')}</strong></div>
                                      <div class="rsl-muted" style="font-size:11.5px;color:var(--muted);">PJ: <strong>${escapeHTML(r.pj || '-')}</strong></div>
                                    </td>
                                    <td class="num" style="white-space:nowrap;font-size:11.5px;">
                                      <div>Take: ${formatIDR(r.hargaBeli)}</div>
                                      <div class="rsl-muted" style="color:var(--muted);">Pjk: ${formatIDR(r.pajak)} · Ong: ${formatIDR(shipping)}</div>
                                    </td>
                                    <td class="num" style="font-weight:700;white-space:nowrap;">${formatIDR(modal)}</td>
                                    <td>${resellerStatusBadge(status)}</td>
                                    <td class="col-actions">
                                      <div class="action-group">
                                        ${
                                          status === 'AVAILABLE'
                                            ? `<button type="button" class="settle-check-btn" data-rsl-sell="${r.id}">${icon('shoppingBag', 13)} Jual</button>`
                                            : ''
                                        }
                                        <button type="button" class="act-btn act-icon act-neutral" data-rsl-detail="${r.id}" title="Detail Unit">${icon('eye', 14)}</button>
                                        <button type="button" class="act-btn act-icon act-edit" data-rsl-edit="${r.id}" title="Edit Unit">${icon('edit', 14)}</button>
                                        <button type="button" class="act-btn act-icon act-danger" data-rsl-del="${r.id}" title="Hapus Unit">${icon('trash', 14)}</button>
                                      </div>
                                    </td>
                                  </tr>`;
                                })
                                .join('')}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      ${renderSortHeader('No. Resi & Tgl Kirim', 'date', listSort)}
                      <th>Tipper, PJ &amp; Supplier</th>
                      <th>Tipe HP, BC &amp; IMEI 1 / 2</th>
                      ${renderSortHeader('Tgl Sampai Resi', 'sampai', listSort)}
                      <th class="num">Ongkir / Unit</th>
                      ${renderSortHeader('Take &amp; Pajak', 'pajak', listSort, 'num')}
                      ${renderSortHeader('Harga Modal', 'modal', listSort, 'num')}
                      <th>Status</th>
                      <th class="col-actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${pg.slice
                      .map((r) => {
                        const status = getReadinessStatus(r);
                        const rowClass = r.sold ? 'rsl-row-black' : r.arrivedAtStore ? 'rsl-row-green' : 'rsl-row-white';
                        const modal = getHargaModal(r);
                        const shipping = getBiayaPengiriman(r);
                        const resiKey = getResiKey(r);
                        return `<tr class="${rowClass}">
                          <td style="white-space:nowrap;">
                            <button type="button" class="rsl-resi-tag rsl-resi-btn" data-rsl-open-resi-btn="${escapeHTML(resiKey)}" title="Buka ceklis & IMEI No. Resi ini">${escapeHTML(resiKey)}</button>
                            <div class="rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">${r.tanggalKirim ? formatDateID(r.tanggalKirim) : '-'} · ${escapeHTML(r.orderCode)}</div>
                          </td>
                          <td>
                            <div style="font-weight:600;">${escapeHTML(r.namaTipper || '-')}</div>
                            <div class="rsl-muted" style="font-size:11.5px;color:var(--muted);">Sup: ${escapeHTML(r.namaSeller || '-')} · PJ: ${escapeHTML(r.pj || '-')}</div>
                          </td>
                          <td>
                            <div style="font-weight:600;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                              <span>${escapeHTML(r.tipeHp)}</span>
                              ${r.kapasitas ? `<span class="rsl-cap-tag">${escapeHTML(r.kapasitas)}</span>` : ''}
                              ${bcBadge(r)}
                            </div>
                            ${
                              r.arrivedAtStore
                                ? `<div class="mono rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">I1: ${escapeHTML(r.imei1 || '-')} · I2: ${escapeHTML(r.imei2 || '-')}</div>`
                                : `<div class="rsl-imei-locked">${icon('lock', 11)} OTW</div>`
                            }
                          </td>
                          <td style="white-space:nowrap;">
                            ${
                              r.arrivedAtStore
                                ? `<div style="font-weight:600;">${r.tanggalSampai ? formatDateID(r.tanggalSampai) : 'Sampai'}</div>`
                                : `<button type="button" class="rsl-assign-btn" data-rsl-open-resi-btn="${escapeHTML(resiKey)}">Ceklis Resi</button>`
                            }
                          </td>
                          <td class="num">${formatIDR(shipping)}</td>
                          <td class="num" style="white-space:nowrap;">
                            <div style="font-size:12px;">Take: ${formatIDR(r.hargaBeli)}</div>
                            <div class="rsl-muted" style="font-size:11px;color:var(--muted);">Pajak: ${formatIDR(r.pajak)}</div>
                          </td>
                          <td class="num" style="font-weight:700;">${formatIDR(modal)}</td>
                          <td>${resellerStatusBadge(status)}</td>
                          <td class="col-actions">
                            <div class="action-group">
                              ${status === 'AVAILABLE' ? `<button type="button" class="settle-check-btn" data-rsl-sell="${r.id}">${icon('shoppingBag', 13)} Jual</button>` : ''}
                              <button type="button" class="act-btn act-icon act-neutral" data-rsl-detail="${r.id}" title="Detail">${icon('eye', 14)}</button>
                              <button type="button" class="act-btn act-icon act-edit" data-rsl-edit="${r.id}" title="Edit">${icon('edit', 14)}</button>
                              <button type="button" class="act-btn act-icon act-danger" data-rsl-del="${r.id}" title="Hapus">${icon('trash', 14)}</button>
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
              ${renderPaginationBar(pg, { idPrefix: 'rsl-pg', itemLabel: 'unit reseller' })}`
      }

      ${
        visible.length > 0
          ? `<div class="rsl-totals-bar">
              <div><span>Total Resi / Unit:</span> <strong>${resiGroups.length} resi · ${visible.length} unit</strong></div>
              <div><span>Akumulasi Take:</span> <strong class="num">${formatIDR(sumTakeVisible)}</strong></div>
              <div><span>Akumulasi Pajak:</span> <strong class="num" style="color:var(--primary);">${formatIDR(sumPajakVisible)}</strong></div>
              <div><span>Total Ongkir:</span> <strong class="num">${formatIDR(sumShippingVisible)}</strong></div>
              <div><span>Total Harga Modal:</span> <strong class="num" style="color:var(--success);">${formatIDR(sumModalVisible)}</strong></div>
            </div>`
          : ''
      }
    </div>
  `;

  container.querySelectorAll('[data-list-seg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      listFilter.statusSub = btn.dataset.listSeg;
      listFilter.page = 1;
      renderResellerListPage(container, ctx, allOrders);
    });
  });

  container.querySelectorAll('[data-list-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      listFilter.viewMode = btn.dataset.listMode;
      renderResellerListPage(container, ctx, allOrders);
    });
  });

  container.querySelectorAll('[data-list-kpi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      listFilter.statusSub = btn.dataset.listKpi;
      listFilter.page = 1;
      renderResellerListPage(container, ctx, allOrders);
    });
  });

  container.querySelectorAll('[data-list-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', btn.dataset.listGoto));
  });
  container.querySelectorAll('[data-list-goto-shipping]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', 'expenses', { tab: 'shipping' }));
  });
  container.querySelectorAll('[data-rsl-pay-ship]').forEach((btn) => {
    btn.addEventListener('click', () => openPayResellerShippingModal(btn.dataset.rslPayShip, engine));
  });

  container.querySelector('#rsl-search')?.addEventListener('input', (e) => {
    listFilter.search = e.target.value;
    listFilter.page = 1;
    renderResellerListPage(container, ctx, allOrders);
  });

  container.querySelector('#rsl-bc-filter')?.addEventListener('change', (e) => {
    listFilter.bcFilter = e.target.value;
    listFilter.page = 1;
    renderResellerListPage(container, ctx, allOrders);
  });

  container.querySelector('#rsl-date-from')?.addEventListener('change', (e) => {
    listFilter.dateFrom = e.target.value;
    listFilter.page = 1;
    renderResellerListPage(container, ctx, allOrders);
  });

  container.querySelector('#rsl-date-to')?.addEventListener('change', (e) => {
    listFilter.dateTo = e.target.value;
    listFilter.page = 1;
    renderResellerListPage(container, ctx, allOrders);
  });

  container.querySelector('#rsl-date-clear')?.addEventListener('click', () => {
    listFilter.dateFrom = '';
    listFilter.dateTo = '';
    listFilter.page = 1;
    renderResellerListPage(container, ctx, allOrders);
  });

  container.querySelector('#btn-rsl-new-list')?.addEventListener('click', () => openInputListModal(engine));
  container.querySelector('#btn-rsl-goto-inv')?.addEventListener('click', () => navigate('reseller', 'inventory'));
  container.querySelector('#rsl-export-csv')?.addEventListener('click', () => {
    exportResellerCSV(visible, `istock-reseller-list-${todayWIB()}.csv`);
    showToast('Data List Barang Reseller diekspor ke CSV');
  });
  container.querySelector('#rsl-download-pdf')?.addEventListener('click', () => {
    generateResellerReportPDF({
      engine,
      rows: visible,
      startDate: listFilter.dateFrom,
      endDate: listFilter.dateTo,
      scopeLabel: 'List Barang Reseller',
    });
    showToast(`Laporan PDF Reseller (${visible.length} unit) berhasil diunduh`);
  });

  bindSortHeaders(container, listSort, () => {
    listFilter.page = 1;
    renderResellerListPage(container, ctx, allOrders);
  });
  bindPaginationBar(container, 'rsl-pg', pg, (nextPage) => {
    listFilter.page = nextPage;
    renderResellerListPage(container, ctx, allOrders);
  });

  wireResiArrivalTriggers(container, engine);
  wireUnitRowActions(container, engine, navigate);
}

// ============================================================================
// 3. INVENTORY RESELLER (Ada No. Resi & Tanggal Sampai dari No. Resi + Status OTW / Siap Jual / Belum Siap Jual / Maintenance)
// ============================================================================
function renderResellerInventoryPage(container, ctx, allOrders) {
  const { engine, navigate } = ctx;

  const uniqueResis = [...new Set(allOrders.map((r) => getResiKey(r)).filter((x) => x && x !== '-'))].sort();
  const uniqueModels = [...new Set(allOrders.map((r) => r.tipeHp).filter(Boolean))].sort();
  const uniqueColors = [...new Set(allOrders.map((r) => r.warna).filter(Boolean))].sort();
  const storageOptions = getStorageOptions(engine);

  const filtered = sortRowsBy(
    allOrders.filter((r) => {
      const status = getReadinessStatus(r);
      if (invFilter.status && status !== invFilter.status) return false;
      if (invFilter.resi && getResiKey(r) !== invFilter.resi) return false;
      if (invFilter.model && r.tipeHp !== invFilter.model) return false;
      if (invFilter.storage && r.kapasitas !== invFilter.storage) return false;
      if (invFilter.color && r.warna !== invFilter.color) return false;
      if (invFilter.bc === 'bc' && (!r.arrivedAtStore || !r.isBc)) return false;
      if (invFilter.bc === 'non_bc' && (!r.arrivedAtStore || r.isBc)) return false;
      if (invFilter.bc === 'otw' && r.arrivedAtStore) return false;
      if (invFilter.search.trim()) {
        const q = invFilter.search.trim().toLowerCase();
        const hay = `${getResiKey(r)} ${r.orderCode} ${r.tipeHp} ${r.kapasitas} ${r.warna} ${r.imei1} ${r.imei2} ${r.namaSeller} ${r.pj} ${r.namaTipper}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }),
    invSort,
    (r, k) => {
      if (k === 'modal') return getHargaModal(r);
      if (k === 'model') return r.tipeHp || '';
      if (k === 'sampai') return r.tanggalSampai || '';
      return `${r.tanggalSampai || r.tanggalKirim || ''}_${r.createdAt || ''}`;
    }
  );

  const pg = paginateList(filtered, invFilter.page, PAGE_SIZE);
  invFilter.page = pg.page;

  const otwCount = allOrders.filter((r) => getReadinessStatus(r) === 'OTW').length;
  const readyCount = allOrders.filter((r) => getReadinessStatus(r) === 'AVAILABLE').length;
  const maintCount = allOrders.filter((r) => getReadinessStatus(r) === 'MAINTENANCE').length;
  const notReadyCount = allOrders.filter((r) => getReadinessStatus(r) === 'NOT_READY').length;
  const soldCount = allOrders.filter((r) => getReadinessStatus(r) === 'SOLD').length;
  const activeStockValue = allOrders
    .filter((r) => !r.sold)
    .reduce((s, r) => s + getHargaModal(r), 0);

  container.innerHTML = `
    <div class="kpi-grid" style="margin-bottom:16px;">
      ${kpiTile({
        iconName: 'truck',
        tone: 'primary',
        label: 'OTW (Dari List Barang)',
        value: `${otwCount} unit`,
        sub: 'Menunggu ceklis No. Resi sampai',
        actionAttr: `data-inv-kpi="OTW"`,
        isActive: invFilter.status === 'OTW',
      })}
      ${kpiTile({
        iconName: 'checkCircle',
        tone: 'success',
        label: 'Siap Jual',
        value: `${readyCount} unit`,
        sub: 'Muncul di menu Penjualan',
        valueClass: 'success',
        actionAttr: `data-inv-kpi="AVAILABLE"`,
        isActive: invFilter.status === 'AVAILABLE',
      })}
      ${kpiTile({
        iconName: 'wrench',
        tone: 'warning',
        label: 'Maintenance',
        value: `${maintCount} unit`,
        sub: 'Sedang servis / perbaikan',
        valueClass: 'warning',
        actionAttr: `data-inv-kpi="MAINTENANCE"`,
        isActive: invFilter.status === 'MAINTENANCE',
      })}
      ${kpiTile({
        iconName: 'clock',
        tone: 'neutral',
        label: 'Belum Siap Jual',
        value: `${notReadyCount} unit`,
        sub: 'Menunggu QC / kelengkapan',
        actionAttr: `data-inv-kpi="NOT_READY"`,
        isActive: invFilter.status === 'NOT_READY',
      })}
      ${kpiTile({
        iconName: 'wallet',
        tone: 'neutral',
        label: 'Nilai Persediaan Aktif',
        value: formatIDR(activeStockValue),
        sub: `Terjual: ${soldCount} unit`,
        actionAttr: `data-inv-kpi=""`,
        isActive: invFilter.status === '',
      })}
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="rsl-inv-search" placeholder="Cari No. Resi, model, IMEI 1/2, warna..." value="${escapeHTML(invFilter.search)}" />
            </div>
            <select class="input" id="rsl-inv-resi" style="width:auto;min-width:130px;">
              <option value="">Semua No. Resi</option>
              ${uniqueResis.map((rs) => `<option value="${escapeHTML(rs)}" ${invFilter.resi === rs ? 'selected' : ''}>${escapeHTML(rs)}</option>`).join('')}
            </select>
            <select class="input" id="rsl-inv-model" style="width:auto;min-width:125px;">
              <option value="">Semua Model</option>
              ${uniqueModels.map((m) => `<option value="${escapeHTML(m)}" ${invFilter.model === m ? 'selected' : ''}>${escapeHTML(m)}</option>`).join('')}
            </select>
            <select class="input" id="rsl-inv-storage" style="width:auto;min-width:98px;">
              <option value="">Internal</option>
              ${storageOptions.map((st) => `<option value="${escapeHTML(st)}" ${invFilter.storage === st ? 'selected' : ''}>${escapeHTML(st)}</option>`).join('')}
            </select>
            <select class="input" id="rsl-inv-bc" style="width:auto;min-width:110px;">
              <option value="">Semua BC</option>
              <option value="bc" ${invFilter.bc === 'bc' ? 'selected' : ''}>BC</option>
              <option value="non_bc" ${invFilter.bc === 'non_bc' ? 'selected' : ''}>Non-BC</option>
              <option value="otw" ${invFilter.bc === 'otw' ? 'selected' : ''}>OTW</option>
            </select>
            <select class="input" id="rsl-inv-color" style="width:auto;min-width:100px;">
              <option value="">Warna</option>
              ${uniqueColors.map((c) => `<option value="${escapeHTML(c)}" ${invFilter.color === c ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('')}
            </select>
            <select class="input" id="rsl-inv-status" style="width:auto;min-width:135px;">
              <option value="">Semua Status</option>
              <option value="OTW" ${invFilter.status === 'OTW' ? 'selected' : ''}>OTW</option>
              <option value="AVAILABLE" ${invFilter.status === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
              <option value="MAINTENANCE" ${invFilter.status === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
              <option value="NOT_READY" ${invFilter.status === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
              <option value="SOLD" ${invFilter.status === 'SOLD' ? 'selected' : ''}>Terjual</option>
            </select>
          </div>
          <button type="button" class="btn btn-primary" id="rsl-inv-add">${icon('plus', 15)} Input List Barang</button>
        </div>
      </div>

      ${
        pg.slice.length === 0
          ? emptyStateHTML('Tidak ada unit ditemukan', 'Ubah filter pencarian atau tambahkan unit melalui Input List Barang.', 'smartphone')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>No. Resi &amp; Tgl Sampai</th>
                    ${renderSortHeader('Model & Varian', 'model', invSort)}
                    <th>BC &amp; IMEI 1 / 2</th>
                    <th>Supplier / PJ / Tipper</th>
                    ${renderSortHeader('Harga Modal', 'modal', invSort, 'num')}
                    <th>Status Kesiapan</th>
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map((r) => {
                      const status = getReadinessStatus(r);
                      const modal = getHargaModal(r);
                      const shipping = getBiayaPengiriman(r);
                      const resiKey = getResiKey(r);
                      return `<tr>
                        <td style="white-space:nowrap;">
                          <button type="button" class="rsl-resi-tag rsl-resi-btn" data-rsl-open-resi-btn="${escapeHTML(resiKey)}" title="Klik untuk ceklis sampai toko & input IMEI semua HP di No. Resi ini">${escapeHTML(resiKey)}</button>
                          <div style="font-size:11.5px;margin-top:3px;">
                            ${
                              r.arrivedAtStore
                                ? `<span style="color:var(--success);font-weight:600;">Sampai: ${r.tanggalSampai ? formatDateID(r.tanggalSampai) : '-'}</span>`
                                : `<span style="color:var(--muted);">Kirim: ${r.tanggalKirim ? formatDateID(r.tanggalKirim) : '-'} (OTW)</span>`
                            }
                          </div>
                        </td>
                        <td>
                          <div style="font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span>${escapeHTML(r.tipeHp)}</span>
                            ${bcBadge(r)}
                          </div>
                          <div style="font-size:12px;color:var(--muted);">${escapeHTML(r.kapasitas || '-')} · ${escapeHTML(r.warna || '-')} · <span class="mono" style="font-size:11px;">${escapeHTML(r.orderCode)}</span></div>
                        </td>
                        <td>
                          ${
                            r.arrivedAtStore
                              ? `<div class="mono" style="font-weight:700;font-size:12.5px;">${escapeHTML(r.imei1 || '-')}</div>
                                 ${r.imei2 ? `<div class="mono" style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.imei2)}</div>` : ''}
                                 ${
                                   !r.sold
                                     ? `<button type="button" class="rsl-link-btn" data-rsl-open-resi-btn="${escapeHTML(resiKey)}">${r.imei1 ? 'Edit IMEI/BC Resi' : 'Isi IMEI & BC'}</button>`
                                     : ''
                                 }`
                              : `<button type="button" class="rsl-assign-btn" data-rsl-open-resi-btn="${escapeHTML(resiKey)}">${icon('checkCircle', 12)} Ceklis Resi Sampai</button>`
                          }
                        </td>
                        <td>
                          <div style="font-weight:600;font-size:12.5px;">${escapeHTML(r.namaSeller || '-')}</div>
                          <div style="font-size:11.5px;color:var(--muted);">PJ: ${escapeHTML(r.pj || '-')} · ${escapeHTML(r.namaTipper || '-')}</div>
                        </td>
                        <td class="num" style="white-space:nowrap;">
                          <div style="font-weight:700;">${formatIDR(modal)}</div>
                          <div style="font-size:11px;color:var(--muted);">Take ${formatIDR(r.hargaBeli)} · Pjk ${formatIDR(r.pajak)} · Ong ${formatIDR(shipping)}</div>
                        </td>
                        <td>
                          ${
                            status === 'OTW'
                              ? `<div>${resellerStatusBadge('OTW')}</div>
                                 <div style="font-size:10.5px;color:var(--muted);margin-top:2px;">Dari List Barang</div>`
                              : status === 'SOLD'
                                ? resellerStatusBadge('SOLD')
                                : `<select class="input" data-rsl-quick-status="${r.id}" style="padding:4px 8px;font-size:12px;width:auto;min-width:136px;font-weight:600;">
                                    <option value="AVAILABLE" ${status === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
                                    <option value="MAINTENANCE" ${status === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
                                    <option value="NOT_READY" ${status === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
                                  </select>`
                          }
                        </td>
                        <td class="col-actions">
                          <div class="action-group">
                            ${
                              status === 'AVAILABLE'
                                ? `<button type="button" class="act-btn act-primary" data-rsl-sell="${r.id}">${icon('shoppingBag', 13)} Jual</button>`
                                : ''
                            }
                            <button type="button" class="act-btn act-icon act-neutral" data-rsl-detail="${r.id}" title="Lihat Detail Unit">${icon('eye', 14)}</button>
                            ${
                              !r.sold
                                ? `<button type="button" class="act-btn act-icon act-edit" data-rsl-edit="${r.id}" title="Edit Unit">${icon('edit', 14)}</button>
                                   <button type="button" class="act-btn act-icon act-danger" data-rsl-del="${r.id}" title="Hapus Unit">${icon('trash', 14)}</button>`
                                : ''
                            }
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(pg, { idPrefix: 'rsl-inv-pg', itemLabel: 'unit inventory reseller' })}`
      }
    </div>
  `;

  container.querySelectorAll('[data-inv-kpi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      invFilter.status = btn.dataset.invKpi;
      invFilter.page = 1;
      renderResellerInventoryPage(container, ctx, allOrders);
    });
  });

  container.querySelector('#rsl-inv-search')?.addEventListener('input', (e) => {
    invFilter.search = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-resi')?.addEventListener('change', (e) => {
    invFilter.resi = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-model')?.addEventListener('change', (e) => {
    invFilter.model = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-storage')?.addEventListener('change', (e) => {
    invFilter.storage = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-bc')?.addEventListener('change', (e) => {
    invFilter.bc = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-color')?.addEventListener('change', (e) => {
    invFilter.color = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-status')?.addEventListener('change', (e) => {
    invFilter.status = e.target.value;
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-inv-add')?.addEventListener('click', () => openInputListModal(engine));

  bindSortHeaders(container, invSort, () => {
    invFilter.page = 1;
    renderResellerInventoryPage(container, ctx, allOrders);
  });
  bindPaginationBar(container, 'rsl-inv-pg', pg, (nextPage) => {
    invFilter.page = nextPage;
    renderResellerInventoryPage(container, ctx, allOrders);
  });

  container.querySelectorAll('[data-rsl-quick-status]').forEach((sel) => {
    sel.addEventListener('change', () => {
      try {
        engine.updateResellerReadiness(sel.dataset.rslQuickStatus, sel.value);
        const labelMap = { AVAILABLE: 'Siap Jual', MAINTENANCE: 'Maintenance', NOT_READY: 'Belum Siap Jual' };
        showToast(`Status kesiapan diubah menjadi ${labelMap[sel.value] || sel.value}`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  wireResiArrivalTriggers(container, engine);
  wireUnitRowActions(container, engine, navigate);
}

// ============================================================================
// 4. PENJUALAN BARANG RESELLER (Sama seperti Toko)
// ============================================================================
function renderResellerSalesPage(container, ctx, allOrders) {
  const { engine, params, navigate } = ctx;

  const readyUnitsCount = allOrders.filter((r) => getReadinessStatus(r) === 'AVAILABLE').length;
  const allSold = allOrders.filter((r) => r.sold);
  const dateScopedSold = allSold.filter((r) => matchesDateRange(r, salesFilter.dateFrom, salesFilter.dateTo));

  const q = salesFilter.search.trim().toLowerCase();
  const searched = dateScopedSold.filter((r) => {
    if (!q) return true;
    const hay = `${getResiKey(r)} ${r.orderCode} ${r.customerName} ${r.customerPhone || ''} ${r.customerAddress || ''} ${r.tipeHp} ${r.kapasitas} ${r.warna} ${r.imei1} ${r.imei2}`.toLowerCase();
    return hay.includes(q);
  });

  const unpaidRows = searched.filter((r) => getSaleRemaining(r) > 0);
  const paidRows = searched.filter((r) => getSaleRemaining(r) === 0);

  const visible =
    salesFilter.viewTab === 'unpaid' ? unpaidRows : salesFilter.viewTab === 'paid' ? paidRows : searched;

  const sorted = sortRowsBy(visible, salesSort, (r, k) => {
    if (k === 'price') return r.hargaJual || 0;
    if (k === 'profit') return (r.hargaJual || 0) - getHargaModal(r);
    return `${r.tanggalJual || ''}_${r.updatedAt || ''}`;
  });

  const pg = paginateList(sorted, salesFilter.page, PAGE_SIZE);
  salesFilter.page = pg.page;

  const totalOmzet = dateScopedSold.reduce((s, r) => s + (r.hargaJual || 0), 0);
  const totalProfit = dateScopedSold.reduce((s, r) => s + ((r.hargaJual || 0) - getHargaModal(r)), 0);
  const totalReceivable = dateScopedSold.reduce((s, r) => s + getSaleRemaining(r), 0);

  container.innerHTML = `
    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      ${kpiTile({
        iconName: 'smartphone',
        tone: 'success',
        label: 'Stok Siap Jual',
        value: `${readyUnitsCount} unit`,
        sub: 'Unit sampai toko & Siap Jual',
        valueClass: 'success',
      })}
      ${kpiTile({
        iconName: 'shoppingBag',
        tone: 'primary',
        label: 'Unit Terjual',
        value: `${dateScopedSold.length} unit`,
        sub: `Omzet: ${formatIDR(totalOmzet)}`,
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: totalProfit < 0 ? 'danger' : 'success',
        label: 'Total Keuntungan',
        value: formatIDR(totalProfit),
        sub: `Margin: ${formatPercent(totalProfit, totalOmzet)}`,
        valueClass: totalProfit < 0 ? 'danger' : 'success',
        actionAttr: `data-sales-goto="finance"`,
      })}
      ${kpiTile({
        iconName: 'clock',
        tone: totalReceivable > 0 ? 'warning' : 'neutral',
        label: 'Sisa Piutang Customer',
        value: formatIDR(totalReceivable),
        sub: `${unpaidRows.length} transaksi belum lunas`,
        valueClass: totalReceivable > 0 ? 'warning' : '',
      })}
    </div>

    <div class="tabs" style="margin-bottom:14px;">
      <button type="button" class="tab-btn ${salesFilter.viewTab === 'all' ? 'active' : ''}" data-rsl-sales-tab="all">
        ${icon('shoppingBag', 15)} Semua Penjualan (${searched.length})
      </button>
      <button type="button" class="tab-btn ${salesFilter.viewTab === 'unpaid' ? 'active' : ''}" data-rsl-sales-tab="unpaid">
        ${icon('clock', 15)} Menunggu Pelunasan (${unpaidRows.length})
      </button>
      <button type="button" class="tab-btn ${salesFilter.viewTab === 'paid' ? 'active' : ''}" data-rsl-sales-tab="paid">
        ${icon('checkCircle', 15)} Arsip Lunas (${paidRows.length})
      </button>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="rsl-sales-search" placeholder="Cari customer, WhatsApp, tipe HP, IMEI, No. Resi..." value="${escapeHTML(salesFilter.search)}" />
            </div>
            <div class="rsl-date-bar">
              ${icon('calendar', 14)}
              <input type="date" id="rsl-sales-from" aria-label="Dari tanggal" value="${escapeHTML(salesFilter.dateFrom)}" />
              <span>s/d</span>
              <input type="date" id="rsl-sales-to" aria-label="Sampai tanggal" value="${escapeHTML(salesFilter.dateTo)}" />
              ${
                salesFilter.dateFrom || salesFilter.dateTo
                  ? `<button type="button" id="rsl-sales-date-clear" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
                  : ''
              }
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-sales-csv">${icon('download', 14)} CSV</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-sales-pdf">${icon('fileText', 14)} PDF</button>
          </div>
          <button type="button" class="btn btn-primary" id="btn-rsl-create-sale">${icon('plus', 15)} Buat Penjualan</button>
        </div>
      </div>

      ${
        pg.slice.length === 0
          ? emptyStateHTML(
              'Belum ada transaksi penjualan reseller',
              'Klik "Buat Penjualan" untuk memilih unit Siap Jual dan mengisi data customer.',
              'shoppingBag'
            )
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tgl Jual & Kode', 'date', salesSort)}
                    <th>Unit Terjual, Resi &amp; IMEI</th>
                    <th>Data Customer</th>
                    <th class="num">Harga Modal</th>
                    ${renderSortHeader('Harga Jual', 'price', salesSort, 'num')}
                    ${renderSortHeader('Keuntungan', 'profit', salesSort, 'num')}
                    <th>Pelunasan</th>
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map((r) => {
                      const modal = getHargaModal(r);
                      const profit = (r.hargaJual || 0) - modal;
                      const payStatus = getSalePaymentStatus(r);
                      const rem = getSaleRemaining(r);
                      return `<tr>
                        <td style="white-space:nowrap;">
                          <div style="font-weight:700;">${r.tanggalJual ? formatDateID(r.tanggalJual) : '-'}</div>
                          <div class="mono" style="font-size:11px;color:var(--muted);">${escapeHTML(r.orderCode)}</div>
                        </td>
                        <td>
                          <div style="font-weight:600;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                            <span>${escapeHTML(r.tipeHp)} ${escapeHTML(r.kapasitas || '')}</span>
                            ${bcBadge(r)}
                          </div>
                          <div style="font-size:11.5px;color:var(--muted);">Resi ${escapeHTML(getResiKey(r))} · <span class="mono">IMEI ${escapeHTML(r.imei1 || '-')}</span></div>
                        </td>
                        <td>
                          <div style="font-weight:600;">${escapeHTML(r.customerName || '-')}</div>
                          <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.customerPhone || '-')}</div>
                          ${r.customerAddress ? `<div style="font-size:11px;color:var(--muted);max-width:180px;">${escapeHTML(r.customerAddress)}</div>` : ''}
                        </td>
                        <td class="num" style="color:var(--muted);">${formatIDR(modal)}</td>
                        <td class="num">
                          <div style="font-weight:700;">${formatIDR(r.hargaJual)}</div>
                          <div style="font-size:11px;color:var(--muted);">${escapeHTML(r.salePaymentMethod || '-')}</div>
                        </td>
                        <td class="num">
                          <span class="rsl-profit-pill ${profit >= 0 ? 'pos' : 'neg'}">${profit >= 0 ? '+' : ''}${formatIDR(profit)}</span>
                        </td>
                        <td>
                          ${paymentStatusBadge(payStatus)}
                          ${rem > 0 ? `<div class="num" style="font-size:11px;color:var(--warning);font-weight:600;margin-top:3px;">Sisa: ${formatIDR(rem)}</div>` : ''}
                        </td>
                        <td class="col-actions">
                          <div class="action-group">
                            <button type="button" class="act-btn act-neutral" data-rsl-sale-detail="${r.id}">${icon('eye', 13)} Detail</button>
                            ${rem > 0 ? `<button type="button" class="act-btn act-primary" data-rsl-sale-pay="${r.id}">${icon('plus', 13)} Bayar</button>` : ''}
                            <button type="button" class="act-btn act-icon act-edit" data-rsl-edit="${r.id}" title="Edit Penjualan">${icon('edit', 14)}</button>
                            <button type="button" class="act-btn act-icon act-warn" data-rsl-sale-cancel="${r.id}" title="Batalkan Penjualan">${icon('undo', 14)}</button>
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(pg, { idPrefix: 'rsl-sales-pg', itemLabel: 'penjualan reseller' })}`
      }
    </div>
  `;

  container.querySelectorAll('[data-sales-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', btn.dataset.salesGoto));
  });
  container.querySelectorAll('[data-rsl-sales-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      salesFilter.viewTab = btn.dataset.rslSalesTab;
      salesFilter.page = 1;
      renderResellerSalesPage(container, ctx, allOrders);
    });
  });

  container.querySelector('#rsl-sales-search')?.addEventListener('input', (e) => {
    salesFilter.search = e.target.value;
    salesFilter.page = 1;
    renderResellerSalesPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sales-from')?.addEventListener('change', (e) => {
    salesFilter.dateFrom = e.target.value;
    salesFilter.page = 1;
    renderResellerSalesPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sales-to')?.addEventListener('change', (e) => {
    salesFilter.dateTo = e.target.value;
    salesFilter.page = 1;
    renderResellerSalesPage(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sales-date-clear')?.addEventListener('click', () => {
    salesFilter.dateFrom = '';
    salesFilter.dateTo = '';
    salesFilter.page = 1;
    renderResellerSalesPage(container, ctx, allOrders);
  });

  container.querySelector('#btn-rsl-create-sale')?.addEventListener('click', () => openCreateResellerSaleModal(engine));
  container.querySelector('#rsl-sales-csv')?.addEventListener('click', () => {
    exportResellerCSV(sorted, `istock-reseller-penjualan-${todayWIB()}.csv`);
    showToast('Data Penjualan Reseller diekspor ke CSV');
  });
  container.querySelector('#rsl-sales-pdf')?.addEventListener('click', () => {
    generateResellerReportPDF({
      engine,
      rows: sorted,
      startDate: salesFilter.dateFrom,
      endDate: salesFilter.dateTo,
      scopeLabel: 'Penjualan Barang Reseller',
    });
    showToast(`Laporan PDF Penjualan Reseller (${sorted.length} unit) berhasil diunduh`);
  });

  bindSortHeaders(container, salesSort, () => {
    salesFilter.page = 1;
    renderResellerSalesPage(container, ctx, allOrders);
  });
  bindPaginationBar(container, 'rsl-sales-pg', pg, (nextPage) => {
    salesFilter.page = nextPage;
    renderResellerSalesPage(container, ctx, allOrders);
  });

  container.querySelectorAll('[data-rsl-sale-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openResellerSaleDetailModal(btn.dataset.rslSaleDetail, engine));
  });
  container.querySelectorAll('[data-rsl-sale-pay]').forEach((btn) => {
    btn.addEventListener('click', () => openResellerSaleDetailModal(btn.dataset.rslSalePay, engine, { openAddPayment: true }));
  });
  container.querySelectorAll('[data-rsl-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerModal(btn.dataset.rslEdit, engine));
  });
  container.querySelectorAll('[data-rsl-sale-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = allOrders.find((x) => x.id === btn.dataset.rslSaleCancel);
      if (!r) return;
      openConfirmDialog({
        title: `Batalkan Penjualan ${r.orderCode}?`,
        message: `Penjualan ${r.tipeHp} ke ${r.customerName || '-'} akan dibatalkan dan unit dikembalikan ke Inventory berstatus Siap Jual.`,
        confirmLabel: 'Ya, Batalkan Penjualan',
        danger: true,
        onConfirm: () => {
          try {
            engine.cancelResellerSale(r.id);
            showToast(`Penjualan ${r.orderCode} dibatalkan dan unit kembali ke Siap Jual`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  if (params?.preselectUnitId) {
    const preId = params.preselectUnitId;
    params.preselectUnitId = null;
    openCreateResellerSaleModal(engine, preId);
  }
}

// ============================================================================
// 5. UTANG PJ & SUPPLIER (Otomatis dari Harga Take Supplier & Pajak PJ + Bayar per Akumulasi)
// ============================================================================
function renderResellerDebtsPage(container, ctx) {
  const { engine } = ctx;
  const summary = engine.getResellerDebtSummary();
  const { suppliers, pjs, payments, totals } = summary;
  const q = debtView.search.trim().toLowerCase();

  const filteredSuppliers = suppliers.filter((x) => !q || x.partyName.toLowerCase().includes(q));
  const filteredPjs = pjs.filter((x) => !q || x.partyName.toLowerCase().includes(q));
  const filteredPayments = payments.filter(
    (p) => !q || `${p.partyName} ${p.partyType} ${p.paymentMethod || ''} ${p.notes || ''}`.toLowerCase().includes(q)
  );

  const renderPartyTable = (rows, partyType) => {
    const isSup = partyType === 'SUPPLIER';
    const sourceLabel = isSup ? 'Akumulasi Harga Take' : 'Akumulasi Pajak';
    if (rows.length === 0) {
      return emptyStateHTML(
        `Belum ada tagihan ${isSup ? 'Supplier' : 'PJ'}`,
        `Setiap unit yang memiliki ${isSup ? 'Supplier & Harga Take' : 'PJ & Pajak'} pada List Barang akan otomatis masuk akumulasi di sini.`,
        'wallet'
      );
    }
    return `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nama ${isSup ? 'Supplier' : 'PJ (Penanggung Jawab)'}</th>
              <th class="num">Jumlah Unit</th>
              <th class="num">Total (${sourceLabel})</th>
              <th class="num">Sudah Dibayar</th>
              <th class="num">Sisa Utang</th>
              <th>Status</th>
              <th class="col-actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (item) => `<tr>
                  <td>
                    <div style="font-weight:700;">${escapeHTML(item.partyName)}</div>
                    <div class="rsl-debt-progress">
                      <div class="rsl-debt-progress-fill" style="width:${item.progressPct}%;background:${item.sisaUtang === 0 ? 'var(--success)' : 'var(--primary)'};"></div>
                    </div>
                  </td>
                  <td class="num">${item.unitCount} unit</td>
                  <td class="num" style="font-weight:600;">${formatIDR(item.totalUtang)}</td>
                  <td class="num" style="color:var(--success);font-weight:600;">${formatIDR(item.totalDibayar)}</td>
                  <td class="num" style="font-weight:700;color:${item.sisaUtang > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(item.sisaUtang)}</td>
                  <td>${debtStatusBadge(item.status)}</td>
                  <td class="col-actions">
                    <div class="action-group">
                      ${
                        item.sisaUtang > 0
                          ? `<button type="button" class="act-btn act-primary" data-debt-pay-type="${partyType}" data-debt-pay-name="${escapeHTML(item.partyName)}">${icon('wallet', 13)} Bayar Utang</button>`
                          : ''
                      }
                      <button type="button" class="act-btn act-neutral" data-debt-detail-type="${partyType}" data-debt-detail-name="${escapeHTML(item.partyName)}">${icon('eye', 13)} Rincian</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      ${kpiTile({
        iconName: 'box',
        tone: totals.sisaUtangSupplier > 0 ? 'danger' : 'success',
        label: 'Sisa Utang Supplier (Take)',
        value: formatIDR(totals.sisaUtangSupplier),
        sub: `Total: ${formatIDR(totals.totalUtangSupplier)} · Dibayar: ${formatIDR(totals.totalBayarSupplier)}`,
        valueClass: totals.sisaUtangSupplier > 0 ? 'danger' : 'success',
      })}
      ${kpiTile({
        iconName: 'receipt',
        tone: totals.sisaUtangPj > 0 ? 'warning' : 'success',
        label: 'Sisa Utang PJ (Pajak)',
        value: formatIDR(totals.sisaUtangPj),
        sub: `Total: ${formatIDR(totals.totalUtangPj)} · Dibayar: ${formatIDR(totals.totalBayarPj)}`,
        valueClass: totals.sisaUtangPj > 0 ? 'warning' : 'success',
      })}
      ${kpiTile({
        iconName: 'alertTriangle',
        tone: totals.sisaUtangAll > 0 ? 'danger' : 'success',
        label: 'Total Semua Sisa Utang',
        value: formatIDR(totals.sisaUtangAll),
        sub: `${totals.unpaidPartyCount} pihak belum lunas`,
        valueClass: totals.sisaUtangAll > 0 ? 'danger' : 'success',
      })}
      ${kpiTile({
        iconName: 'checkCircle',
        tone: 'primary',
        label: 'Total Sudah Dibayar',
        value: formatIDR(totals.totalBayarAll),
        sub: `${payments.length} transaksi bayar utang`,
      })}
    </div>

    <div class="alert alert-info" style="margin-bottom:14px;">
      ${icon('wallet', 16)}
      <div>
        <strong>Akumulasi Otomatis:</strong> Setiap <strong>Harga Take</strong> otomatis masuk ke daftar tagihan <strong>Supplier</strong> masing-masing, dan setiap <strong>Pajak</strong> otomatis masuk ke daftar tagihan <strong>PJ</strong> masing-masing tanpa perlu ceklis manual. Klik <strong>Bayar Utang</strong> untuk mencicil atau melunasi per akumulasi.
      </div>
    </div>

    <div class="tabs" style="margin-bottom:14px;">
      <button type="button" class="tab-btn ${debtView.tab === 'supplier' ? 'active' : ''}" data-debt-tab="supplier">
        ${icon('box', 15)} List Supplier - Harga Take (${suppliers.length})
      </button>
      <button type="button" class="tab-btn ${debtView.tab === 'pj' ? 'active' : ''}" data-debt-tab="pj">
        ${icon('receipt', 15)} List PJ - Pajak (${pjs.length})
      </button>
      <button type="button" class="tab-btn ${debtView.tab === 'history' ? 'active' : ''}" data-debt-tab="history">
        ${icon('clock', 15)} Riwayat Bayar Utang (${payments.length})
      </button>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="rsl-debt-search" placeholder="Cari nama supplier, PJ, metode, atau catatan..." value="${escapeHTML(debtView.search)}" />
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-debt-add-list">${icon('plus', 14)} Input List Barang</button>
        </div>
      </div>

      ${
        debtView.tab === 'supplier'
          ? renderPartyTable(filteredSuppliers, 'SUPPLIER')
          : debtView.tab === 'pj'
            ? renderPartyTable(filteredPjs, 'PJ')
            : filteredPayments.length === 0
              ? emptyStateHTML('Belum ada riwayat pembayaran utang', 'Pembayaran utang PJ dan Supplier yang dicatat akan tampil di sini.', 'clock')
              : `<div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Tanggal Bayar</th>
                        <th>Jenis &amp; Pihak</th>
                        <th class="num">Nominal Dibayar</th>
                        <th>Metode</th>
                        <th>Catatan</th>
                        <th class="col-actions">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${filteredPayments
                        .map(
                          (p) => `<tr>
                            <td style="white-space:nowrap;font-weight:600;">${formatDateID(p.paymentDate)}</td>
                            <td>
                              <span class="badge ${p.partyType === 'SUPPLIER' ? 'badge-primary' : 'badge-info'}" style="margin-right:6px;">
                                ${p.partyType === 'SUPPLIER' ? 'Supplier' : 'PJ'}
                              </span>
                              <strong>${escapeHTML(p.partyName)}</strong>
                            </td>
                            <td class="num" style="font-weight:700;color:var(--success);">${formatIDR(p.amount)}</td>
                            <td>${escapeHTML(p.paymentMethod || '-')}</td>
                            <td style="color:var(--muted);font-size:12.5px;">${escapeHTML(p.notes || '-')}</td>
                            <td class="col-actions">
                              <div class="action-group">
                                <button type="button" class="act-btn act-icon act-edit" data-debt-edit-pay="${p.id}" title="Edit Pembayaran">${icon('edit', 14)}</button>
                                <button type="button" class="act-btn act-icon act-danger" data-debt-del-pay="${p.id}" title="Hapus Pembayaran">${icon('trash', 14)}</button>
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
  `;

  container.querySelectorAll('[data-debt-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      debtView.tab = btn.dataset.debtTab;
      renderResellerDebtsPage(container, ctx);
    });
  });

  container.querySelector('#rsl-debt-search')?.addEventListener('input', (e) => {
    debtView.search = e.target.value;
    renderResellerDebtsPage(container, ctx);
  });

  container.querySelector('#btn-debt-add-list')?.addEventListener('click', () => openInputListModal(engine));

  container.querySelectorAll('[data-debt-pay-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openPayDebtModal({ partyType: btn.dataset.debtPayType, partyName: btn.dataset.debtPayName }, engine);
    });
  });

  container.querySelectorAll('[data-debt-detail-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openDebtDetailModal({ partyType: btn.dataset.debtDetailType, partyName: btn.dataset.debtDetailName }, engine);
    });
  });

  container.querySelectorAll('[data-debt-edit-pay]').forEach((btn) => {
    btn.addEventListener('click', () => openEditDebtPaymentModal(btn.dataset.debtEditPay, engine));
  });

  container.querySelectorAll('[data-debt-del-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = payments.find((x) => x.id === btn.dataset.debtDelPay);
      if (!p) return;
      openConfirmDialog({
        title: `Hapus Pembayaran Utang ${p.partyName}?`,
        message: `Pembayaran sebesar ${formatIDR(p.amount)} (${formatDateID(p.paymentDate)}) akan dihapus dan sisa utang ${p.partyName} akan kembali bertambah.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerDebtPayment(p.id);
            showToast('Pembayaran utang dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

// ============================================================================
// 5B. LIST PENGELUARAN TOKO / RESELLER & BAYAR ONGKIR PER RESI
// ============================================================================
function renderResellerExpensesPage(container, ctx) {
  const { engine, navigate } = ctx;
  const allExpenses = [...(engine.state.resellerExpenses || [])];
  const shipSum = engine.getResellerShippingSummary();
  const activeTab = expenseFilter.tab === 'shipping' ? 'shipping' : 'operational';
  const rAccMap = new Map((engine.state.resellerAccounts || []).map((a) => [a.id, a.name]));

  const tabsHTML = `
    <div class="tabs" style="margin-bottom:14px;">
      <button type="button" class="tab-btn ${activeTab === 'operational' ? 'active' : ''}" data-exp-tab="operational">
        ${icon('receipt', 15)} Pengeluaran Operasional (${allExpenses.length})
      </button>
      <button type="button" class="tab-btn ${activeTab === 'shipping' ? 'active' : ''}" data-exp-tab="shipping">
        ${icon('truck', 15)} Bayar Ongkir per Resi (${
          shipSum.totals.unpaidResiCount > 0 ? `${shipSum.totals.unpaidResiCount} belum bayar` : shipSum.resiList.length
        })
      </button>
    </div>
  `;

  if (activeTab === 'shipping') {
    const sq = (expenseFilter.shipSearch || '').trim().toLowerCase();
    const filteredResis = shipSum.resiList.filter(
      (item) =>
        !sq ||
        `${item.noResi} ${item.namaTipper || ''} ${item.tanggalKirim || ''}`.toLowerCase().includes(sq)
    );
    const filteredPays = shipSum.payments.filter(
      (p) =>
        !sq ||
        `${p.noResi} ${p.paymentMethod || ''} ${p.notes || ''} ${rAccMap.get(p.accountId) || ''}`
          .toLowerCase()
          .includes(sq)
    );
    const totalCashReseller = engine.getResellerTotalCashBalance();
    const hasResellerAccounts = (engine.state.resellerAccounts || []).some((a) => a.isActive);

    container.innerHTML = `
      ${tabsHTML}

      <div class="alert alert-info" style="justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;gap:10px;align-items:center;">
          ${icon('truck', 18)}
          <div>
            <strong>Bayar Ongkir per No. Resi dari Kas &amp; Rekening Reseller:</strong>
            Saldo rekening otomatis terpotong dan muncul di <strong>Buku Mutasi</strong> sebagai <strong>Biaya Ongkir</strong>.
            Ongkir sudah otomatis masuk ke <strong>Harga Modal tiap HP</strong> sehingga tidak terpotong 2 kali di Laba Rugi.
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="rsl-ship-goto-accounts">${icon('wallet', 13)} Kas &amp; Rekening</button>
      </div>

      ${
        !hasResellerAccounts
          ? `<div class="alert alert-warning" style="justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
              <div style="display:flex;gap:10px;align-items:center;">
                ${icon('alertTriangle', 17)}
                <div>Belum ada akun <strong>Kas &amp; Rekening Reseller</strong>. Tambahkan rekening dulu di menu <strong>Pengaturan Reseller</strong> agar pembayaran ongkir bisa memotong saldo rekening otomatis.</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="rsl-ship-goto-settings">${icon('settings', 13)} Atur Rekening</button>
            </div>`
          : ''
      }

      <div class="kpi-grid cols-4" style="margin-bottom:16px;">
        ${kpiTile({
          iconName: 'truck',
          tone: 'primary',
          label: 'Total Ongkir Semua Resi',
          value: formatIDR(shipSum.totals.totalOngkirAll),
          sub: `${shipSum.resiList.length} No. Resi memiliki ongkir`,
        })}
        ${kpiTile({
          iconName: 'checkCircle',
          tone: 'success',
          label: 'Sudah Dibayar',
          value: formatIDR(shipSum.totals.totalDibayarAll),
          sub: `${shipSum.payments.length} transaksi bayar ongkir`,
          valueClass: 'success',
        })}
        ${kpiTile({
          iconName: 'alertTriangle',
          tone: shipSum.totals.sisaBelumBayarAll > 0 ? 'danger' : 'success',
          label: 'Sisa Ongkir Belum Bayar',
          value: formatIDR(shipSum.totals.sisaBelumBayarAll),
          sub:
            shipSum.totals.unpaidResiCount > 0
              ? `${shipSum.totals.unpaidResiCount} resi belum lunas`
              : 'Semua ongkir resi lunas',
          valueClass: shipSum.totals.sisaBelumBayarAll > 0 ? 'danger' : 'success',
        })}
        ${kpiTile({
          iconName: 'wallet',
          tone: 'neutral',
          label: 'Saldo Kas & Rekening Reseller',
          value: formatIDR(totalCashReseller),
          sub: hasResellerAccounts ? 'Klik untuk lihat Buku Mutasi' : 'Belum ada rekening aktif',
          actionAttr: `data-ship-goto="accounts"`,
        })}
      </div>

      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div class="toolbar" style="margin:0;width:100%;">
            <div class="toolbar-filters">
              <div class="search-box">
                ${icon('search', 15)}
                <input type="search" id="rsl-ship-search" placeholder="Cari No. Resi, tipper, rekening, atau catatan..." value="${escapeHTML(expenseFilter.shipSearch || '')}" />
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-ship-goto-list">${icon('layers', 14)} Lihat List Barang</button>
          </div>
        </div>

        ${
          filteredResis.length === 0
            ? emptyStateHTML(
                'Belum ada tagihan ongkir Resi',
                'Saat Anda mengisi Biaya Pengiriman pada Input List Barang per No. Resi, daftar tagihan ongkir otomatis muncul di sini.',
                'truck'
              )
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>No. Resi &amp; Tgl Kirim</th>
                      <th>Tipper / Pembawa</th>
                      <th class="num">Jumlah HP</th>
                      <th class="num">Total Ongkir</th>
                      <th class="num">Sudah Dibayar</th>
                      <th class="num">Sisa Ongkir</th>
                      <th>Status</th>
                      <th class="col-actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredResis
                      .map(
                        (item) => `<tr>
                          <td>
                            <div class="mono" style="font-weight:700;">${escapeHTML(item.noResi)}</div>
                            <div style="font-size:11.5px;color:var(--muted);">${item.tanggalKirim ? formatDateID(item.tanggalKirim) : '-'}</div>
                            <div class="rsl-debt-progress">
                              <div class="rsl-debt-progress-fill" style="width:${item.progressPct}%;background:${item.sisaBelumBayar === 0 ? 'var(--success)' : 'var(--primary)'};"></div>
                            </div>
                          </td>
                          <td>${escapeHTML(item.namaTipper || '-')}</td>
                          <td class="num">${item.unitCount} unit</td>
                          <td class="num" style="font-weight:600;">${formatIDR(item.totalOngkir)}</td>
                          <td class="num" style="color:var(--success);font-weight:600;">${formatIDR(item.totalDibayar)}</td>
                          <td class="num" style="font-weight:700;color:${item.sisaBelumBayar > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(item.sisaBelumBayar)}</td>
                          <td>${debtStatusBadge(item.status)}</td>
                          <td class="col-actions">
                            <div class="action-group">
                              ${
                                item.sisaBelumBayar > 0
                                  ? `<button type="button" class="act-btn act-primary" data-rsl-pay-ship="${escapeHTML(item.noResi)}">${icon('wallet', 13)} Bayar Ongkir</button>`
                                  : ''
                              }
                              <button type="button" class="act-btn act-icon act-edit" data-rsl-edit-ship="${escapeHTML(item.noResi)}" title="Atur Total Ongkir Resi">${icon('edit', 14)}</button>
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

      <div class="card">
        <div class="card-header">
          <div style="font-weight:700;font-size:14px;">Riwayat Pembayaran Ongkir (${filteredPays.length})</div>
        </div>
        ${
          filteredPays.length === 0
            ? emptyStateHTML(
                'Belum ada riwayat bayar ongkir',
                'Klik "Bayar Ongkir" pada salah satu No. Resi di atas untuk mencatat pembayaran ongkir dari rekening Reseller.',
                'clock'
              )
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>No. Resi</th>
                      <th>Rekening Reseller</th>
                      <th>Metode</th>
                      <th>Catatan</th>
                      <th class="num">Nominal</th>
                      <th class="col-actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredPays
                      .map((p) => {
                        const accNm = p.accountId ? rAccMap.get(p.accountId) || 'Rekening Reseller' : '-';
                        return `<tr>
                          <td style="white-space:nowrap;font-weight:600;">${formatDateID(p.paymentDate)}</td>
                          <td><span class="mono" style="font-weight:700;">${escapeHTML(p.noResi)}</span></td>
                          <td>${p.accountId ? `<span class="badge badge-info">${escapeHTML(accNm)}</span>` : '<span style="color:var(--muted);">-</span>'}</td>
                          <td>${escapeHTML(p.paymentMethod || '-')}</td>
                          <td>${escapeHTML(p.notes || '-')}</td>
                          <td class="num" style="font-weight:700;color:var(--danger);">-${formatIDR(p.amount)}</td>
                          <td class="col-actions">
                            <div class="action-group">
                              <button type="button" class="act-btn act-icon act-edit" data-rsl-ship-pay-edit="${p.id}" title="Edit Pembayaran Ongkir">${icon('edit', 14)}</button>
                              <button type="button" class="act-btn act-icon act-danger" data-rsl-ship-pay-del="${p.id}" title="Hapus Pembayaran Ongkir">${icon('trash', 14)}</button>
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    `;

    container.querySelectorAll('[data-exp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        expenseFilter.tab = btn.dataset.expTab;
        renderResellerExpensesPage(container, ctx);
      });
    });
    container.querySelector('#rsl-ship-goto-accounts')?.addEventListener('click', () => navigate('reseller', 'accounts'));
    container.querySelector('#rsl-ship-goto-settings')?.addEventListener('click', () => navigate('reseller', 'settings'));
    container.querySelector('#rsl-ship-goto-list')?.addEventListener('click', () => navigate('reseller', 'active'));
    container.querySelectorAll('[data-ship-goto]').forEach((btn) => {
      btn.addEventListener('click', () => navigate('reseller', btn.dataset.shipGoto));
    });
    container.querySelector('#rsl-ship-search')?.addEventListener('input', (e) => {
      expenseFilter.shipSearch = e.target.value;
      renderResellerExpensesPage(container, ctx);
    });
    container.querySelectorAll('[data-rsl-pay-ship]').forEach((btn) => {
      btn.addEventListener('click', () => openPayResellerShippingModal(btn.dataset.rslPayShip, engine));
    });
    container.querySelectorAll('[data-rsl-edit-ship]').forEach((btn) => {
      btn.addEventListener('click', () => openEditBatchShippingModal(btn.dataset.rslEditShip, engine));
    });
    container.querySelectorAll('[data-rsl-ship-pay-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openEditResellerShippingPaymentModal(btn.dataset.rslShipPayEdit, engine));
    });
    container.querySelectorAll('[data-rsl-ship-pay-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pay = (engine.state.resellerShippingPayments || []).find((x) => x.id === btn.dataset.rslShipPayDel);
        if (!pay) return;
        openConfirmDialog({
          title: `Hapus Pembayaran Ongkir ${formatIDR(pay.amount)}?`,
          message: `Pembayaran ongkir Resi ${pay.noResi} (${formatDateID(pay.paymentDate)}) akan dihapus dan saldo rekening Reseller akan kembali bertambah.`,
          confirmLabel: 'Ya, Hapus',
          danger: true,
          onConfirm: () => {
            try {
              engine.deleteResellerShippingPayment(pay.id);
              showToast('Pembayaran ongkir dihapus');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    });
    return;
  }

  const categories = [...new Set(allExpenses.map((e) => e.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const q = expenseFilter.search.trim().toLowerCase();

  const filtered = allExpenses.filter((e) => {
    if (expenseFilter.dateFrom && e.expenseDate < expenseFilter.dateFrom) return false;
    if (expenseFilter.dateTo && e.expenseDate > expenseFilter.dateTo) return false;
    if (expenseFilter.category && e.category !== expenseFilter.category) return false;
    if (!q) return true;
    return `${e.category} ${e.paymentMethod} ${e.notes} ${e.createdByName || ''}`.toLowerCase().includes(q);
  });

  const sorted = sortRowsBy(filtered, expenseSort, (e, k) => {
    if (k === 'amount') return e.amount || 0;
    if (k === 'category') return e.category || '';
    return `${e.expenseDate || ''}_${e.createdAt || ''}`;
  });

  const pg = paginateList(sorted, expenseFilter.page, PAGE_SIZE);
  expenseFilter.page = pg.page;

  const totalFiltered = filtered.reduce((s, e) => s + (e.amount || 0), 0);
  const totalAllTime = allExpenses.reduce((s, e) => s + (e.amount || 0), 0);
  const catSums = {};
  for (const e of filtered) {
    const c = e.category || 'Operasional Toko';
    catSums[c] = (catSums[c] || 0) + (e.amount || 0);
  }
  const topCat = Object.entries(catSums).sort((a, b) => b[1] - a[1])[0] || null;
  const bs = engine.getResellerBalanceSheet('9999-12-31');

  container.innerHTML = `
    ${tabsHTML}

    <div class="alert alert-info" style="justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;gap:10px;align-items:center;">
        ${icon('receipt', 18)}
        <div>
          <strong>Terhubung Otomatis ke Neraca &amp; Laba Rugi Reseller:</strong>
          Setiap pengeluaran operasional di sini langsung mengurangi <strong>Keuntungan Bersih</strong> dan <strong>Keuntungan yang Bisa Diambil</strong>.
          Untuk bayar ongkir per No. Resi, buka tab <strong>Bayar Ongkir per Resi</strong>.
        </div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" id="rsl-exp-goto-neraca">${icon('trendingUp', 13)} Lihat di Neraca</button>
    </div>

    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      ${kpiTile({
        iconName: 'receipt',
        tone: totalFiltered > 0 ? 'danger' : 'neutral',
        label: 'Total Pengeluaran (Filter)',
        value: formatIDR(totalFiltered),
        sub: `${filtered.length} transaksi pengeluaran`,
        valueClass: totalFiltered > 0 ? 'danger' : '',
      })}
      ${kpiTile({
        iconName: 'wallet',
        tone: 'neutral',
        label: 'Total Semua Pengeluaran',
        value: formatIDR(totalAllTime),
        sub: `${allExpenses.length} transaksi tercatat`,
      })}
      ${kpiTile({
        iconName: 'truck',
        tone: shipSum.totals.sisaBelumBayarAll > 0 ? 'warning' : 'success',
        label: 'Ongkir Belum Dibayar',
        value: formatIDR(shipSum.totals.sisaBelumBayarAll),
        sub:
          shipSum.totals.unpaidResiCount > 0
            ? `${shipSum.totals.unpaidResiCount} resi - klik untuk bayar ongkir`
            : `Total ongkir dibayar: ${formatIDR(shipSum.totals.totalDibayarAll)}`,
        valueClass: shipSum.totals.sisaBelumBayarAll > 0 ? 'warning' : 'success',
        actionAttr: `data-exp-tab="shipping"`,
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: bs.ekuitas.sisaKeuntunganBisaDitarik < 0 ? 'danger' : 'success',
        label: 'Keuntungan Bisa Diambil',
        value: `${bs.ekuitas.sisaKeuntunganBisaDitarik >= 0 ? '+' : ''}${formatIDR(bs.ekuitas.sisaKeuntunganBisaDitarik)}`,
        sub: `Setelah dikurangi pengeluaran & penarikan`,
        valueClass: bs.ekuitas.sisaKeuntunganBisaDitarik < 0 ? 'danger' : 'success',
        actionAttr: `data-exp-goto="balance"`,
      })}
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="rsl-exp-search" placeholder="Cari kategori, catatan, metode..." value="${escapeHTML(expenseFilter.search)}" />
            </div>
            <select class="input" id="rsl-exp-cat" style="width:auto;min-width:150px;">
              <option value="">Semua Kategori</option>
              ${categories.map((c) => `<option value="${escapeHTML(c)}" ${expenseFilter.category === c ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('')}
            </select>
            <div class="rsl-date-bar">
              ${icon('calendar', 14)}
              <input type="date" id="rsl-exp-from" aria-label="Dari tanggal" value="${escapeHTML(expenseFilter.dateFrom)}" />
              <span>s/d</span>
              <input type="date" id="rsl-exp-to" aria-label="Sampai tanggal" value="${escapeHTML(expenseFilter.dateTo)}" />
              ${
                expenseFilter.dateFrom || expenseFilter.dateTo
                  ? `<button type="button" id="rsl-exp-date-clear" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
                  : ''
              }
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-exp-csv">${icon('download', 14)} CSV</button>
          </div>
          <button type="button" class="btn btn-primary" id="btn-rsl-new-expense">${icon('plus', 15)} Catat Pengeluaran</button>
        </div>
      </div>

      ${
        pg.slice.length === 0
          ? emptyStateHTML(
              'Belum ada pengeluaran toko / reseller',
              'Klik "Catat Pengeluaran" untuk menambahkan biaya operasional - nominalnya otomatis memotong keuntungan di Neraca & Laba Rugi.',
              'receipt'
            )
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tanggal', 'date', expenseSort)}
                    ${renderSortHeader('Kategori', 'category', expenseSort)}
                    <th>Metode &amp; Rekening</th>
                    <th>Keterangan</th>
                    <th>Pencatat</th>
                    ${renderSortHeader('Nominal', 'amount', expenseSort, 'num')}
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map(
                      (e) => `<tr>
                        <td style="white-space:nowrap;font-weight:600;">${formatDateID(e.expenseDate)}</td>
                        <td><span class="badge badge-neutral">${escapeHTML(e.category || 'Operasional Toko')}</span></td>
                        <td>
                          <div>${escapeHTML(e.paymentMethod || '-')}</div>
                          ${e.accountId && rAccMap.get(e.accountId) ? `<div style="font-size:11.5px;color:var(--primary);">${escapeHTML(rAccMap.get(e.accountId))}</div>` : ''}
                        </td>
                        <td>${escapeHTML(e.notes || '-')}</td>
                        <td style="color:var(--muted);font-size:12.5px;">${escapeHTML(e.createdByName || '-')}</td>
                        <td class="num" style="font-weight:700;color:var(--danger);">-${formatIDR(e.amount)}</td>
                        <td class="col-actions">
                          <div class="action-group">
                            <button type="button" class="act-btn act-icon act-edit" data-rsl-exp-edit="${e.id}" title="Edit Pengeluaran">${icon('edit', 14)}</button>
                            <button type="button" class="act-btn act-icon act-danger" data-rsl-exp-del="${e.id}" title="Hapus Pengeluaran">${icon('trash', 14)}</button>
                          </div>
                        </td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(pg, { idPrefix: 'rsl-exp-pg', itemLabel: 'pengeluaran' })}`
      }
    </div>
  `;

  container.querySelectorAll('[data-exp-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      expenseFilter.tab = btn.dataset.expTab;
      renderResellerExpensesPage(container, ctx);
    });
  });
  container.querySelector('#rsl-exp-goto-neraca')?.addEventListener('click', () => navigate('reseller', 'finance', { financeTab: 'balance' }));
  container.querySelectorAll('[data-exp-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', 'finance', { financeTab: btn.dataset.expGoto }));
  });

  container.querySelector('#rsl-exp-search')?.addEventListener('input', (e) => {
    expenseFilter.search = e.target.value;
    expenseFilter.page = 1;
    renderResellerExpensesPage(container, ctx);
  });
  container.querySelector('#rsl-exp-cat')?.addEventListener('change', (e) => {
    expenseFilter.category = e.target.value;
    expenseFilter.page = 1;
    renderResellerExpensesPage(container, ctx);
  });
  container.querySelector('#rsl-exp-from')?.addEventListener('change', (e) => {
    expenseFilter.dateFrom = e.target.value;
    expenseFilter.page = 1;
    renderResellerExpensesPage(container, ctx);
  });
  container.querySelector('#rsl-exp-to')?.addEventListener('change', (e) => {
    expenseFilter.dateTo = e.target.value;
    expenseFilter.page = 1;
    renderResellerExpensesPage(container, ctx);
  });
  container.querySelector('#rsl-exp-date-clear')?.addEventListener('click', () => {
    expenseFilter.dateFrom = '';
    expenseFilter.dateTo = '';
    expenseFilter.page = 1;
    renderResellerExpensesPage(container, ctx);
  });
  container.querySelector('#rsl-exp-csv')?.addEventListener('click', () => {
    const headers = ['Tanggal', 'Kategori', 'Metode Bayar', 'Keterangan', 'Pencatat', 'Nominal'];
    const rows = sorted.map((e) => [e.expenseDate, e.category, e.paymentMethod || '-', e.notes || '-', e.createdByName || '-', e.amount]);
    downloadTextFile(`istock-reseller-pengeluaran-${todayWIB()}.csv`, toCSV(headers, rows), 'text/csv;charset=utf-8');
    showToast('Daftar pengeluaran reseller diekspor ke CSV');
  });
  container.querySelector('#btn-rsl-new-expense')?.addEventListener('click', () => openResellerExpenseModal(engine));
  container.querySelectorAll('[data-rsl-exp-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openResellerExpenseModal(engine, btn.dataset.rslExpEdit));
  });
  container.querySelectorAll('[data-rsl-exp-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const exp = (engine.state.resellerExpenses || []).find((x) => x.id === btn.dataset.rslExpDel);
      if (!exp) return;
      openConfirmDialog({
        title: `Hapus Pengeluaran ${formatIDR(exp.amount)}?`,
        message: `Pengeluaran "${exp.category}" (${formatDateID(exp.expenseDate)}) akan dihapus dan keuntungan bersih di Neraca & Laba Rugi akan kembali bertambah.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerExpense(exp.id);
            showToast('Pengeluaran dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  bindSortHeaders(container, expenseSort, () => {
    expenseFilter.page = 1;
    renderResellerExpensesPage(container, ctx);
  });
  bindPaginationBar(container, 'rsl-exp-pg', pg, (nextPage) => {
    expenseFilter.page = nextPage;
    renderResellerExpensesPage(container, ctx);
  });
}

function openResellerExpenseModal(engine, editId = null) {
  const existing = editId ? (engine.state.resellerExpenses || []).find((x) => x.id === editId) : null;
  const catOpts = getResellerExpenseCategoryOptions(engine);
  const payMethods = getPaymentMethodOptions(engine);

  openModal({
    title: existing ? 'Edit Pengeluaran Toko / Reseller' : 'Catat Pengeluaran Toko / Reseller',
    size: 'md',
    bodyHTML: `
      <form id="rsl-expense-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="expenseDate" value="${escapeHTML(existing?.expenseDate || todayWIB())}" required />
        </div>
        <div class="form-field">
          <label>Kategori Pengeluaran <span class="req">*</span></label>
          ${renderCombobox({
            name: 'category',
            value: existing?.category || catOpts[0] || 'Operasional Toko',
            placeholder: 'Pilih atau ketik kategori...',
            options: catOpts,
            required: true,
          })}
        </div>
        <div class="form-field">
          <label>Nominal (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="rsl-exp-amt" inputmode="numeric" value="${existing ? formatIDRInput(existing.amount) : ''}" placeholder="Contoh: 150.000" required />
          <span class="field-hint" id="rsl-exp-amt-prev">${existing ? formatIDR(existing.amount) : 'Rp0'}</span>
        </div>
        <div class="form-field">
          <label>Metode Pembayaran</label>
          ${renderCombobox({ name: 'paymentMethod', value: existing?.paymentMethod || payMethods[0] || 'Tunai', options: payMethods })}
        </div>
        ${renderResellerAccountField(engine, { name: 'accountId', value: existing?.accountId || '', label: 'Ambil dari Rekening Reseller', full: true })}
        <div class="form-field full">
          <label>Keterangan</label>
          <input class="input" name="notes" value="${escapeHTML(existing?.notes || '')}" placeholder="Contoh: Beli lakban & bubble wrap, bensin, listrik toko..." />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-expense-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Pengeluaran</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const amtInp = panel.querySelector('#rsl-exp-amt');
      const prevEl = panel.querySelector('#rsl-exp-amt-prev');
      amtInp?.addEventListener('input', () => {
        if (prevEl) prevEl.textContent = formatIDR(parseIDR(amtInp.value));
      });
      panel.querySelector('#rsl-expense-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        try {
          if (existing) {
            engine.updateResellerExpense(existing.id, {
              expenseDate: fd.get('expenseDate'),
              category: fd.get('category'),
              amount,
              paymentMethod: fd.get('paymentMethod'),
              accountId: fd.get('accountId') || '',
              notes: fd.get('notes'),
            });
            showToast('Pengeluaran berhasil diperbarui');
          } else {
            engine.recordResellerExpense({
              expenseDate: fd.get('expenseDate'),
              category: fd.get('category'),
              amount,
              paymentMethod: fd.get('paymentMethod'),
              accountId: fd.get('accountId') || '',
              notes: fd.get('notes'),
            });
            showToast(`Pengeluaran ${formatIDR(amount)} dicatat - otomatis mengurangi keuntungan di Neraca`);
          }
          closeModal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openPayResellerShippingModal(noResi, engine) {
  const summary = engine.getResellerShippingSummary();
  const target = summary.resiList.find((x) => x.noResi.toLowerCase() === String(noResi || '').trim().toLowerCase());
  if (!target || target.sisaBelumBayar <= 0) {
    showToast('Tidak ada sisa ongkir belum dibayar untuk No. Resi ini', 'warning');
    return;
  }
  const payMethods = getPaymentMethodOptions(engine);

  openModal({
    title: `Bayar Ongkir Resi: ${target.noResi}`,
    size: 'md',
    bodyHTML: `
      <form id="rsl-pay-ship-form" class="form-grid">
        <div class="form-field full">
          <div class="summary-box" style="margin-top:0;">
            <div><div class="summary-item-label">No. Resi (${target.unitCount} HP)</div><div class="summary-item-val mono">${escapeHTML(target.noResi)}</div></div>
            <div><div class="summary-item-label">Total Ongkir</div><div class="summary-item-val num">${formatIDR(target.totalOngkir)}</div></div>
            <div><div class="summary-item-label">Sudah Dibayar</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(target.totalDibayar)}</div></div>
            <div><div class="summary-item-label">Sisa Belum Bayar</div><div class="summary-item-val num" style="color:var(--danger);">${formatIDR(target.sisaBelumBayar)}</div></div>
          </div>
        </div>

        <div class="form-field">
          <label>Tanggal Bayar <span class="req">*</span></label>
          <input class="input" type="date" name="paymentDate" value="${todayWIB()}" required />
        </div>

        <div class="form-field">
          <label>Nominal Bayar Ongkir (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="ship-pay-amount" inputmode="numeric" value="${formatIDRInput(target.sisaBelumBayar)}" required />
          <span class="field-hint"><button type="button" class="btn btn-ghost btn-sm" id="ship-pay-full-btn" style="padding:2px 6px;">Isi Lunas (${formatIDR(target.sisaBelumBayar)})</button></span>
        </div>

        <div class="form-field">
          <label>Metode Pembayaran</label>
          ${renderCombobox({ name: 'paymentMethod', value: payMethods[0] || 'Transfer Bank', options: payMethods })}
        </div>

        ${renderResellerAccountField(engine, { name: 'accountId', label: 'Bayar dari Rekening Reseller' })}

        <div class="form-field full">
          <label>Catatan</label>
          <input class="input" name="notes" placeholder="Contoh: Ongkir kurir / JNE / Lalamove / Paxel" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-pay-ship-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Pembayaran Ongkir</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const amtInp = panel.querySelector('#ship-pay-amount');
      panel.querySelector('#ship-pay-full-btn')?.addEventListener('click', () => {
        if (amtInp) amtInp.value = formatIDRInput(target.sisaBelumBayar);
      });
      panel.querySelector('#rsl-pay-ship-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        try {
          engine.recordResellerShippingPayment({
            noResi: target.noResi,
            paymentDate: fd.get('paymentDate'),
            amount,
            accountId: fd.get('accountId') || '',
            paymentMethod: fd.get('paymentMethod'),
            notes: fd.get('notes'),
          });
          closeModal();
          showToast(`Pembayaran ongkir ${formatIDR(amount)} untuk Resi ${target.noResi} berhasil dicatat`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditResellerShippingPaymentModal(paymentId, engine) {
  const p = (engine.state.resellerShippingPayments || []).find((x) => x.id === paymentId);
  if (!p) return;
  const payMethods = getPaymentMethodOptions(engine);

  openModal({
    title: `Edit Pembayaran Ongkir - Resi ${p.noResi}`,
    size: 'sm',
    bodyHTML: `
      <form id="rsl-edit-ship-pay-form" class="form-grid">
        <div class="form-field full"><label>Tanggal Bayar <span class="req">*</span></label><input class="input" type="date" name="paymentDate" value="${escapeHTML(p.paymentDate)}" required /></div>
        <div class="form-field full"><label>Nominal Bayar (IDR) <span class="req">*</span></label><input class="input num" name="amount" inputmode="numeric" value="${formatIDRInput(p.amount)}" required /></div>
        <div class="form-field full"><label>Metode</label>${renderCombobox({ name: 'paymentMethod', value: p.paymentMethod || '', options: payMethods })}</div>
        ${renderResellerAccountField(engine, { name: 'accountId', value: p.accountId || '', label: 'Rekening Reseller', full: true })}
        <div class="form-field full"><label>Catatan</label><input class="input" name="notes" value="${escapeHTML(p.notes || '')}" /></div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-edit-ship-pay-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      panel.querySelector('#rsl-edit-ship-pay-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateResellerShippingPayment(p.id, {
            paymentDate: fd.get('paymentDate'),
            amount: parseIDR(fd.get('amount')),
            paymentMethod: fd.get('paymentMethod'),
            accountId: fd.get('accountId') || '',
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Pembayaran ongkir berhasil diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ============================================================================
// 6. LABA RUGI & NERACA RESELLER (Seperti Laporan Keuangan Toko + Unduh PDF)
// ============================================================================
function renderResellerFinancePage(container, ctx) {
  const { engine, navigate } = ctx;
  const activeTab = financeView.tab === 'balance' ? 'balance' : 'pnl';

  const simpleSum = engine.getResellerSimpleSummary({
    startDate: financeView.startDate,
    endDate: financeView.endDate,
  });
  const { periodPnl: pnl, withdrawalRows, ditarikPeriode, sisaKeuntunganPeriode, running } = simpleSum;
  const catEntries = Object.entries(pnl.expenseByCategory || {}).sort((a, b) => b[1] - a[1]);
  const pg = paginateList(pnl.rows, financeView.page, PAGE_SIZE);
  financeView.page = pg.page;

  const mPrev = getResellerMonthRange(-1);
  const mCurr = getResellerMonthRange(0);
  const mNext = getResellerMonthRange(1);
  const isRange = (r) => financeView.startDate === r.startDate && financeView.endDate === r.endDate;
  const isAll = !financeView.startDate && !financeView.endDate;
  const rangeLabel =
    financeView.startDate || financeView.endDate
      ? `${financeView.startDate ? formatDateID(financeView.startDate) : 'Awal'} - ${financeView.endDate ? formatDateID(financeView.endDate) : 'Sekarang'}`
      : 'Semua Waktu';

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
      <div class="tabs" style="margin-bottom:0;flex:1;">
        <button type="button" class="tab-btn ${activeTab === 'pnl' ? 'active' : ''}" data-fin-tab="pnl">
          ${icon('trendingUp', 15)} Laba Rugi (Keuntungan)
        </button>
        <button type="button" class="tab-btn ${activeTab === 'balance' ? 'active' : ''}" data-fin-tab="balance">
          ${icon('wallet', 15)} Neraca Reseller
        </button>
      </div>

      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="rsl-date-bar" title="Pilih rentang tanggal keuntungan & penarikan">
          ${icon('calendar', 14)}
          <input type="date" id="rsl-fin-start" aria-label="Dari tanggal" value="${escapeHTML(financeView.startDate)}" />
          <span>s/d</span>
          <input type="date" id="rsl-fin-end" aria-label="Sampai tanggal" value="${escapeHTML(financeView.endDate)}" />
          ${
            financeView.startDate || financeView.endDate
              ? `<button type="button" id="rsl-fin-clear" title="Tampilkan semua waktu" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
              : ''
          }
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="rsl-fin-pdf-btn" title="Unduh PDF Lengkap (Laba Rugi, Neraca, Pengeluaran, Utang Pembelian &amp; Stok)">${icon('download', 14)} Unduh PDF Lengkap</button>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span style="font-size:12.5px;color:var(--muted);font-weight:600;">Pilih Bulan Cepat:</span>
        <button type="button" class="btn btn-sm ${isRange(mPrev) ? 'btn-primary' : 'btn-secondary'}" data-rsl-month="-1">Bulan Lalu</button>
        <button type="button" class="btn btn-sm ${isRange(mCurr) ? 'btn-primary' : 'btn-secondary'}" data-rsl-month="0">Bulan Ini</button>
        <button type="button" class="btn btn-sm ${isRange(mNext) ? 'btn-primary' : 'btn-secondary'}" data-rsl-month="1">Bulan Depan</button>
        <button type="button" class="btn btn-sm ${isAll ? 'btn-primary' : 'btn-secondary'}" data-rsl-month="all">Semua</button>
      </div>
      <div style="font-size:12px;color:var(--muted);">
        Keuntungan: <strong>${rangeLabel}</strong> · Stok &amp; Utang Berjalan per <strong>${formatDateID(running.asOfDate)}</strong>
      </div>
    </div>

    ${
      activeTab === 'pnl'
        ? `
          <div class="kpi-grid cols-4" style="margin-bottom:16px;">
            ${kpiTile({
              iconName: 'wallet',
              tone: 'primary',
              label: 'Omzet Penjualan',
              value: formatIDR(pnl.omzet),
              sub: `${pnl.unitCount} unit terjual`,
            })}
            ${kpiTile({
              iconName: 'box',
              tone: 'neutral',
              label: 'Total Harga Modal (HPP)',
              value: formatIDR(pnl.hppTotal),
              sub: `Take + Pajak + Ongkir`,
            })}
            ${kpiTile({
              iconName: 'receipt',
              tone: pnl.totalPengeluaran > 0 ? 'danger' : 'neutral',
              label: 'Pengeluaran Toko / Reseller',
              value: formatIDR(pnl.totalPengeluaran),
              sub: `${pnl.expenseCount} transaksi · Klik untuk kelola`,
              valueClass: pnl.totalPengeluaran > 0 ? 'danger' : '',
              actionAttr: `data-fin-goto="expenses"`,
            })}
            ${kpiTile({
              iconName: 'trendingUp',
              tone: pnl.labaBersih < 0 ? 'danger' : 'success',
              label: 'Keuntungan Bersih',
              value: `${pnl.labaBersih >= 0 ? '+' : ''}${formatIDR(pnl.labaBersih)}`,
              sub: `Margin bersih: ${formatPercent(pnl.labaBersih, pnl.omzet)}`,
              valueClass: pnl.labaBersih < 0 ? 'danger' : 'success',
            })}
          </div>

          <div class="card" style="margin-bottom:16px;">
            <div class="card-header">
              <div>
                <div class="card-title">Laporan Laba Rugi Reseller</div>
                <div class="card-desc">Periode ${rangeLabel} (reset otomatis jadi Rp0 di bulan berikutnya)</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <button type="button" class="btn btn-secondary btn-sm" id="rsl-pnl-add-exp">${icon('plus', 13)} Catat Pengeluaran</button>
                <span class="badge badge-primary">Margin: ${formatPercent(pnl.labaBersih, pnl.omzet)}</span>
              </div>
            </div>
            <div class="card-body">
              <table class="fin-table">
                <tbody>
                  <tr class="section-row"><td colspan="2">Pendapatan &amp; Modal Unit Terjual</td></tr>
                  <tr class="indent"><td>Omzet Penjualan Reseller (${pnl.unitCount} unit terjual)</td><td class="num"><strong>${formatIDR(pnl.omzet)}</strong></td></tr>
                  <tr class="indent"><td>- Akumulasi Harga Take (Supplier)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hppTake)}</td></tr>
                  <tr class="indent"><td>- Akumulasi Pajak (PJ)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hppPajak)}</td></tr>
                  <tr class="indent"><td>- Akumulasi Biaya Pengiriman (dibagi rata)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hppOngkir)}</td></tr>
                  <tr><td><strong>Keuntungan Kotor Jualan (Omzet - Modal HP)</strong></td><td class="num" style="font-weight:700;color:${pnl.labaKotor >= 0 ? 'var(--primary)' : 'var(--danger)'};">${pnl.labaKotor >= 0 ? '+' : ''}${formatIDR(pnl.labaKotor)}</td></tr>
                  <tr class="section-row"><td colspan="2">Pengeluaran Operasional Toko / Reseller</td></tr>
                  <tr class="indent"><td>- Total Pengeluaran (${pnl.expenseCount} transaksi)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.totalPengeluaran)}</td></tr>
                  ${catEntries
                    .map(
                      ([cat, amt]) =>
                        `<tr class="indent"><td style="padding-left:44px;color:var(--muted);font-size:12.5px;">· ${escapeHTML(cat)}</td><td class="num" style="color:var(--muted);font-size:12.5px;">${formatIDR(amt)}</td></tr>`
                    )
                    .join('')}
                  <tr class="total-row">
                    <td>Keuntungan Bersih Reseller</td>
                    <td class="num" style="font-size:16px;color:${pnl.labaBersih >= 0 ? 'var(--success)' : 'var(--danger)'};">${pnl.labaBersih >= 0 ? '+' : ''}${formatIDR(pnl.labaBersih)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Rincian Keuntungan per Unit Terjual (${pnl.rows.length})</div>
                <div class="card-desc">Perbandingan Harga Modal (Take + Pajak + Ongkir) vs Harga Jual per unit</div>
              </div>
            </div>
            ${
              pg.slice.length === 0
                ? emptyStateHTML('Belum ada unit terjual pada periode ini', 'Catat penjualan di menu Penjualan Barang untuk melihat rincian keuntungan.', 'trendingUp')
                : `<div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Tgl Jual</th>
                          <th>No. Resi &amp; Unit</th>
                          <th>Customer</th>
                          <th class="num">Take</th>
                          <th class="num">Pajak</th>
                          <th class="num">Ongkir</th>
                          <th class="num">Harga Modal</th>
                          <th class="num">Harga Jual</th>
                          <th class="num">Keuntungan</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${pg.slice
                          .map(
                            (x) => `<tr>
                              <td style="white-space:nowrap;">${x.order.tanggalJual ? formatDateID(x.order.tanggalJual) : '-'}</td>
                              <td>
                                <div style="font-weight:600;">${escapeHTML(x.order.tipeHp)} ${escapeHTML(x.order.kapasitas || '')}</div>
                                <div class="mono" style="font-size:11px;color:var(--muted);">Resi ${escapeHTML(getResiKey(x.order))} · IMEI ${escapeHTML(x.order.imei1 || '-')}</div>
                              </td>
                              <td>${escapeHTML(x.order.customerName || '-')}</td>
                              <td class="num">${formatIDR(x.order.hargaBeli)}</td>
                              <td class="num">${formatIDR(x.order.pajak)}</td>
                              <td class="num">${formatIDR(x.shipping)}</td>
                              <td class="num" style="font-weight:600;">${formatIDR(x.modal)}</td>
                              <td class="num" style="font-weight:700;">${formatIDR(x.jual)}</td>
                              <td class="num" style="font-weight:700;color:${x.profit >= 0 ? 'var(--success)' : 'var(--danger)'};">${x.profit >= 0 ? '+' : ''}${formatIDR(x.profit)}</td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                  ${renderPaginationBar(pg, { idPrefix: 'rsl-fin-pg', itemLabel: 'unit terjual' })}`
            }
          </div>
        `
        : `
          <div class="alert ${sisaKeuntunganPeriode >= 0 ? 'alert-success' : 'alert-danger'}" style="justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
            <div style="display:flex;gap:10px;align-items:center;">
              ${icon('trendingUp', 18)}
              <div>
                <strong>Sisa Keuntungan Periode Ini (${rangeLabel}):</strong>
                Untung Bersih <span class="num">${formatIDR(pnl.labaBersih)}</span> - Sudah Diambil <span class="num">${formatIDR(ditarikPeriode)}</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <strong class="num" style="font-size:17px;">${sisaKeuntunganPeriode >= 0 ? '+' : ''}${formatIDR(sisaKeuntunganPeriode)}</strong>
              <button type="button" class="btn btn-primary btn-sm" id="btn-rsl-withdraw-profit">${icon('wallet', 13)} Tarik Keuntungan</button>
            </div>
          </div>

          <div class="kpi-grid cols-4" style="margin-bottom:16px;">
            ${kpiTile({
              iconName: 'trendingUp',
              tone: pnl.labaBersih < 0 ? 'danger' : 'success',
              label: 'Keuntungan Bersih (Periode Ini)',
              value: `${pnl.labaBersih >= 0 ? '+' : ''}${formatIDR(pnl.labaBersih)}`,
              sub: `Reset ke Rp0 di bulan berikutnya`,
              valueClass: pnl.labaBersih < 0 ? 'danger' : 'success',
            })}
            ${kpiTile({
              iconName: 'wallet',
              tone: sisaKeuntunganPeriode < 0 ? 'danger' : 'success',
              label: 'Sisa Keuntungan Bisa Diambil',
              value: `${sisaKeuntunganPeriode >= 0 ? '+' : ''}${formatIDR(sisaKeuntunganPeriode)}`,
              sub: `Sudah diambil: ${formatIDR(ditarikPeriode)} (${withdrawalRows.length}x)`,
              valueClass: sisaKeuntunganPeriode < 0 ? 'danger' : 'success',
            })}
            ${kpiTile({
              iconName: 'box',
              tone: 'primary',
              label: 'Nilai Stok HP (Berjalan)',
              value: formatIDR(running.persediaanTotal),
              sub: `OTW: ${running.otwCount} unit · Di Toko: ${running.tokoCount} unit`,
            })}
            ${kpiTile({
              iconName: 'alertTriangle',
              tone: running.totalUtangPembelian > 0 ? 'danger' : 'success',
              label: 'Utang Pembelian (Berjalan)',
              value: formatIDR(running.totalUtangPembelian),
              sub: `Take: ${formatIDR(running.utangSupplier)} · PJ: ${formatIDR(running.utangPj)}`,
              valueClass: running.totalUtangPembelian > 0 ? 'danger' : 'success',
              actionAttr: `data-fin-goto="debts"`,
            })}
          </div>

          <div class="grid-2" style="margin-bottom:16px;">
            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">1. Keuntungan &amp; Penarikan (Periode Dipilih)</div>
                  <div class="card-desc">Hanya hitung ${rangeLabel}. Di bulan berikutnya otomatis mulai dari Rp0 lagi.</div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="rsl-neraca-exp-btn">${icon('receipt', 13)} Pengeluaran</button>
              </div>
              <div class="card-body">
                <table class="fin-table">
                  <tbody>
                    <tr><td>Uang Penjualan (${pnl.unitCount} unit laku)</td><td class="num"><strong>${formatIDR(pnl.omzet)}</strong></td></tr>
                    <tr class="indent"><td>- Modal Harga Take (unit laku)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hppTake)}</td></tr>
                    <tr class="indent"><td>- Modal Pajak (unit laku)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hppPajak)}</td></tr>
                    <tr class="indent"><td>- Modal Ongkir (unit laku)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hppOngkir)}</td></tr>
                    <tr><td><strong>Keuntungan Kotor Jualan</strong></td><td class="num" style="font-weight:700;color:${pnl.labaKotor >= 0 ? 'var(--primary)' : 'var(--danger)'};">${pnl.labaKotor >= 0 ? '+' : ''}${formatIDR(pnl.labaKotor)}</td></tr>
                    <tr class="indent"><td>- Pengeluaran Toko / Reseller (${pnl.expenseCount} transaksi)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.totalPengeluaran)}</td></tr>
                    <tr><td><strong>Keuntungan Bersih Periode Ini</strong></td><td class="num" style="font-weight:700;color:${pnl.labaBersih >= 0 ? 'var(--success)' : 'var(--danger)'};">${pnl.labaBersih >= 0 ? '+' : ''}${formatIDR(pnl.labaBersih)}</td></tr>
                    <tr class="indent"><td>- Sudah Diambil / Tarik Untung (${withdrawalRows.length} kali)</td><td class="num" style="color:var(--warning);">${formatIDR(-ditarikPeriode)}</td></tr>
                    <tr class="total-row">
                      <td>Sisa Keuntungan yang Bisa Diambil</td>
                      <td class="num" style="font-size:16px;color:${sisaKeuntunganPeriode >= 0 ? 'var(--success)' : 'var(--danger)'};">${sisaKeuntunganPeriode >= 0 ? '+' : ''}${formatIDR(sisaKeuntunganPeriode)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">2. Sisa Stok &amp; Utang Pembelian (Berjalan)</div>
                  <div class="card-desc">Mengikuti sisa akhir yang sedang berjalan sampai ${formatDateID(running.asOfDate)} (tidak reset ke Rp0).</div>
                </div>
              </div>
              <div class="card-body">
                <table class="fin-table">
                  <tbody>
                    ${
                      running.hasResellerAccounts
                        ? `<tr class="section-row"><td colspan="2">Saldo Kas &amp; Rekening Reseller (Berjalan)</td></tr>
                           <tr class="indent"><td>Total Saldo Kas &amp; Rekening Reseller</td><td class="num"><strong>${formatIDR(running.kasDanRekeningReseller)}</strong></td></tr>
                           ${
                             running.remainingLoan > 0
                               ? `<tr class="indent"><td>Sisa Pinjaman Saldo Reseller</td><td class="num" style="color:var(--warning);">${formatIDR(running.remainingLoan)}</td></tr>`
                               : ''
                           }`
                        : ''
                    }
                    <tr class="section-row"><td colspan="2">Barang HP Belum Terjual (Berjalan)</td></tr>
                    <tr class="indent"><td>Stok OTW (${running.otwCount} unit di jalan)</td><td class="num">${formatIDR(running.persediaanOtw)}</td></tr>
                    <tr class="indent"><td>Stok di Toko (${running.tokoCount} unit)</td><td class="num">${formatIDR(running.persediaanToko)}</td></tr>
                    <tr><td><strong>Total Nilai Stok Belum Laku</strong></td><td class="num"><strong>${formatIDR(running.persediaanTotal)}</strong></td></tr>
                    <tr class="section-row"><td colspan="2">Sisa Utang Pembelian (Berjalan)</td></tr>
                    <tr class="indent"><td>Sisa Utang Supplier (Harga Take)</td><td class="num" style="color:${running.utangSupplier > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(running.utangSupplier)}</td></tr>
                    <tr class="indent"><td>Sisa Utang PJ (Pajak)</td><td class="num" style="color:${running.utangPj > 0 ? 'var(--warning)' : 'var(--success)'};">${formatIDR(running.utangPj)}</td></tr>
                    <tr class="total-row">
                      <td>Total Sisa Utang Pembelian</td>
                      <td class="num" style="font-size:15px;color:${running.totalUtangPembelian > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(running.totalUtangPembelian)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Riwayat Tarik Keuntungan Periode Ini (${withdrawalRows.length})</div>
                <div class="card-desc">Penarikan keuntungan pada ${rangeLabel} (otomatis mengurangi Sisa Keuntungan Periode Ini)</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-rsl-withdraw-profit-2">${icon('plus', 13)} Tarik Keuntungan</button>
            </div>
            ${
              withdrawalRows.length === 0
                ? emptyStateHTML('Belum ada penarikan keuntungan pada periode ini', 'Klik "Tarik Keuntungan" saat kamu mengambil sebagian atau seluruh keuntungan bersih periode ini.', 'wallet')
                : `<div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Tanggal Tarik</th>
                          <th class="num">Nominal Diambil</th>
                          <th>Metode</th>
                          <th>Catatan</th>
                          <th class="col-actions">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${withdrawalRows
                          .map(
                            (w) => `<tr>
                              <td style="white-space:nowrap;font-weight:600;">${formatDateID(w.withdrawalDate)}</td>
                              <td class="num" style="font-weight:700;color:var(--warning);">-${formatIDR(w.amount)}</td>
                              <td>${escapeHTML(w.paymentMethod || '-')}</td>
                              <td style="color:var(--muted);font-size:12.5px;">${escapeHTML(w.notes || '-')}</td>
                              <td class="col-actions">
                                <div class="action-group">
                                  <button type="button" class="act-btn act-icon act-edit" data-rsl-wd-edit="${w.id}" title="Edit Penarikan">${icon('edit', 14)}</button>
                                  <button type="button" class="act-btn act-icon act-danger" data-rsl-wd-del="${w.id}" title="Hapus Penarikan">${icon('trash', 14)}</button>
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
        `
    }
  `;

  container.querySelectorAll('[data-fin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      financeView.tab = btn.dataset.finTab;
      renderResellerFinancePage(container, ctx);
    });
  });

  container.querySelectorAll('[data-rsl-month]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.rslMonth;
      if (m === 'all') {
        financeView.startDate = '';
        financeView.endDate = '';
      } else {
        const r = getResellerMonthRange(Number(m || 0));
        financeView.startDate = r.startDate;
        financeView.endDate = r.endDate;
      }
      financeView.page = 1;
      renderResellerFinancePage(container, ctx);
    });
  });

  container.querySelectorAll('[data-fin-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reseller', btn.dataset.finGoto));
  });
  container.querySelector('#rsl-pnl-add-exp')?.addEventListener('click', () => openResellerExpenseModal(engine));
  container.querySelector('#rsl-neraca-exp-btn')?.addEventListener('click', () => navigate('reseller', 'expenses'));

  container.querySelector('#rsl-fin-pdf-btn')?.addEventListener('click', () => {
    try {
      const res = generateResellerFinancePDF({
        engine,
        mode: activeTab,
        startDate: financeView.startDate,
        endDate: financeView.endDate,
        asOfDate: financeView.endDate || todayWIB(),
      });
      showToast(`Laporan PDF Reseller (${res.pageCount} halaman) berhasil diunduh: ${res.filename}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#rsl-fin-start')?.addEventListener('change', (e) => {
    financeView.startDate = e.target.value;
    financeView.page = 1;
    renderResellerFinancePage(container, ctx);
  });
  container.querySelector('#rsl-fin-end')?.addEventListener('change', (e) => {
    financeView.endDate = e.target.value;
    financeView.page = 1;
    renderResellerFinancePage(container, ctx);
  });
  container.querySelector('#rsl-fin-clear')?.addEventListener('click', () => {
    financeView.startDate = '';
    financeView.endDate = '';
    financeView.page = 1;
    renderResellerFinancePage(container, ctx);
  });

  bindPaginationBar(container, 'rsl-fin-pg', pg, (nextPage) => {
    financeView.page = nextPage;
    renderResellerFinancePage(container, ctx);
  });

  const openWithdraw = () => openResellerWithdrawModal(engine, sisaKeuntunganPeriode);
  container.querySelector('#btn-rsl-withdraw-profit')?.addEventListener('click', openWithdraw);
  container.querySelector('#btn-rsl-withdraw-profit-2')?.addEventListener('click', openWithdraw);
  container.querySelectorAll('[data-rsl-wd-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openResellerWithdrawModal(engine, sisaKeuntunganPeriode, btn.dataset.rslWdEdit));
  });
  container.querySelectorAll('[data-rsl-wd-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = (engine.state.resellerWithdrawals || []).find((x) => x.id === btn.dataset.rslWdDel);
      if (!w) return;
      openConfirmDialog({
        title: `Hapus Penarikan ${formatIDR(w.amount)}?`,
        message: `Penarikan tanggal ${formatDateID(w.withdrawalDate)} akan dihapus dan sisa keuntungan yang bisa ditarik akan kembali bertambah.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerWithdrawal(w.id);
            showToast('Penarikan keuntungan dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openResellerWithdrawModal(engine, currentRemainingProfit = 0, editId = null) {
  const existing = editId ? (engine.state.resellerWithdrawals || []).find((x) => x.id === editId) : null;
  const payMethods = getPaymentMethodOptions(engine);
  const effectiveMax = currentRemainingProfit + (existing?.amount || 0);

  openModal({
    title: existing ? 'Edit Penarikan Keuntungan Reseller' : 'Tarik Keuntungan Bersih Reseller',
    size: 'sm',
    bodyHTML: `
      <form id="rsl-withdraw-form" class="form-grid">
        <div class="form-field full">
          <div class="summary-box" style="margin-top:0;">
            <div>
              <div class="summary-item-label">Sisa Keuntungan Tersedia</div>
              <div class="summary-item-val num" style="color:${effectiveMax >= 0 ? 'var(--success)' : 'var(--danger)'};">${effectiveMax >= 0 ? '+' : ''}${formatIDR(effectiveMax)}</div>
            </div>
          </div>
        </div>
        <div class="form-field full">
          <label>Tanggal Penarikan <span class="req">*</span></label>
          <input class="input" type="date" name="withdrawalDate" value="${escapeHTML(existing?.withdrawalDate || todayWIB())}" required />
        </div>
        <div class="form-field full">
          <label>Nominal Ditarik (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="rsl-wd-amt" inputmode="numeric" value="${existing ? formatIDRInput(existing.amount) : ''}" placeholder="Contoh: 1.000.000" required />
          ${
            effectiveMax > 0
              ? `<span class="field-hint"><button type="button" class="btn btn-ghost btn-sm" id="rsl-wd-fill-all" style="padding:2px 6px;">Tarik Semua (${formatIDR(effectiveMax)})</button></span>`
              : ''
          }
        </div>
        <div class="form-field full">
          <label>Metode Penarikan</label>
          ${renderCombobox({ name: 'paymentMethod', value: existing?.paymentMethod || payMethods[0] || 'Transfer Bank', options: payMethods })}
        </div>
        ${renderResellerAccountField(engine, { name: 'accountId', value: existing?.accountId || '', label: 'Ambil dari Rekening Reseller', full: true })}
        <div class="form-field full">
          <label>Catatan</label>
          <input class="input" name="notes" value="${escapeHTML(existing?.notes || '')}" placeholder="Contoh: Ambil keuntungan pribadi" />
        </div>
        <div class="form-field full">
          <div id="rsl-wd-preview" class="field-hint" style="font-weight:600;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-withdraw-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Penarikan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const amtInp = panel.querySelector('#rsl-wd-amt');
      const prevEl = panel.querySelector('#rsl-wd-preview');
      const refresh = () => {
        const amt = parseIDR(amtInp?.value);
        const after = effectiveMax - amt;
        if (prevEl) {
          prevEl.innerHTML =
            amt > 0
              ? `Setelah ditarik ${formatIDR(amt)}, sisa keuntungan bersih menjadi <strong class="num" style="color:${after >= 0 ? 'var(--success)' : 'var(--danger)'};">${after >= 0 ? '+' : ''}${formatIDR(after)}</strong>.`
              : '';
        }
      };
      amtInp?.addEventListener('input', refresh);
      panel.querySelector('#rsl-wd-fill-all')?.addEventListener('click', () => {
        if (amtInp) amtInp.value = formatIDRInput(effectiveMax);
        refresh();
      });
      refresh();

      panel.querySelector('#rsl-withdraw-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        try {
          if (existing) {
            engine.updateResellerWithdrawal(existing.id, {
              withdrawalDate: fd.get('withdrawalDate'),
              amount,
              paymentMethod: fd.get('paymentMethod'),
              accountId: fd.get('accountId') || '',
              notes: fd.get('notes'),
            });
            showToast('Penarikan keuntungan diperbarui');
          } else {
            engine.recordResellerWithdrawal({
              withdrawalDate: fd.get('withdrawalDate'),
              amount,
              paymentMethod: fd.get('paymentMethod'),
              accountId: fd.get('accountId') || '',
              notes: fd.get('notes'),
            });
            showToast(`Penarikan keuntungan ${formatIDR(amount)} berhasil dicatat`);
          }
          closeModal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ============================================================================
// 7. REKAP & LAPORAN RESELLER
// ============================================================================
function renderResellerSummary(container, ctx, allOrders) {
  const { engine } = ctx;
  const scoped = allOrders.filter((r) => matchesDateRange(r, summaryFilter.dateFrom, summaryFilter.dateTo));

  const groupBy = (keyFn, fallback) => {
    const map = new Map();
    for (const r of scoped) {
      const k = String(keyFn(r) || '').trim() || fallback;
      const cur = map.get(k) || {
        name: k,
        qty: 0,
        otwQty: 0,
        arrivedQty: 0,
        soldQty: 0,
        take: 0,
        pajak: 0,
        shipping: 0,
        modal: 0,
        jual: 0,
        profit: 0,
      };
      const modal = getHargaModal(r);
      const shipping = getBiayaPengiriman(r);
      cur.qty += 1;
      if (r.sold) cur.soldQty += 1;
      else if (r.arrivedAtStore) cur.arrivedQty += 1;
      else cur.otwQty += 1;
      cur.take += r.hargaBeli || 0;
      cur.pajak += r.pajak || 0;
      cur.shipping += shipping;
      cur.modal += modal;
      if (r.sold && r.hargaJual > 0) {
        cur.jual += r.hargaJual;
        cur.profit += r.hargaJual - modal;
      }
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty || b.modal - a.modal);
  };

  const byTipper = groupBy((r) => r.namaTipper, 'Tipper Belum Diisi');
  const byPj = groupBy((r) => r.pj, 'PJ Belum Diisi');
  const bySupplier = groupBy((r) => r.namaSeller, 'Supplier Belum Diisi');
  const byBuyer = groupBy((r) => r.customerName, 'Belum Terjual').filter((x) => x.name !== 'Belum Terjual');

  const totalTake = scoped.reduce((s, r) => s + (r.hargaBeli || 0), 0);
  const totalPajak = scoped.reduce((s, r) => s + (r.pajak || 0), 0);
  const totalShipping = scoped.reduce((s, r) => s + getBiayaPengiriman(r), 0);
  const totalModal = scoped.reduce((s, r) => s + getHargaModal(r), 0);
  const totalOmzet = scoped.filter((r) => r.sold).reduce((s, r) => s + (r.hargaJual || 0), 0);
  const totalProfit = scoped.filter((r) => r.sold).reduce((s, r) => s + ((r.hargaJual || 0) - getHargaModal(r)), 0);

  const renderGroupCard = (title, desc, rows) => `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">${title} (${rows.length})</div>
          <div class="card-desc">${desc}</div>
        </div>
      </div>
      ${
        rows.length === 0
          ? emptyStateHTML('Belum ada data rekap', 'Tambahkan list barang atau ubah rentang tanggal.', 'barChart')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th class="num">Qty (OTW/Toko/Laku)</th>
                    <th class="num">Akum. Take</th>
                    <th class="num">Akum. Pajak</th>
                    <th class="num">Ongkir</th>
                    <th class="num">Harga Modal</th>
                    <th class="num">Omzet Jual</th>
                    <th class="num">Keuntungan</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map(
                      (x) => `<tr>
                        <td><strong>${escapeHTML(x.name)}</strong></td>
                        <td class="num">${x.qty} <span style="font-size:11px;color:var(--muted);">(${x.otwQty}/${x.arrivedQty}/${x.soldQty})</span></td>
                        <td class="num">${formatIDR(x.take)}</td>
                        <td class="num">${formatIDR(x.pajak)}</td>
                        <td class="num">${formatIDR(x.shipping)}</td>
                        <td class="num" style="font-weight:700;">${formatIDR(x.modal)}</td>
                        <td class="num">${x.jual > 0 ? formatIDR(x.jual) : '-'}</td>
                        <td class="num" style="font-weight:700;color:${x.profit >= 0 ? 'var(--success)' : 'var(--danger)'};">${x.jual > 0 ? formatIDR(x.profit) : '-'}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    </div>
  `;

  container.innerHTML = `
    <div class="rsl-summary-head">
      <div>
        <div class="card-title" style="font-size:16px;">Rekap Tipper, PJ, Supplier &amp; Customer</div>
        <div class="card-desc">Akumulasi Harga Take, Pajak, Biaya Pengiriman, Harga Modal, dan realisasi keuntungan.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <div class="rsl-date-bar">
          ${icon('calendar', 14)}
          <input type="date" id="rsl-sum-from" aria-label="Dari tanggal" value="${escapeHTML(summaryFilter.dateFrom)}" />
          <span>s/d</span>
          <input type="date" id="rsl-sum-to" aria-label="Sampai tanggal" value="${escapeHTML(summaryFilter.dateTo)}" />
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="rsl-sum-pdf">${icon('fileText', 14)} Download PDF</button>
        <button type="button" class="btn btn-secondary btn-sm" id="rsl-sum-export">${icon('download', 14)} Ekspor CSV</button>
        <button type="button" class="btn btn-primary btn-sm" id="rsl-sum-add">${icon('plus', 14)} Input List Barang</button>
      </div>
    </div>

    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      ${kpiTile({ iconName: 'box', tone: 'neutral', label: 'Akumulasi Harga Take', value: formatIDR(totalTake), sub: `${scoped.length} unit tercatat` })}
      ${kpiTile({ iconName: 'receipt', tone: 'primary', label: 'Akumulasi Pajak', value: formatIDR(totalPajak), sub: `Total Ongkir: ${formatIDR(totalShipping)}` })}
      ${kpiTile({ iconName: 'wallet', tone: 'neutral', label: 'Total Harga Modal', value: formatIDR(totalModal), sub: 'Take + Pajak + Biaya Pengiriman' })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: totalProfit < 0 ? 'danger' : 'success',
        label: 'Total Keuntungan',
        value: formatIDR(totalProfit),
        sub: `Omzet: ${formatIDR(totalOmzet)} (${formatPercent(totalProfit, totalOmzet)})`,
        valueClass: totalProfit < 0 ? 'danger' : 'success',
      })}
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header"><div><div class="card-title">Distribusi Unit per Supplier</div><div class="card-desc">Volume unit &amp; akumulasi Harga Take</div></div></div>
        <div class="card-body">
          ${renderHorizontalBars(bySupplier, {
            labelKey: 'name',
            valueKey: 'qty',
            color: 'var(--primary)',
            subFormatter: (x) => `${x.qty} unit · Take ${formatIDR(x.take)}`,
          })}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div><div class="card-title">Distribusi Pajak per PJ</div><div class="card-desc">Akumulasi pajak per penanggung jawab</div></div></div>
        <div class="card-body">
          ${renderHorizontalBars(byPj, {
            labelKey: 'name',
            valueKey: 'pajak',
            color: 'var(--success)',
            subFormatter: (x) => `${x.qty} unit · Pajak ${formatIDR(x.pajak)}`,
          })}
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:16px;">
      ${renderGroupCard('Rekap per Supplier (Harga Take)', 'Akumulasi unit, Harga Take, dan modal dari setiap supplier.', bySupplier)}
      ${renderGroupCard('Rekap per PJ (Akumulasi Pajak)', 'Akumulasi unit dan total pajak per penanggung jawab.', byPj)}
      ${renderGroupCard('Rekap per Pembawa (Tipper)', 'Daftar jumlah unit & modal yang dibawa oleh setiap tipper.', byTipper)}
      ${renderGroupCard('Rekap per Customer / Pembeli', 'Unit yang sudah dijual ke setiap customer beserta keuntungannya.', byBuyer)}
    </div>
  `;

  container.querySelector('#rsl-sum-add')?.addEventListener('click', () => openInputListModal(engine));
  container.querySelector('#rsl-sum-from')?.addEventListener('change', (e) => {
    summaryFilter.dateFrom = e.target.value;
    renderResellerSummary(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sum-to')?.addEventListener('change', (e) => {
    summaryFilter.dateTo = e.target.value;
    renderResellerSummary(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sum-pdf')?.addEventListener('click', () => {
    generateResellerReportPDF({
      engine,
      rows: scoped,
      startDate: summaryFilter.dateFrom,
      endDate: summaryFilter.dateTo,
      scopeLabel: 'Rekap Reseller (Modal, Utang & Penjualan)',
    });
    showToast(`Laporan PDF Reseller (${scoped.length} unit) berhasil diunduh`);
  });
  container.querySelector('#rsl-sum-export')?.addEventListener('click', () => {
    exportResellerCSV(scoped, `istock-reseller-rekap-${todayWIB()}.csv`);
    showToast('Seluruh data Reseller diekspor ke CSV');
  });
}

// ============================================================================
// SHARED TABLE ROW EVENT WIRING
// ============================================================================
function wireResiArrivalTriggers(container, engine) {
  container.querySelectorAll('[data-rsl-open-resi-arrive]').forEach((cb) => {
    cb.addEventListener('change', () => {
      // Keep current visual state until modal saves, then open Per-Resi Arrival & IMEI modal
      cb.checked = !cb.checked;
      openResiArrivalModal(cb.dataset.rslOpenResiArrive, engine);
    });
  });

  container.querySelectorAll('[data-rsl-open-resi-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openResiArrivalModal(btn.dataset.rslOpenResiBtn, engine);
    });
  });
}

function wireUnitRowActions(container, engine, navigate) {
  const allOrders = engine.state.resellerOrders || [];

  container.querySelectorAll('[data-rsl-edit-ship]').forEach((btn) => {
    btn.addEventListener('click', () => openEditBatchShippingModal(btn.dataset.rslEditShip, engine));
  });
  container.querySelectorAll('[data-rsl-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openResellerUnitDetailModal(btn.dataset.rslDetail, engine));
  });
  container.querySelectorAll('[data-rsl-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerModal(btn.dataset.rslEdit, engine));
  });
  container.querySelectorAll('[data-rsl-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (navigate) navigate('reseller', 'sales', { preselectUnitId: btn.dataset.rslSell });
      else openCreateResellerSaleModal(engine, btn.dataset.rslSell);
    });
  });
  container.querySelectorAll('[data-rsl-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = allOrders.find((x) => x.id === btn.dataset.rslDel);
      if (!r) return;
      openConfirmDialog({
        title: `Hapus Unit ${r.orderCode}?`,
        message: `Baris ${r.tipeHp} ${r.kapasitas || ''} (Resi: ${getResiKey(r)}) akan dihapus permanen.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerOrder(r.id);
            showToast(`Data ${r.orderCode} dihapus`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

// ============================================================================
// MODALS
// ============================================================================

/**
 * Modal 1: Input List Barang - Multi-Card Pengiriman!
 * - Each Card Pengiriman contains BOTH Info Pengiriman (No. Resi, Tipper, PJ, Supplier, Tgl Kirim, Biaya Pengiriman)
 *   AND Daftar Unit HP inside 1 Card.
 * - Clicking "+ Tambah Card Pengiriman Baru" adds another full card where No. Resi can pick from existing Resis
 *   (including resis typed in earlier cards above it!) or type a brand new No. Resi.
 * - Debt to Supplier (Harga Take) & PJ (Pajak) is 100% automatic (no manual checkboxes).
 */
function openInputListModal(engine) {
  const models = engine.state.productModels.filter((m) => m.isActive).map((m) => m.name);
  const colors = (engine.state.iphoneColors || []).filter((c) => c.isActive).map((c) => ({ label: c.name, value: c.name, hex: c.hex }));
  const supplierOptions = getSupplierOptions(engine);
  const pjOptions = getPjOptions(engine);
  const tipperOptions = getTipperOptions(engine);
  const dbResiMap = getExistingResiMap(engine);
  const activeResellerAccounts = (engine.state.resellerAccounts || []).filter((a) => a.isActive);

  const buildResiOptions = (extraResis = []) => {
    const seen = new Set();
    const out = [];
    for (const r of extraResis) {
      const clean = String(r.value || '').trim();
      if (!clean || seen.has(clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      out.push({ label: clean, value: clean, sub: r.sub || 'Card di atas' });
    }
    for (const g of dbResiMap.values()) {
      if (seen.has(g.noResi.toLowerCase())) continue;
      seen.add(g.noResi.toLowerCase());
      out.push({
        label: g.noResi,
        value: g.noResi,
        sub: `${g.unitCount} HP · Ongkir ${formatIDR(g.shippingTotal)}`,
      });
    }
    return out;
  };

  const makeUnitRowHTML = (seed = {}) => `
    <div class="rsl-unit-row-box" data-unit-row>
      <div class="rsl-unit-row-head">
        <span class="rsl-unit-num" data-unit-num>Unit #1</span>
        <span class="rsl-unit-subtotal num" data-unit-modal>Harga Modal: Rp0</span>
        <div style="margin-left:auto;display:inline-flex;gap:6px;">
          <button type="button" class="btn btn-secondary btn-sm" data-dup-unit style="height:26px;padding:0 9px;font-size:11px;">${icon('plus', 11)} Duplikat</button>
          <button type="button" class="act-btn act-icon act-danger" data-rem-unit title="Hapus Unit" style="width:26px;height:26px;">${icon('trash', 12)}</button>
        </div>
      </div>
      <div class="form-grid cols-3" style="margin-bottom:10px;">
        <div class="form-field">
          <label>Tipe HP <span class="req">*</span></label>
          ${renderCombobox({ name: 'u_tipeHp', value: seed.tipeHp || '', placeholder: 'Pilih atau ketik tipe HP...', options: models, required: true })}
        </div>
        <div class="form-field">
          <label>Kapasitas</label>
          <select class="input" name="u_kapasitas">
            ${getStorageOptions(engine).map((s) => `<option value="${escapeHTML(s)}" ${(seed.kapasitas || '256 GB') === s ? 'selected' : ''}>${escapeHTML(s)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Warna</label>
          ${renderCombobox({ name: 'u_warna', value: seed.warna || '', placeholder: 'Pilih atau ketik warna...', options: colors })}
        </div>
      </div>
      <div class="form-grid cols-4">
        <div class="form-field">
          <label>Harga Take (IDR)</label>
          <input class="input num" name="u_hargaTake" inputmode="numeric" value="${seed.hargaBeli ? formatIDRInput(seed.hargaBeli) : ''}" placeholder="15.000.000" />
        </div>
        <div class="form-field">
          <label>Pajak (IDR)</label>
          <input class="input num" name="u_pajak" inputmode="numeric" value="${seed.pajak ? formatIDRInput(seed.pajak) : ''}" placeholder="1.200.000" />
        </div>
        <div class="form-field">
          <label>Ongkir / Unit</label>
          <input class="input num" name="u_shipShare" readonly tabindex="-1" value="Rp0" style="background:var(--surface-tray);color:var(--muted);" />
        </div>
        <div class="form-field">
          <label>Harga Modal</label>
          <input class="input num" name="u_modal" readonly tabindex="-1" value="Rp0" style="background:var(--tint);color:var(--primary);font-weight:700;" />
        </div>
      </div>
    </div>
  `;

  const makeShipCardHTML = (cardIdx, resiOptions = []) => `
    <div class="rsl-ship-card" data-ship-card="${cardIdx}">
      <div class="rsl-ship-card-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="rsl-unit-num" data-card-title>Card Pengiriman #${cardIdx + 1}</span>
          <span class="badge badge-info" data-card-resi-badge>Resi Baru</span>
          <span class="rsl-unit-subtotal num" data-card-subtotal>1 unit · Modal Rp0</span>
        </div>
        <button type="button" class="act-btn act-icon act-danger" data-remove-card title="Hapus Card Pengiriman">${icon('trash', 13)}</button>
      </div>

      <div class="rsl-ship-card-body">
        <div class="rsl-sub-label">A. Info Pengiriman &amp; No. Resi</div>
        <div class="form-grid cols-3" style="margin-bottom:14px;">
          <div class="form-field">
            <label>No. Resi <span class="req">*</span></label>
            ${renderCombobox({
              name: 'c_noResi',
              placeholder: 'Pilih resi yang sudah ada atau ketik baru...',
              options: resiOptions,
              inputClass: 'mono',
              required: true,
            })}
            <span class="field-hint" data-card-resi-hint>Ketik resi baru atau pilih resi yang sudah ada</span>
          </div>
          <div class="form-field">
            <label>Tipper / Pembawa HP <span class="req">*</span></label>
            ${renderCombobox({ name: 'c_namaTipper', placeholder: 'Pilih atau ketik pembawa...', options: tipperOptions, required: true })}
          </div>
          <div class="form-field">
            <label>Tanggal Kirim</label>
            <input class="input" type="date" name="c_tanggalKirim" value="${todayWIB()}" />
          </div>
          <div class="form-field">
            <label>Supplier (Otomatis Utang dari Take)</label>
            ${renderCombobox({ name: 'c_namaSeller', placeholder: 'Pilih atau ketik supplier...', options: supplierOptions })}
          </div>
          <div class="form-field">
            <label>PJ (Otomatis Utang dari Pajak)</label>
            ${renderCombobox({ name: 'c_pj', placeholder: 'Pilih atau ketik PJ...', options: pjOptions })}
          </div>
          <div class="form-field">
            <label>Biaya Pengiriman Total (1 Resi)</label>
            <input class="input num" name="c_shipping" inputmode="numeric" placeholder="Misal: 100.000 (dibagi rata)" />
            <span class="field-hint" data-card-ship-hint>Dibagi rata ke seluruh HP pada No. Resi ini</span>
          </div>
          ${
            activeResellerAccounts.length > 0
              ? `<div class="form-field">
                  <label>Bayar Ongkir dari Rekening (Opsional)</label>
                  <select class="input" name="c_shippingAccountId">
                    <option value="">Bayar Nanti (Belum Dipotong Rekening)</option>
                    ${activeResellerAccounts
                      .map(
                        (a) =>
                          `<option value="${a.id}">${escapeHTML(a.name)} (${formatIDR(engine.getResellerAccountBalance(a.id))})</option>`
                      )
                      .join('')}
                  </select>
                  <span class="field-hint" data-card-ship-acc-hint>Pilih rekening jika ongkir langsung dibayar sekarang</span>
                </div>`
              : ''
          }
          <div class="form-field ${activeResellerAccounts.length > 0 ? '' : 'full'}" ${activeResellerAccounts.length > 0 ? 'style="grid-column:span 2;"' : ''}>
            <label>Keterangan Pengiriman (Opsional)</label>
            <input class="input" name="c_keterangan" placeholder="Catatan pengiriman..." />
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
          <div class="rsl-sub-label" style="margin:0;">B. Daftar Unit HP di Card Ini</div>
          <button type="button" class="btn btn-secondary btn-sm" data-add-unit style="height:28px;padding:0 10px;font-size:11.5px;">${icon('plus', 12)} Tambah Unit</button>
        </div>
        <div class="rsl-unit-cards-list" data-units-wrap>${makeUnitRowHTML()}</div>
      </div>
    </div>
  `;

  openModal({
    title: 'Input List Barang Reseller (Per Card Pengiriman & No. Resi)',
    size: 'lg',
    bodyHTML: `
      <form id="rsl-shipments-form">
        <div class="alert alert-info" style="margin-bottom:14px;">
          ${icon('truck', 16)}
          <div>
            Setiap Card berisi <strong>Info Pengiriman + Daftar Unit</strong>. Di <strong>No. Resi</strong>, Anda bisa memilih resi yang sudah ada (termasuk dari Card di atasnya) atau ketik resi baru. <strong>Utang Supplier (Take)</strong> &amp; <strong>Utang PJ (Pajak)</strong> tercatat otomatis.
          </div>
        </div>

        <div id="rsl-ship-cards-wrap" style="display:flex;flex-direction:column;gap:14px;">
          ${makeShipCardHTML(0, buildResiOptions())}
        </div>

        <div style="margin-top:12px;">
          <button type="button" class="btn btn-secondary" id="btn-add-ship-card" style="width:100%;border-style:dashed;">
            ${icon('plus', 15)} Tambah Card Pengiriman Baru (Info Pengiriman + Daftar Unit)
          </button>
        </div>

        <div id="rsl-shipments-summary" class="summary-box"></div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-shipments-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      const cardsWrap = panel.querySelector('#rsl-ship-cards-wrap');
      const summaryBox = panel.querySelector('#rsl-shipments-summary');
      let cardCounter = 1;

      const readUnitRow = (rowEl) => {
        const get = (n) => rowEl.querySelector(`[name="${n}"]`)?.value || '';
        return {
          tipeHp: get('u_tipeHp').trim(),
          kapasitas: get('u_kapasitas'),
          warna: get('u_warna').trim(),
          hargaBeli: parseIDR(get('u_hargaTake')),
          pajak: parseIDR(get('u_pajak')),
        };
      };

      const syncAllCards = () => {
        const cardEls = [...cardsWrap.querySelectorAll('[data-ship-card]')];

        // 1. Collect all typed resis across cards & update every card's No. Resi combobox options dynamically
        const earlierResiList = [];
        const resiOwnerMap = new Map(); // normResi -> { ownerIdx, shipTotal, newUnitCount, dbExistingCount }

        cardEls.forEach((cardEl, idx) => {
          const resiInput = cardEl.querySelector('[name="c_noResi"]');
          const resiWrap = resiInput?.closest('[data-combobox="1"]');
          if (resiWrap) {
            const opts = buildResiOptions(earlierResiList);
            resiWrap.dataset.options = encodeURIComponent(JSON.stringify(opts));
          }

          const resiVal = String(resiInput?.value || '').trim();
          const norm = resiVal.toLowerCase();
          const unitRows = [...cardEl.querySelectorAll('[data-unit-row]')];
          const shipInp = cardEl.querySelector('[name="c_shipping"]');

          if (resiVal) {
            earlierResiList.push({ value: resiVal, sub: `Ikut Card #${idx + 1} di atas` });
          }

          const key = norm || `__new_card_${idx}`;
          const dbInfo = norm ? dbResiMap.get(norm) : null;
          if (!resiOwnerMap.has(key)) {
            const shipTotal = parseIDR(shipInp?.value);
            resiOwnerMap.set(key, {
              ownerIdx: idx,
              resiDisplay: resiVal || `(Card #${idx + 1})`,
              shipTotal,
              newUnitCount: unitRows.length,
              dbExistingCount: dbInfo ? dbInfo.unitCount : 0,
              isDbExisting: Boolean(dbInfo),
            });
          } else {
            resiOwnerMap.get(key).newUnitCount += unitRows.length;
          }
        });

        // 2. Compute per-unit shipping share & Harga Modal for every card
        let grandUnits = 0;
        let grandTake = 0;
        let grandPajak = 0;
        let grandModal = 0;
        const collectedCards = [];

        cardEls.forEach((cardEl, idx) => {
          const titleEl = cardEl.querySelector('[data-card-title]');
          const badgeEl = cardEl.querySelector('[data-card-resi-badge]');
          const resiHint = cardEl.querySelector('[data-card-resi-hint]');
          const shipHint = cardEl.querySelector('[data-card-ship-hint]');
          const subEl = cardEl.querySelector('[data-card-subtotal]');
          const resiInp = cardEl.querySelector('[name="c_noResi"]');
          const shipInp = cardEl.querySelector('[name="c_shipping"]');
          if (titleEl) titleEl.textContent = `Card Pengiriman #${idx + 1}`;

          const resiVal = String(resiInp?.value || '').trim();
          const norm = resiVal.toLowerCase();
          const key = norm || `__new_card_${idx}`;
          const groupInfo = resiOwnerMap.get(key);
          const isJoiningCardAbove = groupInfo && groupInfo.ownerIdx !== idx;
          const isJoiningDb = Boolean(groupInfo?.isDbExisting && !isJoiningCardAbove);

          if (badgeEl) {
            if (isJoiningCardAbove) {
              badgeEl.className = 'badge badge-primary';
              badgeEl.textContent = `Ikut Resi Card #${groupInfo.ownerIdx + 1}`;
            } else if (isJoiningDb) {
              badgeEl.className = 'badge badge-success';
              badgeEl.textContent = `Gabung Resi Existing (${groupInfo.dbExistingCount} HP)`;
            } else {
              badgeEl.className = 'badge badge-info';
              badgeEl.textContent = 'Resi Baru';
            }
          }

          if (shipInp) {
            shipInp.disabled = Boolean(isJoiningCardAbove);
            if (isJoiningCardAbove) {
              shipInp.placeholder = `Ikut ongkir Card #${groupInfo.ownerIdx + 1}`;
            } else {
              shipInp.placeholder = 'Misal: 100.000 (dibagi rata)';
            }
          }
          const shipAccInp = cardEl.querySelector('[name="c_shippingAccountId"]');
          if (shipAccInp) {
            shipAccInp.disabled = Boolean(isJoiningCardAbove);
            if (isJoiningCardAbove) shipAccInp.value = '';
          }

          const totalHpInResi = (groupInfo?.dbExistingCount || 0) + (groupInfo?.newUnitCount || 1);
          const resiShipTotal = groupInfo?.shipTotal || 0;
          const perUnitShare = totalHpInResi > 0 ? Math.floor(resiShipTotal / totalHpInResi) : 0;

          if (resiHint) {
            if (isJoiningCardAbove) {
              resiHint.textContent = `Gabung ke No. Resi ${resiVal} (Card #${groupInfo.ownerIdx + 1}) - total ${totalHpInResi} HP`;
            } else if (isJoiningDb) {
              resiHint.textContent = `Resi sudah ada (${groupInfo.dbExistingCount} HP) + ${groupInfo.newUnitCount} HP baru = ${totalHpInResi} HP`;
            } else {
              resiHint.textContent = 'Ketik No. Resi baru atau pilih resi yang sudah ada';
            }
          }

          if (shipHint) {
            if (isJoiningCardAbove) {
              shipHint.textContent = `Ikut ongkir Card #${groupInfo.ownerIdx + 1}: ${formatIDR(resiShipTotal)} ÷ ${totalHpInResi} HP = ${formatIDR(perUnitShare)}/HP`;
            } else if (resiShipTotal > 0) {
              shipHint.textContent = `${formatIDR(resiShipTotal)} ÷ ${totalHpInResi} HP = ${formatIDR(perUnitShare)} / unit`;
            } else {
              shipHint.textContent = 'Dibagi rata ke seluruh HP pada No. Resi ini';
            }
          }

          const unitRows = [...cardEl.querySelectorAll('[data-unit-row]')];
          let cardModal = 0;
          const items = unitRows.map((uEl, uIdx) => {
            const u = readUnitRow(uEl);
            const modal = u.hargaBeli + u.pajak + perUnitShare;
            const numEl = uEl.querySelector('[data-unit-num]');
            const modLbl = uEl.querySelector('[data-unit-modal]');
            const shInp = uEl.querySelector('[name="u_shipShare"]');
            const moInp = uEl.querySelector('[name="u_modal"]');
            if (numEl) numEl.textContent = `Unit #${uIdx + 1}`;
            if (modLbl) modLbl.textContent = `Harga Modal: ${formatIDR(modal)}`;
            if (shInp) shInp.value = formatIDR(perUnitShare);
            if (moInp) moInp.value = formatIDR(modal);

            cardModal += modal;
            grandUnits += 1;
            grandTake += u.hargaBeli;
            grandPajak += u.pajak;
            grandModal += modal;
            return u;
          });

          if (subEl) subEl.textContent = `${items.length} unit · Modal ${formatIDR(cardModal)}`;

          collectedCards.push({
            noResi: resiVal,
            namaTipper: String(cardEl.querySelector('[name="c_namaTipper"]')?.value || '').trim(),
            pj: String(cardEl.querySelector('[name="c_pj"]')?.value || '').trim(),
            namaSeller: String(cardEl.querySelector('[name="c_namaSeller"]')?.value || '').trim(),
            tanggalKirim: String(cardEl.querySelector('[name="c_tanggalKirim"]')?.value || todayWIB()).trim(),
            biayaPengirimanTotal: isJoiningCardAbove ? 0 : resiShipTotal,
            shippingAccountId: isJoiningCardAbove ? '' : String(cardEl.querySelector('[name="c_shippingAccountId"]')?.value || '').trim(),
            keterangan: String(cardEl.querySelector('[name="c_keterangan"]')?.value || '').trim(),
            items,
          });
        });

        const totalShipUnique = [...resiOwnerMap.values()].reduce((s, g) => s + (g.shipTotal || 0), 0);
        summaryBox.innerHTML = `
          <div><div class="summary-item-label">Total Card / Resi</div><div class="summary-item-val num">${cardEls.length} card · ${resiOwnerMap.size} resi</div></div>
          <div><div class="summary-item-label">Total Unit (OTW)</div><div class="summary-item-val num">${grandUnits} unit</div></div>
          <div><div class="summary-item-label">Akum. Take (Supplier)</div><div class="summary-item-val num">${formatIDR(grandTake)}</div></div>
          <div><div class="summary-item-label">Akum. Pajak (PJ)</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(grandPajak)}</div></div>
          <div><div class="summary-item-label">Total Ongkir / Modal</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(totalShipUnique)} / ${formatIDR(grandModal)}</div></div>
        `;
        return { collectedCards, resiCount: resiOwnerMap.size, grandUnits, grandTake, grandPajak, totalShipUnique, grandModal };
      };

      const wireUnitRow = (cardEl, unitEl) => {
        mountComboboxes(unitEl);
        unitEl.querySelectorAll('input, select').forEach((inp) => inp.addEventListener('input', syncAllCards));
        unitEl.querySelector('[data-dup-unit]')?.addEventListener('click', () => {
          const seed = readUnitRow(unitEl);
          const wrap = cardEl.querySelector('[data-units-wrap]');
          const div = document.createElement('div');
          div.innerHTML = makeUnitRowHTML(seed);
          const next = div.firstElementChild;
          wrap.appendChild(next);
          wireUnitRow(cardEl, next);
          syncAllCards();
        });
        unitEl.querySelector('[data-rem-unit]')?.addEventListener('click', () => {
          const wrap = cardEl.querySelector('[data-units-wrap]');
          if (wrap.querySelectorAll('[data-unit-row]').length <= 1) {
            showToast('Minimal 1 unit HP dalam 1 card pengiriman', 'warning');
            return;
          }
          unitEl.remove();
          syncAllCards();
        });
      };

      const wireShipCard = (cardEl) => {
        mountComboboxes(cardEl);
        const resiInp = cardEl.querySelector('[name="c_noResi"]');
        const autoFillFromExistingResi = () => {
          const val = String(resiInp?.value || '').trim().toLowerCase();
          if (!val) return;
          const dbInfo = dbResiMap.get(val);
          if (dbInfo) {
            const tipInp = cardEl.querySelector('[name="c_namaTipper"]');
            const pjInp = cardEl.querySelector('[name="c_pj"]');
            const supInp = cardEl.querySelector('[name="c_namaSeller"]');
            const shipInp = cardEl.querySelector('[name="c_shipping"]');
            if (tipInp && !tipInp.value && dbInfo.namaTipper) tipInp.value = dbInfo.namaTipper;
            if (pjInp && !pjInp.value && dbInfo.pj) pjInp.value = dbInfo.pj;
            if (supInp && !supInp.value && dbInfo.namaSeller) supInp.value = dbInfo.namaSeller;
            if (shipInp && !shipInp.value && dbInfo.shippingTotal > 0) shipInp.value = formatIDRInput(dbInfo.shippingTotal);
          } else {
            // Check earlier card in modal for tipper/tglKirim convenience
            const allCards = [...cardsWrap.querySelectorAll('[data-ship-card]')];
            const myIdx = allCards.indexOf(cardEl);
            const matchCard = allCards.slice(0, myIdx).find(
              (c) => String(c.querySelector('[name="c_noResi"]')?.value || '').trim().toLowerCase() === val
            );
            if (matchCard) {
              const tipInp = cardEl.querySelector('[name="c_namaTipper"]');
              const tglInp = cardEl.querySelector('[name="c_tanggalKirim"]');
              const srcTip = matchCard.querySelector('[name="c_namaTipper"]')?.value || '';
              const srcTgl = matchCard.querySelector('[name="c_tanggalKirim"]')?.value || '';
              if (tipInp && !tipInp.value && srcTip) tipInp.value = srcTip;
              if (tglInp && srcTgl) tglInp.value = srcTgl;
            }
          }
          syncAllCards();
        };
        resiInp?.addEventListener('change', autoFillFromExistingResi);
        cardEl.querySelectorAll('input, select').forEach((inp) => inp.addEventListener('input', syncAllCards));

        cardEl.querySelector('[data-add-unit]')?.addEventListener('click', () => {
          const wrap = cardEl.querySelector('[data-units-wrap]');
          const div = document.createElement('div');
          div.innerHTML = makeUnitRowHTML();
          const next = div.firstElementChild;
          wrap.appendChild(next);
          wireUnitRow(cardEl, next);
          syncAllCards();
        });

        cardEl.querySelector('[data-remove-card]')?.addEventListener('click', () => {
          if (cardsWrap.querySelectorAll('[data-ship-card]').length <= 1) {
            showToast('Minimal harus ada 1 card pengiriman', 'warning');
            return;
          }
          cardEl.remove();
          syncAllCards();
        });

        cardEl.querySelectorAll('[data-unit-row]').forEach((uEl) => wireUnitRow(cardEl, uEl));
      };

      cardsWrap.querySelectorAll('[data-ship-card]').forEach(wireShipCard);
      syncAllCards();

      panel.querySelector('#btn-add-ship-card')?.addEventListener('click', () => {
        const div = document.createElement('div');
        div.innerHTML = makeShipCardHTML(cardCounter++, buildResiOptions());
        const nextCard = div.firstElementChild;
        cardsWrap.appendChild(nextCard);
        wireShipCard(nextCard);
        syncAllCards();
        nextCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });

      panel.querySelector('#rsl-shipments-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const { collectedCards, resiCount, grandUnits, grandTake, grandPajak, totalShipUnique, grandModal } = syncAllCards();
        for (let i = 0; i < collectedCards.length; i++) {
          const c = collectedCards[i];
          if (!c.noResi) {
            showToast(`No. Resi wajib diisi pada Card Pengiriman #${i + 1}`, 'error');
            return;
          }
          if (!c.namaTipper) {
            showToast(`Tipper / Pembawa wajib diisi pada Card Pengiriman #${i + 1}`, 'error');
            return;
          }
          if (c.items.some((x) => !x.tipeHp)) {
            showToast(`Tipe HP wajib diisi pada semua unit di Card #${i + 1}`, 'error');
            return;
          }
        }

        const directShipCards = collectedCards.filter((c) => c.shippingAccountId && c.biayaPengirimanTotal > 0);
        const directShipLabel = directShipCards
          .map((c) => {
            const acc = activeResellerAccounts.find((a) => a.id === c.shippingAccountId);
            return `${c.noResi}: ${formatIDR(c.biayaPengirimanTotal)} (${acc?.name || 'Rekening Reseller'})`;
          })
          .join(', ');

        openSavePreviewModal({
          title: `Pratinjau ${collectedCards.length} Card Pengiriman (${grandUnits} Unit)`,
          rows: [
            { label: 'Jumlah Card / No. Resi', value: `${collectedCards.length} card · ${resiCount} No. Resi (${[...new Set(collectedCards.map((c) => c.noResi))].join(', ')})` },
            { label: 'Total Unit HP (Status OTW)', value: `${grandUnits} unit (IMEI & BC diisi setelah ceklis No. Resi sampai)` },
            { label: 'Akumulasi Harga Take (Otomatis Utang Supplier)', value: formatIDR(grandTake), num: true },
            { label: 'Akumulasi Pajak (Otomatis Utang PJ)', value: formatIDR(grandPajak), num: true },
            { label: 'Total Biaya Pengiriman', value: formatIDR(totalShipUnique), num: true },
            ...(directShipCards.length > 0 ? [{ label: 'Bayar Ongkir Langsung dari Rekening', value: directShipLabel }] : []),
            { label: 'Total Harga Modal', value: formatIDR(grandModal), num: true, highlight: true },
          ],
          onConfirm: () => {
            try {
              engine.createResellerShipments(collectedCards);
              closeModal();
              showToast(`${grandUnits} unit (${resiCount} No. Resi) berhasil masuk ke List Barang & Inventory (OTW)`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

/**
 * Modal 2: Ceklis Sampai Toko PER NO. RESI + Tanggal Sampai + Daftar Semua HP di Dalam No. Resi (BC + IMEI 1 & 2)!
 */
function openResiArrivalModal(resiKey, engine) {
  const norm = String(resiKey || '').trim().toLowerCase();
  const units = (engine.state.resellerOrders || []).filter((r) => getResiKey(r).toLowerCase() === norm);
  if (units.length === 0) return;

  const displayResi = getResiKey(units[0]);
  const existingArrivalDate = units.find((u) => u.tanggalSampai)?.tanggalSampai || todayWIB();
  const unsoldUnits = units.filter((u) => !u.sold);
  const allCurrentlyOtw = unsoldUnits.every((u) => !u.arrivedAtStore);

  openModal({
    title: `Konfirmasi Sampai Toko - No. Resi: ${displayResi}`,
    size: 'lg',
    bodyHTML: `
      <form id="rsl-resi-arrival-form">
        <div class="summary-box" style="margin-top:0;margin-bottom:14px;">
          <div><div class="summary-item-label">No. Resi</div><div class="summary-item-val mono">${escapeHTML(displayResi)}</div></div>
          <div><div class="summary-item-label">Jumlah HP di Resi Ini</div><div class="summary-item-val num">${units.length} unit (${unsoldUnits.length} belum terjual)</div></div>
          <div><div class="summary-item-label">Tipper / Supplier</div><div class="summary-item-val">${escapeHTML(units[0].namaTipper || '-')} · ${escapeHTML(units[0].namaSeller || '-')}</div></div>
        </div>

        <div class="form-section">
          <div class="form-grid cols-2" style="align-items:end;">
            <div class="form-field">
              <label>Tanggal Sampai Toko (untuk No. Resi ini) <span class="req">*</span></label>
              <input class="input" type="date" name="tanggalSampai" value="${escapeHTML(existingArrivalDate)}" required />
              <span class="field-hint">Tanggal sampai ini otomatis tercatat di Inventory untuk semua HP dalam No. Resi ini.</span>
            </div>
            <div class="form-field" style="flex-direction:row;gap:8px;justify-content:flex-end;align-items:center;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-resi-check-all-arrived">${icon('checkCircle', 13)} Ceklis Semua Sampai</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-resi-check-all-bc">Toggle Semua BC</button>
            </div>
          </div>
        </div>

        <div class="form-section" style="margin-bottom:0;">
          <div class="form-section-title">Daftar HP di Dalam No. Resi ${escapeHTML(displayResi)} - Ceklis Sampai, BC &amp; Isi IMEI 1/2</div>
          <div style="display:flex;flex-direction:column;gap:10px;" id="resi-arrival-units-list">
            ${units
              .map((u, idx) => {
                if (u.sold) {
                  return `
                    <div class="rsl-resi-unit-check-row sold">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                        <div>
                          <strong>#${idx + 1} · ${escapeHTML(u.tipeHp)} ${escapeHTML(u.kapasitas || '')} · ${escapeHTML(u.warna || '-')}</strong>
                          <span class="mono" style="font-size:11.5px;color:var(--muted);margin-left:6px;">IMEI: ${escapeHTML(u.imei1 || '-')}</span>
                        </div>
                        <span class="badge badge-primary">Sudah Terjual</span>
                      </div>
                    </div>
                  `;
                }
                const checkedArrived = allCurrentlyOtw ? true : Boolean(u.arrivedAtStore);
                const curStatus = u.arrivedAtStore && u.readinessStatus !== 'OTW' ? u.readinessStatus : 'AVAILABLE';
                return `
                  <div class="rsl-resi-unit-check-row" data-ra-unit="${u.id}">
                    <div class="rsl-resi-unit-top">
                      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <label class="rsl-inline-check" style="font-size:12.5px;">
                          <input type="checkbox" class="rsl-check-only" data-ra-arrived ${checkedArrived ? 'checked' : ''} />
                          <strong>#${idx + 1} · ${escapeHTML(u.tipeHp)} ${escapeHTML(u.kapasitas || '')} · ${escapeHTML(u.warna || '-')}</strong>
                        </label>
                        <span class="mono" style="font-size:11px;color:var(--muted);">${escapeHTML(u.orderCode)}</span>
                      </div>
                      <label class="rsl-inline-check" data-ra-bc-wrap>
                        <input type="checkbox" class="rsl-check-only rsl-check-bc" data-ra-bc ${u.isBc ? 'checked' : ''} ${checkedArrived ? '' : 'disabled'} />
                        <span>BC (Bea Cukai)</span>
                      </label>
                    </div>
                    <div class="form-grid cols-3" style="margin-top:8px;">
                      <div class="form-field">
                        <label>No. IMEI 1</label>
                        <input class="input mono" data-ra-imei1 value="${escapeHTML(u.imei1 || '')}" placeholder="Isi IMEI 1..." ${checkedArrived ? '' : 'disabled'} />
                      </div>
                      <div class="form-field">
                        <label>No. IMEI 2</label>
                        <input class="input mono" data-ra-imei2 value="${escapeHTML(u.imei2 || '')}" placeholder="Isi IMEI 2 (opsional)" ${checkedArrived ? '' : 'disabled'} />
                      </div>
                      <div class="form-field">
                        <label>Status Kesiapan</label>
                        <select class="input" data-ra-status ${checkedArrived ? '' : 'disabled'}>
                          <option value="AVAILABLE" ${curStatus === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
                          <option value="NOT_READY" ${curStatus === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual (QC)</option>
                          <option value="MAINTENANCE" ${curStatus === 'MAINTENANCE' ? 'selected' : ''}>Maintenance (Servis)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-resi-arrival-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Status Sampai &amp; IMEI</button>
    `,
    onMount: (panel) => {
      const unitRows = [...panel.querySelectorAll('[data-ra-unit]')];
      const syncRowLock = (rowEl) => {
        const arrCb = rowEl.querySelector('[data-ra-arrived]');
        const bcCb = rowEl.querySelector('[data-ra-bc]');
        const bcWrap = rowEl.querySelector('[data-ra-bc-wrap]');
        const i1 = rowEl.querySelector('[data-ra-imei1]');
        const i2 = rowEl.querySelector('[data-ra-imei2]');
        const st = rowEl.querySelector('[data-ra-status]');
        const ok = Boolean(arrCb?.checked);
        if (bcCb) {
          bcCb.disabled = !ok;
          if (!ok) bcCb.checked = false;
        }
        if (bcWrap) bcWrap.classList.toggle('disabled', !ok);
        if (i1) i1.disabled = !ok;
        if (i2) i2.disabled = !ok;
        if (st) st.disabled = !ok;
      };

      unitRows.forEach((rowEl) => {
        rowEl.querySelector('[data-ra-arrived]')?.addEventListener('change', () => syncRowLock(rowEl));
        syncRowLock(rowEl);
      });

      panel.querySelector('#btn-resi-check-all-arrived')?.addEventListener('click', () => {
        unitRows.forEach((rowEl) => {
          const cb = rowEl.querySelector('[data-ra-arrived]');
          if (cb) cb.checked = true;
          syncRowLock(rowEl);
        });
      });

      panel.querySelector('#btn-resi-check-all-bc')?.addEventListener('click', () => {
        const activeRows = unitRows.filter((r) => r.querySelector('[data-ra-arrived]')?.checked);
        const allChecked = activeRows.every((r) => r.querySelector('[data-ra-bc]')?.checked);
        activeRows.forEach((r) => {
          const bc = r.querySelector('[data-ra-bc]');
          if (bc) bc.checked = !allChecked;
        });
      });

      panel.querySelector('#rsl-resi-arrival-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const tanggalSampai = String(fd.get('tanggalSampai') || todayWIB()).trim();
        const specs = unitRows.map((rowEl) => ({
          id: rowEl.dataset.raUnit,
          arrivedAtStore: Boolean(rowEl.querySelector('[data-ra-arrived]')?.checked),
          isBc: Boolean(rowEl.querySelector('[data-ra-bc]')?.checked),
          imei1: rowEl.querySelector('[data-ra-imei1]')?.value || '',
          imei2: rowEl.querySelector('[data-ra-imei2]')?.value || '',
          readinessStatus: rowEl.querySelector('[data-ra-status]')?.value || 'AVAILABLE',
        }));

        try {
          engine.markResellerResiArrived({
            resiKey: displayResi,
            tanggalSampai,
            units: specs,
          });
          const arrivedCount = specs.filter((x) => x.arrivedAtStore).length;
          closeModal();
          showToast(`No. Resi ${displayResi}: ${arrivedCount} unit tersimpan sampai toko (${formatDateID(tanggalSampai)})`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

/**
 * Modal 3: Edit Unit Reseller (No manual debt checkboxes - auto from Supplier & PJ!)
 */
function openEditResellerModal(orderId, engine) {
  const r = (engine.state.resellerOrders || []).find((x) => x.id === orderId);
  if (!r) return;
  const models = engine.state.productModels.filter((m) => m.isActive).map((m) => m.name);
  const colors = (engine.state.iphoneColors || []).filter((c) => c.isActive).map((c) => ({ label: c.name, value: c.name, hex: c.hex }));
  const pjOptions = getPjOptions(engine);
  const tipperOptions = getTipperOptions(engine);
  const supplierOptions = getSupplierOptions(engine);
  const payMethods = getPaymentMethodOptions(engine);

  openModal({
    title: `Edit Unit Reseller: ${r.orderCode}`,
    size: 'lg',
    bodyHTML: `
      <form id="rsl-edit-form">
        <div class="form-section">
          <div class="form-section-title">1. Informasi Pengiriman &amp; Spesifikasi Unit</div>
          <div class="form-grid cols-3">
            <div class="form-field">
              <label>No. Resi</label>
              <input class="input mono" name="noResi" value="${escapeHTML(getResiKey(r))}" />
            </div>
            <div class="form-field">
              <label>Tanggal Kirim</label>
              <input class="input" type="date" name="tanggalKirim" value="${escapeHTML(r.tanggalKirim || '')}" />
            </div>
            <div class="form-field">
              <label>Tipper / Pembawa</label>
              ${renderCombobox({ name: 'namaTipper', value: r.namaTipper || '', placeholder: 'Pilih atau ketik tipper...', options: tipperOptions })}
            </div>
            <div class="form-field">
              <label>Supplier (Otomatis Utang Take)</label>
              ${renderCombobox({ name: 'namaSeller', value: r.namaSeller || '', placeholder: 'Pilih atau ketik supplier...', options: supplierOptions })}
            </div>
            <div class="form-field">
              <label>PJ (Otomatis Utang Pajak)</label>
              ${renderCombobox({ name: 'pj', value: r.pj || '', placeholder: 'Pilih atau ketik PJ...', options: pjOptions })}
            </div>
            <div class="form-field">
              <label>Tipe HP <span class="req">*</span></label>
              ${renderCombobox({ name: 'tipeHp', value: r.tipeHp, options: models, required: true })}
            </div>
            <div class="form-field">
              <label>Kapasitas</label>
              <select class="input" name="kapasitas">
                ${getStorageOptions(engine).map((s) => `<option value="${escapeHTML(s)}" ${r.kapasitas === s ? 'selected' : ''}>${escapeHTML(s)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Warna</label>
              ${renderCombobox({ name: 'warna', value: r.warna || '', options: colors })}
            </div>
            <div class="form-field">
              <label>Keterangan</label>
              <input class="input" name="keterangan" value="${escapeHTML(r.keterangan || '')}" />
            </div>
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">2. Status Sampai Toko, BC, IMEI 1/2 &amp; Kesiapan</div>
          <div class="form-grid cols-3">
            <div class="form-field full">
              <label class="rsl-bc-box" style="margin-bottom:0;">
                <input type="checkbox" name="arrivedAtStore" id="edit-arrived-cb" ${r.arrivedAtStore ? 'checked' : ''} ${r.sold ? 'disabled' : ''} />
                <div>
                  <strong>Barang Sudah Sampai Toko</strong>
                  <span>Ceklis agar Tanggal Sampai, status BC, IMEI 1/2, dan Status Kesiapan terbuka.</span>
                </div>
              </label>
              ${r.sold ? `<input type="hidden" name="arrivedAtStore" value="on" />` : ''}
            </div>
            <div class="form-field">
              <label>Tanggal Sampai Toko</label>
              <input class="input" type="date" name="tanggalSampai" id="edit-tgl-sampai" value="${escapeHTML(r.tanggalSampai || '')}" ${r.arrivedAtStore ? '' : 'disabled'} />
            </div>
            <div class="form-field">
              <label>Status Kesiapan</label>
              <select class="input" name="readinessStatus" id="edit-readiness" ${r.arrivedAtStore && !r.sold ? '' : 'disabled'}>
                <option value="AVAILABLE" ${r.readinessStatus === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
                <option value="NOT_READY" ${r.readinessStatus === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
                <option value="MAINTENANCE" ${r.readinessStatus === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
              </select>
            </div>
            <div class="form-field" style="justify-content:center;">
              <label style="display:inline-flex;align-items:center;gap:8px;margin-top:18px;font-weight:600;">
                <input type="checkbox" name="isBc" id="edit-bc-cb" ${r.isBc ? 'checked' : ''} ${r.arrivedAtStore ? '' : 'disabled'} />
                Unit BC (Bea Cukai)
              </label>
            </div>
            <div class="form-field">
              <label>No. IMEI 1</label>
              <input class="input mono" name="imei1" id="edit-imei1" value="${escapeHTML(r.imei1 || '')}" placeholder="Isi setelah ceklis Sampai Toko" ${r.arrivedAtStore ? '' : 'disabled'} />
            </div>
            <div class="form-field">
              <label>No. IMEI 2</label>
              <input class="input mono" name="imei2" id="edit-imei2" value="${escapeHTML(r.imei2 || '')}" placeholder="Opsional" ${r.arrivedAtStore ? '' : 'disabled'} />
            </div>
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">3. Harga Modal (Harga Take + Pajak + Biaya Pengiriman)</div>
          <div class="form-grid cols-3">
            <div class="form-field">
              <label>Harga Take (IDR)</label>
              <input class="input num" name="hargaBeli" inputmode="numeric" value="${formatIDRInput(r.hargaBeli || 0)}" />
            </div>
            <div class="form-field">
              <label>Pajak (IDR)</label>
              <input class="input num" name="pajak" inputmode="numeric" value="${formatIDRInput(r.pajak || 0)}" />
            </div>
            <div class="form-field">
              <label>Biaya Pengiriman / Unit (IDR)</label>
              <input class="input num" name="biayaPengiriman" inputmode="numeric" value="${formatIDRInput(getBiayaPengiriman(r))}" />
            </div>
          </div>
          <div id="rsl-edit-live-calc" class="summary-box"></div>
        </div>

        ${
          r.sold
            ? `<div class="form-section" style="margin-bottom:0;">
                <div class="form-section-title">4. Data Penjualan Customer</div>
                <div class="form-grid cols-3">
                  <div class="form-field"><label>Nama Customer</label><input class="input" name="customerName" value="${escapeHTML(r.customerName || '')}" /></div>
                  <div class="form-field"><label>No. WhatsApp</label><input class="input" name="customerPhone" value="${escapeHTML(r.customerPhone || '')}" /></div>
                  <div class="form-field"><label>Tanggal Jual</label><input class="input" type="date" name="tanggalJual" value="${escapeHTML(r.tanggalJual || '')}" /></div>
                  <div class="form-field"><label>Harga Jual (IDR)</label><input class="input num" name="hargaJual" inputmode="numeric" value="${formatIDRInput(r.hargaJual || 0)}" /></div>
                  <div class="form-field"><label>Metode Pembayaran</label>${renderCombobox({ name: 'salePaymentMethod', value: r.salePaymentMethod || '', options: payMethods })}</div>
                  <div class="form-field"><label>Alamat / Catatan Customer</label><input class="input" name="customerAddress" value="${escapeHTML(r.customerAddress || '')}" /></div>
                </div>
              </div>`
            : ''
        }
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-edit-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const arrivedCb = panel.querySelector('#edit-arrived-cb');
      const tglSampaiInp = panel.querySelector('#edit-tgl-sampai');
      const readinessSel = panel.querySelector('#edit-readiness');
      const bcCb = panel.querySelector('#edit-bc-cb');
      const imei1Inp = panel.querySelector('#edit-imei1');
      const imei2Inp = panel.querySelector('#edit-imei2');
      const calcBox = panel.querySelector('#rsl-edit-live-calc');

      const syncArrivalLocks = () => {
        const arrived = r.sold || Boolean(arrivedCb?.checked);
        if (tglSampaiInp) {
          tglSampaiInp.disabled = !arrived;
          if (arrived && !tglSampaiInp.value) tglSampaiInp.value = todayWIB();
        }
        if (readinessSel) readinessSel.disabled = !arrived || r.sold;
        if (bcCb) {
          bcCb.disabled = !arrived;
          if (!arrived) bcCb.checked = false;
        }
        if (imei1Inp) imei1Inp.disabled = !arrived;
        if (imei2Inp) imei2Inp.disabled = !arrived;
      };

      const refreshCalc = () => {
        const take = parseIDR(panel.querySelector('[name="hargaBeli"]')?.value);
        const pjk = parseIDR(panel.querySelector('[name="pajak"]')?.value);
        const ship = parseIDR(panel.querySelector('[name="biayaPengiriman"]')?.value);
        const modal = take + pjk + ship;
        const jual = r.sold ? parseIDR(panel.querySelector('[name="hargaJual"]')?.value) : 0;
        const profit = jual > 0 ? jual - modal : 0;
        calcBox.innerHTML = `
          <div><div class="summary-item-label">Harga Take</div><div class="summary-item-val num">${formatIDR(take)}</div></div>
          <div><div class="summary-item-label">Pajak</div><div class="summary-item-val num">${formatIDR(pjk)}</div></div>
          <div><div class="summary-item-label">Biaya Pengiriman</div><div class="summary-item-val num">${formatIDR(ship)}</div></div>
          <div><div class="summary-item-label">Harga Modal</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(modal)}</div></div>
          ${r.sold ? `<div><div class="summary-item-label">Keuntungan</div><div class="summary-item-val num" style="color:${profit >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatIDR(profit)}</div></div>` : ''}
        `;
      };

      arrivedCb?.addEventListener('change', syncArrivalLocks);
      ['hargaBeli', 'pajak', 'biayaPengiriman', 'hargaJual'].forEach((n) => {
        panel.querySelector(`[name="${n}"]`)?.addEventListener('input', refreshCalc);
      });
      syncArrivalLocks();
      refreshCalc();

      panel.querySelector('#rsl-edit-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const arrivedAtStore = r.sold || fd.get('arrivedAtStore') === 'on';
        const patch = {
          noResi: fd.get('noResi'),
          tanggalKirim: fd.get('tanggalKirim'),
          namaTipper: fd.get('namaTipper'),
          namaSeller: fd.get('namaSeller'),
          pj: fd.get('pj'),
          tipeHp: fd.get('tipeHp'),
          kapasitas: fd.get('kapasitas'),
          warna: fd.get('warna'),
          keterangan: fd.get('keterangan'),
          arrivedAtStore,
          tanggalSampai: arrivedAtStore ? fd.get('tanggalSampai') : '',
          isBc: arrivedAtStore ? fd.get('isBc') === 'on' : false,
          imei1: arrivedAtStore ? fd.get('imei1') : '',
          imei2: arrivedAtStore ? fd.get('imei2') : '',
          readinessStatus: r.sold ? 'SOLD' : arrivedAtStore ? fd.get('readinessStatus') || 'AVAILABLE' : 'OTW',
          hargaBeli: parseIDR(fd.get('hargaBeli')),
          pajak: parseIDR(fd.get('pajak')),
          biayaPengiriman: parseIDR(fd.get('biayaPengiriman')),
        };
        if (r.sold) {
          patch.customerName = fd.get('customerName');
          patch.customerPhone = fd.get('customerPhone');
          patch.customerAddress = fd.get('customerAddress');
          patch.tanggalJual = fd.get('tanggalJual');
          patch.hargaJual = parseIDR(fd.get('hargaJual'));
          patch.salePaymentMethod = fd.get('salePaymentMethod');
        }
        try {
          engine.updateResellerOrder(r.id, patch);
          closeModal();
          showToast(`Data ${r.orderCode} berhasil diperbarui`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditBatchShippingModal(resiKey, engine) {
  if (!resiKey) return;
  const keyLower = String(resiKey).trim().toLowerCase();
  const rows = (engine.state.resellerOrders || []).filter(
    (r) => getResiKey(r).toLowerCase() === keyLower || String(r.batchCode || '').trim().toLowerCase() === keyLower
  );
  if (rows.length === 0) return;
  const currentTotal = rows[0].biayaPengirimanTotal || rows.reduce((s, r) => s + getBiayaPengiriman(r), 0);
  const resiDisplay = getResiKey(rows[0]);
  const shipItem = engine
    .getResellerShippingSummary()
    .resiList.find((x) => x.noResi.toLowerCase() === resiDisplay.toLowerCase());

  openModal({
    title: `Atur Biaya Pengiriman - No. Resi ${resiDisplay}`,
    size: 'md',
    bodyHTML: `
      <form id="rsl-ship-batch-form" class="form-grid">
        <div class="form-field full">
          <div class="field-hint">Terdapat <strong>${rows.length} unit HP</strong> dalam No. Resi ini. Biaya Pengiriman Total akan otomatis dibagi rata ke seluruh HP dan memperbarui Harga Modal masing-masing unit.</div>
        </div>
        <div class="form-field full">
          <label>Biaya Pengiriman Total (IDR) <span class="req">*</span></label>
          <input class="input num" name="biayaPengirimanTotal" id="ship-batch-input" inputmode="numeric" value="${formatIDRInput(currentTotal)}" required />
        </div>
        <div class="form-field full">
          <div id="ship-batch-preview" class="summary-box" style="margin-top:0;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      ${
        shipItem && shipItem.sisaBelumBayar > 0
          ? `<button type="button" class="btn btn-secondary" id="btn-ship-batch-pay-now">${icon('wallet', 14)} Bayar Ongkir (${formatIDR(shipItem.sisaBelumBayar)})</button>`
          : ''
      }
      <button type="submit" form="rsl-ship-batch-form" class="btn btn-primary">${icon('checkCircle', 14)} Bagi Rata &amp; Simpan</button>
    `,
    onMount: (panel) => {
      const inp = panel.querySelector('#ship-batch-input');
      const prev = panel.querySelector('#ship-batch-preview');
      panel.querySelector('#btn-ship-batch-pay-now')?.addEventListener('click', () => {
        openPayResellerShippingModal(resiDisplay, engine);
      });
      const refresh = () => {
        const total = parseIDR(inp?.value);
        const shares = splitShippingEvenly(total, rows.length);
        prev.innerHTML = `
          <div><div class="summary-item-label">Jumlah HP di Resi</div><div class="summary-item-val num">${rows.length} unit</div></div>
          <div><div class="summary-item-label">Total Biaya Pengiriman</div><div class="summary-item-val num">${formatIDR(total)}</div></div>
          <div><div class="summary-item-label">Biaya per Unit</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(shares[0] || 0)} / HP</div></div>
        `;
      };
      inp?.addEventListener('input', refresh);
      refresh();

      panel.querySelector('#rsl-ship-batch-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const total = parseIDR(inp?.value);
        try {
          engine.updateResellerBatchShipping(resiKey, total);
          closeModal();
          showToast(`Biaya pengiriman ${formatIDR(total)} berhasil dibagi rata ke ${rows.length} unit`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openResellerUnitDetailModal(orderId, engine) {
  const r = (engine.state.resellerOrders || []).find((x) => x.id === orderId);
  if (!r) return;
  const status = getReadinessStatus(r);
  const modal = getHargaModal(r);
  const shipping = getBiayaPengiriman(r);
  const profit = r.sold ? (r.hargaJual || 0) - modal : 0;

  openModal({
    title: `Detail Unit Reseller - ${r.orderCode}`,
    size: 'md',
    bodyHTML: `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
        <div>
          <h3 style="margin:0 0 4px;">${escapeHTML(r.tipeHp)} · ${escapeHTML(r.kapasitas || '-')} · ${escapeHTML(r.warna || '-')}</h3>
          <div class="mono" style="font-size:12px;color:var(--muted);">No. Resi: ${escapeHTML(getResiKey(r))} · Kode: ${escapeHTML(r.orderCode)}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${resellerStatusBadge(status)}
          ${bcBadge(r)}
        </div>
      </div>

      <div class="form-section">
        <div class="form-grid">
          <div><div class="field-hint">Tanggal Kirim</div><strong>${r.tanggalKirim ? formatDateID(r.tanggalKirim) : '-'}</strong></div>
          <div><div class="field-hint">Tanggal Sampai (Resi)</div><strong>${r.tanggalSampai ? formatDateID(r.tanggalSampai) : 'Belum sampai (OTW)'}</strong></div>
          <div><div class="field-hint">IMEI 1</div><strong class="mono">${r.arrivedAtStore ? escapeHTML(r.imei1 || 'Belum diisi') : 'Terkunci (OTW)'}</strong></div>
          <div><div class="field-hint">IMEI 2</div><strong class="mono">${r.arrivedAtStore ? escapeHTML(r.imei2 || '-') : 'Terkunci (OTW)'}</strong></div>
          <div><div class="field-hint">Tipper / Pembawa</div><strong>${escapeHTML(r.namaTipper || '-')}</strong></div>
          <div><div class="field-hint">Supplier (Take)</div><strong>${escapeHTML(r.namaSeller || '-')}</strong></div>
          <div><div class="field-hint">PJ (Pajak)</div><strong>${escapeHTML(r.pj || '-')}</strong></div>
          <div><div class="field-hint">Keterangan</div><strong>${escapeHTML(r.keterangan || '-')}</strong></div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Rincian Harga Modal</div>
        <div class="summary-box" style="margin-top:0;">
          <div><div class="summary-item-label">Harga Take</div><div class="summary-item-val num">${formatIDR(r.hargaBeli)}</div></div>
          <div><div class="summary-item-label">Pajak</div><div class="summary-item-val num">${formatIDR(r.pajak)}</div></div>
          <div><div class="summary-item-label">Biaya Pengiriman</div><div class="summary-item-val num">${formatIDR(shipping)}</div></div>
          <div><div class="summary-item-label">Harga Modal</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(modal)}</div></div>
        </div>
      </div>

      ${
        r.sold
          ? `<div class="form-section" style="margin-bottom:0;">
              <div class="form-section-title">Data Penjualan Customer</div>
              <div class="form-grid">
                <div><div class="field-hint">Nama Customer</div><strong>${escapeHTML(r.customerName || '-')}</strong></div>
                <div><div class="field-hint">No. WhatsApp</div><strong>${escapeHTML(r.customerPhone || '-')}</strong></div>
                <div><div class="field-hint">Tanggal Jual</div><strong>${r.tanggalJual ? formatDateID(r.tanggalJual) : '-'}</strong></div>
                <div><div class="field-hint">Harga Jual</div><strong class="num">${formatIDR(r.hargaJual)}</strong></div>
                <div><div class="field-hint">Keuntungan</div><strong class="num" style="color:${profit >= 0 ? 'var(--success)' : 'var(--danger)'};">${profit >= 0 ? '+' : ''}${formatIDR(profit)}</strong></div>
                <div><div class="field-hint">Status Bayar</div>${paymentStatusBadge(getSalePaymentStatus(r))}</div>
              </div>
            </div>`
          : ''
      }
    `,
    footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Tutup</button>`,
  });
}

function openCreateResellerSaleModal(engine, preselectUnitId = null) {
  const readyUnits = (engine.state.resellerOrders || []).filter((r) => getReadinessStatus(r) === 'AVAILABLE');
  if (readyUnits.length === 0) {
    showToast('Belum ada unit Reseller berstatus Siap Jual. Ceklis No. Resi sampai toko dan atur status ke Siap Jual di Inventory terlebih dahulu.', 'warning');
    return;
  }

  const payMethods = getPaymentMethodOptions(engine);
  let selectedId = preselectUnitId && readyUnits.some((u) => u.id === preselectUnitId) ? preselectUnitId : '';
  let unitSearch = '';

  openModal({
    title: 'Buat Penjualan Barang Reseller',
    size: 'lg',
    bodyHTML: `
      <form id="rsl-create-sale-form">
        <input type="hidden" name="unitId" id="rsl-sale-unit-id" value="${escapeHTML(selectedId)}" />

        <div class="form-section">
          <div class="form-section-title" style="justify-content:space-between;">
            <span style="display:inline-flex;align-items:center;gap:6px;">${icon('smartphone', 15)} 1. Pilih &amp; Klik Unit Siap Jual (${readyUnits.length} unit)</span>
            <button type="button" class="btn btn-ghost btn-sm" id="rsl-btn-change-unit" style="display:${selectedId ? 'inline-flex' : 'none'};">Ganti Unit</button>
          </div>

          <div id="rsl-unit-picker-wrap" style="display:${selectedId ? 'none' : 'block'};">
            <div class="search-box" style="max-width:100%;">
              ${icon('search', 15)}
              <input type="search" id="rsl-sale-unit-search" placeholder="Cari No. Resi, tipe HP, warna, kapasitas, atau IMEI..." autocomplete="off" />
            </div>
            <div class="field-hint" style="margin-top:6px;">Klik salah satu unit <strong>Siap Jual</strong> di bawah ini untuk mengisi data diri customer &amp; pembayaran.</div>
            <div id="rsl-sale-unit-grid" class="unit-picker-grid"></div>
          </div>

          <div id="rsl-sale-unit-info" class="summary-box" style="display:${selectedId ? 'grid' : 'none'};"></div>
        </div>

        <div id="rsl-sale-customer-flow" style="display:${selectedId ? 'block' : 'none'};">
          <div class="form-section">
            <div class="form-section-title">${icon('user', 15)} 2. Data Diri Customer &amp; Harga Jual</div>
            <div class="form-grid cols-3">
              <div class="form-field">
                <label>Tanggal Transaksi <span class="req">*</span></label>
                <input class="input" type="date" name="tanggalJual" value="${todayWIB()}" required />
              </div>
              <div class="form-field">
                <label>Nama Customer <span class="req">*</span></label>
                <input class="input" name="customerName" id="rsl-sale-cust-name" placeholder="Ketik nama lengkap customer..." autocomplete="off" required />
              </div>
              <div class="form-field">
                <label>No. WhatsApp Customer</label>
                <input class="input" name="customerPhone" placeholder="08xx-xxxx-xxxx" />
              </div>
              <div class="form-field">
                <label>Harga Jual (IDR) <span class="req">*</span></label>
                <input class="input num" name="hargaJual" id="rsl-sale-price" inputmode="numeric" placeholder="Contoh: 18.500.000" required />
              </div>
              <div class="form-field">
                <label>Metode Pembayaran</label>
                ${renderCombobox({ name: 'salePaymentMethod', value: payMethods[0] || 'Transfer Bank', options: payMethods })}
              </div>
              ${renderResellerAccountField(engine, { name: 'saleAccountId', label: 'Masuk ke Rekening Reseller' })}
              <div class="form-field">
                <label>Nominal Dibayar (IDR)</label>
                <input class="input num" name="salePaidAmount" id="rsl-sale-paid" inputmode="numeric" placeholder="Kosongkan = langsung Lunas" />
                <span class="field-hint"><button type="button" class="btn btn-ghost btn-sm" id="rsl-sale-pay-full" style="padding:2px 6px;">Isi Lunas</button></span>
              </div>
              <div class="form-field">
                <label>Alamat Customer (Opsional)</label>
                <input class="input" name="customerAddress" placeholder="Alamat pengiriman / kota" />
              </div>
              <div class="form-field full">
                <label>Catatan Penjualan</label>
                <input class="input" name="saleNotes" placeholder="Catatan transaksi (opsional)" />
              </div>
            </div>
          </div>

          <div id="rsl-sale-calc-preview" class="summary-box" style="margin-top:0;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-create-sale-form" class="btn btn-primary" id="rsl-btn-save-sale" ${selectedId ? '' : 'disabled'}>${icon('eye', 14)} Pratinjau &amp; Simpan Penjualan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const unitIdInput = panel.querySelector('#rsl-sale-unit-id');
      const pickerWrap = panel.querySelector('#rsl-unit-picker-wrap');
      const searchInput = panel.querySelector('#rsl-sale-unit-search');
      const unitGrid = panel.querySelector('#rsl-sale-unit-grid');
      const btnChange = panel.querySelector('#rsl-btn-change-unit');
      const custFlow = panel.querySelector('#rsl-sale-customer-flow');
      const saveBtn = panel.querySelector('#rsl-btn-save-sale');
      const unitInfo = panel.querySelector('#rsl-sale-unit-info');
      const priceInput = panel.querySelector('#rsl-sale-price');
      const paidInput = panel.querySelector('#rsl-sale-paid');
      const calcBox = panel.querySelector('#rsl-sale-calc-preview');
      let paidManuallyEdited = false;

      const getSelected = () => readyUnits.find((u) => u.id === selectedId) || null;

      const updatePreview = () => {
        const u = getSelected();
        if (!u) {
          unitInfo.style.display = 'none';
          return;
        }
        const modal = getHargaModal(u);
        unitInfo.style.display = 'grid';
        unitInfo.innerHTML = `
          <div><div class="summary-item-label">Unit Dipilih</div><div class="summary-item-val">${escapeHTML(`${u.tipeHp} ${u.kapasitas || ''} · ${u.warna || '-'}`)}</div></div>
          <div><div class="summary-item-label">Resi / IMEI / BC</div><div class="summary-item-val mono">${escapeHTML(getResiKey(u))} · ${escapeHTML(u.imei1 || '-')} · ${u.isBc ? 'BC' : 'Non-BC'}</div></div>
          <div><div class="summary-item-label">Harga Modal</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(modal)}</div></div>
        `;

        const jual = parseIDR(priceInput?.value);
        if (!paidManuallyEdited && paidInput) {
          paidInput.value = jual > 0 ? formatIDRInput(jual) : '';
        }
        const paid = paidInput?.value.trim() === '' ? jual : parseIDR(paidInput?.value);
        const profit = jual > 0 ? jual - modal : 0;
        const rem = Math.max(0, jual - paid);

        calcBox.innerHTML = `
          <div><div class="summary-item-label">Harga Modal</div><div class="summary-item-val num">${formatIDR(modal)}</div></div>
          <div><div class="summary-item-label">Harga Jual</div><div class="summary-item-val num" style="color:var(--primary);">${jual > 0 ? formatIDR(jual) : '-'}</div></div>
          <div><div class="summary-item-label">Keuntungan Unit</div><div class="summary-item-val num" style="color:${jual > 0 ? (profit >= 0 ? 'var(--success)' : 'var(--danger)') : 'var(--muted)'};">${jual > 0 ? `${profit >= 0 ? '+' : ''}${formatIDR(profit)}` : '-'}</div></div>
          <div><div class="summary-item-label">Sisa Piutang Customer</div><div class="summary-item-val num" style="color:${rem > 0 ? 'var(--warning)' : 'var(--success)'};">${jual > 0 ? (rem > 0 ? formatIDR(rem) : 'Lunas') : '-'}</div></div>
        `;
      };

      const renderUnitPicker = () => {
        const q = unitSearch.trim().toLowerCase();
        const matches = readyUnits.filter((u) => {
          if (!q) return true;
          return `${getResiKey(u)} ${u.orderCode} ${u.tipeHp} ${u.kapasitas} ${u.warna} ${u.imei1} ${u.imei2} ${u.namaSeller}`.toLowerCase().includes(q);
        });
        if (matches.length === 0) {
          unitGrid.innerHTML = `<div class="field-hint" style="grid-column:1/-1;padding:16px;text-align:center;">Tidak ada unit Siap Jual yang cocok dengan "${escapeHTML(unitSearch)}".</div>`;
          return;
        }
        unitGrid.innerHTML = matches
          .map(
            (u) => `<button type="button" class="unit-pick-card ${u.id === selectedId ? 'selected' : ''}" data-pick-rsl-unit="${u.id}">
              <div>
                <div style="font-weight:700;font-size:13px;color:var(--text);">${escapeHTML(u.tipeHp)} · ${escapeHTML(u.kapasitas || '-')}</div>
                <div style="font-size:11.5px;color:var(--muted);">Resi ${escapeHTML(getResiKey(u))} · ${escapeHTML(u.warna || '-')} · ${u.isBc ? 'BC' : 'Non-BC'} · Modal ${formatIDR(getHargaModal(u))}</div>
              </div>
              <div style="text-align:right;">
                <span class="badge badge-success" style="font-size:10.5px;">Siap Jual</span>
                <div class="mono" style="font-weight:700;margin-top:3px;color:var(--primary);">${escapeHTML(u.imei1 ? `IMEI ${u.imei1}` : u.orderCode)}</div>
              </div>
            </button>`
          )
          .join('');
        unitGrid.querySelectorAll('[data-pick-rsl-unit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedId = btn.dataset.pickRslUnit;
            unitIdInput.value = selectedId;
            pickerWrap.style.display = 'none';
            btnChange.style.display = 'inline-flex';
            custFlow.style.display = 'block';
            saveBtn.disabled = false;
            updatePreview();
            panel.querySelector('#rsl-sale-cust-name')?.focus();
          });
        });
      };

      searchInput?.addEventListener('input', (e) => {
        unitSearch = e.target.value;
        renderUnitPicker();
      });
      btnChange?.addEventListener('click', () => {
        pickerWrap.style.display = 'block';
        renderUnitPicker();
        searchInput?.focus();
      });
      priceInput?.addEventListener('input', updatePreview);
      paidInput?.addEventListener('input', () => {
        paidManuallyEdited = true;
        updatePreview();
      });
      panel.querySelector('#rsl-sale-pay-full')?.addEventListener('click', () => {
        paidManuallyEdited = false;
        const jual = parseIDR(priceInput?.value);
        if (paidInput) paidInput.value = jual > 0 ? formatIDRInput(jual) : '';
        updatePreview();
      });

      renderUnitPicker();
      updatePreview();

      panel.querySelector('#rsl-create-sale-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const u = getSelected();
        if (!u) {
          showToast('Pilih unit Siap Jual terlebih dahulu', 'error');
          return;
        }
        const fd = new FormData(e.target);
        const customerName = String(fd.get('customerName') || '').trim();
        const tanggalJual = String(fd.get('tanggalJual') || '').trim();
        const hargaJual = parseIDR(fd.get('hargaJual'));
        const paidRaw = String(fd.get('salePaidAmount') || '').trim();
        const salePaidAmount = paidRaw === '' ? hargaJual : parseIDR(paidRaw);
        const modal = getHargaModal(u);
        const profit = hargaJual - modal;

        if (!customerName) {
          showToast('Nama customer wajib diisi', 'error');
          return;
        }
        if (hargaJual <= 0) {
          showToast('Harga Jual wajib lebih dari Rp0', 'error');
          return;
        }
        if (salePaidAmount > hargaJual) {
          showToast('Nominal dibayar tidak boleh melebihi Harga Jual', 'error');
          return;
        }

        openSavePreviewModal({
          title: `Pratinjau Penjualan ${u.orderCode}`,
          rows: [
            { label: 'Unit', value: `${u.tipeHp} ${u.kapasitas || ''} ${u.warna || ''} (Resi ${getResiKey(u)} · ${u.isBc ? 'BC' : 'Non-BC'} · IMEI ${u.imei1 || '-'})` },
            { label: 'Customer', value: `${customerName}${fd.get('customerPhone') ? ` · ${fd.get('customerPhone')}` : ''}` },
            { label: 'Tanggal Jual', value: formatDateID(tanggalJual) },
            { label: 'Harga Modal', value: formatIDR(modal), num: true },
            { label: 'Harga Jual', value: formatIDR(hargaJual), num: true, highlight: true },
            { label: 'Keuntungan Unit', value: `${profit >= 0 ? '+' : ''}${formatIDR(profit)}`, num: true },
            { label: 'Pembayaran', value: `${formatIDR(salePaidAmount)} (${salePaidAmount >= hargaJual ? 'Lunas' : `Sisa ${formatIDR(hargaJual - salePaidAmount)}`})`, num: true },
          ],
          onConfirm: () => {
            try {
              engine.sellResellerUnit(u.id, {
                customerName,
                customerPhone: fd.get('customerPhone'),
                customerAddress: fd.get('customerAddress'),
                tanggalJual,
                hargaJual,
                salePaymentMethod: fd.get('salePaymentMethod'),
                salePaidAmount,
                saleAccountId: fd.get('saleAccountId') || '',
                saleNotes: fd.get('saleNotes'),
              });
              closeModal();
              showToast(`${u.orderCode} terjual ke ${customerName} · Untung ${formatIDR(profit)}`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openResellerSaleDetailModal(orderId, engine, { openAddPayment = false } = {}) {
  const r = (engine.state.resellerOrders || []).find((x) => x.id === orderId);
  if (!r || !r.sold) return;
  const modal = getHargaModal(r);
  const profit = (r.hargaJual || 0) - modal;
  const rem = getSaleRemaining(r);
  const payMethods = getPaymentMethodOptions(engine);
  const payments = r.salePayments || [];

  openModal({
    title: `Detail Penjualan Reseller - ${r.orderCode}`,
    size: 'md',
    bodyHTML: `
      <div class="form-section">
        <div class="form-grid">
          <div><div class="field-hint">Customer</div><strong>${escapeHTML(r.customerName || '-')}</strong></div>
          <div><div class="field-hint">No. WhatsApp</div><strong>${escapeHTML(r.customerPhone || '-')}</strong></div>
          <div><div class="field-hint">Unit &amp; No. Resi</div><strong>${escapeHTML(`${r.tipeHp} ${r.kapasitas || ''} · Resi ${getResiKey(r)}`)} ${bcBadge(r)}</strong></div>
          <div><div class="field-hint">IMEI 1 / 2</div><strong class="mono">${escapeHTML(r.imei1 || '-')} ${r.imei2 ? `/ ${escapeHTML(r.imei2)}` : ''}</strong></div>
          <div><div class="field-hint">Tanggal Jual</div><strong>${r.tanggalJual ? formatDateID(r.tanggalJual) : '-'}</strong></div>
          <div><div class="field-hint">Alamat / Catatan</div><strong>${escapeHTML(r.customerAddress || r.saleNotes || '-')}</strong></div>
        </div>
        <div class="summary-box">
          <div><div class="summary-item-label">Harga Modal</div><div class="summary-item-val num">${formatIDR(modal)}</div></div>
          <div><div class="summary-item-label">Harga Jual</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(r.hargaJual)}</div></div>
          <div><div class="summary-item-label">Keuntungan</div><div class="summary-item-val num" style="color:${profit >= 0 ? 'var(--success)' : 'var(--danger)'};">${profit >= 0 ? '+' : ''}${formatIDR(profit)}</div></div>
          <div><div class="summary-item-label">Sisa Piutang</div><div class="summary-item-val num" style="color:${rem > 0 ? 'var(--warning)' : 'var(--success)'};">${rem > 0 ? formatIDR(rem) : 'Lunas'}</div></div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Riwayat Pembayaran Customer (${payments.length})</div>
        ${
          payments.length === 0
            ? `<div class="field-hint">Belum ada pembayaran tercatat.</div>`
            : payments
                .map(
                  (p) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12.5px;">
                    <div><strong>${formatDateID(p.date)}</strong> · ${escapeHTML(p.method || '-')} ${p.notes ? `<span style="color:var(--muted);">(${escapeHTML(p.notes)})</span>` : ''}</div>
                    <strong class="num" style="color:var(--success);">${formatIDR(p.amount)}</strong>
                  </div>`
                )
                .join('')
        }
      </div>

      ${
        rem > 0
          ? `<form id="rsl-add-sale-pay-form" class="form-section" style="margin-bottom:0;border-color:var(--primary);background:#F5F8FF;">
              <div class="form-section-title" style="color:var(--primary);">${icon('plus', 14)} Tambah Pembayaran Pelunasan (Sisa ${formatIDR(rem)})</div>
              <div class="form-grid cols-2">
                <div class="form-field">
                  <label>Tanggal Bayar <span class="req">*</span></label>
                  <input class="input" type="date" name="paymentDate" value="${todayWIB()}" required />
                </div>
                <div class="form-field">
                  <label>Nominal (IDR) <span class="req">*</span></label>
                  <input class="input num" name="amount" id="rsl-add-pay-amt" inputmode="numeric" value="${formatIDRInput(rem)}" required />
                </div>
                <div class="form-field">
                  <label>Metode</label>
                  ${renderCombobox({ name: 'method', value: r.salePaymentMethod || payMethods[0] || 'Transfer Bank', options: payMethods })}
                </div>
                ${renderResellerAccountField(engine, { name: 'accountId', value: r.saleAccountId || '', label: 'Masuk ke Rekening Reseller' })}
                <div class="form-field">
                  <label>Catatan</label>
                  <input class="input" name="notes" placeholder="Pelunasan / cicilan..." />
                </div>
              </div>
              <div style="margin-top:12px;display:flex;justify-content:flex-end;">
                <button type="submit" class="btn btn-primary btn-sm">${icon('checkCircle', 14)} Simpan Pembayaran</button>
              </div>
            </form>`
          : ''
      }
    `,
    footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Tutup</button>`,
    onMount: (panel) => {
      mountComboboxes(panel);
      if (openAddPayment) panel.querySelector('#rsl-add-pay-amt')?.focus();
      panel.querySelector('#rsl-add-sale-pay-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.addResellerSalePayment(r.id, {
            paymentDate: fd.get('paymentDate'),
            amount: parseIDR(fd.get('amount')),
            method: fd.get('method'),
            accountId: fd.get('accountId') || '',
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Pembayaran pelunasan customer berhasil dicatat');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openPayDebtModal({ partyType, partyName }, engine) {
  const summary = engine.getResellerDebtSummary();
  const list = partyType === 'SUPPLIER' ? summary.suppliers : summary.pjs;
  const target = list.find((x) => x.partyName.toLowerCase() === String(partyName || '').trim().toLowerCase());
  if (!target || target.sisaUtang <= 0) {
    showToast('Tidak ada sisa utang aktif untuk pihak ini', 'warning');
    return;
  }
  const payMethods = getPaymentMethodOptions(engine);
  const labelType = partyType === 'SUPPLIER' ? 'Supplier (Akumulasi Harga Take)' : 'PJ (Akumulasi Pajak)';

  openModal({
    title: `Bayar Utang ${partyType === 'SUPPLIER' ? 'Supplier' : 'PJ'}: ${target.partyName}`,
    size: 'md',
    bodyHTML: `
      <form id="rsl-pay-debt-form" class="form-grid">
        <div class="form-field full">
          <div class="summary-box" style="margin-top:0;">
            <div><div class="summary-item-label">${escapeHTML(labelType)}</div><div class="summary-item-val">${escapeHTML(target.partyName)} (${target.unitCount} unit)</div></div>
            <div><div class="summary-item-label">Total Utang</div><div class="summary-item-val num">${formatIDR(target.totalUtang)}</div></div>
            <div><div class="summary-item-label">Sudah Dibayar</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(target.totalDibayar)}</div></div>
            <div><div class="summary-item-label">Sisa Utang</div><div class="summary-item-val num" style="color:var(--danger);">${formatIDR(target.sisaUtang)}</div></div>
          </div>
        </div>

        <div class="form-field">
          <label>Tanggal Bayar <span class="req">*</span></label>
          <input class="input" type="date" name="paymentDate" value="${todayWIB()}" required />
        </div>

        <div class="form-field">
          <label>Nominal Bayar (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="debt-pay-amount" inputmode="numeric" value="${formatIDRInput(target.sisaUtang)}" required />
          <span class="field-hint"><button type="button" class="btn btn-ghost btn-sm" id="debt-pay-full-btn" style="padding:2px 6px;">Isi Lunas (${formatIDR(target.sisaUtang)})</button></span>
        </div>

        <div class="form-field">
          <label>Metode Pembayaran</label>
          ${renderCombobox({ name: 'paymentMethod', value: payMethods[0] || 'Transfer Bank', options: payMethods })}
        </div>

        ${renderResellerAccountField(engine, { name: 'accountId', label: 'Bayar dari Rekening Reseller' })}

        <div class="form-field">
          <label>Catatan</label>
          <input class="input" name="notes" placeholder="Contoh: Transfer BCA / cicilan tahap 1" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-pay-debt-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Pembayaran Utang</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const amtInp = panel.querySelector('#debt-pay-amount');
      panel.querySelector('#debt-pay-full-btn')?.addEventListener('click', () => {
        if (amtInp) amtInp.value = formatIDRInput(target.sisaUtang);
      });
      panel.querySelector('#rsl-pay-debt-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        try {
          engine.recordResellerDebtPayment({
            partyType,
            partyName: target.partyName,
            paymentDate: fd.get('paymentDate'),
            amount,
            paymentMethod: fd.get('paymentMethod'),
            accountId: fd.get('accountId') || '',
            notes: fd.get('notes'),
          });
          closeModal();
          showToast(`Pembayaran utang ${formatIDR(amount)} ke ${target.partyName} berhasil dicatat`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditDebtPaymentModal(paymentId, engine) {
  const p = (engine.state.resellerDebtPayments || []).find((x) => x.id === paymentId);
  if (!p) return;
  const payMethods = getPaymentMethodOptions(engine);

  openModal({
    title: `Edit Pembayaran Utang - ${p.partyName}`,
    size: 'sm',
    bodyHTML: `
      <form id="rsl-edit-debt-pay-form" class="form-grid">
        <div class="form-field full"><label>Tanggal Bayar <span class="req">*</span></label><input class="input" type="date" name="paymentDate" value="${escapeHTML(p.paymentDate)}" required /></div>
        <div class="form-field full"><label>Nominal Bayar (IDR) <span class="req">*</span></label><input class="input num" name="amount" inputmode="numeric" value="${formatIDRInput(p.amount)}" required /></div>
        <div class="form-field full"><label>Metode</label>${renderCombobox({ name: 'paymentMethod', value: p.paymentMethod || '', options: payMethods })}</div>
        ${renderResellerAccountField(engine, { name: 'accountId', value: p.accountId || '', label: 'Rekening Reseller', full: true })}
        <div class="form-field full"><label>Catatan</label><input class="input" name="notes" value="${escapeHTML(p.notes || '')}" /></div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-edit-debt-pay-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      panel.querySelector('#rsl-edit-debt-pay-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateResellerDebtPayment(p.id, {
            paymentDate: fd.get('paymentDate'),
            amount: parseIDR(fd.get('amount')),
            paymentMethod: fd.get('paymentMethod'),
            accountId: fd.get('accountId') || '',
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Pembayaran utang berhasil diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openDebtDetailModal({ partyType, partyName }, engine) {
  const summary = engine.getResellerDebtSummary();
  const list = partyType === 'SUPPLIER' ? summary.suppliers : summary.pjs;
  const target = list.find((x) => x.partyName.toLowerCase() === String(partyName || '').trim().toLowerCase());
  if (!target) return;
  const isSup = partyType === 'SUPPLIER';

  openModal({
    title: `Rincian Utang ${isSup ? 'Supplier' : 'PJ'}: ${target.partyName}`,
    size: 'lg',
    bodyHTML: `
      <div class="summary-box" style="margin-top:0;margin-bottom:14px;">
        <div><div class="summary-item-label">Total Unit</div><div class="summary-item-val num">${target.unitCount} unit</div></div>
        <div><div class="summary-item-label">Total Utang (${isSup ? 'Take' : 'Pajak'})</div><div class="summary-item-val num">${formatIDR(target.totalUtang)}</div></div>
        <div><div class="summary-item-label">Sudah Dibayar</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(target.totalDibayar)}</div></div>
        <div><div class="summary-item-label">Sisa Utang</div><div class="summary-item-val num" style="color:${target.sisaUtang > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(target.sisaUtang)}</div></div>
      </div>

      <div class="form-section">
        <div class="form-section-title">Daftar Unit Penyusun Akumulasi Utang (${target.units.length})</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>No. Resi &amp; Tgl Kirim</th>
                <th>Unit</th>
                <th>Status</th>
                <th class="num">${isSup ? 'Harga Take' : 'Pajak'}</th>
              </tr>
            </thead>
            <tbody>
              ${target.units
                .map(
                  (u) => `<tr>
                    <td><span class="mono" style="font-weight:600;">${escapeHTML(getResiKey(u))}</span> · ${u.tanggalKirim ? formatDateID(u.tanggalKirim) : '-'}</td>
                    <td><strong>${escapeHTML(u.tipeHp)} ${escapeHTML(u.kapasitas || '')}</strong> · ${escapeHTML(u.warna || '-')}</td>
                    <td>${resellerStatusBadge(getReadinessStatus(u))}</td>
                    <td class="num" style="font-weight:700;">${formatIDR(isSup ? u.hargaBeli : u.pajak)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="form-section" style="margin-bottom:0;">
        <div class="form-section-title">Riwayat Pembayaran (${target.payments.length})</div>
        ${
          target.payments.length === 0
            ? `<div class="field-hint">Belum ada pembayaran untuk ${escapeHTML(target.partyName)}.</div>`
            : target.payments
                .map(
                  (p) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12.5px;">
                    <div><strong>${formatDateID(p.paymentDate)}</strong> · ${escapeHTML(p.paymentMethod || '-')} ${p.notes ? `<span style="color:var(--muted);">(${escapeHTML(p.notes)})</span>` : ''}</div>
                    <strong class="num" style="color:var(--success);">${formatIDR(p.amount)}</strong>
                  </div>`
                )
                .join('')
        }
      </div>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Tutup</button>
      ${target.sisaUtang > 0 ? `<button type="button" class="btn btn-primary" id="debt-detail-pay-now">${icon('wallet', 14)} Bayar Utang Sekarang</button>` : ''}
    `,
    onMount: (panel) => {
      panel.querySelector('#debt-detail-pay-now')?.addEventListener('click', () => {
        openPayDebtModal({ partyType, partyName: target.partyName }, engine);
      });
    },
  });
}
