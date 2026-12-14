// Page: Stock Opname (SO) — Audit Fisik Persediaan iPhone berbasis 4 Digit IMEI

import {
  downloadTextFile,
  escapeHTML,
  formatDateID,
  formatDateTimeID,
  formatPercent,
  todayWIB,
  toCSV,
} from '../utils/format.js';
import { icon } from '../components/icons.js';
import {
  bindPaginationBar,
  closeModal,
  emptyStateHTML,
  openConfirmDialog,
  openModal,
  paginateList,
  renderPaginationBar,
  showToast,
  unitStatusBadge,
} from '../components/ui.js';

const soView = {
  activeOpnameId: null,
  itemFilter: 'ALL', // 'ALL' | 'UNCHECKED' | 'FOUND' | 'MISSING'
  search: '',
  listPage: 1,
  itemPage: 1,
};

export function renderStockOpnamePage(container, ctx) {
  const { engine } = ctx;
  const activeOpname = soView.activeOpnameId
    ? engine.state.stockOpnames.find((o) => o.id === soView.activeOpnameId)
    : null;

  if (activeOpname) {
    renderOpnameWorkspace(container, ctx, activeOpname);
  } else {
    soView.activeOpnameId = null;
    renderOpnameList(container, ctx);
  }
}

function opnameStats(opname) {
  const total = opname.items.length;
  const found = opname.items.filter((i) => i.checkStatus === 'FOUND').length;
  const missing = opname.items.filter((i) => i.checkStatus === 'MISSING').length;
  const unchecked = opname.items.filter((i) => i.checkStatus === 'UNCHECKED').length;
  const extra = (opname.extraItems || []).length;
  const checked = found + missing;
  const progressPct = total > 0 ? Math.round((checked / total) * 100) : 100;
  const accuracyPct = total > 0 ? Math.round((found / total) * 100) : 100;
  return { total, found, missing, unchecked, extra, checked, progressPct, accuracyPct };
}

function renderOpnameList(container, ctx) {
  const { engine, filters } = ctx;
  const user = engine.getCurrentUser();
  const canManage = engine.hasPermission('manageInventory') || engine.hasPermission('performOpname');
  const isMaster = engine.isMaster(user);
  const stores = engine.getAccessibleStores(user);
  const storeName = (id) => (id ? engine.state.stores.find((s) => s.id === id)?.name || '-' : 'Semua Cabang');

  const opnames = (engine.state.stockOpnames || []).filter((o) => {
    if (o.storeId && !engine.canAccessStore(o.storeId, user)) return false;
    if (filters.storeId && o.storeId && o.storeId !== filters.storeId) return false;
    return true;
  });

  const draftCount = opnames.filter((o) => o.status === 'DRAFT').length;
  const latestCompleted = opnames.find((o) => o.status === 'COMPLETED');
  const latestAcc = latestCompleted ? `${opnameStats(latestCompleted).accuracyPct}%` : '-';
  const totalDiscrepancies = opnames.reduce((s, o) => {
    const st = opnameStats(o);
    return s + st.missing + st.extra;
  }, 0);

  const listPg = paginateList(opnames, soView.listPage, 10);
  soView.listPage = listPg.page;

  container.innerHTML = `
    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Total Sesi SO</span><span class="kpi-icon">${icon('clipboardCheck', 16)}</span></div>
        <div class="kpi-value num">${opnames.length} sesi</div>
        <div class="kpi-sub">Riwayat audit fisik stok</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Sesi Berjalan (Draft)</span><span class="kpi-icon warning">${icon('clock', 16)}</span></div>
        <div class="kpi-value num ${draftCount > 0 ? 'warning' : ''}">${draftCount} sesi</div>
        <div class="kpi-sub">Menunggu verifikasi selesai</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Akurasi SO Terakhir</span><span class="kpi-icon success">${icon('checkCircle', 16)}</span></div>
        <div class="kpi-value num success">${latestAcc}</div>
        <div class="kpi-sub">${latestCompleted ? escapeHTML(latestCompleted.soNumber) : 'Belum ada SO selesai'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Total Temuan Selisih</span><span class="kpi-icon ${totalDiscrepancies > 0 ? 'danger' : 'neutral'}">${icon('alertTriangle', 16)}</span></div>
        <div class="kpi-value num ${totalDiscrepancies > 0 ? 'danger' : ''}">${totalDiscrepancies} unit</div>
        <div class="kpi-sub">Hilang + tidak terdaftar</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Daftar Stock Opname (SO)</div>
          <div class="card-desc">Cocokkan fisik iPhone dengan stok sistem menggunakan scan / input cepat 4 digit IMEI.</div>
        </div>
        ${
          canManage
            ? `<button type="button" class="btn btn-primary" id="btn-create-so">${icon('plus', 15)} Mulai SO Baru</button>`
            : ''
        }
      </div>

      ${
        opnames.length === 0
          ? emptyStateHTML('Belum ada sesi Stock Opname', 'Klik "Mulai SO Baru" untuk memverifikasi stok fisik iPhone di cabang Anda.', 'clipboardCheck')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>No. SO & Tanggal</th>
                    <th>Cabang</th>
                    <th>Petugas</th>
                    <th>Progres & Hasil</th>
                    <th class="num">Akurasi</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${listPg.slice
                    .map((o) => {
                      const st = opnameStats(o);
                      return `<tr>
                        <td>
                          <div style="font-weight:700;">${escapeHTML(o.soNumber)}</div>
                          <div style="font-size:11.5px;color:var(--muted);">${formatDateID(o.opnameDate)}</div>
                        </td>
                        <td>${escapeHTML(storeName(o.storeId))}</td>
                        <td>
                          <div style="font-weight:500;">${escapeHTML(o.auditorName)}</div>
                          ${o.notes ? `<div style="font-size:11.5px;color:var(--muted);">${escapeHTML(o.notes)}</div>` : ''}
                        </td>
                        <td style="min-width:190px;">
                          <div style="display:flex;gap:8px;font-size:11.5px;margin-bottom:4px;">
                            <span style="color:var(--success);font-weight:600;">Cocok: ${st.found}</span>
                            <span style="color:var(--danger);font-weight:600;">Hilang: ${st.missing}</span>
                            ${st.extra > 0 ? `<span style="color:var(--warning);font-weight:600;">Ekstra: ${st.extra}</span>` : ''}
                            <span style="color:var(--muted);">/ ${st.total}</span>
                          </div>
                          <div class="bar-track"><div class="bar-fill" style="width:${st.progressPct}%;background:${o.status === 'COMPLETED' ? 'var(--success)' : 'var(--primary)'};"></div></div>
                        </td>
                        <td class="num" style="font-weight:700;color:${st.accuracyPct === 100 ? 'var(--success)' : 'var(--warning)'};">${formatPercent(st.found, st.total)}</td>
                        <td>
                          ${
                            o.status === 'COMPLETED'
                              ? `<span class="badge badge-success">${icon('checkCircle', 12)} Selesai</span>`
                              : `<span class="badge badge-warning">${icon('clock', 12)} Berjalan (Draft)</span>`
                          }
                        </td>
                        <td class="col-actions">
                          <div class="action-group">
                            <button type="button" class="act-btn act-primary" data-so-open="${o.id}">${o.status === 'DRAFT' ? 'Lanjutkan Cek' : 'Lihat / Edit Hasil'}</button>
                            ${
                              canManage
                                ? `<button type="button" class="act-btn act-icon act-edit" data-so-edit="${o.id}" title="Edit Info SO">${icon('edit', 14)}</button>
                                   <button type="button" class="act-btn act-icon act-danger" data-so-del="${o.id}" title="Hapus SO">${icon('trash', 14)}</button>`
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
            ${renderPaginationBar(listPg, { idPrefix: 'solist-pg', itemLabel: 'sesi SO' })}`
      }
    </div>
  `;

  bindPaginationBar(container, 'solist-pg', listPg, (nextPage) => {
    soView.listPage = nextPage;
    renderOpnameList(container, ctx);
  });
  container.querySelector('#btn-create-so')?.addEventListener('click', () => openCreateOpnameModal(engine, stores, filters.storeId));
  container.querySelectorAll('[data-so-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      soView.activeOpnameId = btn.dataset.soOpen;
      soView.itemFilter = 'ALL';
      soView.search = '';
      renderStockOpnamePage(container, ctx);
    });
  });
  container.querySelectorAll('[data-so-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditOpnameModal(btn.dataset.soEdit, engine));
  });
  container.querySelectorAll('[data-so-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const o = engine.state.stockOpnames.find((x) => x.id === btn.dataset.soDel);
      if (!o) return;
      openConfirmDialog({
        title: `Hapus Sesi ${o.soNumber}?`,
        message: 'Data audit Stock Opname ini akan dihapus permanen (tidak menghapus stok unit inventory).',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          engine.deleteStockOpname(o.id);
          showToast(`Sesi ${o.soNumber} berhasil dihapus`);
        },
      });
    });
  });
}

function openCreateOpnameModal(engine, stores, defaultStoreId = '') {
  const user = engine.getCurrentUser();
  openModal({
    title: 'Mulai Sesi Stock Opname (SO) Baru',
    bodyHTML: `
      <form id="create-so-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal SO <span class="req">*</span></label>
          <input class="input" type="date" name="opnameDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Cabang yang Diaudit</label>
          <select class="input" name="storeId">
            ${user.role === 'owner' ? '<option value="">Semua Cabang</option>' : ''}
            ${stores.map((s) => `<option value="${s.id}" ${defaultStoreId === s.id ? 'selected' : ''}>${escapeHTML(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field full">
          <label>Nama Petugas / Auditor <span class="req">*</span></label>
          <input class="input" name="auditorName" value="${escapeHTML(user?.displayName || '')}" required />
        </div>
        <div class="form-field full">
          <label>Catatan Sesi SO</label>
          <input class="input" name="notes" placeholder="Contoh: SO Mingguan / SO Akhir Bulan" />
        </div>
      </form>
      <div class="field-hint" style="margin-top:10px;">Sistem akan otomatis memuat semua unit belum terjual (Siap Jual, Maintenance, dan Belum Siap Jual) pada cabang terpilih.</div>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="create-so-form" class="btn btn-primary">${icon('clipboardCheck', 14)} Buat & Mulai Cek</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#create-so-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const opname = engine.createStockOpname({
            storeId: fd.get('storeId') || '',
            opnameDate: fd.get('opnameDate'),
            auditorName: fd.get('auditorName'),
            notes: fd.get('notes'),
          });
          soView.activeOpnameId = opname.id;
          closeModal();
          showToast(`Sesi ${opname.soNumber} siap (${opname.items.length} unit dimuat)`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditOpnameModal(opnameId, engine) {
  const o = engine.state.stockOpnames.find((x) => x.id === opnameId);
  if (!o) return;
  openModal({
    title: `Edit Info SO — ${o.soNumber}`,
    bodyHTML: `
      <form id="edit-so-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal SO</label>
          <input class="input" type="date" name="opnameDate" value="${o.opnameDate}" required />
        </div>
        <div class="form-field">
          <label>Petugas / Auditor</label>
          <input class="input" name="auditorName" value="${escapeHTML(o.auditorName)}" required />
        </div>
        <div class="form-field full">
          <label>Catatan</label>
          <input class="input" name="notes" value="${escapeHTML(o.notes || '')}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="edit-so-form" class="btn btn-primary">Simpan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#edit-so-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateStockOpname(o.id, {
            opnameDate: fd.get('opnameDate'),
            auditorName: fd.get('auditorName'),
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Info Stock Opname diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function renderOpnameWorkspace(container, ctx, opname) {
  const { engine } = ctx;
  const st = opnameStats(opname);
  const isDraft = opname.status === 'DRAFT';
  const storeName = (id) => (id ? engine.state.stores.find((s) => s.id === id)?.name || '-' : 'Semua Cabang');

  const filteredItems = opname.items.filter((i) => {
    if (soView.itemFilter !== 'ALL' && i.checkStatus !== soView.itemFilter) return false;
    if (soView.search.trim()) {
      const q = soView.search.trim().toLowerCase();
      const hay = `${i.modelName} ${i.storage} ${i.color} ${i.imei1} ${i.imei2}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const itemPg = paginateList(filteredItems, soView.itemPage, 10);
  soView.itemPage = itemPg.page;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm no-print" id="so-back-btn">← Daftar SO</button>
        <div>
          <div style="display:flex;align-items:center;gap:8px;">
            <h2 style="font-size:18px;">${escapeHTML(opname.soNumber)}</h2>
            ${
              isDraft
                ? `<span class="badge badge-warning">${icon('clock', 12)} Draft Berjalan</span>`
                : `<span class="badge badge-success">${icon('checkCircle', 12)} Selesai (${formatDateTimeID(opname.completedAt)})</span>`
            }
          </div>
          <div style="font-size:12.5px;color:var(--muted);">
            Cabang: <strong>${escapeHTML(storeName(opname.storeId))}</strong> · Tanggal: <strong>${formatDateID(opname.opnameDate)}</strong> · Petugas: <strong>${escapeHTML(opname.auditorName)}</strong>
          </div>
        </div>
      </div>

      <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="so-edit-info-btn">${icon('edit', 14)} Edit Info SO</button>
        <button type="button" class="btn btn-secondary btn-sm" id="so-export-csv">${icon('download', 14)} CSV</button>
        <button type="button" class="btn btn-secondary btn-sm" id="so-print">${icon('printer', 14)} Cetak Berita Acara</button>
        ${
          isDraft
            ? `<button type="button" class="btn btn-success btn-sm" id="so-finalize">${icon('checkCircle', 14)} Selesaikan SO</button>`
            : `<button type="button" class="btn btn-primary btn-sm" id="so-reopen">${icon('undo', 14)} Buka Kembali (Edit Hasil)</button>`
        }
        <button type="button" class="btn btn-danger btn-sm" id="so-delete-btn">${icon('trash', 14)} Hapus SO</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-body">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
          <div style="font-weight:700;font-size:14px;">Progres Verifikasi Fisik: ${st.checked} / ${st.total} Unit (${st.progressPct}%)</div>
          <div style="display:flex;gap:12px;font-size:12.5px;flex-wrap:wrap;">
            <span class="badge badge-success">Cocok / Ada: ${st.found}</span>
            <span class="badge badge-neutral">Belum Dicek: ${st.unchecked}</span>
            <span class="badge badge-danger">Hilang / Selisih: ${st.missing}</span>
            <span class="badge badge-warning">Temuan Ekstra: ${st.extra}</span>
          </div>
        </div>
        <div class="bar-track" style="height:12px;">
          <div class="bar-fill" style="width:${st.progressPct}%;background:${st.missing > 0 ? 'var(--warning)' : 'var(--success)'};"></div>
        </div>

        ${
          isDraft
            ? `<form id="so-scan-form" class="so-scan-bar no-print">
                <div style="display:flex;align-items:center;gap:8px;color:var(--primary);font-weight:700;font-size:13px;">
                  ${icon('search', 16)} Scan / Ketik 4 Digit IMEI Cepat:
                </div>
                <input class="input mono" id="so-scan-input" maxlength="4" inputmode="numeric" placeholder="Ketik 4 digit IMEI lalu Enter..." autocomplete="off" style="max-width:240px;font-size:15px;font-weight:700;letter-spacing:0.12em;" />
                <button type="submit" class="btn btn-primary btn-sm">${icon('checkCircle', 14)} Cocokkan</button>
                <span class="field-hint">Otomatis menandai unit sebagai <strong>Ada / Cocok</strong> atau mencatatnya di <strong>Temuan Ekstra</strong>.</span>
              </form>`
            : ''
        }
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="so-item-search" placeholder="Filter model / 4 digit IMEI..." value="${escapeHTML(soView.search)}" />
            </div>
            <button type="button" class="btn btn-sm ${soView.itemFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}" data-so-filter="ALL">Semua (${st.total})</button>
            <button type="button" class="btn btn-sm ${soView.itemFilter === 'UNCHECKED' ? 'btn-primary' : 'btn-secondary'}" data-so-filter="UNCHECKED">Belum Dicek (${st.unchecked})</button>
            <button type="button" class="btn btn-sm ${soView.itemFilter === 'FOUND' ? 'btn-success' : 'btn-secondary'}" data-so-filter="FOUND">Cocok (${st.found})</button>
            <button type="button" class="btn btn-sm ${soView.itemFilter === 'MISSING' ? 'btn-danger' : 'btn-secondary'}" data-so-filter="MISSING">Hilang (${st.missing})</button>
          </div>
        </div>
      </div>

      ${
        filteredItems.length === 0
          ? emptyStateHTML('Tidak ada unit pada filter ini', 'Semua unit pada kategori ini sudah terverifikasi atau kosong.', 'clipboardCheck')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Unit & Varian</th>
                    <th>IMEI (4 Digit)</th>
                    <th>Cabang</th>
                    <th>Status Sistem</th>
                    <th>Status Fisik</th>
                    <th>Verifikasi</th>
                    <th>Catatan Fisik</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemPg.slice
                    .map(
                      (i) => `<tr style="${i.checkStatus === 'FOUND' ? 'background:#F4FBF7;' : i.checkStatus === 'MISSING' ? 'background:#FEF6F6;' : ''}">
                        <td>
                          <div style="font-weight:700;">${escapeHTML(i.modelName)}</div>
                          <div style="font-size:12px;color:var(--muted);">${escapeHTML(i.storage)} · ${escapeHTML(i.color)}</div>
                        </td>
                        <td class="mono" style="font-weight:700;font-size:13px;">${escapeHTML(i.imei1)}${i.imei2 ? ` / ${escapeHTML(i.imei2)}` : ''}</td>
                        <td>${escapeHTML(storeName(i.storeId))}</td>
                        <td>${unitStatusBadge(i.systemStatus)}</td>
                        <td>
                          ${
                            isDraft
                              ? `<select class="input" data-so-phys="${i.unitId}" style="padding:4px 8px;font-size:12px;width:auto;">
                                  <option value="AVAILABLE" ${i.physicalStatus === 'AVAILABLE' ? 'selected' : ''}>Siap Jual</option>
                                  <option value="MAINTENANCE" ${i.physicalStatus === 'MAINTENANCE' ? 'selected' : ''}>Maintenance</option>
                                  <option value="NOT_READY" ${i.physicalStatus === 'NOT_READY' ? 'selected' : ''}>Belum Siap Jual</option>
                                </select>`
                              : unitStatusBadge(i.physicalStatus)
                          }
                        </td>
                        <td>
                          ${
                            isDraft
                              ? `<div style="display:flex;gap:4px;">
                                  <button type="button" class="btn btn-sm ${i.checkStatus === 'FOUND' ? 'btn-success' : 'btn-secondary'}" data-so-mark="${i.unitId}" data-val="FOUND">Ada</button>
                                  <button type="button" class="btn btn-sm ${i.checkStatus === 'MISSING' ? 'btn-danger' : 'btn-secondary'}" data-so-mark="${i.unitId}" data-val="MISSING">Hilang</button>
                                </div>`
                              : i.checkStatus === 'FOUND'
                                ? `<span class="badge badge-success">${icon('checkCircle', 12)} Cocok</span>`
                                : `<span class="badge badge-danger">${icon('alertTriangle', 12)} Hilang</span>`
                          }
                        </td>
                        <td>
                          ${
                            isDraft
                              ? `<input class="input" data-so-note="${i.unitId}" value="${escapeHTML(i.notes || '')}" placeholder="Catatan fisik..." style="padding:4px 8px;font-size:12px;min-width:130px;" />`
                              : escapeHTML(i.notes || '-')
                          }
                        </td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(itemPg, { idPrefix: 'soitem-pg', itemLabel: 'unit' })}`
      }
    </div>

    ${
      (opname.extraItems || []).length > 0
        ? `<div class="card">
            <div class="card-header">
              <div>
                <div class="card-title" style="color:var(--warning);">Temuan IMEI Ekstra / Tidak Sesuai Daftar (${opname.extraItems.length})</div>
                <div class="card-desc">Unit yang ditemukan secara fisik namun tidak terdaftar di stok cabang sesi SO ini.</div>
              </div>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>IMEI Ditemukan</th><th>Analisis Sistem</th><th>Waktu Scan</th>${isDraft ? '<th>Aksi</th>' : ''}</tr></thead>
                <tbody>
                  ${opname.extraItems
                    .map(
                      (ex) => `<tr>
                        <td class="mono" style="font-weight:700;">${escapeHTML(ex.imei)}</td>
                        <td>${escapeHTML(ex.remark)}</td>
                        <td>${formatDateTimeID(ex.foundAt)}</td>
                        ${isDraft ? `<td><button type="button" class="btn btn-ghost btn-sm" data-so-del-extra="${ex.id}" style="color:var(--danger);">${icon('trash', 13)}</button></td>` : ''}
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>`
        : ''
    }
  `;

  container.querySelector('#so-back-btn')?.addEventListener('click', () => {
    soView.activeOpnameId = null;
    renderStockOpnamePage(container, ctx);
  });

  const scanInput = container.querySelector('#so-scan-input');
  container.querySelector('#so-scan-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = scanInput.value.trim();
    if (!val) return;
    try {
      const res = engine.scanOpnameImei(opname.id, val);
      if (res.result === 'FOUND') {
        showToast(`Cocok! ${res.item.modelName} ${res.item.storage} (${res.item.imei1}) ditandai ADA`);
      } else if (res.result === 'ALREADY_FOUND') {
        showToast(`IMEI ${res.item.imei1} sudah ditandai ADA sebelumnya`, 'warning');
      } else {
        showToast(`Temuan ekstra (${val}): ${res.remark}`, 'warning');
      }
      // Keep focus on scan input after re-render
      setTimeout(() => document.querySelector('#so-scan-input')?.focus(), 20);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#so-item-search')?.addEventListener('input', (e) => {
    soView.search = e.target.value;
    soView.itemPage = 1;
    renderOpnameWorkspace(container, ctx, opname);
  });
  container.querySelectorAll('[data-so-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      soView.itemFilter = btn.dataset.soFilter;
      soView.itemPage = 1;
      renderOpnameWorkspace(container, ctx, opname);
    });
  });
  bindPaginationBar(container, 'soitem-pg', itemPg, (nextPage) => {
    soView.itemPage = nextPage;
    renderOpnameWorkspace(container, ctx, opname);
  });
  container.querySelectorAll('[data-so-mark]').forEach((btn) => {
    btn.addEventListener('click', () => {
      engine.checkOpnameItem(opname.id, btn.dataset.soMark, { checkStatus: btn.dataset.val });
    });
  });
  container.querySelectorAll('[data-so-phys]').forEach((sel) => {
    sel.addEventListener('change', () => {
      engine.checkOpnameItem(opname.id, sel.dataset.soPhys, { physicalStatus: sel.value });
    });
  });
  container.querySelectorAll('[data-so-note]').forEach((inp) => {
    inp.addEventListener('change', () => {
      engine.checkOpnameItem(opname.id, inp.dataset.soNote, { notes: inp.value });
    });
  });
  container.querySelectorAll('[data-so-del-extra]').forEach((btn) => {
    btn.addEventListener('click', () => engine.removeOpnameExtraItem(opname.id, btn.dataset.soDelExtra));
  });

  container.querySelector('#so-finalize')?.addEventListener('click', () => {
    openConfirmDialog({
      title: `Selesaikan Stock Opname ${opname.soNumber}?`,
      message: `Unit yang masih "Belum Dicek" (${st.unchecked} unit) akan otomatis ditandai sebagai HILANG, dan perubahan status fisik (Siap Jual / Maintenance / Belum Siap Jual) akan disinkronkan ke Inventory.`,
      confirmLabel: 'Ya, Selesaikan SO',
      onConfirm: () => {
        engine.finalizeStockOpname(opname.id, { markUncheckedAsMissing: true, syncPhysicalStatus: true });
        showToast(`Stock Opname ${opname.soNumber} selesai dan berita acara tersimpan!`);
      },
    });
  });
  container.querySelector('#so-edit-info-btn')?.addEventListener('click', () => {
    openEditOpnameModal(opname.id, engine);
  });
  container.querySelector('#so-delete-btn')?.addEventListener('click', () => {
    openConfirmDialog({
      title: `Hapus Sesi ${opname.soNumber}?`,
      message: 'Data audit Stock Opname ini akan dihapus permanen (tidak menghapus stok unit inventory).',
      confirmLabel: 'Ya, Hapus',
      danger: true,
      onConfirm: () => {
        engine.deleteStockOpname(opname.id);
        soView.activeOpnameId = null;
        showToast(`Sesi ${opname.soNumber} berhasil dihapus`);
      },
    });
  });
  container.querySelector('#so-reopen')?.addEventListener('click', () => {
    engine.reopenStockOpname(opname.id);
    showToast('Sesi SO dibuka kembali untuk pengeditan');
  });
  container.querySelector('#so-print')?.addEventListener('click', () => window.print());
  container.querySelector('#so-export-csv')?.addEventListener('click', () => {
    const headers = ['No SO', 'Tanggal', 'Model', 'Internal', 'Warna', 'IMEI 1', 'Status Sistem', 'Status Fisik', 'Hasil Cek', 'Catatan'];
    const rows = opname.items.map((i) => [
      opname.soNumber,
      opname.opnameDate,
      i.modelName,
      i.storage,
      i.color,
      i.imei1,
      i.systemStatus,
      i.physicalStatus,
      i.checkStatus,
      i.notes,
    ]);
    downloadTextFile(`istock-${opname.soNumber}.csv`, toCSV(headers, rows), 'text/csv;charset=utf-8');
    showToast('CSV hasil Stock Opname berhasil diunduh');
  });
}
