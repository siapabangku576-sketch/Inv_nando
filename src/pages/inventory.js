// Page: Inventory (Daftar Unit, Status Kesiapan, Barang Masuk 4-Digit IMEI, Edit/Hapus, Perpindahan)

import {
  escapeHTML,
  formatDateID,
  formatIDR,
  formatIDRInput,
  generateId,
  maskIMEI,
  parseIDR,
  sanitizeImageDataUrl,
  todayWIB,
  validateIMEI,
} from '../utils/format.js';
import { icon } from '../components/icons.js';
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
  processPhotoFile,
  renderCombobox,
  renderPaginationBar,
  renderSortHeader,
  showToast,
  sortRowsBy,
  unitStatusBadge,
} from '../components/ui.js';
import { UNSOLD_UNIT_STATUSES } from '../services/engine.js';

const PAGE_SIZE = 10;

function getStorageOptions(engine) {
  const fromMaster = engine.state.storageOptions || [];
  const fromUnits = (engine.state.inventoryUnits || []).map((u) => u.storage).filter(Boolean);
  return [...new Set([...fromMaster, ...fromUnits])];
}

function getOriginOptions(engine) {
  const fromMaster = engine.state.unitOrigins || [];
  const fromUnits = (engine.state.inventoryUnits || []).map((u) => u.originType).filter(Boolean);
  return [...new Set([...fromMaster, ...fromUnits])];
}

const viewState = {
  search: '',
  receiveSearch: '',
  model: '',
  storage: '',
  origin: '',
  color: '',
  status: '',
  page: 1,
  receivePage: 1,
  movPage: 1,
  uploadedPhotoDataUrl: '',
};
const unitSort = { key: 'date', dir: 'desc' };
const receiveSort = { key: 'date', dir: 'desc' };
const movSort = { key: 'date', dir: 'desc' };

export function renderInventoryPage(container, ctx) {
  const { engine, subPage = 'list', navigate } = ctx;
  const activeTab = subPage === 'movements' ? 'movements' : subPage === 'receive' ? 'receive' : 'list';
  const canReceive = engine.isMaster() && engine.hasPermission('manageInventory');
  const canManage = engine.hasPermission('manageInventory');

  // Dedicated Barang Masuk Screen (never auto-pops modal on sidebar click!)
  if (activeTab === 'receive') {
    renderReceiveScreen(container, ctx);
    return;
  }

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:4px;">
      <div class="tabs" style="margin-bottom:0;flex:1;">
        <button type="button" class="tab-btn ${activeTab === 'list' ? 'active' : ''}" data-inv-tab="list">
          ${icon('smartphone', 15)} Daftar Unit
        </button>
        <button type="button" class="tab-btn ${activeTab === 'movements' ? 'active' : ''}" data-inv-tab="movements">
          ${icon('truck', 15)} Riwayat Perpindahan
        </button>
      </div>
      ${
        canManage
          ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${canReceive ? `<button type="button" class="btn btn-primary btn-sm" id="inv-top-receive">${icon('plus', 14)} Barang Masuk</button>` : ''}
              <button type="button" class="btn btn-secondary btn-sm" id="inv-top-move">${icon('truck', 14)} Pindahkan Unit</button>
            </div>`
          : ''
      }
    </div>
    <div id="inv-tab-body" style="margin-top:16px;"></div>
  `;

  container.querySelectorAll('[data-inv-tab]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('inventory', btn.dataset.invTab));
  });
  container.querySelector('#inv-top-receive')?.addEventListener('click', () => openReceiveUnitModal(engine, navigate));
  container.querySelector('#inv-top-move')?.addEventListener('click', () => openMoveUnitModal(engine));

  const body = container.querySelector('#inv-tab-body');
  if (activeTab === 'movements') {
    renderMovementsTab(body, ctx);
  } else {
    renderUnitListTab(body, ctx);
  }
}

function renderReceiveScreen(container, ctx) {
  const { engine, filters, navigate } = ctx;
  const user = engine.getCurrentUser();
  const isMaster = engine.isMaster(user);
  const canViewCost = isMaster && engine.hasPermission('viewCost');
  const canManage = engine.hasPermission('manageInventory');
  const canReceive = isMaster && engine.hasPermission('manageInventory');
  const storeName = (id) => engine.state.stores.find((s) => s.id === id)?.name || '-';
  const methodName = (id) => engine.state.paymentMethods.find((m) => m.id === id)?.name || '-';
  const accName = (id) => engine.state.accounts.find((a) => a.id === id)?.name || '-';

  const incomingAll = engine.state.inventoryUnits.filter((u) => {
    if (!engine.canAccessStore(u.purchaseStoreId || u.currentStoreId, user)) return false;
    if (filters.storeId && u.purchaseStoreId !== filters.storeId && u.currentStoreId !== filters.storeId) return false;
    return true;
  });

  const inPeriod = incomingAll.filter((u) => {
    if (filters.startDate && u.receivedDate < filters.startDate) return false;
    if (filters.endDate && u.receivedDate > filters.endDate) return false;
    return true;
  });

  const q = viewState.receiveSearch.trim().toLowerCase();
  const filtered = sortRowsBy(
    incomingAll.filter((u) => {
      if (!q) return true;
      const hay = `${u.modelName} ${u.storage} ${u.color} ${u.originType || ''} ${u.imei1} ${u.imei2} ${u.description || ''} ${storeName(u.purchaseStoreId)}`.toLowerCase();
      return hay.includes(q);
    }),
    receiveSort,
    (u, k) => {
      if (k === 'price') return u.purchasePrice;
      if (k === 'model') return u.modelName;
      return `${u.receivedDate}_${u.createdAt || ''}`;
    }
  );

  const pg = paginateList(filtered, viewState.receivePage, PAGE_SIZE);
  viewState.receivePage = pg.page;

  const periodModalTotal = inPeriod.reduce((s, u) => s + (u.purchasePrice || 0), 0);
  const readyCount = incomingAll.filter((u) => u.status === 'AVAILABLE').length;
  const qcMaintCount = incomingAll.filter((u) => u.status === 'MAINTENANCE' || u.status === 'NOT_READY').length;

  container.innerHTML = `
    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      <div class="kpi-card kpi-clearday">
        <div class="kpi-tray-icon primary">${icon('box', 18)}</div>
        <div class="kpi-clearday-body">
          <div class="kpi-label">Unit Masuk (Periode)</div>
          <div class="kpi-value num">${inPeriod.length} unit</div>
          <div class="kpi-sub">Total keseluruhan: ${incomingAll.length} unit</div>
        </div>
      </div>
      ${
        canViewCost
          ? `<div class="kpi-card kpi-clearday">
              <div class="kpi-tray-icon neutral">${icon('wallet', 18)}</div>
              <div class="kpi-clearday-body">
                <div class="kpi-label">Total Pembelian (Periode)</div>
                <div class="kpi-value num">${formatIDR(periodModalTotal)}</div>
                <div class="kpi-sub">Modal unit masuk periode ini</div>
              </div>
            </div>`
          : ''
      }
      <div class="kpi-card kpi-clearday">
        <div class="kpi-tray-icon success">${icon('checkCircle', 18)}</div>
        <div class="kpi-clearday-body">
          <div class="kpi-label">Siap Jual</div>
          <div class="kpi-value num success">${readyCount} unit</div>
          <div class="kpi-sub">Tersedia di katalog penjualan</div>
        </div>
      </div>
      <div class="kpi-card kpi-clearday">
        <div class="kpi-tray-icon neutral">${icon('clock', 18)}</div>
        <div class="kpi-clearday-body">
          <div class="kpi-label">Perlu QC / Maintenance</div>
          <div class="kpi-value num warning">${qcMaintCount} unit</div>
          <div class="kpi-sub">Belum masuk daftar siap jual</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Riwayat Barang Masuk (${filtered.length} Unit)</div>
          <div class="card-desc">Klik tombol <strong>+ Input Barang Masuk</strong> di kanan untuk membuka form penerimaan unit iPhone baru.</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <div class="search-box">
            ${icon('search', 15)}
            <input type="search" id="rcv-screen-search" placeholder="Cari model, warna, IMEI..." value="${escapeHTML(viewState.receiveSearch)}" />
          </div>
          ${
            canReceive
              ? `<button type="button" class="btn btn-primary" id="rcv-open-modal-btn">${icon('plus', 15)} Input Barang Masuk</button>`
              : ''
          }
        </div>
      </div>

      ${
        pg.slice.length === 0
          ? emptyStateHTML('Belum ada barang masuk', 'Klik "+ Input Barang Masuk" untuk mencatat penerimaan unit iPhone pertama.', 'box')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Foto</th>
                    ${renderSortHeader('Tgl Masuk', 'date', receiveSort)}
                    ${renderSortHeader('Model & Varian', 'model', receiveSort)}
                    <th>IMEI (4 Digit)</th>
                    <th>Cabang &amp; Sumber</th>
                    ${canViewCost ? renderSortHeader('Harga Beli', 'price', receiveSort, 'num') : ''}
                    <th>Status</th>
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map((u) => {
                      const isUnsold = UNSOLD_UNIT_STATUSES.includes(u.status);
                      return `<tr>
                        <td>
                          ${(() => {
                            const safePhoto = sanitizeImageDataUrl(u.photoDataUrl);
                            return safePhoto
                              ? `<img class="unit-thumb" src="${safePhoto}" alt="${escapeHTML(u.modelName)}" />`
                              : `<div class="unit-thumb">${icon('smartphone', 18)}</div>`;
                          })()}
                        </td>
                        <td style="white-space:nowrap;">${formatDateID(u.receivedDate)}</td>
                        <td>
                          <div style="font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span>${escapeHTML(u.modelName)}</span>
                            ${u.originType ? `<span class="badge badge-info" style="font-size:10.5px;padding:1px 7px;">${escapeHTML(u.originType)}</span>` : ''}
                          </div>
                          <div style="font-size:12px;color:var(--muted);">${escapeHTML(u.storage)} · ${escapeHTML(u.color)}${u.batteryHealth !== null ? ` · BH ${u.batteryHealth}%` : ''}</div>
                        </td>
                        <td>
                          <div class="mono" style="font-weight:700;">${escapeHTML(u.imei1)}</div>
                          ${u.imei2 ? `<div class="mono" style="font-size:11.5px;color:var(--muted);">${escapeHTML(u.imei2)}</div>` : ''}
                        </td>
                        <td>
                          <div style="font-weight:600;">${escapeHTML(storeName(u.purchaseStoreId || u.currentStoreId))}</div>
                          <div style="font-size:11.5px;color:var(--muted);">${u.acquiredVia === 'TRADE_IN' ? 'Hasil Barter / Tukar Tambah' : `${escapeHTML(methodName(u.purchaseMethodId))} · ${escapeHTML(accName(u.purchaseAccountId))}`}</div>
                        </td>
                        ${canViewCost ? `<td class="num" style="font-weight:700;">${formatIDR(u.purchasePrice)}</td>` : ''}
                        <td>${unitStatusBadge(u.status)}</td>
                        <td class="col-actions">
                          <div class="action-group">
                            <button type="button" class="act-btn act-icon act-neutral" data-rcv-detail="${u.id}" title="Detail Unit">${icon('eye', 14)}</button>
                            ${
                              canManage && isUnsold
                                ? `<button type="button" class="act-btn act-icon act-edit" data-rcv-edit="${u.id}" title="Edit Unit">${icon('edit', 14)}</button>
                                   <button type="button" class="act-btn act-icon act-danger" data-rcv-del="${u.id}" title="Hapus Unit">${icon('trash', 14)}</button>`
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
            ${renderPaginationBar(pg, { idPrefix: 'rcv-pg', itemLabel: 'unit masuk' })}`
      }
    </div>
  `;

  container.querySelector('#rcv-open-modal-btn')?.addEventListener('click', () => openReceiveUnitModal(engine, navigate));
  container.querySelector('#rcv-screen-search')?.addEventListener('input', (e) => {
    viewState.receiveSearch = e.target.value;
    viewState.receivePage = 1;
    renderReceiveScreen(container, ctx);
  });
  bindSortHeaders(container, receiveSort, () => {
    viewState.receivePage = 1;
    renderReceiveScreen(container, ctx);
  });
  bindPaginationBar(container, 'rcv-pg', pg, (nextPage) => {
    viewState.receivePage = nextPage;
    renderReceiveScreen(container, ctx);
  });

  container.querySelectorAll('[data-rcv-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openUnitDetailModal(btn.dataset.rcvDetail, engine));
  });
  container.querySelectorAll('[data-rcv-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditUnitModal(btn.dataset.rcvEdit, engine));
  });
  container.querySelectorAll('[data-rcv-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = engine.state.inventoryUnits.find((x) => x.id === btn.dataset.rcvDel);
      if (!u) return;
      openConfirmDialog({
        title: `Hapus Unit ${u.modelName} (${u.imei1})?`,
        message: 'Unit dan jurnal pembeliannya akan dihapus. Saldo kas pembelian otomatis dikembalikan.',
        confirmLabel: 'Ya, Hapus Unit',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteUnit(u.id);
            showToast('Unit berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function renderUnitListTab(container, ctx) {
  const { engine, filters, navigate } = ctx;
  const user = engine.getCurrentUser();
  const isMaster = engine.isMaster(user);
  const canViewCost = isMaster && engine.hasPermission('viewCost');
  const canManage = engine.hasPermission('manageInventory');
  const canReceive = isMaster && engine.hasPermission('manageInventory');
  const maskSensitive = false;

  const accessibleUnits = engine.state.inventoryUnits.filter((u) => {
    if (!engine.canAccessStore(u.currentStoreId, user)) return false;
    if (filters.storeId && u.currentStoreId !== filters.storeId) return false;
    return true;
  });

  const uniqueModels = [...new Set(accessibleUnits.map((u) => u.modelName))].sort();
  const uniqueColors = [...new Set(accessibleUnits.map((u) => u.color))].sort();
  const storageOptions = getStorageOptions(engine);
  const originOptions = getOriginOptions(engine);

  const filtered = sortRowsBy(
    accessibleUnits.filter((u) => {
      if (viewState.status && u.status !== viewState.status) return false;
      if (viewState.model && u.modelName !== viewState.model) return false;
      if (viewState.storage && u.storage !== viewState.storage) return false;
      if (viewState.origin && (u.originType || '') !== viewState.origin) return false;
      if (viewState.color && u.color !== viewState.color) return false;
      if (viewState.search.trim()) {
        const q = viewState.search.trim().toLowerCase();
        const hay = `${u.modelName} ${u.storage} ${u.color} ${u.originType || ''} ${u.imei1} ${u.imei2} ${u.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }),
    unitSort,
    (u, k) => {
      if (k === 'price') return u.purchasePrice;
      if (k === 'model') return u.modelName;
      return `${u.receivedDate}_${u.createdAt || ''}`;
    }
  );

  const pg = paginateList(filtered, viewState.page, PAGE_SIZE);
  viewState.page = pg.page;
  const slice = pg.slice;

  const readyCount = accessibleUnits.filter((u) => u.status === 'AVAILABLE').length;
  const maintCount = accessibleUnits.filter((u) => u.status === 'MAINTENANCE').length;
  const notReadyCount = accessibleUnits.filter((u) => u.status === 'NOT_READY').length;
  const soldCount = accessibleUnits.filter((u) => u.status === 'SOLD').length;
  const stockValue = accessibleUnits
    .filter((u) => UNSOLD_UNIT_STATUSES.includes(u.status))
    .reduce((s, u) => s + u.purchasePrice, 0);

  const storeNameById = (id) => engine.state.stores.find((s) => s.id === id)?.name || '-';

  container.innerHTML = `
    <div class="kpi-grid ${canViewCost ? '' : 'cols-4'}" style="margin-bottom:16px;">
      <div class="kpi-card">
        <div class="kpi-label">Siap Jual</div>
        <div class="kpi-value num success">${readyCount} unit</div>
        <div class="kpi-sub">Muncul di menu Penjualan</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Maintenance</div>
        <div class="kpi-value num warning">${maintCount} unit</div>
        <div class="kpi-sub">Sedang servis / perbaikan</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Belum Siap Jual</div>
        <div class="kpi-value num">${notReadyCount} unit</div>
        <div class="kpi-sub">Menunggu QC / kelengkapan</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Sudah Terjual</div>
        <div class="kpi-value num">${soldCount} unit</div>
        <div class="kpi-sub">Total unit terjual</div>
      </div>
      ${
        canViewCost
          ? `<div class="kpi-card">
              <div class="kpi-label">Nilai Persediaan Aktif</div>
              <div class="kpi-value num">${formatIDR(stockValue)}</div>
              <div class="kpi-sub">Seluruh unit belum terjual</div>
            </div>`
          : ''
      }
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="inv-search" placeholder="Cari model atau 4 digit IMEI..." value="${escapeHTML(viewState.search)}" />
            </div>
            <select class="input" id="inv-filter-model" style="width:auto;min-width:135px;">
              <option value="">Semua Model</option>
              ${uniqueModels.map((m) => `<option value="${escapeHTML(m)}" ${viewState.model === m ? 'selected' : ''}>${escapeHTML(m)}</option>`).join('')}
            </select>
            <select class="input" id="inv-filter-storage" style="width:auto;min-width:105px;">
              <option value="">Internal</option>
              ${storageOptions.map((st) => `<option value="${escapeHTML(st)}" ${viewState.storage === st ? 'selected' : ''}>${escapeHTML(st)}</option>`).join('')}
            </select>
            <select class="input" id="inv-filter-origin" style="width:auto;min-width:115px;">
              <option value="">Semua Jenis</option>
              ${originOptions.map((og) => `<option value="${escapeHTML(og)}" ${viewState.origin === og ? 'selected' : ''}>${escapeHTML(og)}</option>`).join('')}
            </select>
            <select class="input" id="inv-filter-color" style="width:auto;min-width:110px;">
              <option value="">Warna</option>
              ${uniqueColors.map((c) => `<option value="${escapeHTML(c)}" ${viewState.color === c ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('')}
            </select>
            <select class="input" id="inv-filter-status" style="width:auto;min-width:140px;">
              <option value="">Semua Status</option>
              <option value="AVAILABLE" ${viewState.status === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
              <option value="MAINTENANCE" ${viewState.status === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
              <option value="NOT_READY" ${viewState.status === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
              <option value="SOLD" ${viewState.status === 'SOLD' ? 'selected' : ''}>Terjual</option>
              <option value="RETURNED_DAMAGED" ${viewState.status === 'RETURNED_DAMAGED' ? 'selected' : ''}>Retur / Rusak</option>
            </select>
          </div>
          ${
            canReceive
              ? `<button type="button" class="btn btn-primary" id="inv-btn-add">${icon('plus', 15)} Barang Masuk</button>`
              : ''
          }
        </div>
      </div>

      ${
        slice.length === 0
          ? emptyStateHTML('Tidak ada unit ditemukan', 'Ubah filter pencarian atau tambahkan unit iPhone melalui Barang Masuk.')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Foto</th>
                    ${renderSortHeader('Tgl Masuk', 'date', unitSort)}
                    ${renderSortHeader('Model & Varian', 'model', unitSort)}
                    <th>IMEI (4 Digit)</th>
                    <th>Lokasi Cabang</th>
                    ${canViewCost ? renderSortHeader('Harga Beli', 'price', unitSort, 'num') : ''}
                    <th>Status Kesiapan</th>
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${slice
                    .map((u) => {
                      const isUnsold = UNSOLD_UNIT_STATUSES.includes(u.status);
                      return `<tr>
                        <td>
                          ${(() => {
                            const safePhoto = sanitizeImageDataUrl(u.photoDataUrl);
                            return safePhoto
                              ? `<img class="unit-thumb" src="${safePhoto}" alt="${escapeHTML(u.modelName)}" />`
                              : `<div class="unit-thumb">${icon('smartphone', 18)}</div>`;
                          })()}
                        </td>
                        <td>${formatDateID(u.receivedDate)}</td>
                        <td>
                          <div style="font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span>${escapeHTML(u.modelName)}</span>
                            ${u.originType ? `<span class="badge badge-info" style="font-size:10.5px;padding:1px 7px;">${escapeHTML(u.originType)}</span>` : ''}
                          </div>
                          <div style="font-size:12px;color:var(--muted);">${escapeHTML(u.storage)} · ${escapeHTML(u.color)}${u.batteryHealth !== null ? ` · BH ${u.batteryHealth}%` : ''}</div>
                        </td>
                        <td>
                          <div class="mono" style="font-weight:700;font-size:13px;">${escapeHTML(maskSensitive ? maskIMEI(u.imei1) : u.imei1)}</div>
                          ${u.imei2 ? `<div class="mono" style="color:var(--muted);">${escapeHTML(maskSensitive ? maskIMEI(u.imei2) : u.imei2)}</div>` : ''}
                        </td>
                        <td>
                          <div style="font-weight:500;">${escapeHTML(storeNameById(u.currentStoreId))}</div>
                          ${u.purchaseStoreId !== u.currentStoreId ? `<div style="font-size:11px;color:var(--muted);">Asal: ${escapeHTML(storeNameById(u.purchaseStoreId))}</div>` : ''}
                        </td>
                        ${canViewCost ? `<td class="num" style="font-weight:600;">${formatIDR(u.purchasePrice)}</td>` : ''}
                        <td>
                          ${
                            isUnsold && canManage
                              ? `<select class="input" data-quick-status="${u.id}" style="padding:4px 8px;font-size:12px;width:auto;min-width:132px;font-weight:600;">
                                  <option value="AVAILABLE" ${u.status === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
                                  <option value="MAINTENANCE" ${u.status === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
                                  <option value="NOT_READY" ${u.status === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
                                </select>`
                              : unitStatusBadge(u.status)
                          }
                        </td>
                        <td class="col-actions">
                          <div class="action-group">
                            ${
                              u.status === 'AVAILABLE'
                                ? `<button type="button" class="act-btn act-primary" data-unit-sell="${u.id}">${icon('shoppingBag', 13)} Jual</button>`
                                : ''
                            }
                            <button type="button" class="act-btn act-icon act-neutral" data-unit-detail="${u.id}" title="Lihat Detail Unit">${icon('eye', 14)}</button>
                            ${
                              isUnsold && canManage
                                ? `<button type="button" class="act-btn act-icon act-edit" data-unit-edit="${u.id}" title="Edit Unit">${icon('edit', 14)}</button>
                                   <button type="button" class="act-btn act-icon act-danger" data-unit-del="${u.id}" title="Hapus Unit">${icon('trash', 14)}</button>`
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
            ${renderPaginationBar(pg, { idPrefix: 'inv-pg', itemLabel: 'unit' })}`
      }
    </div>
  `;

  container.querySelector('#inv-search')?.addEventListener('input', (e) => {
    viewState.search = e.target.value;
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });
  container.querySelector('#inv-filter-model')?.addEventListener('change', (e) => {
    viewState.model = e.target.value;
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });
  container.querySelector('#inv-filter-storage')?.addEventListener('change', (e) => {
    viewState.storage = e.target.value;
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });
  container.querySelector('#inv-filter-origin')?.addEventListener('change', (e) => {
    viewState.origin = e.target.value;
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });
  container.querySelector('#inv-filter-color')?.addEventListener('change', (e) => {
    viewState.color = e.target.value;
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });
  container.querySelector('#inv-filter-status')?.addEventListener('change', (e) => {
    viewState.status = e.target.value;
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });
  bindPaginationBar(container, 'inv-pg', pg, (nextPage) => {
    viewState.page = nextPage;
    renderUnitListTab(container, ctx);
  });
  bindSortHeaders(container, unitSort, () => {
    viewState.page = 1;
    renderUnitListTab(container, ctx);
  });

  container.querySelector('#inv-btn-add')?.addEventListener('click', () => openReceiveUnitModal(engine, navigate));

  container.querySelectorAll('[data-quick-status]').forEach((sel) => {
    sel.addEventListener('change', () => {
      try {
        engine.updateUnitStatus(sel.dataset.quickStatus, sel.value);
        const labelMap = { AVAILABLE: 'Siap Jual', MAINTENANCE: 'Maintenance', NOT_READY: 'Belum Siap Jual' };
        showToast(`Status unit diubah menjadi ${labelMap[sel.value] || sel.value}`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-unit-sell]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('sales', 'new', { preselectUnitId: btn.dataset.unitSell }));
  });
  container.querySelectorAll('[data-unit-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openUnitDetailModal(btn.dataset.unitDetail, engine));
  });
  container.querySelectorAll('[data-unit-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditUnitModal(btn.dataset.unitEdit, engine));
  });
  container.querySelectorAll('[data-unit-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = engine.state.inventoryUnits.find((x) => x.id === btn.dataset.unitDel);
      if (!u) return;
      openConfirmDialog({
        title: `Hapus Unit ${u.modelName} (${u.imei1})?`,
        message: 'Unit ini dan jurnal pembeliannya akan dihapus permanen serta saldo kas pembelian dikembalikan.',
        confirmLabel: 'Ya, Hapus Unit',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteUnit(u.id);
            showToast('Unit berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openUnitDetailModal(unitId, engine) {
  const u = engine.state.inventoryUnits.find((x) => x.id === unitId);
  if (!u) return;
  const canViewCost = engine.hasPermission('viewCost');
  const storeName = (id) => engine.state.stores.find((s) => s.id === id)?.name || '-';
  const accName = engine.state.accounts.find((a) => a.id === u.purchaseAccountId)?.name || '-';
  const methodName = engine.state.paymentMethods.find((m) => m.id === u.purchaseMethodId)?.name || (u.sourceSaleId ? 'Barter' : '-');
  const movements = engine.state.stockMovements.filter((m) => m.unitId === u.id);
  const salesHistory = engine.state.sales.filter((s) => s.unitId === u.id);

  openModal({
    title: `Detail Unit — ${u.modelName} ${u.storage}`,
    bodyHTML: `
      <div style="display:flex;gap:16px;align-items:flex-start;margin-bottom:16px;flex-wrap:wrap;">
        ${(() => {
          const safePhoto = sanitizeImageDataUrl(u.photoDataUrl);
          return safePhoto
            ? `<img src="${safePhoto}" alt="${escapeHTML(u.modelName)}" style="width:110px;height:110px;object-fit:cover;border-radius:12px;border:1px solid var(--border);" />`
            : `<div style="width:110px;height:110px;border-radius:12px;border:1px solid var(--border);background:var(--surface-subtle);display:flex;align-items:center;justify-content:center;color:var(--muted);">${icon('smartphone', 32)}</div>`;
        })()}
        <div style="flex:1;min-width:220px;">
          <div style="margin-bottom:8px;">${unitStatusBadge(u.status)}</div>
          <h3 style="margin-bottom:4px;">${escapeHTML(u.modelName)} · ${escapeHTML(u.storage)} · ${escapeHTML(u.color)}</h3>
          <div class="mono" style="color:var(--muted);">IMEI 1: <strong>${escapeHTML(u.imei1)}</strong></div>
          ${u.imei2 ? `<div class="mono" style="color:var(--muted);">IMEI 2: <strong>${escapeHTML(u.imei2)}</strong></div>` : ''}
          ${u.serialNumber ? `<div class="mono" style="color:var(--muted);">Serial: ${escapeHTML(u.serialNumber)}</div>` : ''}
        </div>
      </div>

      <div class="form-section">
        <div class="form-grid">
          <div><div class="field-hint">Tanggal Masuk</div><strong>${formatDateID(u.receivedDate)}</strong></div>
          <div><div class="field-hint">Jenis / Asal Unit</div><strong>${escapeHTML(u.originType || '-')}</strong></div>
          <div><div class="field-hint">Lokasi Saat Ini</div><strong>${escapeHTML(storeName(u.currentStoreId))}</strong></div>
          <div><div class="field-hint">Lokasi Pembelian Awal</div><strong>${escapeHTML(storeName(u.purchaseStoreId))}</strong></div>
          <div><div class="field-hint">Kondisi / Battery Health</div><strong>${escapeHTML(u.conditionGrade || '-')} ${u.batteryHealth !== null ? `(${u.batteryHealth}%)` : ''}</strong></div>
          ${
            canViewCost
              ? `<div><div class="field-hint">Harga Beli / Modal</div><strong class="num">${formatIDR(u.purchasePrice)}</strong></div>
                 <div><div class="field-hint">Sumber Pembayaran</div><strong>${escapeHTML(accName)} (${escapeHTML(methodName)})</strong></div>`
              : ''
          }
          <div><div class="field-hint">Pemasok / Invoice</div><strong>${escapeHTML(u.supplierName || '-')} ${u.purchaseInvoice ? `· ${escapeHTML(u.purchaseInvoice)}` : ''}</strong></div>
          <div class="form-field full"><div class="field-hint">Keterangan</div><div>${escapeHTML(u.description || '-')}</div></div>
        </div>
      </div>

      ${
        movements.length > 0
          ? `<div class="form-section">
              <div class="form-section-title">${icon('truck', 15)} Riwayat Perpindahan (${movements.length})</div>
              ${movements
                .map(
                  (m) => `<div style="font-size:12.5px;padding:6px 0;border-bottom:1px solid var(--border);">
                    <strong>${formatDateID(m.movedDate)}</strong>: ${escapeHTML(storeName(m.fromStoreId))} → ${escapeHTML(storeName(m.toStoreId))}
                    ${m.notes ? `<span style="color:var(--muted);"> — ${escapeHTML(m.notes)}</span>` : ''}
                  </div>`
                )
                .join('')}
            </div>`
          : ''
      }

      ${
        salesHistory.length > 0
          ? `<div class="form-section">
              <div class="form-section-title">${icon('shoppingBag', 15)} Riwayat Penjualan</div>
              ${salesHistory
                .map(
                  (s) => `<div style="font-size:12.5px;padding:6px 0;border-bottom:1px solid var(--border);">
                    <strong>${escapeHTML(s.saleNumber)}</strong> (${formatDateID(s.saleDate)}) — ${escapeHTML(s.customerName)} ·
                    <span class="num">${formatIDR(s.salePrice)}</span> · <strong>${escapeHTML(s.status)}</strong>
                  </div>`
                )
                .join('')}
            </div>`
          : ''
      }
    `,
    footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Tutup</button>`,
  });
}

function openEditUnitModal(unitId, engine) {
  const u = engine.state.inventoryUnits.find((x) => x.id === unitId);
  if (!u) return;
  let nextPhoto = u.photoDataUrl || '';
  const canViewCost = engine.hasPermission('viewCost');
  const accounts = engine.state.accounts.filter((a) => a.isActive);
  const methods = engine.state.paymentMethods.filter((m) => m.isActive);
  const storageOptions = getStorageOptions(engine);
  const originOptions = getOriginOptions(engine);
  const isRegularPurchase = !u.sourceSaleId;

  openModal({
    title: `Edit Unit — ${u.modelName} (${u.imei1})`,
    size: 'lg',
    bodyHTML: `
      <form id="edit-unit-form">
        <div class="form-grid cols-3">
          <div class="form-field">
            <label>Status Kesiapan <span class="req">*</span></label>
            <select class="input" name="status">
              <option value="AVAILABLE" ${u.status === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
              <option value="MAINTENANCE" ${u.status === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
              <option value="NOT_READY" ${u.status === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
            </select>
          </div>
          <div class="form-field">
            <label>Model iPhone <span class="req">*</span></label>
            ${renderCombobox({
              name: 'modelName',
              value: u.modelName,
              placeholder: 'Cari atau ketik model iPhone...',
              options: engine.state.productModels.filter((m) => m.isActive).map((m) => m.name),
              required: true,
            })}
          </div>
          <div class="form-field">
            <label>Internal</label>
            <select class="input" name="storage">
              ${storageOptions.map((s) => `<option value="${escapeHTML(s)}" ${u.storage === s ? 'selected' : ''}>${escapeHTML(s)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>Jenis / Asal Unit (iBox / Inter / Cukai)</label>
            <select class="input" name="originType">
              <option value="">-- Pilih Jenis Unit --</option>
              ${originOptions.map((og) => `<option value="${escapeHTML(og)}" ${(u.originType || '') === og ? 'selected' : ''}>${escapeHTML(og)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>Warna <span class="req">*</span></label>
            ${renderCombobox({
              name: 'color',
              value: u.color,
              placeholder: 'Pilih atau ketik warna iPhone...',
              options: (engine.state.iphoneColors || []).filter((c) => c.isActive).map((c) => ({ label: c.name, value: c.name, hex: c.hex })),
              required: true,
            })}
          </div>
          <div class="form-field">
            <label>IMEI 1 (4 Digit) <span class="req">*</span></label>
            <input class="input mono" name="imei1" maxlength="4" inputmode="numeric" value="${escapeHTML(u.imei1)}" required />
          </div>
          <div class="form-field">
            <label>IMEI 2 (Opsional, 4 Digit)</label>
            <input class="input mono" name="imei2" maxlength="4" inputmode="numeric" value="${escapeHTML(u.imei2 || '')}" />
          </div>
          <div class="form-field">
            <label>Battery Health (%)</label>
            <input class="input" type="number" min="0" max="100" name="batteryHealth" value="${u.batteryHealth ?? ''}" />
          </div>
          <div class="form-field">
            <label>Grade Kondisi</label>
            <input class="input" name="conditionGrade" value="${escapeHTML(u.conditionGrade || '')}" />
          </div>
          <div class="form-field">
            <label>Supplier / Pemasok</label>
            ${renderCombobox({
              name: 'supplierName',
              value: u.supplierName || '',
              placeholder: 'Pilih atau ketik nama supplier...',
              options: [
                ...new Set([
                  ...(engine.state.resellerSuppliers || []),
                  ...(engine.state.inventoryUnits || []).map((x) => x.supplierName).filter(Boolean),
                ]),
              ].sort((a, b) => a.localeCompare(b)),
            })}
          </div>
          ${
            isRegularPurchase && canViewCost
              ? `<div class="form-field">
                  <label>Tanggal Masuk</label>
                  <input class="input" type="date" name="receivedDate" value="${u.receivedDate}" required />
                </div>
                <div class="form-field">
                  <label>Harga Beli / Modal (IDR)</label>
                  <input class="input num" name="purchasePrice" inputmode="numeric" value="${formatIDRInput(u.purchasePrice)}" required />
                </div>
                <div class="form-field">
                  <label>Akun Sumber Pembelian</label>
                  <select class="input" name="purchaseAccountId">
                    ${accounts.map((a) => `<option value="${a.id}" ${a.id === u.purchaseAccountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-field">
                  <label>Metode Pembelian</label>
                  <select class="input" name="purchaseMethodId">
                    ${methods.map((m) => `<option value="${m.id}" ${m.id === u.purchaseMethodId ? 'selected' : ''}>${escapeHTML(m.name)}</option>`).join('')}
                  </select>
                </div>`
              : ''
          }
          <div class="form-field full">
            <label>Keterangan</label>
            <textarea class="input" rows="2" name="description">${escapeHTML(u.description || '')}</textarea>
          </div>
          <div class="form-field full">
            <label>Ganti Foto (Opsional, maks 5 MB)</label>
            <input class="input" type="file" id="edit-photo-input" accept="image/jpeg,image/png,image/webp" />
          </div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="edit-unit-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      panel.querySelector('#edit-photo-input')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          nextPhoto = await processPhotoFile(f);
          showToast('Foto unit siap disimpan');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
      panel.querySelector('#edit-unit-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const patch = {
          status: fd.get('status'),
          modelName: fd.get('modelName'),
          storage: fd.get('storage'),
          color: fd.get('color'),
          originType: fd.get('originType'),
          imei1: fd.get('imei1'),
          imei2: fd.get('imei2'),
          batteryHealth: fd.get('batteryHealth'),
          conditionGrade: fd.get('conditionGrade'),
          supplierName: fd.get('supplierName'),
          description: fd.get('description'),
          photoDataUrl: nextPhoto,
        };
        if (isRegularPurchase && canViewCost) {
          patch.receivedDate = fd.get('receivedDate');
          patch.purchasePrice = parseIDR(fd.get('purchasePrice'));
          patch.purchaseAccountId = fd.get('purchaseAccountId');
          patch.purchaseMethodId = fd.get('purchaseMethodId');
        }
        openSavePreviewModal({
          title: 'Pratinjau Perubahan Unit',
          rows: [
            { label: 'Unit', value: `${patch.modelName} ${patch.storage} (${patch.color})${patch.originType ? ` · ${patch.originType}` : ''}` },
            { label: 'IMEI 1 / 2', value: `${patch.imei1}${patch.imei2 ? ` / ${patch.imei2}` : ''}` },
            { label: 'Status Kesiapan', value: patch.status === 'AVAILABLE' ? 'Siap Jual' : patch.status === 'MAINTENANCE' ? 'Maintenance' : 'Belum Siap Jual' },
            ...(isRegularPurchase && canViewCost ? [{ label: 'Harga Modal', value: formatIDR(patch.purchasePrice), num: true, highlight: true }] : []),
          ],
          onConfirm: () => {
            try {
              engine.editAvailableUnit(u.id, patch);
              closeModal();
              showToast('Data unit berhasil diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openReceiveUnitModal(engine, navigate) {
  const stores = engine.getAccessibleStores();
  const models = engine.state.productModels.filter((m) => m.isActive);
  const colors = (engine.state.iphoneColors || []).filter((c) => c.isActive);
  const storageOptions = getStorageOptions(engine);
  const originOptions = getOriginOptions(engine);
  const methods = engine.state.paymentMethods.filter((m) => m.isActive);
  const accounts = engine.state.accounts
    .filter((a) => a.isActive)
    .filter((a) => !a.storeId || engine.canAccessStore(a.storeId));

  if (stores.length === 0 || accounts.length === 0 || methods.length === 0) {
    openModal({
      title: 'Master Data Belum Lengkap',
      size: 'sm',
      bodyHTML: `<div class="alert alert-warning">${icon('alertTriangle', 18)}<div>Pastikan minimal 1 <strong>Cabang Toko</strong>, <strong>Akun Kas/Rekening</strong>, dan <strong>Metode Pembayaran</strong> sudah tersedia di Pengaturan.</div></div>`,
      footerHTML: `<button type="button" class="btn btn-primary" id="go-settings-setup">Buka Pengaturan</button>`,
      onMount: (panel) => {
        panel.querySelector('#go-settings-setup')?.addEventListener('click', () => {
          closeModal();
          navigate('settings');
        });
      },
    });
    return;
  }

  let uploadedPhoto = '';
  const formIdempotencyKey = generateId('rcv');

  openModal({
    title: 'Form Barang Masuk (Pembelian Unit iPhone)',
    size: 'lg',
    bodyHTML: `
      <form id="receive-unit-form">
        <div class="form-section">
          <div class="form-section-title">${icon('smartphone', 15)} 1. Informasi Unit &amp; Status Kesiapan</div>
          <div class="form-grid cols-3">
            <div class="form-field">
              <label>Tanggal Masuk <span class="req">*</span></label>
              <input class="input" type="date" name="receivedDate" value="${todayWIB()}" required />
            </div>
            <div class="form-field">
              <label>Model iPhone <span class="req">*</span></label>
              ${renderCombobox({
                name: 'modelName',
                placeholder: 'Cari atau ketik model iPhone...',
                options: models.map((m) => m.name),
                required: true,
              })}
            </div>
            <div class="form-field">
              <label>Varian Internal <span class="req">*</span></label>
              <select class="input" name="storage" required>
                ${storageOptions.map((st, idx) => `<option value="${escapeHTML(st)}" ${st === '256 GB' || (!storageOptions.includes('256 GB') && idx === 0) ? 'selected' : ''}>${escapeHTML(st)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Varian Warna <span class="req">*</span></label>
              ${renderCombobox({
                name: 'color',
                placeholder: 'Pilih atau ketik warna iPhone...',
                options: colors.map((c) => ({ label: c.name, value: c.name, hex: c.hex })),
                required: true,
              })}
            </div>
            <div class="form-field">
              <label>Jenis / Asal Unit (iBox / Inter / Cukai) <span class="req">*</span></label>
              <select class="input" name="originType" required>
                ${
                  originOptions.length > 0
                    ? originOptions
                        .map((og, idx) => `<option value="${escapeHTML(og)}" ${idx === 0 ? 'selected' : ''}>${escapeHTML(og)}</option>`)
                        .join('')
                    : '<option value="">Belum ada pilihan — tambah di Pengaturan</option>'
                }
              </select>
              <span class="field-hint">Pilihan dropdown dikelola di Pengaturan &rarr; Dropdown &amp; Asal Unit</span>
            </div>
            <div class="form-field">
              <label>Lokasi Cabang <span class="req">*</span></label>
              <select class="input" name="storeId" required>
                ${stores.map((s) => `<option value="${s.id}" ${stores.length === 1 ? 'selected' : ''}>${escapeHTML(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Status Kesiapan Unit <span class="req">*</span></label>
              <select class="input" name="status" required>
                <option value="AVAILABLE">Siap Jual</option>
                <option value="NOT_READY">Belum Siap Jual (Perlu QC)</option>
                <option value="MAINTENANCE">Maintenance (Servis)</option>
              </select>
            </div>
            <div class="form-field full">
              <label>Battery Health (%) &amp; Grade Kondisi</label>
              <div style="display:flex;gap:8px;">
                <input class="input" type="number" min="0" max="100" name="batteryHealth" placeholder="BH %" style="width:100px;" />
                <input class="input" name="conditionGrade" placeholder="BNIB / Like New / Grade A" />
              </div>
            </div>
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">${icon('shield', 15)} 2. Identitas IMEI (4 Digit Angka)</div>
          <div class="form-grid cols-3">
            <div class="form-field">
              <label>IMEI 1 (4 Digit) <span class="req">*</span></label>
              <input class="input mono" name="imei1" id="rcv-imei1" maxlength="4" inputmode="numeric" placeholder="Contoh: 4101" required />
              <span class="field-hint" id="rcv-imei1-hint">Masukkan 4 digit terakhir IMEI.</span>
            </div>
            <div class="form-field">
              <label>IMEI 2 (Opsional, 4 Digit)</label>
              <input class="input mono" name="imei2" id="rcv-imei2" maxlength="4" inputmode="numeric" placeholder="Kosongkan jika single IMEI" />
            </div>
            <div class="form-field">
              <label>Serial Number (Opsional)</label>
              <input class="input mono" name="serialNumber" placeholder="Opsional" />
            </div>
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">${icon('wallet', 15)} 3. Pembelian &amp; Sumber Dana</div>
          <div class="form-grid cols-3">
            <div class="form-field">
              <label>Harga Beli / Modal (IDR) <span class="req">*</span></label>
              <input class="input num" name="purchasePrice" id="rcv-price" inputmode="numeric" placeholder="Contoh: 15.000.000" required />
              <span class="field-hint" id="rcv-price-preview">Rp0</span>
            </div>
            <div class="form-field">
              <label>Metode Pembayaran <span class="req">*</span></label>
              <select class="input" name="purchaseMethodId" required>
                ${methods.map((m) => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Akun / E-Wallet Sumber <span class="req">*</span></label>
              <select class="input" name="purchaseAccountId" id="rcv-account" required>
                ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)} (Saldo: ${formatIDR(engine.getAccountBalance(a.id))})</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Supplier / Pemasok (Opsional)</label>
              ${renderCombobox({
                name: 'supplierName',
                placeholder: 'Pilih atau ketik nama supplier...',
                options: [
                  ...new Set([
                    ...(engine.state.resellerSuppliers || []),
                    ...(engine.state.inventoryUnits || []).map((x) => x.supplierName).filter(Boolean),
                  ]),
                ].sort((a, b) => a.localeCompare(b)),
              })}
            </div>
            <div class="form-field">
              <label>Nomor Invoice Pembelian</label>
              <input class="input" name="purchaseInvoice" placeholder="Opsional" />
            </div>
            <div class="form-field full">
              <label>Keterangan Kondisi &amp; Kelengkapan</label>
              <textarea class="input" rows="2" name="description" placeholder="Kelengkapan box, kabel, garansi, catatan QC..."></textarea>
            </div>
          </div>
        </div>

        <div class="form-section" style="margin-bottom:0;">
          <div class="form-section-title">${icon('upload', 15)} 4. Foto Unit iPhone (JPG / PNG / WebP, Maks 5 MB)</div>
          <input class="input" type="file" id="rcv-photo" accept="image/jpeg,image/png,image/webp" />
          <div id="rcv-photo-preview" class="photo-preview-box" style="display:none;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="receive-unit-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const priceInput = panel.querySelector('#rcv-price');
      const pricePreview = panel.querySelector('#rcv-price-preview');
      priceInput?.addEventListener('input', () => {
        pricePreview.textContent = formatIDR(parseIDR(priceInput.value));
      });

      const imei1Input = panel.querySelector('#rcv-imei1');
      const imei1Hint = panel.querySelector('#rcv-imei1-hint');
      imei1Input?.addEventListener('input', () => {
        const v = imei1Input.value.trim();
        if (!v) {
          imei1Hint.textContent = 'Masukkan 4 digit terakhir IMEI.';
          imei1Hint.style.color = 'var(--muted)';
        } else if (validateIMEI(v)) {
          imei1Hint.textContent = 'Format IMEI valid (4 digit).';
          imei1Hint.style.color = 'var(--success)';
        } else {
          imei1Hint.textContent = `${v.length}/4 digit angka.`;
          imei1Hint.style.color = 'var(--warning)';
        }
      });

      panel.querySelector('#rcv-photo')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          uploadedPhoto = await processPhotoFile(file);
          const safeUploaded = sanitizeImageDataUrl(uploadedPhoto);
          if (!safeUploaded) {
            showToast('Format foto tidak valid. Gunakan JPG, PNG, atau WebP.', 'error');
            return;
          }
          uploadedPhoto = safeUploaded;
          const preview = panel.querySelector('#rcv-photo-preview');
          preview.style.display = 'flex';
          preview.innerHTML = `
            <img src="${safeUploaded}" alt="Preview" />
            <div>
              <div style="font-weight:600;font-size:13px;">${escapeHTML(file.name)}</div>
              <button type="button" class="btn btn-ghost btn-sm" id="rcv-clear-photo">Hapus Foto</button>
            </div>
          `;
          preview.querySelector('#rcv-clear-photo')?.addEventListener('click', () => {
            uploadedPhoto = '';
            preview.style.display = 'none';
            panel.querySelector('#rcv-photo').value = '';
          });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      panel.querySelector('#receive-unit-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const price = parseIDR(fd.get('purchasePrice'));
        if (!validateIMEI(String(fd.get('imei1') || ''))) {
          showToast('IMEI 1 wajib tepat 4 digit angka', 'error');
          return;
        }
        if (price <= 0) {
          showToast('Harga beli wajib lebih dari 0', 'error');
          return;
        }
        const stName = stores.find((s) => s.id === fd.get('storeId'))?.name || '-';
        const accName = accounts.find((a) => a.id === fd.get('purchaseAccountId'))?.name || '-';
        const statusLbl = fd.get('status') === 'AVAILABLE' ? 'Siap Jual' : fd.get('status') === 'MAINTENANCE' ? 'Maintenance' : 'Belum Siap Jual';

        openSavePreviewModal({
          title: 'Pratinjau Barang Masuk',
          rows: [
            { label: 'Tanggal Masuk', value: formatDateID(fd.get('receivedDate')) },
            { label: 'Unit iPhone', value: `${fd.get('modelName')} ${fd.get('storage')} (${fd.get('color')})` },
            { label: 'Jenis / Asal Unit', value: String(fd.get('originType') || '-') },
            { label: 'IMEI 1 / 2', value: `${fd.get('imei1')}${fd.get('imei2') ? ` / ${fd.get('imei2')}` : ''}` },
            { label: 'Cabang & Status', value: `${stName} — ${statusLbl}` },
            { label: 'Harga Modal', value: formatIDR(price), num: true, highlight: true },
            { label: 'Sumber Dana', value: accName },
            { label: 'Foto Unit', value: uploadedPhoto ? 'Terlampir' : 'Belum diunggah' },
          ],
          onConfirm: () => {
            try {
              engine.receiveUnit({
                receivedDate: fd.get('receivedDate'),
                modelName: fd.get('modelName'),
                storage: fd.get('storage'),
                color: fd.get('color'),
                originType: fd.get('originType'),
                status: fd.get('status'),
                imei1: fd.get('imei1'),
                imei2: fd.get('imei2'),
                serialNumber: fd.get('serialNumber'),
                storeId: fd.get('storeId'),
                purchasePrice: price,
                purchaseMethodId: fd.get('purchaseMethodId'),
                purchaseAccountId: fd.get('purchaseAccountId'),
                supplierName: fd.get('supplierName'),
                purchaseInvoice: fd.get('purchaseInvoice'),
                conditionGrade: fd.get('conditionGrade'),
                batteryHealth: fd.get('batteryHealth'),
                description: fd.get('description'),
                photoDataUrl: uploadedPhoto,
                idempotencyKey: formIdempotencyKey,
              });
              closeModal();
              showToast('Barang masuk berhasil dicatat.');
              navigate('inventory', 'list');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openMoveUnitModal(engine) {
  const user = engine.getCurrentUser();
  const activeStores = engine.state.stores.filter((s) => s.isActive);
  const movableUnits = engine.state.inventoryUnits.filter(
    (u) => UNSOLD_UNIT_STATUSES.includes(u.status) && engine.canAccessStore(u.currentStoreId, user)
  );
  const storeName = (id) => engine.state.stores.find((s) => s.id === id)?.name || '-';

  if (activeStores.length < 2 || movableUnits.length === 0) {
    showToast('Minimal 2 cabang aktif dan 1 unit belum terjual diperlukan untuk perpindahan.', 'warning');
    return;
  }

  openModal({
    title: 'Pindahkan Unit Antar Cabang',
    size: 'md',
    bodyHTML: `
      <form id="move-unit-modal-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Perpindahan <span class="req">*</span></label>
          <input class="input" type="date" name="movedDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Cabang Tujuan <span class="req">*</span></label>
          <select class="input" name="toStoreId" required>
            ${activeStores.map((s) => `<option value="${s.id}">${escapeHTML(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field full">
          <label>Pilih Unit Belum Terjual <span class="req">*</span></label>
          <select class="input" name="unitId" required>
            <option value="">-- Pilih Unit --</option>
            ${movableUnits
              .map(
                (u) =>
                  `<option value="${u.id}">${escapeHTML(u.modelName)} ${escapeHTML(u.storage)} (${u.imei1}) — ${escapeHTML(storeName(u.currentStoreId))}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-field full">
          <label>Keterangan / Alasan Perpindahan</label>
          <input class="input" name="notes" placeholder="Contoh: Permintaan stok pameran / mutasi cabang" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="move-unit-modal-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Pindahkan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#move-unit-modal-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const unit = movableUnits.find((u) => u.id === fd.get('unitId'));
        const toStore = activeStores.find((s) => s.id === fd.get('toStoreId'));
        if (!unit || !toStore) {
          showToast('Pilih unit dan cabang tujuan terlebih dahulu', 'error');
          return;
        }
        openSavePreviewModal({
          title: 'Pratinjau Perpindahan Stok',
          rows: [
            { label: 'Tanggal', value: formatDateID(fd.get('movedDate')) },
            { label: 'Unit', value: `${unit.modelName} ${unit.storage} (IMEI ${unit.imei1})` },
            { label: 'Cabang Asal', value: storeName(unit.currentStoreId) },
            { label: 'Cabang Tujuan', value: toStore.name, highlight: true },
            { label: 'Keterangan', value: fd.get('notes') || '-' },
          ],
          onConfirm: () => {
            try {
              engine.moveUnit({
                unitId: fd.get('unitId'),
                toStoreId: fd.get('toStoreId'),
                movedDate: fd.get('movedDate'),
                notes: fd.get('notes'),
              });
              closeModal();
              showToast('Perpindahan stok antar cabang berhasil dicatat');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function renderMovementsTab(container, ctx) {
  const { engine } = ctx;
  const user = engine.getCurrentUser();
  const canManage = engine.hasPermission('manageInventory');
  const activeStores = engine.state.stores.filter((s) => s.isActive);
  const storeName = (id) => engine.state.stores.find((s) => s.id === id)?.name || '-';

  const rawMovements = engine.state.stockMovements.filter(
    (m) => engine.canAccessStore(m.fromStoreId, user) || engine.canAccessStore(m.toStoreId, user)
  );
  const movements = sortRowsBy(rawMovements, movSort, (m) => `${m.movedDate}_${m.createdAt || ''}`);

  const movPg = paginateList(movements, viewState.movPage, PAGE_SIZE);
  viewState.movPage = movPg.page;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Riwayat Perpindahan Stok (${movements.length})</div>
          <div class="card-desc">Perpindahan antar cabang mengubah lokasi unit tanpa mengubah total nilai stok atau saldo kas.</div>
        </div>
        ${
          canManage && activeStores.length >= 2
            ? `<button type="button" class="btn btn-primary btn-sm" id="btn-open-move-modal">${icon('truck', 14)} Pindahkan Unit</button>`
            : ''
        }
      </div>
      ${
        movements.length === 0
          ? emptyStateHTML('Belum ada riwayat perpindahan', 'Klik "Pindahkan Unit" untuk mencatat perpindahan stok antar cabang.', 'truck')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tanggal', 'date', movSort)}
                    <th>Unit &amp; IMEI</th>
                    <th>Cabang Asal</th>
                    <th>Cabang Tujuan</th>
                    <th>Keterangan</th>
                    <th>Pencatat</th>
                  </tr>
                </thead>
                <tbody>
                  ${movPg.slice
                    .map((m) => {
                      const u = engine.state.inventoryUnits.find((x) => x.id === m.unitId);
                      return `<tr>
                        <td style="white-space:nowrap;">${formatDateID(m.movedDate)}</td>
                        <td>
                          <div style="font-weight:600;">${escapeHTML(u ? `${u.modelName} ${u.storage}` : '-')}</div>
                          <div class="mono" style="color:var(--muted);">${escapeHTML(u?.imei1 || '-')}</div>
                        </td>
                        <td>${escapeHTML(storeName(m.fromStoreId))}</td>
                        <td><strong>${escapeHTML(storeName(m.toStoreId))}</strong></td>
                        <td>${escapeHTML(m.notes || '-')}</td>
                        <td>${escapeHTML(m.createdByName || '-')}</td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(movPg, { idPrefix: 'mov-pg', itemLabel: 'perpindahan' })}`
      }
    </div>
  `;

  bindSortHeaders(container, movSort, () => {
    viewState.movPage = 1;
    renderMovementsTab(container, ctx);
  });

  bindPaginationBar(container, 'mov-pg', movPg, (nextPage) => {
    viewState.movPage = nextPage;
    renderMovementsTab(container, ctx);
  });

  container.querySelector('#btn-open-move-modal')?.addEventListener('click', () => openMoveUnitModal(engine));
}
