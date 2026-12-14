// Reseller Workspace: List Barang Bawaan (Tipper/PJ/Seller) -> Landing Indonesia -> Jual ke Pembeli (Clearday DESIGN.md).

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
import { generateResellerReportPDF } from '../components/reportPdf.js';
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
  renderCombobox,
  renderHorizontalBars,
  renderPaginationBar,
  renderSortHeader,
  showToast,
  sortRowsBy,
} from '../components/ui.js';

function getStorageOptions(engine) {
  const fromMaster = engine.state.storageOptions || [];
  const fromOrders = (engine.state.resellerOrders || []).map((r) => r.kapasitas).filter(Boolean);
  return [...new Set([...fromMaster, ...fromOrders])];
}

const resellerFilter = {
  tab: 'active', // 'active' | 'sold'
  statusSub: 'all', // 'all' | 'white' | 'green'
  dateFrom: '',
  dateTo: '',
  search: '',
  page: 1,
};
const resellerSort = { key: 'date', dir: 'desc' };

function matchesDateRange(r, from, to) {
  if (!from && !to) return true;
  const dates = [r.tanggalJual, r.tanggalLanding, r.tanggalKirim, (r.createdAt || '').slice(0, 10)].filter(Boolean);
  if (dates.length === 0) return true;
  return dates.some((d) => (!from || d >= from) && (!to || d <= to));
}

/**
 * 3-Color Row State Rule:
 * - 'black' (Hitam): Sudah Laku / Terjual
 * - 'green' (Hijau): Sudah Sampai / Landing di Indonesia (siap dijual)
 * - 'white' (Putih): Belum Sampai (atau belum landing & belum ada harga jual)
 */
function getResellerRowState(r) {
  if (!r) return 'white';
  const txt = String(r.statusLanding || '').trim().toLowerCase();
  if (r.sold || txt === 'sold' || txt === 'laku') return 'black';
  const isNotLandedText =
    txt.includes('belum') ||
    txt === 'po' ||
    txt.includes('otw') ||
    txt.includes('proses') ||
    txt.includes('pending');
  if (!isNotLandedText && (Boolean(String(r.tanggalLanding || '').trim()) || Boolean(txt))) {
    return 'green';
  }
  return 'white';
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

function renderLandingControl(r) {
  const state = getResellerRowState(r);
  if (state === 'black') {
    return `<span class="rsl-badge-sold-dark">Laku</span>`;
  }
  const isLanded = state === 'green';
  const rawNote = String(r.statusLanding || '').trim();
  const showCustomNote =
    rawNote &&
    !['LANDING', 'BELUM_LANDING', 'PO', 'SOLD'].includes(rawNote.toUpperCase());
  return `
    <div class="rsl-check-cell">
      <input
        type="checkbox"
        class="rsl-check-only"
        data-rsl-toggle-landing="${r.id}"
        aria-label="${isLanded ? 'Sudah landing' : 'Ceklis sudah landing'}"
        title="${isLanded ? 'Sudah landing (klik untuk batal)' : 'Ceklis jika barang sudah sampai Indonesia agar bisa dijual'}"
        ${isLanded ? 'checked' : ''}
      />
      ${r.tanggalLanding ? `<div style="font-size:11px;font-weight:600;">${formatDateID(r.tanggalLanding)}</div>` : ''}
      ${showCustomNote ? `<div class="rsl-muted" style="font-size:10.5px;color:var(--muted);">${escapeHTML(rawNote)}</div>` : ''}
    </div>
  `;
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
    'Kode', 'Tanggal Kirim', 'Supplier / Seller', 'Tipper / Pembawa', 'PJ', 'Tipe HP', 'Kapasitas', 'Warna',
    'IMEI 1', 'IMEI 2', 'Harga Take', 'Tanggal Landing Indonesia', 'Landing',
    'Resi', 'Lalamove', 'Pajak', 'Harga Total', 'Pembeli', 'Tanggal Jual', 'Harga Jual', 'Keuntungan', 'Status Warna', 'Keterangan',
  ];
  const rows = list.map((r) => {
    const state = getResellerRowState(r);
    const stateLabel = state === 'black' ? 'HITAM (LAKU)' : state === 'green' ? 'HIJAU (LANDING)' : 'PUTIH (BELUM SAMPAI)';
    const profit = r.hargaJual > 0 ? r.hargaJual - r.hargaTotal : '';
    return [
      r.orderCode, r.tanggalKirim, r.namaSeller, r.namaTipper, r.pj, r.tipeHp, r.kapasitas, r.warna,
      r.imei1, r.imei2, r.hargaBeli, r.tanggalLanding, r.statusLanding,
      r.noResi || '', r.resiLalamove, r.pajak, r.hargaTotal, r.customerName || '', r.tanggalJual || '', r.hargaJual || '', profit, stateLabel, r.keterangan,
    ];
  });
  downloadTextFile(filename, toCSV(headers, rows), 'text/csv;charset=utf-8');
}

export function renderResellerPage(container, ctx) {
  const { engine, subPage = 'dashboard', params = {}, navigate } = ctx;
  const allOrders = engine.state.resellerOrders || [];

  const activeSub = subPage || 'dashboard';
  if (activeSub === 'dashboard') {
    renderResellerDashboard(container, ctx, allOrders);
    return;
  }
  if (activeSub === 'summary') {
    renderResellerSummary(container, ctx, allOrders);
    return;
  }

  if (activeSub === 'sold') {
    resellerFilter.tab = 'sold';
  } else if (activeSub === 'po') {
    resellerFilter.tab = 'active';
    resellerFilter.statusSub = 'white';
  } else if (activeSub === 'landing') {
    resellerFilter.tab = 'active';
    resellerFilter.statusSub = 'green';
  } else if (activeSub === 'active' || activeSub === 'unassigned') {
    resellerFilter.tab = 'active';
  }

  if (params && params.statusSub) {
    resellerFilter.statusSub = params.statusSub;
    resellerFilter.page = 1;
    delete params.statusSub;
  }

  const q = resellerFilter.search.trim().toLowerCase();
  const matchSearch = (r) => {
    if (!q) return true;
    const hay = `${r.orderCode} ${r.batchCode} ${r.namaSeller} ${r.customerName} ${r.tipeHp} ${r.warna} ${r.imei1} ${r.imei2} ${r.statusLanding} ${r.pj} ${r.namaTipper} ${r.noResi || ''} ${r.resiLalamove} ${r.tanggalJual || ''} ${r.keterangan}`.toLowerCase();
    return hay.includes(q);
  };

  const dateScopedAll = allOrders.filter((r) => matchesDateRange(r, resellerFilter.dateFrom, resellerFilter.dateTo));
  const searched = dateScopedAll.filter(matchSearch);
  const activeAll = searched.filter((r) => getResellerRowState(r) !== 'black');
  const pendingOrders = searched.filter((r) => getResellerRowState(r) === 'white');
  const landingOrders = searched.filter((r) => getResellerRowState(r) === 'green');
  const soldOrders = searched.filter((r) => getResellerRowState(r) === 'black');

  const activeVisible =
    resellerFilter.statusSub === 'white'
      ? pendingOrders
      : resellerFilter.statusSub === 'green'
        ? landingOrders
        : activeAll;

  const currentList = sortRowsBy(resellerFilter.tab === 'sold' ? soldOrders : activeVisible, resellerSort, (r, k) => {
    if (k === 'total') return r.hargaTotal;
    if (k === 'jual') return r.hargaJual;
    if (k === 'landing') return r.tanggalLanding || '';
    return r.tanggalJual || r.tanggalKirim || r.tanggalLanding || r.createdAt || '';
  });

  const pg = paginateList(currentList, resellerFilter.page, 10);
  resellerFilter.page = pg.page;

  const totalUnitAktif = dateScopedAll.filter((r) => getResellerRowState(r) !== 'black');
  const totalUnitWhite = dateScopedAll.filter((r) => getResellerRowState(r) === 'white');
  const totalUnitGreen = dateScopedAll.filter((r) => getResellerRowState(r) === 'green');
  const totalUnitBlack = dateScopedAll.filter((r) => getResellerRowState(r) === 'black');
  const valueBarangAktif = totalUnitAktif.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const valueBelumSampai = totalUnitWhite.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const valueSiapJual = totalUnitGreen.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const totalOmzet = totalUnitBlack.reduce((s, r) => s + (r.hargaJual || 0), 0);
  const totalProfitUnit = totalUnitBlack
    .filter((r) => r.hargaJual > 0)
    .reduce((s, r) => s + (r.hargaJual - r.hargaTotal), 0);

  container.innerHTML = `
    <div class="kpi-grid">
      ${kpiTile({
        iconName: 'wallet',
        tone: 'primary',
        label: 'Nilai Value Barang Aktif',
        value: formatIDR(valueBarangAktif),
        sub: `${totalUnitAktif.length} unit belum terjual`,
        actionAttr: `data-rsl-kpi="all"`,
        isActive: resellerFilter.tab === 'active' && resellerFilter.statusSub === 'all',
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: totalProfitUnit < 0 ? 'danger' : 'success',
        label: 'Total Keuntungan',
        value: formatIDR(totalProfitUnit),
        sub: `Margin: ${formatPercent(totalProfitUnit, totalOmzet)}`,
        valueClass: totalProfitUnit < 0 ? 'danger' : 'success',
      })}
      ${kpiTile({
        iconName: 'clock',
        tone: 'neutral',
        label: 'Unit Belum Sampai',
        value: `${totalUnitWhite.length} unit`,
        sub: `Value: ${formatIDR(valueBelumSampai)}`,
        actionAttr: `data-rsl-kpi="white"`,
        isActive: resellerFilter.tab === 'active' && resellerFilter.statusSub === 'white',
      })}
      ${kpiTile({
        iconName: 'truck',
        tone: 'success',
        label: 'Sudah Sampai, Blm Terjual',
        value: `${totalUnitGreen.length} unit`,
        sub: `Siap jual · ${formatIDR(valueSiapJual)}`,
        valueClass: 'success',
        actionAttr: `data-rsl-kpi="green"`,
        isActive: resellerFilter.tab === 'active' && resellerFilter.statusSub === 'green',
      })}
      ${kpiTile({
        iconName: 'checkCircle',
        tone: 'neutral',
        label: 'Unit Terjual / Laku',
        value: `${totalUnitBlack.length} unit`,
        sub: `Omzet: ${formatIDR(totalOmzet)}`,
        actionAttr: `data-rsl-kpi="sold"`,
        isActive: resellerFilter.tab === 'sold',
      })}
    </div>

    <div class="rsl-viewbar">
      <div class="rsl-viewbar-left">
        <div class="rsl-seg-tabs" role="tablist">
          <button type="button" class="rsl-seg-btn ${resellerFilter.tab === 'active' ? 'active' : ''}" data-rsl-tab="active">
            ${icon('layers', 14)} List Barang <span class="rsl-seg-count">${activeAll.length}</span>
          </button>
          <button type="button" class="rsl-seg-btn ${resellerFilter.tab === 'sold' ? 'active' : ''}" data-rsl-tab="sold">
            ${icon('checkCircle', 14)} Arsip Terjual <span class="rsl-seg-count">${soldOrders.length}</span>
          </button>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="rsl-date-bar" title="Tarik data & laporan PDF dari tanggal sampai tanggal">
          ${icon('calendar', 14)}
          <input type="date" id="rsl-date-from" aria-label="Dari tanggal" value="${escapeHTML(resellerFilter.dateFrom)}" />
          <span>s/d</span>
          <input type="date" id="rsl-date-to" aria-label="Sampai tanggal" value="${escapeHTML(resellerFilter.dateTo)}" />
          ${
            resellerFilter.dateFrom || resellerFilter.dateTo
              ? `<button type="button" id="rsl-date-clear" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;" title="Reset tanggal">${icon('close', 13)}</button>`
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
              <input type="search" id="rsl-search" placeholder="Cari tipper/pembawa, PJ, seller, pembeli, tipe HP, IMEI 1/2, resi, Lalamove..." value="${escapeHTML(resellerFilter.search)}" />
            </div>
            ${
              resellerFilter.tab === 'active'
                ? `<select class="input rsl-status-select" id="rsl-status-filter" aria-label="Filter status unit">
                    <option value="all" ${resellerFilter.statusSub === 'all' ? 'selected' : ''}>Semua Status (${activeAll.length})</option>
                    <option value="white" ${resellerFilter.statusSub === 'white' ? 'selected' : ''}>Belum Sampai · Putih (${pendingOrders.length})</option>
                    <option value="green" ${resellerFilter.statusSub === 'green' ? 'selected' : ''}>Sudah Landing · Hijau (${landingOrders.length})</option>
                  </select>`
                : ''
            }
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-export-csv">${icon('download', 14)} Ekspor CSV</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-rsl-new-list">${icon('plus', 15)} Input List Barang</button>
          </div>
        </div>
      </div>

      <div class="rsl-color-legend">
        <span style="font-weight:600;color:var(--text);">Warna Baris:</span>
        <span class="rsl-legend-item"><span class="rsl-swatch white"></span> Putih = Belum Sampai</span>
        <span class="rsl-legend-item"><span class="rsl-swatch green"></span> Hijau = Sudah Landing (Ceklis untuk Jual)</span>
        <span class="rsl-legend-item"><span class="rsl-swatch black"></span> Hitam = Sudah Terjual</span>
      </div>

      ${
        currentList.length === 0
          ? emptyStateHTML(
              'Belum ada list barang pada filter ini',
              'Ubah rentang tanggal / pencarian, atau klik "Input List Barang" untuk menambahkan daftar unit bawaan.',
              'truck'
            )
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tgl Kirim & Kode', 'date', resellerSort)}
                    <th>Pembawa (Tipper / PJ) &amp; Supplier</th>
                    <th>Tipe HP &amp; IMEI 1 / 2</th>
                    ${renderSortHeader('Landing', 'landing', resellerSort)}
                    <th>Resi &amp; Lalamove</th>
                    <th class="num">Harga Take &amp; Pajak</th>
                    ${renderSortHeader('Harga Total', 'total', resellerSort, 'num')}
                    ${renderSortHeader('Pembeli, Tgl Jual &amp; Untung', 'jual', resellerSort, 'num')}
                    <th>Keterangan</th>
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map((r) => {
                      const rowState = getResellerRowState(r);
                      const rowClass =
                        rowState === 'black'
                          ? 'rsl-row-black'
                          : rowState === 'green'
                            ? 'rsl-row-green'
                            : 'rsl-row-white';
                      const hasSellPrice = Number(r.hargaJual || 0) > 0;
                      const profit = hasSellPrice ? r.hargaJual - r.hargaTotal : 0;
                      return `<tr class="${rowClass}">
                        <td style="white-space:nowrap;">
                          <div style="font-weight:600;">${r.tanggalKirim ? formatDateID(r.tanggalKirim) : '-'}</div>
                          <div class="mono rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">${escapeHTML(r.orderCode)}</div>
                        </td>
                        <td>
                          <div style="font-weight:600;">${escapeHTML(r.namaTipper || r.namaSeller || '-')}</div>
                          <div class="rsl-muted" style="font-size:11.5px;color:var(--muted);margin-top:2px;">
                            PJ: <strong>${escapeHTML(r.pj || '-')}</strong> · Supplier: ${escapeHTML(r.namaSeller || '-')}
                          </div>
                        </td>
                        <td>
                          <div style="font-weight:600;">
                            ${escapeHTML(r.tipeHp)}${r.kapasitas ? `<span class="rsl-cap-tag">${escapeHTML(r.kapasitas)}</span>` : ''}
                          </div>
                          <div class="rsl-muted" style="font-size:11.5px;color:var(--muted);margin-top:2px;">${escapeHTML(r.warna || '-')}</div>
                          <div class="mono rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">
                            IMEI 1: ${escapeHTML(r.imei1 || '-')}<br />IMEI 2: ${escapeHTML(r.imei2 || '-')}
                          </div>
                        </td>
                        <td style="text-align:center;">${renderLandingControl(r)}</td>
                        <td>
                          <div class="mono" style="font-size:11.5px;"><strong>Resi:</strong> ${escapeHTML(r.noResi || '-')}</div>
                          ${
                            r.resiLalamove
                              ? `<div class="rsl-resi-tag">Lalamove: ${escapeHTML(r.resiLalamove)}</div>`
                              : `<div class="rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">Lalamove: -</div>`
                          }
                        </td>
                        <td class="num">
                          <div style="font-size:12px;font-weight:600;">Take: ${formatIDR(r.hargaBeli)}</div>
                          <div class="rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">Pajak: ${formatIDR(r.pajak)}</div>
                        </td>
                        <td class="num" style="font-weight:700;">${formatIDR(r.hargaTotal)}</td>
                        <td class="num">
                          ${
                            r.customerName
                              ? `<div style="font-size:11.5px;font-weight:600;color:${rowState === 'black' ? '#93C5FD' : 'var(--primary)'};">${escapeHTML(r.customerName)}</div>`
                              : ''
                          }
                          ${
                            r.tanggalJual
                              ? `<div class="rsl-muted" style="font-size:11px;color:var(--muted);margin-top:1px;">Jual: ${formatDateID(r.tanggalJual)}</div>`
                              : ''
                          }
                          ${
                            hasSellPrice
                              ? `<div style="font-weight:700;margin-top:2px;">${formatIDR(r.hargaJual)}</div>
                                 <div class="rsl-profit-pill ${profit >= 0 ? 'pos' : 'neg'}">Untung: ${profit >= 0 ? '+' : ''}${formatIDR(profit)}</div>`
                              : `<div class="rsl-muted" style="font-size:11.5px;color:var(--muted);">Belum terjual</div>`
                          }
                        </td>
                        <td class="rsl-muted" style="max-width:155px;font-size:12px;color:var(--muted);">${escapeHTML(r.keterangan || '-')}</td>
                        <td class="col-actions">
                          <div class="action-group">
                            ${
                              rowState === 'green'
                                ? `<button type="button" class="settle-check-btn" data-rsl-sell="${r.id}" title="Jual unit ini ke customer">${icon('shoppingBag', 13)} Jual</button>`
                                : rowState === 'white'
                                  ? `<button type="button" class="rsl-sell-locked" disabled title="Ceklis Landing terlebih dahulu agar unit bisa dijual">${icon('clock', 12)} Tunggu</button>`
                                  : `<button type="button" class="act-btn act-icon act-warn" data-rsl-unsold="${r.id}" title="Kembalikan ke List Aktif">${icon('undo', 14)}</button>`
                            }
                            <button type="button" class="act-btn act-icon act-edit" data-rsl-edit="${r.id}" title="Edit Data Unit">${icon('edit', 14)}</button>
                            <button type="button" class="act-btn act-icon act-danger" data-rsl-del="${r.id}" title="Hapus Baris">${icon('trash', 14)}</button>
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
    </div>
  `;

  container.querySelectorAll('[data-rsl-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      resellerFilter.tab = btn.dataset.rslTab;
      if (btn.dataset.rslTab === 'active') resellerFilter.statusSub = 'all';
      resellerFilter.page = 1;
      if (navigate) navigate('reseller', btn.dataset.rslTab);
      else renderResellerPage(container, ctx);
    });
  });

  container.querySelector('#rsl-status-filter')?.addEventListener('change', (e) => {
    resellerFilter.statusSub = e.target.value;
    resellerFilter.page = 1;
    renderResellerPage(container, ctx);
  });

  container.querySelectorAll('[data-rsl-kpi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.rslKpi;
      resellerFilter.page = 1;
      if (target === 'sold') {
        resellerFilter.tab = 'sold';
        if (navigate) navigate('reseller', 'sold');
        else renderResellerPage(container, ctx);
      } else {
        resellerFilter.tab = 'active';
        resellerFilter.statusSub = target;
        if (navigate && activeSub !== 'active') navigate('reseller', 'active', { statusSub: target });
        else renderResellerPage(container, ctx);
      }
    });
  });

  container.querySelector('#rsl-date-from')?.addEventListener('change', (e) => {
    resellerFilter.dateFrom = e.target.value;
    resellerFilter.page = 1;
    renderResellerPage(container, ctx);
  });

  container.querySelector('#rsl-date-to')?.addEventListener('change', (e) => {
    resellerFilter.dateTo = e.target.value;
    resellerFilter.page = 1;
    renderResellerPage(container, ctx);
  });

  container.querySelector('#rsl-date-clear')?.addEventListener('click', () => {
    resellerFilter.dateFrom = '';
    resellerFilter.dateTo = '';
    resellerFilter.page = 1;
    renderResellerPage(container, ctx);
  });

  container.querySelector('#rsl-download-pdf')?.addEventListener('click', () => {
    const scopeLabel =
      resellerFilter.tab === 'sold'
        ? 'Arsip Terjual'
        : resellerFilter.statusSub === 'white'
          ? 'Unit Belum Sampai'
          : resellerFilter.statusSub === 'green'
            ? 'Unit Siap Jual (Landing)'
            : 'Semua Unit Reseller (Periode)';
    const pdfRows =
      resellerFilter.tab === 'active' && resellerFilter.statusSub === 'all' && !resellerFilter.search.trim()
        ? dateScopedAll
        : currentList;
    generateResellerReportPDF({
      engine,
      rows: pdfRows,
      startDate: resellerFilter.dateFrom,
      endDate: resellerFilter.dateTo,
      scopeLabel,
    });
    showToast(`Laporan PDF Reseller (${pdfRows.length} unit) berhasil diunduh`);
  });

  bindSortHeaders(container, resellerSort, () => {
    resellerFilter.page = 1;
    renderResellerPage(container, ctx);
  });

  bindPaginationBar(container, 'rsl-pg', pg, (nextPage) => {
    resellerFilter.page = nextPage;
    renderResellerPage(container, ctx);
  });

  container.querySelector('#rsl-search')?.addEventListener('input', (e) => {
    resellerFilter.search = e.target.value;
    resellerFilter.page = 1;
    renderResellerPage(container, ctx);
  });

  container.querySelector('#btn-rsl-new-list')?.addEventListener('click', () => openInputListModal(engine));

  container.querySelector('#rsl-export-csv')?.addEventListener('click', () => {
    exportResellerCSV(currentList, `istock-reseller-${todayWIB()}.csv`);
    showToast('Data Reseller berhasil diekspor ke CSV');
  });

  container.querySelectorAll('[data-rsl-toggle-landing]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const r = allOrders.find((x) => x.id === cb.dataset.rslToggleLanding);
      if (!r || r.sold) return;
      if (cb.checked) {
        engine.updateResellerOrder(r.id, {
          statusLanding: 'LANDING',
          tanggalLanding: r.tanggalLanding || todayWIB(),
        });
        showToast(`${r.orderCode} diceklis Sudah Landing (Hijau) dan kini siap dijual`);
      } else {
        engine.updateResellerOrder(r.id, {
          statusLanding: 'BELUM_LANDING',
          tanggalLanding: '',
        });
        showToast(`${r.orderCode} dikembalikan ke status Belum Sampai (Putih)`);
      }
    });
  });

  container.querySelectorAll('[data-rsl-sell]').forEach((btn) => {
    btn.addEventListener('click', () => openSellUnitModal(btn.dataset.rslSell, engine));
  });

  container.querySelectorAll('[data-rsl-unsold]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = allOrders.find((x) => x.id === btn.dataset.rslUnsold);
      if (!r) return;
      engine.updateResellerOrder(r.id, { sold: false });
      showToast(`${r.orderCode} dikembalikan ke list aktif`);
    });
  });

  container.querySelectorAll('[data-rsl-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerModal(btn.dataset.rslEdit, engine));
  });

  container.querySelectorAll('[data-rsl-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = allOrders.find((x) => x.id === btn.dataset.rslDel);
      if (!r) return;
      openConfirmDialog({
        title: `Hapus Unit ${r.orderCode}?`,
        message: `Baris ${r.tipeHp} (Tipper: ${r.namaTipper || '-'} / Seller: ${r.namaSeller || '-'}) akan dihapus permanen.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          engine.deleteResellerOrder(r.id);
          showToast(`Data ${r.orderCode} dihapus`);
        },
      });
    });
  });
}

function openInputListModal(engine) {
  const models = engine.state.productModels.filter((m) => m.isActive).map((m) => m.name);
  const colors = (engine.state.iphoneColors || []).filter((c) => c.isActive).map((c) => ({ label: c.name, value: c.name, hex: c.hex }));
  const supplierOptions = getSupplierOptions(engine);
  const pjOptions = getPjOptions(engine);
  const tipperOptions = getTipperOptions(engine);

  const makeUnitCardHTML = (idx, seed = {}) => `
    <div class="rsl-unit-card" data-batch-row="${idx}">
      <div class="rsl-unit-card-head">
        <div class="rsl-unit-card-title">
          <span class="rsl-unit-num" data-unit-num>Unit #${idx + 1}</span>
          <span class="rsl-unit-subtotal num" data-unit-total>Harga Total: Rp0</span>
        </div>
        <div style="display:inline-flex;align-items:center;gap:6px;">
          <button type="button" class="btn btn-secondary btn-sm" data-dup-row style="height:28px;padding:0 10px;font-size:11.5px;">${icon('plus', 12)} Duplikat</button>
          <button type="button" class="act-btn act-icon act-danger" data-remove-row title="Hapus Unit">${icon('trash', 13)}</button>
        </div>
      </div>

      <div class="rsl-unit-card-body">
        <div class="form-grid cols-3">
          <div class="form-field">
            <label>Tipe HP <span class="req">*</span></label>
            ${renderCombobox({ name: 'row_tipeHp', value: seed.tipeHp || '', placeholder: 'Pilih atau ketik tipe HP...', options: models, required: true })}
          </div>
          <div class="form-field">
            <label>Kapasitas</label>
            <select class="input" name="row_kapasitas">
              ${getStorageOptions(engine).map((s) => `<option value="${escapeHTML(s)}" ${(seed.kapasitas || '256 GB') === s ? 'selected' : ''}>${escapeHTML(s)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>Warna</label>
            ${renderCombobox({ name: 'row_warna', value: seed.warna || '', placeholder: 'Pilih atau ketik warna...', options: colors })}
          </div>
        </div>

        <div class="form-grid cols-2">
          <div class="form-field">
            <label>IMEI 1</label>
            <input class="input mono" name="row_imei1" value="${escapeHTML(seed.imei1 || '')}" placeholder="Masukkan IMEI 1 (opsional)" />
          </div>
          <div class="form-field">
            <label>IMEI 2</label>
            <input class="input mono" name="row_imei2" value="${escapeHTML(seed.imei2 || '')}" placeholder="Masukkan IMEI 2 (opsional)" />
          </div>
        </div>

        <div class="form-grid cols-3">
          <div class="form-field">
            <label>Harga Take (IDR)</label>
            <input class="input num" name="row_hargaTake" inputmode="numeric" value="${seed.hargaBeli ? formatIDRInput(seed.hargaBeli) : ''}" placeholder="Contoh: 15.000.000" />
          </div>
          <div class="form-field">
            <label>Pajak (IDR)</label>
            <input class="input num" name="row_pajak" inputmode="numeric" value="${seed.pajak ? formatIDRInput(seed.pajak) : ''}" placeholder="Contoh: 1.200.000" />
          </div>
          <div class="form-field">
            <label>Harga Jual (Opsional)</label>
            <input class="input num" name="row_hargaJual" inputmode="numeric" value="${seed.hargaJual ? formatIDRInput(seed.hargaJual) : ''}" placeholder="Kosongkan jika belum dijual" />
          </div>
        </div>
      </div>
    </div>
  `;

  openModal({
    title: 'Input List Barang Bawaan Reseller (Bulk Qty)',
    size: 'lg',
    bodyHTML: `
      <form id="rsl-batch-form">
        <div class="alert alert-info" style="margin-bottom:14px;">
          ${icon('truck', 16)}
          <div>
            <strong>Alur List Barang:</strong> Pilih <strong>Tipper / Pembawa</strong>, <strong>PJ</strong>, dan <strong>Supplier</strong> (atur daftar dropdown di menu <em>Pengaturan &rarr; PJ, Tipper &amp; Supplier</em>). Kosongkan Landing jika belum sampai (<strong>Putih</strong>), atau ceklis di tabel saat tiba di Indonesia (<strong>Hijau</strong>) agar tombol <strong>Jual</strong> terbuka.
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">1. Info Pembawa Barang, Pengiriman &amp; Landing</div>
          <div class="form-grid cols-3">
            <div class="form-field">
              <label>Tipper / Pembawa HP <span class="req">*</span></label>
              ${renderCombobox({ name: 'namaTipper', placeholder: 'Pilih atau ketik nama pembawa...', options: tipperOptions, required: true })}
            </div>
            <div class="form-field">
              <label>PJ (Penanggung Jawab)</label>
              ${renderCombobox({ name: 'pj', placeholder: 'Pilih atau ketik PJ...', options: pjOptions })}
            </div>
            <div class="form-field">
              <label>Supplier / Seller</label>
              ${renderCombobox({ name: 'namaSeller', placeholder: 'Pilih atau ketik supplier...', options: supplierOptions })}
            </div>
            <div class="form-field">
              <label>Tanggal Kirim</label>
              <input class="input" type="date" name="tanggalKirim" value="${todayWIB()}" />
            </div>
            <div class="form-field">
              <label>Tanggal Landing ke Indonesia</label>
              <input class="input" type="date" name="tanggalLanding" />
            </div>
            <div class="form-field">
              <label>Landing (Isi Teks Bebas)</label>
              <input class="input" name="statusLanding" placeholder="Kosongkan jika belum sampai / isi Sudah Landing" />
            </div>
            <div class="form-field">
              <label>No. Resi</label>
              <input class="input mono" name="noResi" placeholder="Nomor resi pengiriman" />
            </div>
            <div class="form-field">
              <label>Lalamove</label>
              <input class="input mono" name="resiLalamove" placeholder="Resi / info Lalamove" />
            </div>
            <div class="form-field">
              <label>Keterangan</label>
              <input class="input" name="keterangan" placeholder="Catatan list (opsional)" />
            </div>
          </div>
        </div>

        <div class="form-section" style="margin-bottom:0;">
          <div class="form-section-title" style="justify-content:space-between;">
            <span>2. Daftar Unit HP yang Dibawa (Harga Total = Harga Take + Pajak)</span>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-add-rsl-row">${icon('plus', 13)} Tambah Unit</button>
          </div>
          <div id="rsl-rows-wrap" class="rsl-unit-cards-list">${makeUnitCardHTML(0)}</div>
          <div style="margin-top:10px;display:flex;justify-content:center;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-add-rsl-row-bottom" style="width:100%;border-style:dashed;">${icon('plus', 14)} Tambah Unit HP Lainnya</button>
          </div>
          <div id="rsl-batch-summary" class="summary-box"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-batch-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan List</button>
    `,
    onMount: (panel) => {
      const rowsWrap = panel.querySelector('#rsl-rows-wrap');
      const summaryBox = panel.querySelector('#rsl-batch-summary');
      let rowCounter = 1;

      const readCard = (card) => {
        const get = (n) => card.querySelector(`[name="${n}"]`)?.value || '';
        const hargaBeli = parseIDR(get('row_hargaTake'));
        const pajak = parseIDR(get('row_pajak'));
        const hargaJual = parseIDR(get('row_hargaJual'));
        return {
          tipeHp: get('row_tipeHp').trim(),
          kapasitas: get('row_kapasitas'),
          warna: get('row_warna').trim(),
          imei1: get('row_imei1').trim(),
          imei2: get('row_imei2').trim(),
          hargaBeli,
          pajak,
          fee: 0,
          hargaTotal: hargaBeli + pajak,
          hargaJual,
        };
      };

      const collectRows = () => [...rowsWrap.querySelectorAll('.rsl-unit-card')].map(readCard);

      const updateSummary = () => {
        const cards = [...rowsWrap.querySelectorAll('.rsl-unit-card')];
        const items = cards.map((card, i) => {
          const item = readCard(card);
          const numEl = card.querySelector('[data-unit-num]');
          const totEl = card.querySelector('[data-unit-total]');
          if (numEl) numEl.textContent = `Unit #${i + 1}`;
          if (totEl) totEl.textContent = `Harga Total: ${formatIDR(item.hargaTotal)}`;
          return item;
        });
        const totalAll = items.reduce((s, x) => s + x.hargaTotal, 0);
        const totalSell = items.reduce((s, x) => s + x.hargaJual, 0);
        const estProfit = items
          .filter((x) => x.hargaJual > 0)
          .reduce((s, x) => s + (x.hargaJual - x.hargaTotal), 0);
        summaryBox.innerHTML = `
          <div><div class="summary-item-label">Total Unit</div><div class="summary-item-val num">${items.length} unit</div></div>
          <div><div class="summary-item-label">Harga Total (Take + Pajak)</div><div class="summary-item-val num">${formatIDR(totalAll)}</div></div>
          <div><div class="summary-item-label">Total Harga Jual</div><div class="summary-item-val num" style="color:var(--primary);">${totalSell > 0 ? formatIDR(totalSell) : 'Belum diisi'}</div></div>
          <div><div class="summary-item-label">Estimasi Keuntungan</div><div class="summary-item-val num" style="color:${estProfit >= 0 ? 'var(--success)' : 'var(--danger)'};">${totalSell > 0 ? formatIDR(estProfit) : '-'}</div></div>
        `;
      };

      const appendUnitCard = (seed = {}) => {
        const div = document.createElement('div');
        div.innerHTML = makeUnitCardHTML(rowCounter++, seed);
        const newCard = div.firstElementChild;
        rowsWrap.appendChild(newCard);
        wireCardEvents(newCard);
        updateSummary();
        newCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };

      const wireCardEvents = (cardEl) => {
        mountComboboxes(cardEl);
        cardEl.querySelectorAll('input, select').forEach((inp) => inp.addEventListener('input', updateSummary));
        cardEl.querySelector('[data-dup-row]')?.addEventListener('click', () => {
          const cur = readCard(cardEl);
          appendUnitCard({ ...cur, imei1: '', imei2: '' });
        });
        cardEl.querySelector('[data-remove-row]')?.addEventListener('click', () => {
          if (rowsWrap.querySelectorAll('.rsl-unit-card').length <= 1) {
            showToast('Minimal harus ada 1 unit HP', 'warning');
            return;
          }
          cardEl.remove();
          updateSummary();
        });
      };

      mountComboboxes(panel);
      rowsWrap.querySelectorAll('.rsl-unit-card').forEach(wireCardEvents);
      updateSummary();

      panel.querySelector('#btn-add-rsl-row')?.addEventListener('click', () => appendUnitCard());
      panel.querySelector('#btn-add-rsl-row-bottom')?.addEventListener('click', () => appendUnitCard());

      panel.querySelector('#rsl-batch-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const items = collectRows();
        if (items.some((x) => !x.tipeHp)) {
          showToast('Tipe HP wajib diisi pada semua unit', 'error');
          return;
        }
        const totalAll = items.reduce((s, x) => s + x.hargaTotal, 0);
        const totalSell = items.reduce((s, x) => s + x.hargaJual, 0);
        const landingText = String(fd.get('statusLanding') || '').trim();
        const tglLanding = String(fd.get('tanggalLanding') || '').trim();
        const entryMode = tglLanding || landingText ? 'LANDING' : 'PO';

        openSavePreviewModal({
          title: `Pratinjau List Barang (${items.length} Unit)`,
          rows: [
            { label: 'Tipper / Pembawa & PJ', value: `${fd.get('namaTipper') || '-'} · PJ: ${fd.get('pj') || '-'}` },
            { label: 'Supplier & Tgl Kirim', value: `${fd.get('namaSeller') || '-'} · ${fd.get('tanggalKirim') ? formatDateID(fd.get('tanggalKirim')) : '-'}` },
            { label: 'Tgl Landing ID & Landing', value: `${tglLanding ? formatDateID(tglLanding) : '-'} · ${landingText || (tglLanding ? 'Sudah Landing (Hijau)' : 'Belum Sampai (Putih)')}` },
            { label: 'Resi / Lalamove', value: `${fd.get('noResi') || '-'} / ${fd.get('resiLalamove') || '-'}` },
            { label: 'Daftar Unit', value: `${items.length} unit (${items.map((x) => x.tipeHp).slice(0, 3).join(', ')}${items.length > 3 ? '...' : ''})` },
            { label: 'Harga Total (Take + Pajak)', value: formatIDR(totalAll), num: true, highlight: true },
            { label: 'Harga Jual', value: totalSell > 0 ? formatIDR(totalSell) : 'Belum diisi (Putih/Hijau)', num: true },
          ],
          onConfirm: () => {
            try {
              engine.createResellerBatch({
                entryMode,
                batchMeta: {
                  namaSeller: fd.get('namaSeller'),
                  tanggalLanding: tglLanding,
                  tanggalKirim: fd.get('tanggalKirim'),
                  pj: fd.get('pj'),
                  namaTipper: fd.get('namaTipper'),
                  noResi: fd.get('noResi'),
                  resiLalamove: fd.get('resiLalamove'),
                  keterangan: fd.get('keterangan'),
                },
                items: items.map((x) => ({ ...x, statusLanding: landingText })),
              });
              closeModal();
              showToast(`${items.length} unit berhasil masuk ke List Barang Reseller`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openSellUnitModal(orderId, engine) {
  const row = (engine.state.resellerOrders || []).find((r) => r.id === orderId);
  if (!row) return;
  if (getResellerRowState(row) === 'white') {
    showToast('Ceklis Sudah Landing terlebih dahulu sebelum menjual unit ini ke customer', 'warning');
    return;
  }
  const knownCustomers = [...new Set((engine.state.resellerOrders || []).map((r) => r.customerName).filter(Boolean))];

  openModal({
    title: `Jual Unit ke Pembeli: ${row.orderCode}`,
    size: 'md',
    bodyHTML: `
      <form id="rsl-sell-form" class="form-grid">
        <div class="form-field full">
          <label>Unit dari List Bawaan</label>
          <input class="input" value="${escapeHTML(`${row.tipeHp} ${row.kapasitas || ''} ${row.warna || ''} (IMEI 1: ${row.imei1 || '-'} · Pembawa: ${row.namaTipper || '-'})`)}" readonly />
        </div>
        <div class="form-field">
          <label>Nama Pembeli / Customer <span class="req">*</span></label>
          ${renderCombobox({ name: 'customerName', value: row.customerName || '', placeholder: 'Pilih atau ketik nama pembeli...', options: knownCustomers, required: true })}
        </div>
        <div class="form-field">
          <label>No. WhatsApp Pembeli</label>
          <input class="input" name="customerPhone" value="${escapeHTML(row.customerPhone || '')}" placeholder="08xx..." />
        </div>
        <div class="form-field">
          <label>Tanggal Jual <span class="req">*</span></label>
          <input class="input" type="date" name="tanggalJual" required value="${row.tanggalJual || todayWIB()}" />
        </div>
        <div class="form-field">
          <label>Harga Jual (IDR) <span class="req">*</span></label>
          <input class="input num" name="hargaJual" inputmode="numeric" required value="${row.hargaJual ? formatIDRInput(row.hargaJual) : ''}" placeholder="Masukkan harga jual..." />
        </div>
        <div class="form-field">
          <label>No. Resi</label>
          <input class="input mono" name="noResi" value="${escapeHTML(row.noResi || '')}" placeholder="Opsional" />
        </div>
        <div class="form-field">
          <label>Lalamove</label>
          <input class="input mono" name="resiLalamove" value="${escapeHTML(row.resiLalamove || '')}" placeholder="Opsional" />
        </div>
        <div class="form-field full">
          <div id="rsl-sell-live-calc" class="summary-box" style="margin-top:0;"></div>
        </div>
        <div class="form-field full">
          <label style="display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--text);">
            <input type="checkbox" name="sold" checked /> Tandai Sudah Laku (Baris otomatis berubah Hitam &amp; masuk Arsip Laku)
          </label>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-sell-form" class="btn btn-primary">${icon('checkCircle', 14)} Konfirmasi Jual Unit</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const calcBox = panel.querySelector('#rsl-sell-live-calc');
      const refreshCalc = () => {
        const jual = parseIDR(panel.querySelector('[name="hargaJual"]')?.value);
        const modal = row.hargaTotal || 0;
        const profit = jual > 0 ? jual - modal : 0;
        calcBox.innerHTML = `
          <div><div class="summary-item-label">Harga Total (Modal)</div><div class="summary-item-val num">${formatIDR(modal)}</div></div>
          <div><div class="summary-item-label">Harga Jual</div><div class="summary-item-val num" style="color:var(--primary);">${jual > 0 ? formatIDR(jual) : '-'}</div></div>
          <div><div class="summary-item-label">Keuntungan Unit</div><div class="summary-item-val num" style="color:${jual > 0 ? (profit >= 0 ? 'var(--success)' : 'var(--danger)') : 'var(--muted)'};">${jual > 0 ? `${profit >= 0 ? '+' : ''}${formatIDR(profit)}` : '-'}</div></div>
        `;
      };
      panel.querySelector('[name="hargaJual"]')?.addEventListener('input', refreshCalc);
      refreshCalc();

      panel.querySelector('#rsl-sell-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const tanggalJual = String(fd.get('tanggalJual') || '').trim();
        if (!tanggalJual) {
          showToast('Tanggal Jual wajib diisi saat menjual unit', 'error');
          return;
        }
        const hargaJual = parseIDR(fd.get('hargaJual'));
        if (hargaJual <= 0) {
          showToast('Harga Jual wajib diisi lebih dari 0', 'error');
          return;
        }
        const markSold = fd.get('sold') === 'on';
        try {
          engine.updateResellerOrder(row.id, {
            customerName: fd.get('customerName'),
            customerPhone: fd.get('customerPhone'),
            tanggalJual,
            noResi: fd.get('noResi'),
            resiLalamove: fd.get('resiLalamove'),
            hargaJual,
            sold: markSold,
            ...(markSold ? { statusLanding: 'SOLD' } : {}),
          });
          closeModal();
          const profit = hargaJual - (row.hargaTotal || 0);
          showToast(
            markSold
              ? `${row.orderCode} terjual (${formatDateID(tanggalJual)}) ke ${fd.get('customerName')} · Untung ${formatIDR(profit)}`
              : `Data penjualan ${row.orderCode} disimpan`
          );
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditResellerModal(orderId, engine) {
  const r = (engine.state.resellerOrders || []).find((x) => x.id === orderId);
  if (!r) return;
  const models = engine.state.productModels.filter((m) => m.isActive).map((m) => m.name);
  const colors = (engine.state.iphoneColors || []).filter((c) => c.isActive).map((c) => ({ label: c.name, value: c.name, hex: c.hex }));
  const pjOptions = getPjOptions(engine);
  const tipperOptions = getTipperOptions(engine);
  const supplierOptions = getSupplierOptions(engine);

  openModal({
    title: `Edit Data Unit Reseller: ${r.orderCode}`,
    size: 'lg',
    bodyHTML: `
      <form id="rsl-edit-form" class="form-grid cols-3">
        <div class="form-field">
          <label>Tanggal Kirim</label>
          <input class="input" type="date" name="tanggalKirim" value="${escapeHTML(r.tanggalKirim || '')}" />
        </div>
        <div class="form-field">
          <label>Supplier / Seller</label>
          ${renderCombobox({ name: 'namaSeller', value: r.namaSeller || '', placeholder: 'Pilih atau ketik supplier...', options: supplierOptions })}
        </div>
        <div class="form-field">
          <label>Pembeli / Customer</label>
          <input class="input" name="customerName" value="${escapeHTML(r.customerName || '')}" placeholder="Kosongkan jika belum dijual" />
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
          <label>IMEI 1</label>
          <input class="input mono" name="imei1" value="${escapeHTML(r.imei1 || '')}" />
        </div>
        <div class="form-field">
          <label>IMEI 2</label>
          <input class="input mono" name="imei2" value="${escapeHTML(r.imei2 || '')}" />
        </div>
        <div class="form-field">
          <label>Tanggal Landing ke Indonesia</label>
          <input class="input" type="date" name="tanggalLanding" value="${escapeHTML(r.tanggalLanding || '')}" />
        </div>
        <div class="form-field">
          <label>Landing (Kolom Isi Teks)</label>
          <input class="input" name="statusLanding" value="${escapeHTML(r.statusLanding || '')}" placeholder="Contoh: Sudah Landing JKT / Belum Landing" />
        </div>
        <div class="form-field">
          <label>PJ (Penanggung Jawab)</label>
          ${renderCombobox({ name: 'pj', value: r.pj || '', placeholder: 'Pilih atau ketik PJ...', options: pjOptions })}
        </div>
        <div class="form-field">
          <label>Tipper / Pembawa</label>
          ${renderCombobox({ name: 'namaTipper', value: r.namaTipper || '', placeholder: 'Pilih atau ketik Tipper...', options: tipperOptions })}
        </div>
        <div class="form-field">
          <label>No. Resi</label>
          <input class="input mono" name="noResi" value="${escapeHTML(r.noResi || '')}" placeholder="Nomor resi" />
        </div>
        <div class="form-field">
          <label>Lalamove</label>
          <input class="input mono" name="resiLalamove" value="${escapeHTML(r.resiLalamove || '')}" placeholder="Resi / info Lalamove" />
        </div>
        <div class="form-field">
          <label>Harga Take (IDR)</label>
          <input class="input num" name="hargaBeli" inputmode="numeric" value="${formatIDRInput(r.hargaBeli || 0)}" />
        </div>
        <div class="form-field">
          <label>Pajak (IDR)</label>
          <input class="input num" name="pajak" inputmode="numeric" value="${formatIDRInput(r.pajak || 0)}" />
        </div>
        <div class="form-field">
          <label>Harga Jual (IDR)</label>
          <input class="input num" name="hargaJual" inputmode="numeric" value="${r.hargaJual ? formatIDRInput(r.hargaJual) : ''}" placeholder="Kosongkan jika belum terjual" />
        </div>
        <div class="form-field">
          <label>Tanggal Jual</label>
          <input class="input" type="date" name="tanggalJual" value="${escapeHTML(r.tanggalJual || '')}" />
        </div>
        <div class="form-field full">
          <label>Keterangan</label>
          <input class="input" name="keterangan" value="${escapeHTML(r.keterangan || '')}" />
        </div>
        <div class="form-field full">
          <div id="rsl-edit-live-calc" class="summary-box" style="margin-top:0;"></div>
        </div>
        <div class="form-field full">
          <label style="display:inline-flex;align-items:center;gap:8px;font-weight:500;">
            <input type="checkbox" name="sold" ${r.sold ? 'checked' : ''} /> Sudah Laku / Terjual (Baris Hitam · wajib isi Tanggal Jual)
          </label>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-edit-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const calcBox = panel.querySelector('#rsl-edit-live-calc');
      const refreshCalc = () => {
        const take = parseIDR(panel.querySelector('[name="hargaBeli"]')?.value);
        const pjk = parseIDR(panel.querySelector('[name="pajak"]')?.value);
        const jual = parseIDR(panel.querySelector('[name="hargaJual"]')?.value);
        const total = take + pjk;
        const profit = jual > 0 ? jual - total : 0;
        calcBox.innerHTML = `
          <div><div class="summary-item-label">Harga Take</div><div class="summary-item-val num">${formatIDR(take)}</div></div>
          <div><div class="summary-item-label">Pajak</div><div class="summary-item-val num">${formatIDR(pjk)}</div></div>
          <div><div class="summary-item-label">Harga Total</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(total)}</div></div>
          <div><div class="summary-item-label">Keuntungan Unit</div><div class="summary-item-val num" style="color:${jual > 0 ? (profit >= 0 ? 'var(--success)' : 'var(--danger)') : 'var(--muted)'};">${jual > 0 ? formatIDR(profit) : 'Belum ada harga jual'}</div></div>
        `;
      };
      ['hargaBeli', 'pajak', 'hargaJual'].forEach((n) => {
        panel.querySelector(`[name="${n}"]`)?.addEventListener('input', refreshCalc);
      });
      refreshCalc();

      panel.querySelector('#rsl-edit-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const hargaBeli = parseIDR(fd.get('hargaBeli'));
        const pajak = parseIDR(fd.get('pajak'));
        const hargaTotal = hargaBeli + pajak;
        const hargaJual = parseIDR(fd.get('hargaJual'));
        const rawLanding = String(fd.get('statusLanding') || '').trim();
        const sold = fd.get('sold') === 'on' || rawLanding.toUpperCase() === 'SOLD';
        const tanggalJual = String(fd.get('tanggalJual') || '').trim();
        if (sold && !tanggalJual) {
          showToast('Tanggal Jual wajib diisi jika unit ditandai Sudah Laku', 'error');
          return;
        }

        openSavePreviewModal({
          title: `Pratinjau Perubahan ${r.orderCode}`,
          rows: [
            { label: 'Unit', value: `${fd.get('tipeHp')} ${fd.get('kapasitas')} ${fd.get('warna')}` },
            { label: 'Tipper / PJ / Supplier', value: `${fd.get('namaTipper') || '-'} / ${fd.get('pj') || '-'} / ${fd.get('namaSeller') || '-'}` },
            { label: 'IMEI 1 / 2', value: `${fd.get('imei1') || '-'} / ${fd.get('imei2') || '-'}` },
            { label: 'Resi / Lalamove', value: `${fd.get('noResi') || '-'} / ${fd.get('resiLalamove') || '-'}` },
            { label: 'Harga Total (Take + Pajak)', value: formatIDR(hargaTotal), num: true, highlight: true },
            { label: 'Pembeli, Tgl Jual & Harga Jual', value: hargaJual > 0 ? `${fd.get('customerName') || '-'} · ${tanggalJual ? formatDateID(tanggalJual) : '-'} · ${formatIDR(hargaJual)} (Untung ${formatIDR(hargaJual - hargaTotal)})` : 'Belum terjual', num: true },
            { label: 'Landing / Status', value: sold ? 'LAKU (Hitam)' : rawLanding || (fd.get('tanggalLanding') ? 'Sudah Landing (Hijau)' : 'Belum Sampai (Putih)') },
          ],
          onConfirm: () => {
            try {
              engine.updateResellerOrder(r.id, {
                tanggalKirim: fd.get('tanggalKirim'),
                tanggalJual,
                namaSeller: fd.get('namaSeller'),
                customerName: fd.get('customerName'),
                tipeHp: fd.get('tipeHp'),
                kapasitas: fd.get('kapasitas'),
                warna: fd.get('warna'),
                imei1: fd.get('imei1'),
                imei2: fd.get('imei2'),
                tanggalLanding: fd.get('tanggalLanding'),
                statusLanding: sold ? 'SOLD' : rawLanding,
                pj: fd.get('pj'),
                namaTipper: fd.get('namaTipper'),
                noResi: fd.get('noResi'),
                resiLalamove: fd.get('resiLalamove'),
                hargaBeli,
                pajak,
                fee: 0,
                hargaJual,
                sold,
                keterangan: fd.get('keterangan'),
              });
              closeModal();
              showToast(`Data ${r.orderCode} berhasil diperbarui`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function renderResellerDashboard(container, ctx, allOrders) {
  const { engine, navigate } = ctx;
  const user = engine.getCurrentUser();
  const cleanName = String(user?.displayName || 'Admin').replace(/\s*\([^)]*\)\s*$/g, '').trim();

  const whiteOrders = allOrders.filter((r) => getResellerRowState(r) === 'white');
  const greenOrders = allOrders.filter((r) => getResellerRowState(r) === 'green');
  const soldOrders = allOrders.filter((r) => getResellerRowState(r) === 'black');
  const activeOrders = allOrders.filter((r) => getResellerRowState(r) !== 'black');

  const valueBarangAktif = activeOrders.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const valueBelumSampai = whiteOrders.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const valueSiapJual = greenOrders.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const totalValueSemua = allOrders.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const totalOmzetSold = soldOrders.reduce((s, r) => s + (r.hargaJual || 0), 0);
  const totalProfitSold = soldOrders
    .filter((r) => r.hargaJual > 0)
    .reduce((s, r) => s + (r.hargaJual - r.hargaTotal), 0);

  const buildBreakdown = (keyFn, fallback) => {
    const map = new Map();
    for (const r of allOrders) {
      const k = String(keyFn(r) || '').trim() || fallback;
      const cur = map.get(k) || { name: k, qty: 0, modal: 0, soldQty: 0, omzet: 0 };
      cur.qty += 1;
      cur.modal += r.hargaTotal || 0;
      if (getResellerRowState(r) === 'black') {
        cur.soldQty += 1;
        cur.omzet += r.hargaJual || 0;
      }
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty || b.modal - a.modal).slice(0, 6);
  };

  const tippers = buildBreakdown((r) => r.namaTipper, 'Tipper Belum Diisi');
  const buyers = buildBreakdown((r) => r.customerName, 'Belum Terjual').filter(
    (c) => c.name !== 'Belum Terjual'
  );

  const recent = [...allOrders]
    .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''))
    .slice(0, 7);

  container.innerHTML = `
    <div class="dash-hero-banner">
      <div class="dash-hero-bg" aria-hidden="true"></div>
      <div class="dash-hero-content">
        <div class="dash-hero-greeting">Halo, ${escapeHTML(cleanName)}</div>
        <div class="dash-hero-sub">Catat list HP bawaan tipper, ceklis Sudah Landing saat tiba di Indonesia agar terbuka untuk dijual ke customer, dan pantau nilai value barang serta keuntungan secara real-time.</div>
        <div class="dash-hero-actions">
          <button type="button" class="btn btn-hero-solid" id="rsl-dash-input">${icon('plus', 15)} Input List Barang</button>
          <button type="button" class="btn btn-hero-outline" id="rsl-dash-pdf">${icon('fileText', 15)} Download PDF</button>
          <button type="button" class="btn btn-hero-outline" id="rsl-dash-all">${icon('layers', 15)} Lihat Semua List</button>
        </div>
      </div>
      <div class="dash-hero-visual" aria-hidden="true">
        <img src="assets/img/hero-iphones.png?v=4" alt="" width="476" height="612" fetchpriority="high" />
      </div>
    </div>

    <div class="kpi-grid">
      ${kpiTile({
        iconName: 'wallet',
        tone: 'primary',
        label: 'Nilai Value Barang Aktif',
        value: formatIDR(valueBarangAktif),
        sub: `Total semua: ${formatIDR(totalValueSemua)}`,
        actionAttr: `data-rsl-dash-kpi="all"`,
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: totalProfitSold < 0 ? 'danger' : 'success',
        label: 'Total Keuntungan (Laku)',
        value: formatIDR(totalProfitSold),
        sub: `Margin ${formatPercent(totalProfitSold, totalOmzetSold)} · Omzet ${formatIDR(totalOmzetSold)}`,
        valueClass: totalProfitSold < 0 ? 'danger' : 'success',
      })}
      ${kpiTile({
        iconName: 'clock',
        tone: 'neutral',
        label: 'Unit Belum Sampai',
        value: `${whiteOrders.length} unit`,
        sub: `Value: ${formatIDR(valueBelumSampai)}`,
        actionAttr: `data-rsl-dash-kpi="white"`,
      })}
      ${kpiTile({
        iconName: 'truck',
        tone: 'success',
        label: 'Sudah Sampai, Blm Terjual',
        value: `${greenOrders.length} unit`,
        sub: `Value siap jual: ${formatIDR(valueSiapJual)}`,
        valueClass: 'success',
        actionAttr: `data-rsl-dash-kpi="green"`,
      })}
      ${kpiTile({
        iconName: 'checkCircle',
        tone: 'neutral',
        label: 'Unit Terjual (Laku)',
        value: `${soldOrders.length} unit`,
        sub: `Dari total ${allOrders.length} unit list`,
        actionAttr: `data-rsl-dash-kpi="sold"`,
      })}
    </div>

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">List Barang Terbaru</div>
            <div class="card-desc">Ceklis "Sudah Landing" saat unit tiba di Indonesia agar tombol "Jual" terbuka</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="rsl-dash-goto-active">Buka Semua</button>
        </div>
        <div class="card-body" style="padding:0;">
          ${
            recent.length === 0
              ? emptyStateHTML('Belum ada list barang reseller', 'Klik "Input List Barang" untuk mulai mencatat pembawa & daftar HP.', 'truck')
              : `<div class="table-wrap">
                  <table>
                    <thead><tr><th>Unit &amp; IMEI</th><th>Pembawa / Pembeli</th><th class="num">Value Modal</th><th>Ceklis Landing</th><th class="num">Jual / Untung</th></tr></thead>
                    <tbody>
                      ${recent
                        .map((r) => {
                          const rowState = getResellerRowState(r);
                          const rowClass =
                            rowState === 'black'
                              ? 'rsl-row-black'
                              : rowState === 'green'
                                ? 'rsl-row-green'
                                : 'rsl-row-white';
                          const hasSell = Number(r.hargaJual || 0) > 0;
                          const profit = hasSell ? r.hargaJual - r.hargaTotal : 0;
                          return `<tr class="${rowClass}">
                            <td>
                              <div style="font-weight:600;">
                                ${escapeHTML(r.tipeHp)}${r.kapasitas ? `<span class="rsl-cap-tag">${escapeHTML(r.kapasitas)}</span>` : ''}
                              </div>
                              <div class="mono rsl-muted" style="font-size:11px;color:var(--muted);margin-top:2px;">${escapeHTML(r.orderCode)}${r.imei1 ? ` · IMEI ${escapeHTML(r.imei1)}` : ''}</div>
                            </td>
                            <td>
                              <div style="font-weight:600;font-size:12.5px;">${escapeHTML(r.namaTipper || r.namaSeller || '-')}</div>
                              <div class="rsl-muted" style="font-size:11.5px;color:${r.customerName ? (rowState === 'black' ? '#93C5FD' : 'var(--primary)') : 'var(--muted)'};margin-top:2px;">
                                ${r.customerName ? `Pembeli: ${escapeHTML(r.customerName)}` : `PJ: ${escapeHTML(r.pj || '-')}`}
                              </div>
                            </td>
                            <td class="num" style="font-weight:700;">${formatIDR(r.hargaTotal)}</td>
                            <td>${renderLandingControl(r)}</td>
                            <td class="num">
                              ${
                                rowState === 'black'
                                  ? `<span class="rsl-profit-pill ${profit >= 0 ? 'pos' : 'neg'}">${profit >= 0 ? '+' : ''}${formatIDR(profit)}</span>`
                                  : rowState === 'green'
                                    ? `<button type="button" class="settle-check-btn" data-rsl-dash-sell="${r.id}">${icon('shoppingBag', 12)} Jual</button>`
                                    : `<span class="rsl-muted" style="font-size:11.5px;color:var(--muted);">Tunggu landing</span>`
                              }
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
              <div class="card-title">Ringkasan per Pembawa (Tipper)</div>
              <div class="card-desc">Jumlah unit yang dibawa &amp; nilai value barang</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="rsl-dash-goto-summary">Lihat Rekap</button>
          </div>
          <div class="card-body">
            ${
              tippers.length === 0
                ? emptyStateHTML('Belum ada data pembawa', 'Catat list barang untuk melihat ringkasan per tipper/pembawa.', 'truck')
                : renderHorizontalBars(tippers, {
                    labelKey: 'name',
                    valueKey: 'qty',
                    color: 'var(--primary)',
                    subFormatter: (t) => `${t.qty} unit · ${formatIDR(t.modal)}`,
                  })
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Top Pembeli</div>
              <div class="card-desc">Pembeli dengan pengambilan unit terbanyak</div>
            </div>
          </div>
          <div class="card-body">
            ${
              buyers.length === 0
                ? emptyStateHTML('Belum ada penjualan', 'Ceklis Sudah Landing lalu klik "Jual" untuk mencatat penjualan ke pembeli.', 'shoppingBag')
                : renderHorizontalBars(buyers, {
                    labelKey: 'name',
                    valueKey: 'qty',
                    color: 'var(--success)',
                    subFormatter: (c) => `${c.qty} unit (${c.soldQty} Laku)`,
                  })
            }
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#rsl-dash-input')?.addEventListener('click', () => openInputListModal(engine));
  container.querySelector('#rsl-dash-pdf')?.addEventListener('click', () => {
    generateResellerReportPDF({
      engine,
      rows: allOrders,
      startDate: resellerFilter.dateFrom,
      endDate: resellerFilter.dateTo,
      scopeLabel: 'Ringkasan Seluruh Unit Reseller',
    });
    showToast(`Laporan PDF Reseller (${allOrders.length} unit) berhasil diunduh`);
  });
  container.querySelector('#rsl-dash-all')?.addEventListener('click', () => navigate('reseller', 'active'));
  container.querySelector('#rsl-dash-goto-active')?.addEventListener('click', () => navigate('reseller', 'active'));
  container.querySelector('#rsl-dash-goto-summary')?.addEventListener('click', () => navigate('reseller', 'summary'));

  container.querySelectorAll('[data-rsl-dash-kpi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.rslDashKpi;
      if (target === 'sold') {
        navigate('reseller', 'sold');
      } else {
        navigate('reseller', 'active', { statusSub: target });
      }
    });
  });

  container.querySelectorAll('[data-rsl-toggle-landing]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const r = allOrders.find((x) => x.id === cb.dataset.rslToggleLanding);
      if (!r || r.sold) return;
      if (cb.checked) {
        engine.updateResellerOrder(r.id, {
          statusLanding: 'LANDING',
          tanggalLanding: r.tanggalLanding || todayWIB(),
        });
        showToast(`${r.orderCode} diceklis Sudah Landing (Hijau) dan siap dijual`);
      } else {
        engine.updateResellerOrder(r.id, {
          statusLanding: 'BELUM_LANDING',
          tanggalLanding: '',
        });
        showToast(`${r.orderCode} dikembalikan ke status Belum Sampai (Putih)`);
      }
    });
  });

  container.querySelectorAll('[data-rsl-dash-sell]').forEach((btn) => {
    btn.addEventListener('click', () => openSellUnitModal(btn.dataset.rslDashSell, engine));
  });
}

function renderResellerSummary(container, ctx, allOrders) {
  const { engine } = ctx;
  const groupBy = (keyFn, fallback) => {
    const map = new Map();
    for (const r of allOrders) {
      const k = String(keyFn(r) || '').trim() || fallback;
      const cur = map.get(k) || { name: k, qty: 0, activeQty: 0, soldQty: 0, modal: 0, jual: 0, profit: 0 };
      cur.qty += 1;
      if (getResellerRowState(r) === 'black') {
        cur.soldQty += 1;
      } else {
        cur.activeQty += 1;
      }
      if (r.hargaJual > 0) {
        cur.jual += r.hargaJual;
        cur.profit += r.hargaJual - r.hargaTotal;
      }
      cur.modal += r.hargaTotal || 0;
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty || b.modal - a.modal);
  };

  const byTipper = groupBy((r) => r.namaTipper, 'Tipper Belum Diisi');
  const bySeller = groupBy((r) => r.namaSeller, 'Supplier Belum Diisi');
  const byBuyer = groupBy((r) => r.customerName, 'Belum Terjual');

  const totalModal = allOrders.reduce((s, r) => s + (r.hargaTotal || 0), 0);
  const totalOmzet = allOrders.filter((r) => r.hargaJual > 0).reduce((s, r) => s + (r.hargaJual || 0), 0);
  const totalProfit = allOrders
    .filter((r) => r.hargaJual > 0)
    .reduce((s, r) => s + (r.hargaJual - r.hargaTotal), 0);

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
          ? emptyStateHTML('Belum ada data rekap', 'Tambahkan list barang terlebih dahulu.', 'barChart')
          : `<div class="table-wrap">
              <table>
                <thead><tr><th>Nama</th><th class="num">Total Qty</th><th class="num">Aktif / Laku</th><th class="num">Harga Total</th><th class="num">Harga Jual</th><th class="num">Keuntungan</th></tr></thead>
                <tbody>
                  ${rows
                    .map(
                      (x) => `<tr>
                        <td><strong>${escapeHTML(x.name)}</strong></td>
                        <td class="num">${x.qty} unit</td>
                        <td class="num"><span style="color:var(--primary);font-weight:600;">${x.activeQty}</span> / <span style="color:var(--success);font-weight:600;">${x.soldQty}</span></td>
                        <td class="num">${formatIDR(x.modal)}</td>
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
        <div class="card-title" style="font-size:16px;">Rekap Pembawa (Tipper), Supplier &amp; Pembeli</div>
        <div class="card-desc">Perbandingan jumlah unit bawaan, Harga Total (Take + Pajak), dan realisasi keuntungan.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <div class="rsl-date-bar" title="Tarik laporan PDF dari tanggal sampai tanggal">
          ${icon('calendar', 14)}
          <input type="date" id="rsl-sum-from" aria-label="Dari tanggal" value="${escapeHTML(resellerFilter.dateFrom)}" />
          <span>s/d</span>
          <input type="date" id="rsl-sum-to" aria-label="Sampai tanggal" value="${escapeHTML(resellerFilter.dateTo)}" />
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="rsl-sum-pdf">${icon('fileText', 14)} Download PDF</button>
        <button type="button" class="btn btn-secondary btn-sm" id="rsl-sum-export">${icon('download', 14)} Ekspor CSV</button>
        <button type="button" class="btn btn-primary btn-sm" id="rsl-sum-add">${icon('plus', 14)} Input List Barang</button>
      </div>
    </div>

    <div class="kpi-grid cols-4">
      ${kpiTile({
        iconName: 'truck',
        tone: 'primary',
        label: 'Total Tipper / Pembawa',
        value: `${byTipper.filter((s) => s.name !== 'Tipper Belum Diisi').length} pembawa`,
        sub: `${allOrders.length} unit tercatat`,
      })}
      ${kpiTile({
        iconName: 'userPlus',
        tone: 'neutral',
        label: 'Total Pembeli',
        value: `${byBuyer.filter((c) => c.name !== 'Belum Terjual').length} pembeli`,
        sub: 'Mengambil unit dari list',
      })}
      ${kpiTile({
        iconName: 'wallet',
        tone: 'neutral',
        label: 'Akumulasi Harga Total',
        value: formatIDR(totalModal),
        sub: 'Harga take + pajak',
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: totalProfit < 0 ? 'danger' : 'success',
        label: 'Total Keuntungan',
        value: formatIDR(totalProfit),
        sub: `Margin: ${formatPercent(totalProfit, totalOmzet)}`,
        valueClass: totalProfit < 0 ? 'danger' : 'success',
      })}
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Distribusi Unit per Pembawa (Tipper)</div>
            <div class="card-desc">Pembawa barang dengan volume unit terbanyak</div>
          </div>
        </div>
        <div class="card-body">
          ${renderHorizontalBars(byTipper, {
            labelKey: 'name',
            valueKey: 'qty',
            color: 'var(--primary)',
            subFormatter: (x) => `${x.qty} unit · ${formatIDR(x.modal)}`,
          })}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Distribusi Unit per Pembeli</div>
            <div class="card-desc">Pembeli dengan jumlah pengambilan terbanyak</div>
          </div>
        </div>
        <div class="card-body">
          ${renderHorizontalBars(
            byBuyer.filter((c) => c.name !== 'Belum Terjual'),
            {
              labelKey: 'name',
              valueKey: 'qty',
              color: 'var(--success)',
              subFormatter: (x) => `${x.qty} unit · Untung ${formatIDR(x.profit)}`,
            }
          )}
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:16px;">
      ${renderGroupCard('Rekap per Pembawa (Tipper)', 'Daftar jumlah unit & modal yang dibawa oleh setiap tipper.', byTipper)}
      ${renderGroupCard('Rekap per Supplier / Seller', 'Akumulasi unit & Harga Total dari setiap supplier.', bySeller)}
      ${renderGroupCard('Rekap per Pembeli', 'Unit yang sudah dijual ke setiap pembeli beserta total keuntungannya.', byBuyer)}
    </div>
  `;

  container.querySelector('#rsl-sum-add')?.addEventListener('click', () => openInputListModal(engine));
  container.querySelector('#rsl-sum-from')?.addEventListener('change', (e) => {
    resellerFilter.dateFrom = e.target.value;
    renderResellerSummary(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sum-to')?.addEventListener('change', (e) => {
    resellerFilter.dateTo = e.target.value;
    renderResellerSummary(container, ctx, allOrders);
  });
  container.querySelector('#rsl-sum-pdf')?.addEventListener('click', () => {
    const filtered = allOrders.filter((r) => matchesDateRange(r, resellerFilter.dateFrom, resellerFilter.dateTo));
    generateResellerReportPDF({
      engine,
      rows: filtered,
      startDate: resellerFilter.dateFrom,
      endDate: resellerFilter.dateTo,
      scopeLabel: 'Rekap Reseller (Landing & Penjualan)',
    });
    showToast(`Laporan PDF Reseller (${filtered.length} unit) berhasil diunduh`);
  });
  container.querySelector('#rsl-sum-export')?.addEventListener('click', () => {
    exportResellerCSV(allOrders, `istock-reseller-rekap-${todayWIB()}.csv`);
    showToast('Seluruh data Reseller diekspor ke CSV');
  });
}
