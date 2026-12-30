// Page: Stock Opname (SO) Reseller - Audit Fisik Unit Reseller Sampai Toko berbasis IMEI & No. Resi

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

const rsoView = {
  activeOpnameId: null,
  itemFilter: 'ALL', // 'ALL' | 'UNCHECKED' | 'FOUND' | 'MISSING'
  search: '',
  listPage: 1,
  itemPage: 1,
};

export function renderResellerStockOpnamePage(container, ctx) {
  const { engine } = ctx;
  const list = engine.state.resellerStockOpnames || [];
  const activeOpname = rsoView.activeOpnameId ? list.find((o) => o.id === rsoView.activeOpnameId) : null;

  if (activeOpname) {
    renderResellerOpnameWorkspace(container, ctx, activeOpname);
  } else {
    rsoView.activeOpnameId = null;
    renderResellerOpnameList(container, ctx);
  }
}

function opnameStats(opname) {
  const total = (opname.items || []).length;
  const found = (opname.items || []).filter((i) => i.checkStatus === 'FOUND').length;
  const missing = (opname.items || []).filter((i) => i.checkStatus === 'MISSING').length;
  const unchecked = (opname.items || []).filter((i) => i.checkStatus === 'UNCHECKED').length;
  const extra = (opname.extraItems || []).length;
  const checked = found + missing;
  const progressPct = total > 0 ? Math.round((checked / total) * 100) : 100;
  const accuracyPct = total > 0 ? Math.round((found / total) * 100) : 100;
  return { total, found, missing, unchecked, extra, checked, progressPct, accuracyPct };
}

function renderResellerOpnameList(container, ctx) {
  const { engine } = ctx;
  const canManage =
    engine.hasPermission('manageSales') ||
    engine.hasPermission('performOpname') ||
    engine.hasPermission('manageInventory');

  const opnames = engine.state.resellerStockOpnames || [];
  const draftCount = opnames.filter((o) => o.status === 'DRAFT').length;
  const latestCompleted = opnames.find((o) => o.status === 'COMPLETED');
  const latestAcc = latestCompleted ? `${opnameStats(latestCompleted).accuracyPct}%` : '-';
  const totalDiscrepancies = opnames.reduce((s, o) => {
    const st = opnameStats(o);
    return s + st.missing + st.extra;
  }, 0);

  const arrivedUnsold = (engine.state.resellerOrders || []).filter((r) => !r.sold && r.arrivedAtStore);
  const resiList = [...new Set(arrivedUnsold.map((r) => String(r.noResi || r.batchCode || '').trim()).filter(Boolean))].sort();

  const listPg = paginateList(opnames, rsoView.listPage, 10);
  rsoView.listPage = listPg.page;

  container.innerHTML = `
    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Total Sesi SO Reseller</span><span class="kpi-icon">${icon('clipboardCheck', 16)}</span></div>
        <div class="kpi-value num">${opnames.length} sesi</div>
        <div class="kpi-sub">Stok fisik di toko: ${arrivedUnsold.length} unit</div>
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
          <div class="card-title">Daftar Stock Opname (SO) Reseller</div>
          <div class="card-desc">Cocokkan fisik HP Reseller yang sudah sampai toko dengan sistem menggunakan scan / ketik cepat IMEI (4 digit terakhir atau penuh).</div>
        </div>
        ${
          canManage
            ? `<button type="button" class="btn btn-primary" id="btn-rsl-create-so">${icon('plus', 15)} Mulai SO Baru</button>`
            : ''
        }
      </div>

      ${
        opnames.length === 0
          ? emptyStateHTML(
              'Belum ada sesi Stock Opname Reseller',
              'Klik "Mulai SO Baru" untuk memverifikasi stok fisik HP Reseller yang sudah sampai toko.',
              'clipboardCheck'
            )
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>No. SO &amp; Tanggal</th>
                    <th>Cakupan Audit</th>
                    <th>Petugas</th>
                    <th>Progres &amp; Hasil</th>
                    <th class="num">Akurasi</th>
                    <th>Status</th>
                    <th class="col-actions">Aksi</th>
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
                        <td>${o.noResi ? `<span class="mono" style="font-weight:600;">Resi ${escapeHTML(o.noResi)}</span>` : 'Semua Unit di Toko'}</td>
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
                            <button type="button" class="act-btn act-primary" data-rso-open="${o.id}">${o.status === 'DRAFT' ? 'Lanjutkan Cek' : 'Lihat / Edit Hasil'}</button>
                            ${
                              canManage
                                ? `<button type="button" class="act-btn act-icon act-edit" data-rso-edit="${o.id}" title="Edit Info SO">${icon('edit', 14)}</button>
                                   <button type="button" class="act-btn act-icon act-danger" data-rso-del="${o.id}" title="Hapus SO">${icon('trash', 14)}</button>`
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
            ${renderPaginationBar(listPg, { idPrefix: 'rsolist-pg', itemLabel: 'sesi SO reseller' })}`
      }
    </div>
  `;

  bindPaginationBar(container, 'rsolist-pg', listPg, (nextPage) => {
    rsoView.listPage = nextPage;
    renderResellerOpnameList(container, ctx);
  });

  container.querySelector('#btn-rsl-create-so')?.addEventListener('click', () =>
    openCreateResellerOpnameModal(engine, resiList, arrivedUnsold.length)
  );

  container.querySelectorAll('[data-rso-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      rsoView.activeOpnameId = btn.dataset.rsoOpen;
      rsoView.itemFilter = 'ALL';
      rsoView.search = '';
      rsoView.itemPage = 1;
      renderResellerStockOpnamePage(container, ctx);
    });
  });

  container.querySelectorAll('[data-rso-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerOpnameModal(btn.dataset.rsoEdit, engine));
  });

  container.querySelectorAll('[data-rso-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const o = (engine.state.resellerStockOpnames || []).find((x) => x.id === btn.dataset.rsoDel);
      if (!o) return;
      openConfirmDialog({
        title: `Hapus Sesi ${o.soNumber}?`,
        message: 'Data audit Stock Opname Reseller ini akan dihapus permanen (tidak menghapus stok unit Reseller).',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          engine.deleteResellerStockOpname(o.id);
          showToast(`Sesi ${o.soNumber} berhasil dihapus`);
        },
      });
    });
  });
}

function openCreateResellerOpnameModal(engine, resiList, totalArrivedCount) {
  const user = engine.getCurrentUser();
  openModal({
    title: 'Mulai Stock Opname (SO) Reseller Baru',
    bodyHTML: `
      <form id="create-rso-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal SO <span class="req">*</span></label>
          <input class="input" type="date" name="opnameDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Cakupan Audit</label>
          <select class="input" name="noResi">
            <option value="">Semua Unit di Toko (${totalArrivedCount} unit)</option>
            ${resiList.map((r) => `<option value="${escapeHTML(r)}">Khusus No. Resi: ${escapeHTML(r)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field full">
          <label>Nama Petugas / Auditor <span class="req">*</span></label>
          <input class="input" name="auditorName" value="${escapeHTML(user?.displayName || '')}" required />
        </div>
        <div class="form-field full">
          <label>Catatan Sesi SO</label>
          <input class="input" name="notes" placeholder="Contoh: SO Mingguan Reseller / Cek fisik stok toko" />
        </div>
      </form>
      <div class="field-hint" style="margin-top:10px;">Sistem otomatis memuat semua unit Reseller yang <strong>sudah sampai toko &amp; belum terjual</strong> (Siap Jual, Maintenance, Belum Siap Jual). Unit OTW tidak ikut dihitung karena belum sampai fisik.</div>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="create-rso-form" class="btn btn-primary">${icon('clipboardCheck', 14)} Buat &amp; Mulai Cek</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#create-rso-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const opname = engine.createResellerStockOpname({
            noResi: fd.get('noResi') || '',
            opnameDate: fd.get('opnameDate'),
            auditorName: fd.get('auditorName'),
            notes: fd.get('notes'),
          });
          rsoView.activeOpnameId = opname.id;
          rsoView.itemFilter = 'ALL';
          rsoView.search = '';
          rsoView.itemPage = 1;
          closeModal();
          showToast(`Sesi ${opname.soNumber} siap (${opname.items.length} unit dimuat)`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditResellerOpnameModal(opnameId, engine) {
  const o = (engine.state.resellerStockOpnames || []).find((x) => x.id === opnameId);
  if (!o) return;
  openModal({
    title: `Edit Info SO Reseller - ${o.soNumber}`,
    bodyHTML: `
      <form id="edit-rso-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal SO</label>
          <input class="input" type="date" name="opnameDate" value="${escapeHTML(o.opnameDate)}" required />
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
      <button type="submit" form="edit-rso-form" class="btn btn-primary">Simpan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#edit-rso-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateResellerStockOpname(o.id, {
            opnameDate: fd.get('opnameDate'),
            auditorName: fd.get('auditorName'),
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Info Stock Opname Reseller diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function renderResellerOpnameWorkspace(container, ctx, opname) {
  const { engine } = ctx;
  const st = opnameStats(opname);
  const isDraft = opname.status === 'DRAFT';

  const filteredItems = (opname.items || []).filter((i) => {
    if (rsoView.itemFilter !== 'ALL' && i.checkStatus !== rsoView.itemFilter) return false;
    if (rsoView.search.trim()) {
      const q = rsoView.search.trim().toLowerCase();
      const hay = `${i.noResi} ${i.orderCode} ${i.tipeHp} ${i.kapasitas} ${i.warna} ${i.imei1} ${i.imei2} ${i.namaSeller} ${i.pj}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const itemPg = paginateList(filteredItems, rsoView.itemPage, 10);
  rsoView.itemPage = itemPg.page;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm no-print" id="rso-back-btn">← Daftar SO</button>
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
            Cakupan: <strong>${opname.noResi ? `Resi ${escapeHTML(opname.noResi)}` : 'Semua Unit di Toko'}</strong> · Tanggal: <strong>${formatDateID(opname.opnameDate)}</strong> · Petugas: <strong>${escapeHTML(opname.auditorName)}</strong>
          </div>
        </div>
      </div>

      <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="rso-edit-info-btn">${icon('edit', 14)} Edit Info SO</button>
        <button type="button" class="btn btn-secondary btn-sm" id="rso-export-csv">${icon('download', 14)} CSV</button>
        <button type="button" class="btn btn-secondary btn-sm" id="rso-print">${icon('printer', 14)} Cetak Berita Acara</button>
        ${
          isDraft
            ? `<button type="button" class="btn btn-success btn-sm" id="rso-finalize">${icon('checkCircle', 14)} Selesaikan SO</button>`
            : `<button type="button" class="btn btn-primary btn-sm" id="rso-reopen">${icon('undo', 14)} Buka Kembali (Edit Hasil)</button>`
        }
        <button type="button" class="btn btn-danger btn-sm" id="rso-delete-btn">${icon('trash', 14)} Hapus SO</button>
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
            ? `<form id="rso-scan-form" class="so-scan-bar no-print">
                <div style="display:flex;align-items:center;gap:8px;color:var(--primary);font-weight:700;font-size:13px;">
                  ${icon('search', 16)} Scan / Ketik IMEI Cepat:
                </div>
                <input class="input mono" id="rso-scan-input" placeholder="Ketik 4 digit akhir atau IMEI penuh lalu Enter..." autocomplete="off" style="max-width:290px;font-size:14px;font-weight:700;" />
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
              <input type="search" id="rso-item-search" placeholder="Filter No. Resi, model, atau IMEI..." value="${escapeHTML(rsoView.search)}" />
            </div>
            <button type="button" class="btn btn-sm ${rsoView.itemFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}" data-rso-filter="ALL">Semua (${st.total})</button>
            <button type="button" class="btn btn-sm ${rsoView.itemFilter === 'UNCHECKED' ? 'btn-primary' : 'btn-secondary'}" data-rso-filter="UNCHECKED">Belum Dicek (${st.unchecked})</button>
            <button type="button" class="btn btn-sm ${rsoView.itemFilter === 'FOUND' ? 'btn-success' : 'btn-secondary'}" data-rso-filter="FOUND">Cocok (${st.found})</button>
            <button type="button" class="btn btn-sm ${rsoView.itemFilter === 'MISSING' ? 'btn-danger' : 'btn-secondary'}" data-rso-filter="MISSING">Hilang (${st.missing})</button>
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
                    <th>Unit &amp; Varian</th>
                    <th>No. Resi &amp; IMEI</th>
                    <th>Supplier / PJ</th>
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
                          <div style="font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span>${escapeHTML(i.tipeHp || '-')}</span>
                            <span class="badge ${i.isBc ? 'badge-primary' : 'badge-neutral'}" style="font-size:10.5px;">${i.isBc ? 'BC' : 'Non-BC'}</span>
                          </div>
                          <div style="font-size:12px;color:var(--muted);">${escapeHTML(i.kapasitas || '-')} · ${escapeHTML(i.warna || '-')} · <span class="mono">${escapeHTML(i.orderCode)}</span></div>
                        </td>
                        <td>
                          <div class="mono" style="font-weight:700;font-size:12.5px;">${escapeHTML(i.imei1 || 'Belum diisi')}${i.imei2 ? ` / ${escapeHTML(i.imei2)}` : ''}</div>
                          <div class="mono" style="font-size:11px;color:var(--muted);">Resi ${escapeHTML(i.noResi || '-')}</div>
                        </td>
                        <td style="font-size:12px;">
                          <div style="font-weight:600;">${escapeHTML(i.namaSeller || '-')}</div>
                          <div style="color:var(--muted);">PJ: ${escapeHTML(i.pj || '-')}</div>
                        </td>
                        <td>${unitStatusBadge(i.systemStatus)}</td>
                        <td>
                          ${
                            isDraft
                              ? `<select class="input" data-rso-phys="${i.unitId}" style="padding:4px 8px;font-size:12px;width:auto;">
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
                                  <button type="button" class="btn btn-sm ${i.checkStatus === 'FOUND' ? 'btn-success' : 'btn-secondary'}" data-rso-mark="${i.unitId}" data-val="FOUND">Ada</button>
                                  <button type="button" class="btn btn-sm ${i.checkStatus === 'MISSING' ? 'btn-danger' : 'btn-secondary'}" data-rso-mark="${i.unitId}" data-val="MISSING">Hilang</button>
                                </div>`
                              : i.checkStatus === 'FOUND'
                                ? `<span class="badge badge-success">${icon('checkCircle', 12)} Cocok</span>`
                                : `<span class="badge badge-danger">${icon('alertTriangle', 12)} Hilang</span>`
                          }
                        </td>
                        <td>
                          ${
                            isDraft
                              ? `<input class="input" data-rso-note="${i.unitId}" value="${escapeHTML(i.notes || '')}" placeholder="Catatan fisik..." style="padding:4px 8px;font-size:12px;min-width:130px;" />`
                              : escapeHTML(i.notes || '-')
                          }
                        </td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(itemPg, { idPrefix: 'rsoitem-pg', itemLabel: 'unit reseller' })}`
      }
    </div>

    ${
      (opname.extraItems || []).length > 0
        ? `<div class="card">
            <div class="card-header">
              <div>
                <div class="card-title" style="color:var(--warning);">Temuan IMEI Ekstra / Tidak Sesuai Daftar (${opname.extraItems.length})</div>
                <div class="card-desc">Unit yang ditemukan secara fisik namun tidak terdaftar di daftar sesi SO Reseller ini.</div>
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
                        ${isDraft ? `<td><button type="button" class="btn btn-ghost btn-sm" data-rso-del-extra="${ex.id}" style="color:var(--danger);">${icon('trash', 13)}</button></td>` : ''}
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

  container.querySelector('#rso-back-btn')?.addEventListener('click', () => {
    rsoView.activeOpnameId = null;
    renderResellerStockOpnamePage(container, ctx);
  });

  const scanInput = container.querySelector('#rso-scan-input');
  container.querySelector('#rso-scan-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = scanInput.value.trim();
    if (!val) return;
    try {
      const res = engine.scanResellerOpnameImei(opname.id, val);
      if (res.result === 'FOUND') {
        showToast(`Cocok! ${res.item.tipeHp} ${res.item.kapasitas || ''} (${res.item.imei1 || res.item.orderCode}) ditandai ADA`);
      } else if (res.result === 'ALREADY_FOUND') {
        showToast(`IMEI ${res.item.imei1 || res.item.orderCode} sudah ditandai ADA sebelumnya`, 'warning');
      } else {
        showToast(`Temuan ekstra (${val}): ${res.remark}`, 'warning');
      }
      setTimeout(() => document.querySelector('#rso-scan-input')?.focus(), 20);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#rso-item-search')?.addEventListener('input', (e) => {
    rsoView.search = e.target.value;
    rsoView.itemPage = 1;
    renderResellerOpnameWorkspace(container, ctx, opname);
  });
  container.querySelectorAll('[data-rso-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      rsoView.itemFilter = btn.dataset.rsoFilter;
      rsoView.itemPage = 1;
      renderResellerOpnameWorkspace(container, ctx, opname);
    });
  });
  bindPaginationBar(container, 'rsoitem-pg', itemPg, (nextPage) => {
    rsoView.itemPage = nextPage;
    renderResellerOpnameWorkspace(container, ctx, opname);
  });
  container.querySelectorAll('[data-rso-mark]').forEach((btn) => {
    btn.addEventListener('click', () => {
      engine.checkResellerOpnameItem(opname.id, btn.dataset.rsoMark, { checkStatus: btn.dataset.val });
    });
  });
  container.querySelectorAll('[data-rso-phys]').forEach((sel) => {
    sel.addEventListener('change', () => {
      engine.checkResellerOpnameItem(opname.id, sel.dataset.rsoPhys, { physicalStatus: sel.value });
    });
  });
  container.querySelectorAll('[data-rso-note]').forEach((inp) => {
    inp.addEventListener('change', () => {
      engine.checkResellerOpnameItem(opname.id, inp.dataset.rsoNote, { notes: inp.value });
    });
  });
  container.querySelectorAll('[data-rso-del-extra]').forEach((btn) => {
    btn.addEventListener('click', () => engine.removeResellerOpnameExtraItem(opname.id, btn.dataset.rsoDelExtra));
  });

  container.querySelector('#rso-finalize')?.addEventListener('click', () => {
    openConfirmDialog({
      title: `Selesaikan Stock Opname ${opname.soNumber}?`,
      message: `Unit yang masih "Belum Dicek" (${st.unchecked} unit) akan otomatis ditandai sebagai HILANG, dan perubahan status fisik (Siap Jual / Maintenance / Belum Siap Jual) akan disinkronkan ke Inventory Reseller.`,
      confirmLabel: 'Ya, Selesaikan SO',
      onConfirm: () => {
        engine.finalizeResellerStockOpname(opname.id, { markUncheckedAsMissing: true, syncPhysicalStatus: true });
        showToast(`Stock Opname ${opname.soNumber} selesai dan berita acara tersimpan!`);
      },
    });
  });
  container.querySelector('#rso-edit-info-btn')?.addEventListener('click', () => {
    openEditResellerOpnameModal(opname.id, engine);
  });
  container.querySelector('#rso-delete-btn')?.addEventListener('click', () => {
    openConfirmDialog({
      title: `Hapus Sesi ${opname.soNumber}?`,
      message: 'Data audit Stock Opname Reseller ini akan dihapus permanen (tidak menghapus stok unit Reseller).',
      confirmLabel: 'Ya, Hapus',
      danger: true,
      onConfirm: () => {
        engine.deleteResellerStockOpname(opname.id);
        rsoView.activeOpnameId = null;
        showToast(`Sesi ${opname.soNumber} berhasil dihapus`);
      },
    });
  });
  container.querySelector('#rso-reopen')?.addEventListener('click', () => {
    engine.reopenResellerStockOpname(opname.id);
    showToast('Sesi SO Reseller dibuka kembali untuk pengeditan');
  });
  container.querySelector('#rso-print')?.addEventListener('click', () => window.print());
  container.querySelector('#rso-export-csv')?.addEventListener('click', () => {
    const headers = ['No SO', 'Tanggal', 'No Resi', 'Kode Unit', 'Tipe HP', 'Internal', 'Warna', 'BC', 'IMEI 1', 'IMEI 2', 'Status Sistem', 'Status Fisik', 'Hasil Cek', 'Catatan'];
    const rows = (opname.items || []).map((i) => [
      opname.soNumber,
      opname.opnameDate,
      i.noResi || '-',
      i.orderCode,
      i.tipeHp,
      i.kapasitas,
      i.warna,
      i.isBc ? 'BC' : 'Non-BC',
      i.imei1,
      i.imei2,
      i.systemStatus,
      i.physicalStatus,
      i.checkStatus,
      i.notes,
    ]);
    downloadTextFile(`istock-${opname.soNumber}.csv`, toCSV(headers, rows), 'text/csv;charset=utf-8');
    showToast('CSV hasil Stock Opname Reseller berhasil diunduh');
  });
}
