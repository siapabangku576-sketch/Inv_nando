// Page: Sales (Daftar Penjualan, Penjualan Normal & Barter, Multi-Pembayaran, Bukti WA, Full CRUD)

import {
  addDays,
  escapeHTML,
  formatDateID,
  formatIDR,
  formatIDRInput,
  generateId,
  maskPhone,
  parseIDR,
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
  paymentStatusBadge,
  renderCombobox,
  renderPaginationBar,
  renderSortHeader,
  settlementStatusBadge,
  showToast,
  sortRowsBy,
} from '../components/ui.js';
import { openPaymentReceiptModal, sendPaymentReceiptWhatsApp } from '../components/receipt.js';

const SALES_PAGE_SIZE = 10;

function getStorageOptions(engine) {
  return [...new Set([...(engine.state.storageOptions || []), ...(engine.state.inventoryUnits || []).map((u) => u.storage).filter(Boolean)])];
}

function getOriginOptions(engine) {
  return [...new Set([...(engine.state.unitOrigins || []), ...(engine.state.inventoryUnits || []).map((u) => u.originType).filter(Boolean)])];
}

const salesFilter = {
  viewTab: 'active', // 'active' | 'draft' | 'archive'
  search: '',
  platformId: '',
  payStatus: '',
  typeFilter: '',
  page: 1,
};
const salesSort = { key: 'date', dir: 'desc' };

function isArchivedSaleRow(r) {
  if (r.sale.status !== 'ACTIVE') return false;
  return r.receivable === 0 && (r.settlementSummary === 'CLEARED' || r.settlementSummary === 'NONE' || r.sale.storeTopUpAmount > 0);
}

export function renderSalesPage(container, ctx) {
  const { engine, filters, subPage, params } = ctx;
  const user = engine.getCurrentUser();
  const isMaster = engine.isMaster(user);
  const canManageSales = isMaster || engine.hasPermission('manageSales');
  const canViewCost = isMaster && engine.hasPermission('viewCost');

  const report = engine.getSalesReport({
    startDate: filters.startDate,
    endDate: filters.endDate,
    storeId: filters.storeId,
    platformId: salesFilter.platformId || null,
  });

  const allRows = report.rows.filter((r) => {
    if (salesFilter.payStatus && r.paymentStatus !== salesFilter.payStatus) return false;
    if (salesFilter.typeFilter === 'BARTER' && !r.sale.isBarter) return false;
    if (salesFilter.typeFilter === 'REGULAR' && r.sale.isBarter) return false;
    if (salesFilter.search.trim()) {
      const q = salesFilter.search.trim().toLowerCase();
      const tradeIn = r.sale.tradeInUnitId ? engine.state.inventoryUnits.find((u) => u.id === r.sale.tradeInUnitId) : null;
      const hay = `${r.sale.saleNumber} ${r.sale.customerName} ${r.sale.customerPhone || ''} ${r.unit?.modelName || ''} ${r.unit?.imei1 || ''} ${tradeIn?.modelName || ''} ${tradeIn?.imei1 || ''} ${r.platformName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeRows = allRows.filter((r) => !isArchivedSaleRow(r));
  const archivedRows = allRows.filter((r) => isArchivedSaleRow(r));
  const draftRows = (engine.state.barters || [])
    .filter((d) => d.status === 'DRAFT')
    .filter((d) => !d.storeId || engine.canAccessStore(d.storeId, user))
    .filter((d) => !filters.storeId || d.storeId === filters.storeId)
    .filter((d) => {
      if (!salesFilter.search.trim()) return true;
      const q = salesFilter.search.trim().toLowerCase();
      const u = engine.state.inventoryUnits.find((x) => x.id === d.unitId);
      return `${d.number} ${d.customerName} ${d.customerPhone || ''} ${u?.modelName || ''} ${u?.imei1 || ''}`.toLowerCase().includes(q);
    });

  const displayedSaleRows = sortRowsBy(
    salesFilter.viewTab === 'archive' ? archivedRows : activeRows,
    salesSort,
    (r, k) => {
      if (k === 'price') return r.sale.salePrice;
      return `${r.sale.saleDate}_${r.sale.saleNumber}`;
    }
  );
  const displayedDraftRows = sortRowsBy(draftRows, salesSort, (d, k) => {
    if (k === 'price') return d.salePrice;
    return `${d.saleDate}_${d.number}`;
  });

  const rows = salesFilter.viewTab === 'draft' ? displayedDraftRows : displayedSaleRows;
  const pg = paginateList(rows, salesFilter.page, SALES_PAGE_SIZE);
  salesFilter.page = pg.page;
  const pageRows = pg.slice;
  const unpaidCount = report.rows.filter((r) => r.sale.status === 'ACTIVE' && r.receivable > 0).length;
  const paidCount = report.rows.filter((r) => r.sale.status === 'ACTIVE' && r.receivable === 0).length;
  const readyStockCount = engine.state.inventoryUnits.filter(
    (u) => u.status === 'AVAILABLE' && engine.canAccessStore(u.currentStoreId, user) && (!filters.storeId || u.currentStoreId === filters.storeId)
  ).length;

  container.innerHTML = `
    ${
      isMaster
        ? `<div class="kpi-grid cols-4" style="margin-bottom:16px;">
            <div class="kpi-card">
              <div class="kpi-label">Unit Terjual (Aktif)</div>
              <div class="kpi-value num">${report.totals.unitCount} unit</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Total Omzet</div>
              <div class="kpi-value num">${formatIDR(report.totals.omzet)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Dana Tertahan (Pending)</div>
              <div class="kpi-value num warning">${formatIDR(report.totals.pendingAmount)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Piutang Pelanggan</div>
              <div class="kpi-value num ${report.totals.receivable > 0 ? 'warning' : ''}">${formatIDR(report.totals.receivable)}</div>
            </div>
          </div>`
        : `<div class="kpi-grid cols-3" style="margin-bottom:16px;">
            <div class="kpi-card">
              <div class="kpi-label">Stok Siap Jual</div>
              <div class="kpi-value num success">${readyStockCount} unit</div>
              <div class="kpi-sub">Tersedia di cabang Anda</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Unit Terjual (Lunas)</div>
              <div class="kpi-value num">${paidCount} unit</div>
              <div class="kpi-sub">Total terjual: ${report.totals.unitCount} unit</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Menunggu Pelunasan</div>
              <div class="kpi-value num ${unpaidCount > 0 ? 'warning' : ''}">${unpaidCount} transaksi</div>
              <div class="kpi-sub">Bisa ditambah via + Pembayaran</div>
            </div>
          </div>`
    }

    <div class="tabs" style="margin-bottom:14px;">
      <button type="button" class="tab-btn ${salesFilter.viewTab === 'active' ? 'active' : ''}" data-sales-tab="active">
        ${icon('shoppingBag', 15)} Transaksi Berjalan (${activeRows.length})
      </button>
      <button type="button" class="tab-btn ${salesFilter.viewTab === 'draft' ? 'active' : ''}" data-sales-tab="draft">
        ${icon('edit', 15)} Draft (${draftRows.length})
      </button>
      <button type="button" class="tab-btn ${salesFilter.viewTab === 'archive' ? 'active' : ''}" data-sales-tab="archive">
        ${icon('checkCircle', 15)} Arsip Lunas &amp; Cair (${archivedRows.length})
      </button>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="sales-search" placeholder="Cari no transaksi, pelanggan, HP, IMEI..." value="${escapeHTML(salesFilter.search)}" />
            </div>
            <select class="input" id="sales-filter-platform" style="width:auto;min-width:140px;">
              <option value="">Semua Platform</option>
              ${engine.state.platforms
                .map((p) => `<option value="${p.id}" ${salesFilter.platformId === p.id ? 'selected' : ''}>${escapeHTML(p.name)}</option>`)
                .join('')}
            </select>
            <select class="input" id="sales-filter-paystatus" style="width:auto;min-width:135px;">
              <option value="">Status Pelunasan</option>
              <option value="PAID" ${salesFilter.payStatus === 'PAID' ? 'selected' : ''}>Lunas</option>
              <option value="PARTIAL" ${salesFilter.payStatus === 'PARTIAL' ? 'selected' : ''}>Sebagian</option>
              <option value="UNPAID" ${salesFilter.payStatus === 'UNPAID' ? 'selected' : ''}>Belum Dibayar</option>
            </select>
            <select class="input" id="sales-filter-type" style="width:auto;min-width:130px;">
              <option value="">Semua Jenis</option>
              <option value="REGULAR" ${salesFilter.typeFilter === 'REGULAR' ? 'selected' : ''}>Penjualan Biasa</option>
              <option value="BARTER" ${salesFilter.typeFilter === 'BARTER' ? 'selected' : ''}>Barter / Tukar Tambah</option>
            </select>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary" id="btn-new-barter">${icon('repeat', 15)} Barter / Tukar Tambah</button>
            <button type="button" class="btn btn-primary" id="btn-new-sale">${icon('plus', 15)} Buat Penjualan</button>
          </div>
        </div>
      </div>

      ${
        salesFilter.viewTab === 'draft'
          ? rows.length === 0
            ? emptyStateHTML('Belum ada draft transaksi', 'Simpan penjualan atau barter sebagai Draft bila masih menunggu konfirmasi atau kelengkapan data.', 'edit')
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      ${renderSortHeader('No. & Tanggal', 'date', salesSort)}
                      <th>Jenis &amp; Unit</th>
                      <th>Pelanggan</th>
                      ${renderSortHeader('Harga Disepakati', 'price', salesSort, 'num')}
                      <th>Skema Barter / Catatan</th>
                      <th class="col-actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${pageRows
                      .map((d) => {
                        const u = engine.state.inventoryUnits.find((x) => x.id === d.unitId);
                        return `<tr>
                          <td>
                            <div style="font-weight:700;display:flex;align-items:center;gap:6px;">
                              ${escapeHTML(d.number)}
                              <span class="badge badge-warning">Draft</span>
                            </div>
                            <div style="font-size:11.5px;color:var(--muted);">${formatDateID(d.saleDate)}</div>
                          </td>
                          <td>
                            <div style="font-weight:600;">${escapeHTML(u ? `${u.modelName} ${u.storage}` : 'Unit belum dipilih')}</div>
                            <div class="mono" style="color:var(--muted);">${u ? `IMEI ${escapeHTML(u.imei1)}` : '-'}</div>
                          </td>
                          <td>
                            <div style="font-weight:600;">${escapeHTML(d.customerName)}</div>
                            <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(d.customerPhone || '-')}</div>
                          </td>
                          <td class="num" style="font-weight:700;">${formatIDR(d.salePrice)}</td>
                          <td>
                            ${
                              d.isBarter
                                ? `<div style="font-size:12px;color:var(--primary);font-weight:600;">Barter: ${escapeHTML(d.tradeIn?.modelName || 'Belum diisi')} (${formatIDR(d.tradeInValue)})</div>`
                                : `<span style="font-size:12px;color:var(--muted);">${escapeHTML(d.notes || 'Penjualan Biasa')}</span>`
                            }
                          </td>
                          <td class="col-actions">
                            <div class="action-group">
                              <button type="button" class="act-btn act-primary" data-draft-resume="${d.id}">${icon('edit', 13)} Lanjutkan</button>
                              <button type="button" class="act-btn act-icon act-danger" data-draft-del="${d.id}" title="Hapus Draft">${icon('trash', 14)}</button>
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
              ${renderPaginationBar(pg, { idPrefix: 'sales-pg', itemLabel: 'draft' })}`
          : rows.length === 0
            ? emptyStateHTML(
                salesFilter.viewTab === 'archive' ? 'Belum ada transaksi di Arsip' : 'Semua transaksi berjalan sudah lunas & cair',
                salesFilter.viewTab === 'archive'
                  ? 'Transaksi yang sudah lunas dan dananya cair akan otomatis dipindahkan ke Arsip ini.'
                  : 'Klik "Buat Penjualan" atau "Barter / Tukar Tambah" untuk mencatat transaksi baru, atau buka tab Arsip.',
                'shoppingBag'
              )
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      ${renderSortHeader('No. & Tanggal', 'date', salesSort)}
                      <th>Unit Keluar / Barter</th>
                      <th>Pelanggan</th>
                      <th>Platform / Cabang</th>
                      ${renderSortHeader('Harga Jual', 'price', salesSort, 'num')}
                      <th class="num">Tagihan / Bayar</th>
                      <th>Pelunasan</th>
                      <th>Pencairan</th>
                      <th class="col-actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${pageRows
                      .map((r) => {
                        const isRev = r.sale.status === 'REVERSED';
                        const tradeIn = r.sale.tradeInUnitId
                          ? engine.state.inventoryUnits.find((u) => u.id === r.sale.tradeInUnitId)
                          : null;
                        return `<tr style="${isRev ? 'opacity:0.62;' : ''}">
                          <td>
                            <div style="font-weight:700;display:flex;align-items:center;gap:6px;">
                              ${escapeHTML(r.sale.barterCode || r.sale.saleNumber)}
                              ${r.sale.isBarter ? `<span class="badge badge-primary" style="font-size:10.5px;padding:1px 6px;">Barter</span>` : ''}
                            </div>
                            <div style="font-size:11.5px;color:var(--muted);">${formatDateID(r.sale.saleDate)}</div>
                          </td>
                          <td>
                            <div style="font-weight:600;">${escapeHTML(r.unit?.modelName || '-')} ${escapeHTML(r.unit?.storage || '')}</div>
                            <div class="mono" style="color:var(--muted);">IMEI: ${escapeHTML(r.unit?.imei1 || '-')}</div>
                            ${
                              r.sale.isBarter && tradeIn
                                ? `<div style="font-size:11.5px;color:var(--primary);margin-top:2px;">Masuk: ${escapeHTML(tradeIn.modelName)} ${escapeHTML(tradeIn.storage)} (${escapeHTML(tradeIn.imei1)}) · ${formatIDR(r.sale.tradeInValue)}</div>`
                                : ''
                            }
                          </td>
                          <td>
                            <div style="font-weight:600;">${escapeHTML(r.sale.customerName)}</div>
                            <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.sale.customerPhone || '-')}</div>
                          </td>
                          <td>
                            <div>${escapeHTML(r.platformName)}</div>
                            <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.storeName)}</div>
                          </td>
                          <td class="num">
                            <div style="font-weight:700;">${formatIDR(r.sale.salePrice)}</div>
                            ${canViewCost ? `<div style="font-size:11px;color:var(--muted);">Margin: ${formatIDR(r.grossProfit)}</div>` : ''}
                          </td>
                          <td class="num">
                            ${
                              r.sale.isBarter && r.sale.storeTopUpAmount > 0
                                ? `<div style="color:var(--danger);font-weight:600;">Toko Nambah: ${formatIDR(r.sale.storeTopUpAmount)}</div>`
                                : `<div>Bayar: ${formatIDR(r.grossPaid)}</div>
                                   ${r.receivable > 0 ? `<div style="font-size:11.5px;color:var(--warning);font-weight:600;">Sisa: ${formatIDR(r.receivable)}</div>` : ''}`
                            }
                          </td>
                          <td>${isRev ? `<span class="badge badge-danger">${icon('xCircle', 12)} Dibatalkan</span>` : paymentStatusBadge(r.paymentStatus)}</td>
                          <td>${isRev ? '-' : settlementStatusBadge(r.settlementSummary)}</td>
                          <td class="col-actions">
                            <div class="action-group">
                              <button type="button" class="act-btn act-neutral" data-sale-detail="${r.sale.id}" title="Detail, Pembayaran & Kirim Bukti">${icon('eye', 13)} Detail</button>
                              ${
                                !isRev && r.receivable > 0
                                  ? `<button type="button" class="act-btn act-primary" data-sale-pay="${r.sale.id}">${icon('plus', 13)} Bayar</button>`
                                  : ''
                              }
                              ${
                                !isRev && canManageSales
                                  ? `<button type="button" class="act-btn act-icon act-edit" data-sale-edit="${r.sale.id}" title="Edit Penjualan">${icon('edit', 14)}</button>
                                     <button type="button" class="act-btn act-icon act-warn" data-sale-reverse="${r.sale.id}" title="Retur / Batalkan">${icon('undo', 14)}</button>`
                                  : ''
                              }
                              ${
                                canManageSales
                                  ? `<button type="button" class="act-btn act-icon act-danger" data-sale-delete="${r.sale.id}" title="Hapus Transaksi">${icon('trash', 14)}</button>`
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
              ${renderPaginationBar(pg, { idPrefix: 'sales-pg', itemLabel: 'transaksi' })}`
      }
    </div>
  `;

  container.querySelectorAll('[data-sales-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      salesFilter.viewTab = btn.dataset.salesTab;
      salesFilter.page = 1;
      renderSalesPage(container, ctx);
    });
  });

  bindSortHeaders(container, salesSort, () => {
    salesFilter.page = 1;
    renderSalesPage(container, ctx);
  });

  container.querySelectorAll('[data-draft-resume]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const draft = (engine.state.barters || []).find((d) => d.id === btn.dataset.draftResume);
      if (draft) openCreateSaleModal(engine, draft.unitId || null, draft.isBarter, draft);
    });
  });

  container.querySelectorAll('[data-draft-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const draft = (engine.state.barters || []).find((d) => d.id === btn.dataset.draftDel);
      if (!draft) return;
      openConfirmDialog({
        title: `Hapus Draft ${draft.number}?`,
        message: 'Draft transaksi ini akan dihapus permanen tanpa memengaruhi stok maupun saldo kas.',
        confirmLabel: 'Ya, Hapus Draft',
        danger: true,
        onConfirm: () => {
          engine.deleteDraftTransaction(draft.id);
          showToast(`Draft ${draft.number} dihapus`);
        },
      });
    });
  });

  container.querySelector('#sales-search')?.addEventListener('input', (e) => {
    salesFilter.search = e.target.value;
    salesFilter.page = 1;
    renderSalesPage(container, ctx);
  });
  container.querySelector('#sales-filter-platform')?.addEventListener('change', (e) => {
    salesFilter.platformId = e.target.value;
    salesFilter.page = 1;
    renderSalesPage(container, ctx);
  });
  container.querySelector('#sales-filter-paystatus')?.addEventListener('change', (e) => {
    salesFilter.payStatus = e.target.value;
    salesFilter.page = 1;
    renderSalesPage(container, ctx);
  });
  container.querySelector('#sales-filter-type')?.addEventListener('change', (e) => {
    salesFilter.typeFilter = e.target.value;
    salesFilter.page = 1;
    renderSalesPage(container, ctx);
  });
  bindPaginationBar(container, 'sales-pg', pg, (nextPage) => {
    salesFilter.page = nextPage;
    renderSalesPage(container, ctx);
  });
  container.querySelector('#btn-new-sale')?.addEventListener('click', () => openCreateSaleModal(engine, null, false));
  container.querySelector('#btn-new-barter')?.addEventListener('click', () => openCreateSaleModal(engine, null, true));

  container.querySelectorAll('[data-sale-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openSaleDetailModal(btn.dataset.saleDetail, engine));
  });
  container.querySelectorAll('[data-sale-pay]').forEach((btn) => {
    btn.addEventListener('click', () => openSaleDetailModal(btn.dataset.salePay, engine, { openAddPayment: true }));
  });
  container.querySelectorAll('[data-sale-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditSaleModal(btn.dataset.saleEdit, engine));
  });
  container.querySelectorAll('[data-sale-reverse]').forEach((btn) => {
    btn.addEventListener('click', () => openReverseSaleModal(btn.dataset.saleReverse, engine));
  });
  container.querySelectorAll('[data-sale-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = engine.state.sales.find((x) => x.id === btn.dataset.saleDelete);
      if (!s) return;
      openConfirmDialog({
        title: `Hapus Transaksi ${s.saleNumber}?`,
        message: 'Transaksi, pembayaran terkait, dan jurnalnya akan dihapus permanen serta unit keluar dikembalikan ke Siap Jual. Lanjutkan?',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteSale(s.id);
            showToast(`Transaksi ${s.saleNumber} berhasil dihapus`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  if (subPage === 'new' && params?.preselectUnitId) {
    const preId = params.preselectUnitId;
    params.preselectUnitId = null;
    openCreateSaleModal(engine, preId, Boolean(params?.barter));
  }
}

export function openCreateSaleModal(engine, preselectUnitId = null, defaultBarter = false, existingDraft = null) {
  const user = engine.getCurrentUser();
  const isMaster = engine.isMaster(user);
  const canManageSales = isMaster || engine.hasPermission('manageSales');
  const canViewCost = isMaster && engine.hasPermission('viewCost');
  // ONLY units with status AVAILABLE (Siap Jual) appear!
  const readyUnits = engine.state.inventoryUnits.filter(
    (u) => u.status === 'AVAILABLE' && engine.canAccessStore(u.currentStoreId, user)
  );
  const platforms = engine.state.platforms.filter((p) => p.isActive);
  const methods = engine.state.paymentMethods.filter((m) => m.isActive);
  const models = engine.state.productModels.filter((m) => m.isActive);
  const accounts = engine.state.accounts
    .filter((a) => a.isActive)
    .filter((a) => !a.storeId || engine.canAccessStore(a.storeId, user));
  const contacts = engine.state.savedContacts || [];
  const storeName = (id) => engine.state.stores.find((s) => s.id === id)?.name || '-';

  if (readyUnits.length === 0) {
    showToast('Tidak ada unit berstatus Siap Jual yang dapat dijual/dibarter', 'warning');
    return;
  }

  const idempotencyKey = generateId('sale');
  let selectedUnitId = preselectUnitId && readyUnits.some((u) => u.id === preselectUnitId) ? preselectUnitId : '';
  let unitSearchQuery = '';

  openModal({
    title: defaultBarter ? 'Buat Transaksi Barter / Tukar Tambah' : 'Buat Transaksi Penjualan Baru',
    size: 'lg',
    bodyHTML: `
      <form id="create-sale-form">
        <div class="tabs" style="margin-bottom:14px;">
          <button type="button" class="tab-btn ${!defaultBarter ? 'active' : ''}" data-sale-mode="REGULAR">${icon('shoppingBag', 14)} Penjualan Normal</button>
          <button type="button" class="tab-btn ${defaultBarter ? 'active' : ''}" data-sale-mode="BARTER">${icon('repeat', 14)} Barter / Tukar Tambah</button>
        </div>
        <input type="hidden" name="isBarter" id="sale-is-barter" value="${defaultBarter ? '1' : '0'}" />
        <input type="hidden" name="unitId" id="sale-unit-id" value="${escapeHTML(selectedUnitId)}" />

        <div class="form-section">
          <div class="form-section-title" style="justify-content:space-between;">
            <span style="display:inline-flex;align-items:center;gap:6px;">${icon('smartphone', 15)} 1. Pilih & Klik Unit Siap Jual (${readyUnits.length} unit)</span>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-change-unit" style="display:${selectedUnitId ? 'inline-flex' : 'none'};">Ganti Unit</button>
          </div>

          <div id="unit-picker-wrap" style="display:${selectedUnitId ? 'none' : 'block'};">
            <div class="search-box" style="max-width:100%;">
              ${icon('search', 15)}
              <input type="search" id="sale-unit-search" placeholder="Cari model iPhone, warna, kapasitas, atau 4 digit IMEI..." autocomplete="off" />
            </div>
            <div class="field-hint" style="margin-top:6px;">Klik salah satu unit <strong>Siap Jual</strong> di bawah ini untuk membuka form data diri pembeli & pembayaran.</div>
            <div id="sale-unit-grid" class="unit-picker-grid"></div>
          </div>

          <div id="sale-unit-info" class="summary-box" style="display:${selectedUnitId ? 'grid' : 'none'};"></div>
        </div>

        <div id="sale-buyer-flow" style="display:${selectedUnitId ? 'block' : 'none'};">
          <div class="form-section">
            <div class="form-section-title">${icon('shoppingBag', 15)} 2. Data Diri Pembeli & Harga Jual</div>
            <div class="form-grid cols-3">
              <div class="form-field">
                <label>Tanggal Transaksi <span class="req">*</span></label>
                <input class="input" type="date" name="saleDate" id="sale-date" value="${existingDraft?.saleDate || todayWIB()}" required />
              </div>
              <div class="form-field">
                <label>Nama Pembeli <span class="req">*</span></label>
                <input class="input" name="customerName" id="sale-cust-name" value="${escapeHTML(existingDraft?.customerName || '')}" placeholder="Nama lengkap pembeli" required />
              </div>
              <div class="form-field">
                <label>No. WhatsApp Transaksi Ini</label>
                <input class="input" name="customerPhone" id="sale-cust-phone" value="${escapeHTML(existingDraft?.customerPhone || '')}" placeholder="08xx-xxxx-xxxx (kosongkan jika tidak ada)" />
              </div>
              <div class="form-field">
                <label>Harga Jual Unit Keluar (IDR) <span class="req">*</span></label>
                <input class="input num" name="salePrice" id="sale-price" inputmode="numeric" value="${existingDraft?.salePrice ? formatIDRInput(existingDraft.salePrice) : ''}" placeholder="Contoh: 18.500.000" required />
              </div>
              <div class="form-field">
                <label>Platform <span class="req">*</span></label>
                <select class="input" name="platformId" id="sale-platform" required>
                  ${platforms.map((p) => `<option value="${p.id}" ${existingDraft?.platformId === p.id ? 'selected' : ''}>${escapeHTML(p.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-field">
                <label>Catatan Pesanan</label>
                <input class="input" name="notes" value="${escapeHTML(existingDraft?.notes || '')}" placeholder="Catatan transaksi (opsional)" />
              </div>
            </div>
          </div>

          <div class="form-section" id="barter-section" style="display:${defaultBarter ? 'block' : 'none'};border-color:var(--primary);background:#F5F8FF;">
            <div class="form-section-title" style="color:var(--primary);">${icon('repeat', 15)} 3. Skema Barter / Tukar Tambah (Unit Masuk)</div>
            <div class="form-grid cols-3">
              <div class="form-field">
                <label>Model iPhone Masuk <span class="req">*</span></label>
                ${renderCombobox({
                  id: 'ti-model',
                  name: 'tiModelName',
                  value: existingDraft?.tradeIn?.modelName || '',
                  placeholder: 'Cari atau ketik model iPhone...',
                  options: models.map((m) => m.name),
                })}
              </div>
              <div class="form-field">
                <label>Internal <span class="req">*</span></label>
                <select class="input" name="tiStorage">
                  ${getStorageOptions(engine).map((st) => `<option value="${escapeHTML(st)}" ${(existingDraft?.tradeIn?.storage || '128 GB') === st ? 'selected' : ''}>${escapeHTML(st)}</option>`).join('')}
                </select>
              </div>
              <div class="form-field">
                <label>Warna <span class="req">*</span></label>
                ${renderCombobox({
                  id: 'ti-color',
                  name: 'tiColor',
                  value: existingDraft?.tradeIn?.color || '',
                  placeholder: 'Pilih atau ketik warna...',
                  options: (engine.state.iphoneColors || []).filter((c) => c.isActive).map((c) => ({ label: c.name, value: c.name, hex: c.hex })),
                })}
              </div>
              <div class="form-field">
                <label>Jenis / Asal Unit (iBox / Inter / Cukai)</label>
                <select class="input" name="tiOriginType">
                  <option value="">-- Pilih Jenis Unit --</option>
                  ${getOriginOptions(engine)
                    .map((og) => `<option value="${escapeHTML(og)}" ${(existingDraft?.tradeIn?.originType || '') === og ? 'selected' : ''}>${escapeHTML(og)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-field">
                <label>IMEI 1 Masuk (4 Digit) <span class="req">*</span></label>
                <input class="input mono" name="tiImei1" id="ti-imei1" maxlength="4" inputmode="numeric" value="${escapeHTML(existingDraft?.tradeIn?.imei1 || '')}" placeholder="4 digit angka" />
              </div>
              <div class="form-field">
                <label>IMEI 2 Masuk (Opsional, 4 Digit)</label>
                <input class="input mono" name="tiImei2" maxlength="4" inputmode="numeric" value="${escapeHTML(existingDraft?.tradeIn?.imei2 || '')}" placeholder="Opsional" />
              </div>
              <div class="form-field">
                <label>Status Kesiapan Unit Masuk <span class="req">*</span></label>
                <select class="input" name="tiStatus">
                  <option value="NOT_READY" ${(existingDraft?.tradeIn?.status || 'NOT_READY') === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual (Perlu QC)</option>
                  <option value="MAINTENANCE" ${existingDraft?.tradeIn?.status === 'MAINTENANCE' ? 'selected' : ''}>Maintenance (Perlu Servis)</option>
                  <option value="AVAILABLE" ${existingDraft?.tradeIn?.status === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
                </select>
              </div>
              <div class="form-field">
                <label>Nilai Taksiran Barter Masuk (IDR) <span class="req">*</span></label>
                <input class="input num" name="tiValue" id="ti-value" inputmode="numeric" value="${existingDraft?.tradeInValue ? formatIDRInput(existingDraft.tradeInValue) : ''}" placeholder="Contoh: 12.000.000" />
              </div>
              <div class="form-field">
                <label>BH (%) & Grade Kondisi</label>
                <div style="display:flex;gap:6px;">
                  <input class="input" type="number" min="0" max="100" name="tiBH" value="${escapeHTML(existingDraft?.tradeIn?.batteryHealth || '')}" placeholder="BH%" style="width:76px;" />
                  <input class="input" name="tiGrade" value="${escapeHTML(existingDraft?.tradeIn?.conditionGrade || '')}" placeholder="Grade A / Mulus" />
                </div>
              </div>
              <div class="form-field" id="barter-store-topup-wrap" style="display:none;">
                <label>Akun Sumber Dana Tambahan Toko <span class="req">*</span></label>
                <select class="input" name="storeTopUpAccountId">
                  ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)}${isMaster ? ` (${formatIDR(engine.getAccountBalance(a.id))})` : ''}</option>`).join('')}
                </select>
              </div>
              <div class="form-field full">
                <label>Keterangan Unit Barter Masuk</label>
                <input class="input" name="tiDescription" value="${escapeHTML(existingDraft?.tradeIn?.description || '')}" placeholder="Kondisi fisik, kelengkapan dus/kabel, catatan QC..." />
              </div>
            </div>
            <div id="barter-direction-banner" style="margin-top:10px;"></div>
          </div>

          <div class="form-section" id="sale-payment-section">
            <div class="form-section-title">${icon('wallet', 15)} Pembayaran Pertama (Bisa ditambah lagi nanti via + Pembayaran)</div>
            <div class="form-grid cols-3">
              <div class="form-field">
                <label>Nominal Pembayaran (IDR)</label>
                <input class="input num" name="initialPaymentAmount" id="sale-pay-amount" inputmode="numeric" value="${existingDraft?.paymentDraft?.initialPaymentAmount ? formatIDRInput(existingDraft.paymentDraft.initialPaymentAmount) : '0'}" />
                <span class="field-hint"><button type="button" class="btn btn-ghost btn-sm" id="sale-pay-full-btn" style="padding:2px 6px;">Isi Lunas</button></span>
              </div>
              <div class="form-field">
                <label>Metode Pembayaran</label>
                <select class="input" name="paymentMethodId" id="sale-pay-method">
                  ${methods.map((m) => `<option value="${m.id}" ${existingDraft?.paymentDraft?.paymentMethodId === m.id ? 'selected' : ''}>${escapeHTML(m.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-field">
                <label>Tanggal Pembayaran</label>
                <input class="input" type="date" name="paymentDate" id="sale-pay-date" value="${existingDraft?.paymentDraft?.paymentDate || todayWIB()}" />
              </div>
              <div class="form-field">
                <label>Status Pencairan Dana</label>
                <select class="input" name="settlementMode" id="sale-settle-mode">
                  <option value="">-- Pilih Status Pencairan Dana --</option>
                  <option value="DIRECT" ${existingDraft?.paymentDraft?.initialPaymentAmount > 0 && !existingDraft?.paymentDraft?.requiresSettlement ? 'selected' : ''}>Langsung Masuk Kas/Rekening</option>
                  <option value="PENDING" ${existingDraft?.paymentDraft?.requiresSettlement ? 'selected' : ''}>Menunggu Cair (Otomatis saat Tgl Est.)</option>
                </select>
              </div>
              <div class="form-field" id="sale-account-wrap" style="display:none;">
                <label>Akun Penerima <span class="req">*</span></label>
                <select class="input" name="targetAccountId" id="sale-target-account">
                  ${accounts.map((a) => `<option value="${a.id}" ${existingDraft?.paymentDraft?.targetAccountId === a.id ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-field" id="sale-expected-wrap" style="display:none;">
                <label>Estimasi Tanggal Cair (Otomatis)</label>
                <input class="input" type="date" name="expectedSettlementDate" id="sale-expected-date" value="${addDays(todayWIB(), 1)}" />
              </div>
            </div>
          </div>

          <div id="sale-calc-preview" class="summary-box"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-secondary" id="btn-save-draft">${icon('edit', 14)} ${existingDraft ? 'Update Draft' : 'Simpan Draft'}</button>
      <button type="submit" form="create-sale-form" class="btn btn-primary" id="btn-save-sale" ${selectedUnitId ? '' : 'disabled'}>${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      mountComboboxes(panel);
      const isBarterInput = panel.querySelector('#sale-is-barter');
      const barterSec = panel.querySelector('#barter-section');
      const unitIdInput = panel.querySelector('#sale-unit-id');
      const unitPickerWrap = panel.querySelector('#unit-picker-wrap');
      const unitSearchInput = panel.querySelector('#sale-unit-search');
      const unitGrid = panel.querySelector('#sale-unit-grid');
      const btnChangeUnit = panel.querySelector('#btn-change-unit');
      const buyerFlow = panel.querySelector('#sale-buyer-flow');
      const saveBtn = panel.querySelector('#btn-save-sale');
      const unitInfo = panel.querySelector('#sale-unit-info');
      const priceInput = panel.querySelector('#sale-price');
      const tiValueInput = panel.querySelector('#ti-value');
      const storeTopUpWrap = panel.querySelector('#barter-store-topup-wrap');
      const barterDirBanner = panel.querySelector('#barter-direction-banner');
      const paySection = panel.querySelector('#sale-payment-section');
      const payInput = panel.querySelector('#sale-pay-amount');
      const platSelect = panel.querySelector('#sale-platform');
      const methodSelect = panel.querySelector('#sale-pay-method');
      const settleSelect = panel.querySelector('#sale-settle-mode');
      const payDateInput = panel.querySelector('#sale-pay-date');
      const expectedInput = panel.querySelector('#sale-expected-date');
      const expectedWrap = panel.querySelector('#sale-expected-wrap');
      const accWrap = panel.querySelector('#sale-account-wrap');
      const calcBox = panel.querySelector('#sale-calc-preview');

      const renderUnitPicker = () => {
        const q = unitSearchQuery.trim().toLowerCase();
        const matches = readyUnits.filter((u) => {
          if (!q) return true;
          const hay = `${u.modelName} ${u.storage} ${u.color} ${u.imei1} ${u.imei2} ${storeName(u.currentStoreId)}`.toLowerCase();
          return hay.includes(q);
        });
        if (matches.length === 0) {
          unitGrid.innerHTML = `<div class="field-hint" style="grid-column:1/-1;padding:16px;text-align:center;">Tidak ada unit Siap Jual yang cocok dengan "${escapeHTML(unitSearchQuery)}".</div>`;
          return;
        }
        unitGrid.innerHTML = matches
          .map(
            (u) => `<button type="button" class="unit-pick-card ${u.id === selectedUnitId ? 'selected' : ''}" data-pick-unit="${u.id}">
              <div>
                <div style="font-weight:700;font-size:13px;color:var(--text);">${escapeHTML(u.modelName)} · ${escapeHTML(u.storage)}</div>
                <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(u.color)} · ${escapeHTML(storeName(u.currentStoreId))}${u.batteryHealth !== null ? ` · BH ${u.batteryHealth}%` : ''}</div>
              </div>
              <div style="text-align:right;">
                <span class="badge badge-success" style="font-size:10.5px;">Siap Jual</span>
                <div class="mono" style="font-weight:700;margin-top:3px;color:var(--primary);">IMEI ${escapeHTML(u.imei1)}</div>
              </div>
            </button>`
          )
          .join('');
        unitGrid.querySelectorAll('[data-pick-unit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedUnitId = btn.dataset.pickUnit;
            unitIdInput.value = selectedUnitId;
            unitPickerWrap.style.display = 'none';
            btnChangeUnit.style.display = 'inline-flex';
            buyerFlow.style.display = 'block';
            saveBtn.disabled = false;
            updatePreview();
            panel.querySelector('#sale-cust-name')?.focus();
          });
        });
      };

      unitSearchInput?.addEventListener('input', (e) => {
        unitSearchQuery = e.target.value;
        renderUnitPicker();
      });

      btnChangeUnit?.addEventListener('click', () => {
        unitPickerWrap.style.display = 'block';
        renderUnitPicker();
        unitSearchInput?.focus();
      });

      const setMode = (isBarter) => {
        isBarterInput.value = isBarter ? '1' : '0';
        barterSec.style.display = isBarter ? 'block' : 'none';
        panel.querySelectorAll('[data-sale-mode]').forEach((b) => {
          b.classList.toggle('active', (b.dataset.saleMode === 'BARTER') === isBarter);
        });
        panel.querySelector('#ti-model').required = isBarter;
        panel.querySelector('#ti-color').required = isBarter;
        panel.querySelector('#ti-imei1').required = isBarter;
        tiValueInput.required = isBarter;
        updatePreview();
      };

      panel.querySelectorAll('[data-sale-mode]').forEach((btn) => {
        btn.addEventListener('click', () => setMode(btn.dataset.saleMode === 'BARTER'));
      });

      const syncPolicy = () => {
        const policy = engine.resolveSettlementPolicy(platSelect.value, methodSelect.value);
        expectedInput.value = addDays(payDateInput.value || todayWIB(), policy.settlementDays || 1);
        syncSettlementUI();
      };

      const syncSettlementUI = () => {
        const mode = settleSelect.value;
        const hasChosen = mode === 'DIRECT' || mode === 'PENDING';
        const isPending = mode === 'PENDING';
        accWrap.style.display = hasChosen ? 'flex' : 'none';
        expectedWrap.style.display = isPending ? 'flex' : 'none';
        if (hasChosen) {
          accWrap.querySelector('label').innerHTML = isPending
            ? 'Akun Rencana Cair (Otomatis) <span class="req">*</span>'
            : 'Akun Penerima <span class="req">*</span>';
        }
        updatePreview();
      };

      const updatePreview = () => {
        const isBarter = isBarterInput.value === '1';
        const unit = readyUnits.find((u) => u.id === selectedUnitId);
        const price = parseIDR(priceInput.value);
        const tiVal = isBarter ? parseIDR(tiValueInput.value) : 0;
        const customerDue = isBarter ? Math.max(0, price - tiVal) : price;
        const storeTopUp = isBarter ? Math.max(0, tiVal - price) : 0;
        const pay = storeTopUp > 0 || customerDue === 0 ? 0 : parseIDR(payInput.value);
        const isPending = settleSelect.value === 'PENDING';

        if (unit) {
          unitInfo.style.display = 'grid';
          const estMargin = price > 0 ? price - unit.purchasePrice : 0;
          unitInfo.innerHTML = `
            <div><div class="summary-item-label">Unit Dipilih</div><div class="summary-item-val">${escapeHTML(unit.modelName)} ${escapeHTML(unit.storage)} (${escapeHTML(unit.color)})</div></div>
            <div><div class="summary-item-label">IMEI (4 Digit) & Cabang</div><div class="summary-item-val mono">${escapeHTML(unit.imei1)} · ${escapeHTML(storeName(unit.currentStoreId))}</div></div>
            ${
              canViewCost
                ? `<div><div class="summary-item-label">Harga Modal (HPP)</div><div class="summary-item-val num">${formatIDR(unit.purchasePrice)}</div></div>
                   <div><div class="summary-item-label">Estimasi Margin</div><div class="summary-item-val num" style="color:${estMargin >= 0 ? 'var(--success)' : 'var(--danger)'};">${price > 0 ? formatIDR(estMargin) : '-'}</div></div>`
                : ''
            }
          `;
        } else {
          unitInfo.style.display = 'none';
        }

        if (isBarter) {
          storeTopUpWrap.style.display = storeTopUp > 0 ? 'flex' : 'none';
          paySection.style.display = customerDue > 0 ? 'block' : 'none';
          if (price > 0 && tiVal > 0) {
            if (customerDue > 0) {
              barterDirBanner.innerHTML = `<div class="alert alert-success" style="margin:0;">${icon('trendingUp', 16)}<div><strong>Pelanggan Menambah Dana: ${formatIDR(customerDue)}</strong> — Uang selisih masuk ke akun penerima (bisa lunas atau cicil lewat + Pembayaran).</div></div>`;
            } else if (storeTopUp > 0) {
              barterDirBanner.innerHTML = `<div class="alert alert-warning" style="margin:0;">${icon('wallet', 16)}<div><strong>Toko Menambah Dana ke Pelanggan: ${formatIDR(storeTopUp)}</strong> — Dana otomatis dipotong dari Akun Sumber Dana Tambahan Toko di atas.</div></div>`;
            } else {
              barterDirBanner.innerHTML = `<div class="alert alert-info" style="margin:0;">${icon('repeat', 16)}<div><strong>Barter Impas (Rp0)</strong> — Tidak ada uang masuk/keluar; unit keluar terjual dan unit masuk tercatat di persediaan.</div></div>`;
            }
          } else {
            barterDirBanner.innerHTML = '';
          }
        } else {
          storeTopUpWrap.style.display = 'none';
          paySection.style.display = 'block';
          barterDirBanner.innerHTML = '';
        }

        const receivable = Math.max(0, customerDue - pay);
        const cashIn = isPending ? 0 : pay;
        const pendingIn = isPending ? pay : 0;
        calcBox.innerHTML = isBarter
          ? `
            <div><div class="summary-item-label">Harga Unit Keluar</div><div class="summary-item-val num">${formatIDR(price)}</div></div>
            <div><div class="summary-item-label">Nilai Unit Masuk</div><div class="summary-item-val num">${formatIDR(tiVal)}</div></div>
            ${
              storeTopUp > 0
                ? `<div><div class="summary-item-label">Toko Nambah (Kas Keluar)</div><div class="summary-item-val num" style="color:var(--danger);">-${formatIDR(storeTopUp)}</div></div>`
                : `<div><div class="summary-item-label">Tagihan Pembeli</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(customerDue)}</div></div>`
            }
            <div><div class="summary-item-label">Sisa Tagihan</div><div class="summary-item-val num" style="color:${receivable > 0 ? 'var(--warning)' : 'var(--success)'};">${formatIDR(receivable)}</div></div>
          `
          : `
            <div><div class="summary-item-label">Harga Jual</div><div class="summary-item-val num">${formatIDR(price)}</div></div>
            <div><div class="summary-item-label">Dibayar Langsung</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(cashIn)}</div></div>
            <div><div class="summary-item-label">Menunggu Cair</div><div class="summary-item-val num" style="color:var(--warning);">${formatIDR(pendingIn)}</div></div>
            <div><div class="summary-item-label">Sisa Tagihan</div><div class="summary-item-val num" style="color:${receivable > 0 ? 'var(--warning)' : 'var(--text)'};">${formatIDR(receivable)}</div></div>
          `;
      };

      panel.querySelector('#sale-pay-full-btn')?.addEventListener('click', () => {
        const isBarter = isBarterInput.value === '1';
        const price = parseIDR(priceInput.value);
        const tiVal = isBarter ? parseIDR(tiValueInput.value) : 0;
        payInput.value = formatIDRInput(Math.max(0, price - tiVal));
        updatePreview();
      });

      priceInput.addEventListener('input', updatePreview);
      tiValueInput.addEventListener('input', updatePreview);
      payInput.addEventListener('input', updatePreview);
      platSelect.addEventListener('change', syncPolicy);
      methodSelect.addEventListener('change', syncPolicy);
      payDateInput.addEventListener('change', syncPolicy);
      settleSelect.addEventListener('change', syncSettlementUI);

      renderUnitPicker();
      setMode(defaultBarter);
      syncPolicy();

      panel.querySelector('#btn-save-draft')?.addEventListener('click', () => {
        const form = panel.querySelector('#create-sale-form');
        const fd = new FormData(form);
        const isBarter = fd.get('isBarter') === '1';
        const price = parseIDR(fd.get('salePrice'));
        const tiVal = isBarter ? parseIDR(fd.get('tiValue')) : 0;
        const payAmt = parseIDR(fd.get('initialPaymentAmount'));
        const settleMode = fd.get('settlementMode');
        const payload = {
          mode: isBarter ? 'BARTER' : 'SALE',
          saleDate: fd.get('saleDate') || todayWIB(),
          unitId: selectedUnitId || '',
          customerName: fd.get('customerName'),
          customerPhone: fd.get('customerPhone'),
          salePrice: price,
          platformId: fd.get('platformId'),
          notes: fd.get('notes'),
          tradeIn: isBarter
            ? {
                modelName: fd.get('tiModelName'),
                storage: fd.get('tiStorage'),
                color: fd.get('tiColor'),
                originType: fd.get('tiOriginType') || '',
                imei1: fd.get('tiImei1'),
                imei2: fd.get('tiImei2'),
                status: fd.get('tiStatus'),
                tradeInValue: tiVal,
                batteryHealth: fd.get('tiBH'),
                conditionGrade: fd.get('tiGrade'),
                description: fd.get('tiDescription'),
                storeTopUpAccountId: fd.get('storeTopUpAccountId') || null,
              }
            : null,
          paymentDraft: {
            initialPaymentAmount: payAmt,
            paymentMethodId: fd.get('paymentMethodId') || null,
            paymentDate: fd.get('paymentDate') || todayWIB(),
            targetAccountId: fd.get('targetAccountId') || null,
            requiresSettlement: settleMode === 'PENDING',
            expectedSettlementDate: settleMode === 'PENDING' ? fd.get('expectedSettlementDate') : null,
          },
        };
        try {
          if (existingDraft) {
            engine.updateDraftTransaction(existingDraft.id, payload);
            showToast(`Draft ${existingDraft.number} diperbarui`);
          } else {
            const drf = engine.createDraftTransaction(payload);
            salesFilter.viewTab = 'draft';
            showToast(`Disimpan sebagai Draft (${drf.number}) — bisa dilanjutkan kapan saja`);
          }
          closeModal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      panel.querySelector('#create-sale-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!selectedUnitId) {
          showToast('Pilih & klik unit Siap Jual terlebih dahulu', 'warning');
          return;
        }
        const fd = new FormData(e.target);
        const isBarter = fd.get('isBarter') === '1';
        const price = parseIDR(fd.get('salePrice'));
        const tiVal = isBarter ? parseIDR(fd.get('tiValue')) : 0;
        const customerDue = isBarter ? Math.max(0, price - tiVal) : price;
        const payAmt = customerDue > 0 ? parseIDR(fd.get('initialPaymentAmount')) : 0;
        const settleMode = fd.get('settlementMode');
        if (payAmt > 0 && !settleMode) {
          showToast('Pilih Status Pencairan Dana terlebih dahulu sebelum menyimpan pembayaran', 'warning');
          settleSelect.focus();
          return;
        }
        const isPending = settleMode === 'PENDING';

        if (isBarter && !validateIMEI(String(fd.get('tiImei1') || ''))) {
          showToast('IMEI 1 unit barter masuk wajib tepat 4 digit angka', 'error');
          return;
        }

        const outUnit = readyUnits.find((u) => u.id === selectedUnitId);
        const previewRows = [
          { label: 'Jenis Transaksi', value: isBarter ? 'Barter / Tukar Tambah' : 'Penjualan Unit' },
          { label: 'Tanggal', value: formatDateID(fd.get('saleDate')) },
          { label: 'Unit Keluar', value: outUnit ? `${outUnit.modelName} ${outUnit.storage} (IMEI ${outUnit.imei1})` : '-' },
          { label: 'Pembeli & WA', value: `${fd.get('customerName')}${fd.get('customerPhone') ? ` · ${fd.get('customerPhone')}` : ''}` },
          { label: 'Harga Unit Keluar', value: formatIDR(price), num: true, highlight: !isBarter },
        ];
        if (isBarter) {
          previewRows.push({ label: 'Unit Barter Masuk', value: `${fd.get('tiModelName')} ${fd.get('tiStorage')} ${fd.get('tiColor')} (IMEI ${fd.get('tiImei1')})` });
          previewRows.push({ label: 'Taksiran Barter Masuk', value: formatIDR(tiVal), num: true });
          const diff = price - tiVal;
          previewRows.push({
            label: diff > 0 ? 'Pembeli Menambah' : diff < 0 ? 'Toko Menambah' : 'Selisih Barter',
            value: diff === 0 ? 'Impas (Rp0)' : formatIDR(Math.abs(diff)),
            num: true,
            highlight: true,
          });
        }
        if (customerDue > 0) {
          previewRows.push({ label: 'Pembayaran Awal', value: formatIDR(payAmt), num: true });
          previewRows.push({ label: 'Sisa Tagihan', value: formatIDR(Math.max(0, customerDue - payAmt)), num: true });
        }

        openSavePreviewModal({
          title: isBarter ? 'Pratinjau Transaksi Barter' : 'Pratinjau Transaksi Penjualan',
          rows: previewRows,
          onConfirm: () => {
            try {
              const tradeInObj = isBarter
                ? {
                    modelName: fd.get('tiModelName'),
                    storage: fd.get('tiStorage'),
                    color: fd.get('tiColor'),
                    originType: fd.get('tiOriginType') || '',
                    imei1: fd.get('tiImei1'),
                    imei2: fd.get('tiImei2'),
                    status: fd.get('tiStatus'),
                    tradeInValue: tiVal,
                    batteryHealth: fd.get('tiBH'),
                    conditionGrade: fd.get('tiGrade'),
                    description: fd.get('tiDescription'),
                    storeTopUpAccountId: fd.get('storeTopUpAccountId') || null,
                  }
                : null;

              let sale;
              if (existingDraft) {
                sale = engine.finalizeDraftTransaction(existingDraft.id, {
                  unitId: selectedUnitId,
                  saleDate: fd.get('saleDate'),
                  customerName: fd.get('customerName'),
                  customerPhone: fd.get('customerPhone'),
                  salePrice: price,
                  platformId: fd.get('platformId'),
                  notes: fd.get('notes'),
                  tradeIn: tradeInObj,
                  paymentDraft: {
                    initialPaymentAmount: payAmt,
                    paymentMethodId: payAmt > 0 ? fd.get('paymentMethodId') : null,
                    paymentDate: payAmt > 0 ? fd.get('paymentDate') : null,
                    targetAccountId: payAmt > 0 ? fd.get('targetAccountId') : null,
                    requiresSettlement: isPending,
                    expectedSettlementDate: isPending ? fd.get('expectedSettlementDate') : null,
                  },
                });
              } else {
                sale = engine.createSale({
                  unitId: selectedUnitId,
                  saleDate: fd.get('saleDate'),
                  customerName: fd.get('customerName'),
                  customerPhone: fd.get('customerPhone'),
                  salePrice: price,
                  transactionType: isBarter ? 'Barter' : 'Penjualan',
                  platformId: fd.get('platformId'),
                  notes: fd.get('notes'),
                  isBarter,
                  tradeIn: tradeInObj,
                  initialPaymentAmount: payAmt,
                  paymentMethodId: payAmt > 0 ? fd.get('paymentMethodId') : null,
                  paymentDate: payAmt > 0 ? fd.get('paymentDate') : null,
                  targetAccountId: payAmt > 0 ? fd.get('targetAccountId') : null,
                  requiresSettlement: isPending,
                  expectedSettlementDate: isPending ? fd.get('expectedSettlementDate') : null,
                  idempotencyKey,
                });
              }
              const autoSettled = engine.processAutoSettlements(todayWIB());
              closeModal();
              showToast(
                autoSettled.length > 0
                  ? `Transaksi ${sale.saleNumber} disimpan & ${autoSettled.length} dana platform otomatis cair!`
                  : `Transaksi ${sale.saleNumber} berhasil disimpan`
              );
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openEditSaleModal(saleId, engine) {
  const sale = engine.state.sales.find((s) => s.id === saleId);
  if (!sale) return;
  const platforms = engine.state.platforms.filter((p) => p.isActive);

  openModal({
    title: `Edit Penjualan — ${sale.saleNumber}`,
    bodyHTML: `
      <form id="edit-sale-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Transaksi <span class="req">*</span></label>
          <input class="input" type="date" name="saleDate" value="${sale.saleDate}" required />
        </div>
        <div class="form-field">
          <label>Platform <span class="req">*</span></label>
          <select class="input" name="platformId" required>
            ${platforms.map((p) => `<option value="${p.id}" ${p.id === sale.platformId ? 'selected' : ''}>${escapeHTML(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nama Pelanggan <span class="req">*</span></label>
          <input class="input" name="customerName" value="${escapeHTML(sale.customerName)}" required />
        </div>
        <div class="form-field">
          <label>Nomor WhatsApp / Telepon</label>
          <input class="input" name="customerPhone" value="${escapeHTML(sale.customerPhone || '')}" placeholder="08xx-xxxx-xxxx" />
        </div>
        ${
          !sale.isBarter
            ? `<div class="form-field full">
                <label>Harga Jual (IDR) <span class="req">*</span></label>
                <input class="input num" name="salePrice" inputmode="numeric" value="${formatIDRInput(sale.salePrice)}" required />
              </div>`
            : `<div class="form-field full"><div class="field-hint">Transaksi Barter: untuk mengubah harga/nilai barter, hapus dan input ulang agar jurnal barter tetap seimbang.</div></div>`
        }
        <div class="form-field full">
          <label>Catatan</label>
          <input class="input" name="notes" value="${escapeHTML(sale.notes || '')}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="edit-sale-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#edit-sale-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const patch = {
            saleDate: fd.get('saleDate'),
            platformId: fd.get('platformId'),
            customerName: fd.get('customerName'),
            customerPhone: fd.get('customerPhone'),
            notes: fd.get('notes'),
          };
          if (!sale.isBarter) {
            patch.salePrice = parseIDR(fd.get('salePrice'));
          }
          engine.updateSale(sale.id, patch);
          closeModal();
          showToast('Data penjualan berhasil diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditPaymentModal(paymentId, saleId, engine) {
  const payment = engine.state.payments.find((p) => p.id === paymentId);
  if (!payment) return;
  const methods = engine.state.paymentMethods.filter((m) => m.isActive);
  const accounts = engine.state.accounts.filter((a) => a.isActive);

  openModal({
    title: `Edit Pembayaran — ${payment.receiptNumber || payment.id}`,
    bodyHTML: `
      <form id="edit-pay-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Pembayaran <span class="req">*</span></label>
          <input class="input" type="date" name="paymentDate" value="${payment.paymentDate}" required />
        </div>
        <div class="form-field">
          <label>Besaran Pembayaran (IDR) <span class="req">*</span></label>
          <input class="input num" name="grossAmount" inputmode="numeric" value="${formatIDRInput(payment.grossAmount)}" required />
        </div>
        <div class="form-field">
          <label>Metode Pembayaran <span class="req">*</span></label>
          <select class="input" name="methodId" required>
            ${methods.map((m) => `<option value="${m.id}" ${m.id === payment.methodId ? 'selected' : ''}>${escapeHTML(m.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Status Pencairan Dana <span class="req">*</span></label>
          <select class="input" name="settlementMode" id="editpay-mode" required>
            <option value="">-- Pilih Status Pencairan Dana --</option>
            <option value="DIRECT" ${!payment.requiresSettlement ? 'selected' : ''}>Langsung Masuk Akun</option>
            <option value="PENDING" ${payment.requiresSettlement ? 'selected' : ''}>Menunggu Cair Otomatis</option>
          </select>
        </div>
        <div class="form-field" id="editpay-acc-wrap">
          <label>Akun Penerima / Rencana Cair <span class="req">*</span></label>
          <select class="input" name="targetAccountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === payment.targetAccountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field" id="editpay-exp-wrap" style="display:${payment.requiresSettlement ? 'flex' : 'none'};">
          <label>Estimasi Tanggal Cair</label>
          <input class="input" type="date" name="expectedSettlementDate" value="${payment.expectedSettlementDate || addDays(payment.paymentDate, 1)}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" id="editpay-back">Kembali</button>
      <button type="submit" form="edit-pay-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      const modeSel = panel.querySelector('#editpay-mode');
      const accWrap = panel.querySelector('#editpay-acc-wrap');
      const expWrap = panel.querySelector('#editpay-exp-wrap');
      const syncEditPayUI = () => {
        const v = modeSel.value;
        accWrap.style.display = v ? 'flex' : 'none';
        expWrap.style.display = v === 'PENDING' ? 'flex' : 'none';
      };
      modeSel?.addEventListener('change', syncEditPayUI);
      syncEditPayUI();
      panel.querySelector('#editpay-back')?.addEventListener('click', () => openSaleDetailModal(saleId, engine));
      panel.querySelector('#edit-pay-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const mode = fd.get('settlementMode');
        if (!mode) {
          showToast('Pilih Status Pencairan Dana terlebih dahulu', 'warning');
          return;
        }
        const isPending = mode === 'PENDING';
        try {
          engine.updatePayment(paymentId, {
            paymentDate: fd.get('paymentDate'),
            grossAmount: parseIDR(fd.get('grossAmount')),
            methodId: fd.get('methodId'),
            targetAccountId: fd.get('targetAccountId'),
            requiresSettlement: isPending,
            expectedSettlementDate: isPending ? fd.get('expectedSettlementDate') : null,
          });
          engine.processAutoSettlements(todayWIB());
          showToast('Pembayaran berhasil diperbarui');
          openSaleDetailModal(saleId, engine);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

export function openSaleDetailModal(saleId, engine, { openAddPayment = false } = {}) {
  const summary = engine.getSaleSummary(saleId);
  if (!summary) return;
  const { sale } = summary;
  const canViewCost = engine.hasPermission('viewCost');
  const unit = engine.state.inventoryUnits.find((u) => u.id === sale.unitId);
  const tradeInUnit = sale.tradeInUnitId ? engine.state.inventoryUnits.find((u) => u.id === sale.tradeInUnitId) : null;
  const store = engine.state.stores.find((s) => s.id === sale.storeId);
  const platform = engine.state.platforms.find((p) => p.id === sale.platformId);
  const allPayments = engine.state.payments
    .filter((p) => p.saleId === sale.id)
    .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate) || a.createdAt.localeCompare(b.createdAt));
  const methods = engine.state.paymentMethods.filter((m) => m.isActive);
  const accounts = engine.state.accounts
    .filter((a) => a.isActive)
    .filter((a) => !a.storeId || engine.canAccessStore(a.storeId));
  const formIdempKey = generateId('pay');

  openModal({
    title: `Detail & Pembayaran — ${sale.saleNumber}`,
    size: 'lg',
    bodyHTML: `
      <div class="summary-box" style="margin-top:0;margin-bottom:14px;">
        <div><div class="summary-item-label">Harga Unit Keluar</div><div class="summary-item-val num">${formatIDR(sale.salePrice)}</div></div>
        ${
          sale.isBarter
            ? `<div><div class="summary-item-label">Nilai Barter Masuk</div><div class="summary-item-val num" style="color:var(--primary);">${formatIDR(sale.tradeInValue)}</div></div>`
            : ''
        }
        <div><div class="summary-item-label">${sale.storeTopUpAmount > 0 ? 'Toko Menambah' : 'Sudah Dibayar'}</div><div class="summary-item-val num" style="color:${sale.storeTopUpAmount > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(sale.storeTopUpAmount > 0 ? sale.storeTopUpAmount : summary.grossPaid)}</div></div>
        <div><div class="summary-item-label">Sisa Piutang / Pending</div><div class="summary-item-val num" style="color:var(--warning);">${formatIDR(summary.receivable)} / ${formatIDR(summary.pendingAmount)}</div></div>
      </div>

      <div class="form-section">
        <div class="form-grid">
          <div><div class="field-hint">Unit Keluar</div><strong>${escapeHTML(unit ? `${unit.modelName} ${unit.storage} ${unit.color}` : '-')}</strong></div>
          <div><div class="field-hint">IMEI (4 Digit)</div><strong class="mono">${escapeHTML(unit?.imei1 || '-')}</strong></div>
          ${
            sale.isBarter && tradeInUnit
              ? `<div><div class="field-hint">Unit Barter Masuk</div><strong>${escapeHTML(`${tradeInUnit.modelName} ${tradeInUnit.storage} ${tradeInUnit.color}`)}</strong></div>
                 <div><div class="field-hint">IMEI Barter Masuk</div><strong class="mono">${escapeHTML(tradeInUnit.imei1)}</strong></div>`
              : ''
          }
          <div><div class="field-hint">Pelanggan</div><strong>${escapeHTML(sale.customerName)}</strong></div>
          <div><div class="field-hint">Cabang & Platform</div><strong>${escapeHTML(store?.name || '-')} · ${escapeHTML(platform?.name || '-')}</strong></div>
          ${
            canViewCost
              ? `<div><div class="field-hint">HPP / Biaya Platform</div><strong class="num">${formatIDR(sale.cogs)} / ${formatIDR(summary.platformFee)}</strong></div>
                 <div><div class="field-hint">Laba Setelah Biaya Platform</div><strong class="num" style="color:var(--success);">${formatIDR(summary.netProfitAfterFee)}</strong></div>`
              : ''
          }
          <div class="form-field full"><div class="field-hint">Catatan</div><div>${escapeHTML(sale.notes || '-')}</div></div>
          ${sale.status === 'REVERSED' ? `<div class="form-field full"><div class="alert alert-danger" style="margin:0;">Dibatalkan pada ${formatDateID(sale.reversalDate)} oleh ${escapeHTML(sale.reversedByName)}: ${escapeHTML(sale.reversalReason)}</div></div>` : ''}
        </div>
      </div>

      <div class="form-section" style="border-color:var(--primary);background:#F8FAFF;">
        <div class="form-section-title" style="justify-content:space-between;">
          <span style="display:inline-flex;align-items:center;gap:6px;">${icon('phone', 15)} Nomor Tujuan Kirim Bukti Pembayaran (WhatsApp)</span>
          ${
            sale.status === 'ACTIVE' && summary.receivable > 0
              ? `<button type="button" class="btn btn-primary btn-sm" id="btn-toggle-inline-pay">${icon('plus', 14)} Pembayaran</button>`
              : ''
          }
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
          <input class="input" id="detail-target-phone" value="${escapeHTML(sale.customerPhone || '')}" placeholder="Isi nomor WhatsApp khusus transaksi ini (08xx...)" style="flex:1;min-width:200px;" />
          <button type="button" class="btn btn-secondary btn-sm" id="btn-save-target-phone">Simpan Nomor</button>
        </div>

        <div id="inline-add-pay-box" style="display:${openAddPayment && sale.status === 'ACTIVE' && summary.receivable > 0 ? 'block' : 'none'};background:#fff;border:1px solid var(--border-strong);border-radius:10px;padding:14px;margin-bottom:14px;">
          <div style="font-weight:700;font-size:13px;margin-bottom:10px;color:var(--primary);">Tambah Pembayaran Baru (Sisa Tagihan: ${formatIDR(summary.receivable)})</div>
          <form id="inline-add-pay-form" class="form-grid cols-3">
            <div class="form-field">
              <label>Tanggal Pembayaran <span class="req">*</span></label>
              <input class="input" type="date" name="paymentDate" value="${todayWIB()}" required />
            </div>
            <div class="form-field">
              <label>Besaran Pembayaran (IDR) <span class="req">*</span></label>
              <input class="input num" name="grossAmount" id="inline-pay-amt" inputmode="numeric" value="${formatIDRInput(summary.receivable)}" required />
            </div>
            <div class="form-field">
              <label>Metode Pembayaran <span class="req">*</span></label>
              <select class="input" name="methodId" required>
                ${methods.map((m) => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Status Pencairan Dana <span class="req">*</span></label>
              <select class="input" name="settlementMode" id="inline-pay-mode" required>
                <option value="">-- Pilih Status Pencairan Dana --</option>
                <option value="DIRECT">Langsung Masuk Kas/Rekening</option>
                <option value="PENDING">Menunggu Cair Otomatis</option>
              </select>
            </div>
            <div class="form-field" id="inline-pay-acc-wrap" style="display:none;">
              <label>Akun Penerima <span class="req">*</span></label>
              <select class="input" name="targetAccountId" id="inline-pay-acc">
                ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field" id="inline-pay-exp-wrap" style="display:none;">
              <label>Estimasi Tanggal Cair</label>
              <input class="input" type="date" name="expectedSettlementDate" value="${addDays(todayWIB(), 1)}" />
            </div>
            <div class="form-field full" style="flex-direction:row;justify-content:flex-end;gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-inline-pay">Batal</button>
              <button type="submit" class="btn btn-primary btn-sm">${icon('checkCircle', 14)} Simpan Pembayaran</button>
            </div>
          </form>
        </div>

        <div style="font-weight:700;font-size:13px;margin-bottom:8px;">Riwayat Pembayaran (${allPayments.length})</div>
        ${
          allPayments.length === 0
            ? '<div class="field-hint">Belum ada pembayaran tercatat. Klik <strong>+ Pembayaran</strong> di atas untuk menambah cicilan / pelunasan.</div>'
            : `<div class="table-wrap" style="background:#fff;border-radius:10px;border:1px solid var(--border);">
                <table>
                  <thead>
                    <tr>
                      <th>Ke / Bukti</th>
                      <th>Tanggal</th>
                      <th>Metode & Akun</th>
                      <th class="num">Nominal</th>
                      <th>Status</th>
                      <th>Bukti & Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${allPayments
                      .map((p, idx) => {
                        const m = engine.state.paymentMethods.find((x) => x.id === p.methodId);
                        const acc = p.targetAccountId ? engine.state.accounts.find((a) => a.id === p.targetAccountId) : null;
                        return `<tr>
                          <td>
                            <div style="font-weight:700;">#${idx + 1}</div>
                            <div class="mono" style="font-size:11px;color:var(--muted);">${escapeHTML(p.receiptNumber || '-')}</div>
                          </td>
                          <td>${formatDateID(p.paymentDate)}</td>
                          <td>
                            <div>${escapeHTML(m?.name || '-')}</div>
                            <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(acc?.name || '-')}</div>
                          </td>
                          <td class="num" style="font-weight:700;">${formatIDR(p.grossAmount)}</td>
                          <td>${settlementStatusBadge(p.status)}</td>
                          <td class="col-actions">
                            <div class="action-group">
                              <button type="button" class="act-btn act-neutral" data-pay-receipt="${p.id}" title="Lihat / Unduh / Cetak Bukti">${icon('receipt', 13)} Bukti</button>
                              <button type="button" class="act-btn act-success" data-pay-wa="${p.id}" title="Kirim Bukti Pembayaran PDF via WhatsApp">${icon('send', 13)} Kirim WA</button>
                              ${
                                sale.status === 'ACTIVE' && p.status !== 'REVERSED'
                                  ? `<button type="button" class="act-btn act-icon act-edit" data-pay-edit="${p.id}" title="Edit Pembayaran">${icon('edit', 14)}</button>
                                     <button type="button" class="act-btn act-icon act-danger" data-pay-del="${p.id}" title="Hapus Pembayaran">${icon('trash', 14)}</button>`
                                  : ''
                              }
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
    `,
    footerHTML: `<button type="button" class="btn btn-secondary" data-modal-close>Tutup</button>`,
    onMount: (panel) => {
      const phoneInput = panel.querySelector('#detail-target-phone');
      const inlineBox = panel.querySelector('#inline-add-pay-box');
      const modeSel = panel.querySelector('#inline-pay-mode');
      const accWrap = panel.querySelector('#inline-pay-acc-wrap');
      const expWrap = panel.querySelector('#inline-pay-exp-wrap');

      panel.querySelector('#btn-save-target-phone')?.addEventListener('click', () => {
        try {
          engine.updateSale(sale.id, { customerPhone: phoneInput.value });
          showToast('Nomor WhatsApp tujuan transaksi berhasil disimpan');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      panel.querySelector('#btn-toggle-inline-pay')?.addEventListener('click', () => {
        inlineBox.style.display = inlineBox.style.display === 'none' ? 'block' : 'none';
      });
      panel.querySelector('#btn-cancel-inline-pay')?.addEventListener('click', () => {
        inlineBox.style.display = 'none';
      });
      modeSel?.addEventListener('change', () => {
        const mode = modeSel.value;
        const hasChosen = mode === 'DIRECT' || mode === 'PENDING';
        accWrap.style.display = hasChosen ? 'flex' : 'none';
        expWrap.style.display = mode === 'PENDING' ? 'flex' : 'none';
        if (hasChosen) {
          accWrap.querySelector('label').innerHTML =
            mode === 'PENDING'
              ? 'Akun Rencana Cair (Otomatis) <span class="req">*</span>'
              : 'Akun Penerima <span class="req">*</span>';
        }
      });

      panel.querySelector('#inline-add-pay-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const mode = fd.get('settlementMode');
        if (!mode) {
          showToast('Pilih Status Pencairan Dana terlebih dahulu', 'warning');
          modeSel?.focus();
          return;
        }
        const isPending = mode === 'PENDING';
        try {
          engine.addPayment({
            saleId: sale.id,
            paymentDate: fd.get('paymentDate'),
            grossAmount: parseIDR(fd.get('grossAmount')),
            methodId: fd.get('methodId'),
            targetAccountId: fd.get('targetAccountId'),
            requiresSettlement: isPending,
            expectedSettlementDate: isPending ? fd.get('expectedSettlementDate') : null,
            idempotencyKey: formIdempKey,
          });
          const settled = engine.processAutoSettlements(todayWIB());
          showToast(settled.length > 0 ? 'Pembayaran dicatat & otomatis cair!' : 'Pembayaran baru berhasil dicatat');
          openSaleDetailModal(sale.id, engine);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      panel.querySelectorAll('[data-pay-receipt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openPaymentReceiptModal(engine, sale.id, btn.dataset.payReceipt, phoneInput.value);
        });
      });
      panel.querySelectorAll('[data-pay-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ok = sendPaymentReceiptWhatsApp(engine, sale.id, btn.dataset.payWa, phoneInput.value);
          if (!ok) phoneInput.focus();
        });
      });
      panel.querySelectorAll('[data-pay-edit]').forEach((btn) => {
        btn.addEventListener('click', () => openEditPaymentModal(btn.dataset.payEdit, sale.id, engine));
      });
      panel.querySelectorAll('[data-pay-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pId = btn.dataset.payDel;
          openConfirmDialog({
            title: 'Hapus Pembayaran Ini?',
            message: 'Pembayaran dan jurnal kas/piutangnya akan dihapus sehingga sisa piutang transaksi diperbarui.',
            confirmLabel: 'Ya, Hapus',
            danger: true,
            onConfirm: () => {
              try {
                engine.deletePayment(pId);
                showToast('Pembayaran berhasil dihapus');
                openSaleDetailModal(sale.id, engine);
              } catch (err) {
                showToast(err.message, 'error');
              }
            },
          });
        });
      });
    },
  });
}

function openReverseSaleModal(saleId, engine) {
  const summary = engine.getSaleSummary(saleId);
  if (!summary) return;
  const accounts = engine.state.accounts.filter((a) => a.isActive);

  openModal({
    title: `Pembatalan / Retur — ${summary.sale.saleNumber}`,
    bodyHTML: `
      <div class="alert alert-warning">
        ${icon('alertTriangle', 18)}
        <div>Pembatalan menggunakan <strong>jurnal pembalik (reversal)</strong> tanpa menghapus riwayat transaksi asli agar audit & neraca tetap akurat.</div>
      </div>
      <form id="reverse-sale-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Retur / Pembatalan <span class="req">*</span></label>
          <input class="input" type="date" name="reversalDate" value="${todayWIB()}" required />
        </div>
        ${
          summary.clearedNet > 0 || (summary.sale.isBarter && summary.sale.storeTopUpAmount > 0)
            ? `<div class="form-field">
                <label>Akun Pengembalian Dana <span class="req">*</span></label>
                <select class="input" name="refundAccountId" required>
                  ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)} (Saldo: ${formatIDR(engine.getAccountBalance(a.id))})</option>`).join('')}
                </select>
              </div>`
            : ''
        }
        <div class="form-field full">
          <label>Alasan Pembatalan / Retur <span class="req">*</span></label>
          <textarea class="input" rows="2" name="reason" placeholder="Contoh: Pembeli membatalkan pesanan / unit retur garansi" required></textarea>
        </div>
        <div class="form-field full">
          <label class="checkbox-card">
            <input type="checkbox" name="returnToStock" checked />
            <span><strong>Unit sudah diterima kembali & lulus pengecekan</strong> — kembalikan status unit menjadi Siap Jual dan pulihkan nilai persediaan.</span>
          </label>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="reverse-sale-form" class="btn btn-danger">Proses Reversal</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#reverse-sale-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.reverseSale({
            saleId,
            reversalDate: fd.get('reversalDate'),
            reason: fd.get('reason'),
            returnToStock: fd.get('returnToStock') === 'on',
            refundAccountId: fd.get('refundAccountId') || null,
          });
          closeModal();
          showToast('Pembatalan/retur berhasil diproses dengan jurnal reversal');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}
