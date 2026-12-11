// Page: Settlements (Pencairan Dana Platform — Otomatis Saat Estimasi Cair + Edit/Koreksi CRUD)

import { escapeHTML, formatDateID, formatIDR, formatIDRInput, generateId, parseIDR, todayWIB } from '../utils/format.js';
import { icon } from '../components/icons.js';
import {
  bindPaginationBar,
  bindSortHeaders,
  closeModal,
  emptyStateHTML,
  openConfirmDialog,
  openModal,
  paginateList,
  renderPaginationBar,
  renderSortHeader,
  settlementStatusBadge,
  showToast,
  sortRowsBy,
} from '../components/ui.js';

const stFilter = {
  status: '',
  platformId: '',
  search: '',
  page: 1,
};
const stSort = { key: 'estDate', dir: 'desc' };

export function renderSettlementsPage(container, ctx) {
  const { engine, filters } = ctx;
  const user = engine.getCurrentUser();
  const canConfirm = engine.hasPermission('confirmSettlement');
  const today = todayWIB();

  const items = engine.state.payments
    .filter((p) => p.requiresSettlement && p.status !== 'REVERSED')
    .map((p) => {
      const sale = engine.state.sales.find((s) => s.id === p.saleId);
      if (!sale || !engine.canAccessStore(sale.storeId, user)) return null;
      if (filters.storeId && sale.storeId !== filters.storeId) return null;
      const unit = engine.state.inventoryUnits.find((u) => u.id === sale.unitId);
      const store = engine.state.stores.find((s) => s.id === sale.storeId);
      const platform = engine.state.platforms.find((pl) => pl.id === p.platformId);
      const method = engine.state.paymentMethods.find((m) => m.id === p.methodId);
      const alloc = engine.state.settlementAllocations.find((a) => a.paymentId === p.id);
      const settlement = alloc ? engine.state.settlements.find((s) => s.id === alloc.settlementId) : null;
      const acc = settlement
        ? engine.state.accounts.find((a) => a.id === settlement.accountId)
        : p.targetAccountId
          ? engine.state.accounts.find((a) => a.id === p.targetAccountId)
          : null;
      const isOverdue = p.status === 'PENDING' && Boolean(p.expectedSettlementDate && p.expectedSettlementDate < today);
      return {
        payment: p,
        sale,
        unit,
        storeName: store?.name || '-',
        platformName: platform?.name || '-',
        methodName: method?.name || '-',
        alloc,
        settlement,
        accountName: acc?.name || 'Akun Utama (Default)',
        isOverdue,
      };
    })
    .filter(Boolean);

  const totalPending = items.filter((i) => i.payment.status === 'PENDING').reduce((s, i) => s + i.payment.grossAmount, 0);
  const overdueItems = items.filter((i) => i.isOverdue);
  const totalClearedNet = items.filter((i) => i.payment.status === 'CLEARED').reduce((s, i) => s + (i.alloc?.netAmount || 0), 0);
  const totalFees = items.filter((i) => i.payment.status === 'CLEARED').reduce((s, i) => s + (i.alloc?.feeAmount || 0), 0);

  const filtered = items
    .filter((i) => {
      if (stFilter.status === 'OVERDUE' && !i.isOverdue) return false;
      else if (stFilter.status && stFilter.status !== 'OVERDUE' && i.payment.status !== stFilter.status) return false;
      if (stFilter.platformId && i.payment.platformId !== stFilter.platformId) return false;
      if (stFilter.search.trim()) {
        const q = stFilter.search.trim().toLowerCase();
        const hay = `${i.sale.saleNumber} ${i.sale.customerName} ${i.unit?.imei1 || ''} ${i.platformName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.payment.expectedSettlementDate || '').localeCompare(a.payment.expectedSettlementDate || ''));

  const sortedFiltered = sortRowsBy(filtered, stSort, (i, k) => {
    if (k === 'gross') return i.payment.grossAmount;
    if (k === 'saleNo') return i.sale.saleNumber;
    return i.payment.expectedSettlementDate || i.payment.paymentDate;
  });

  const pg = paginateList(sortedFiltered, stFilter.page, 10);
  stFilter.page = pg.page;

  container.innerHTML = `
    <div class="alert alert-success" style="justify-content:space-between;align-items:center;">
      <div style="display:flex;gap:10px;align-items:center;">
        ${icon('checkCircle', 18)}
        <div><strong>Pencairan Otomatis Aktif:</strong> Ketika tanggal hari ini (WIB: <strong>${formatDateID(today)}</strong>) mencapai atau melewati <em>Estimasi Tanggal Cair</em>, dana otomatis dicairkan ke <strong>Akun Rencana Penerima</strong>. Anda tetap bisa mencairkan lebih awal atau mengedit potongan biaya platform kapan saja.</div>
      </div>
      <button type="button" class="btn btn-success btn-sm" id="btn-run-auto-settle">Cek & Cairkan Jatuh Tempo</button>
    </div>

    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      <div class="kpi-card">
        <div class="kpi-label">Total Dana Tertahan (Pending)</div>
        <div class="kpi-value num warning">${formatIDR(totalPending)}</div>
        <div class="kpi-sub">Menunggu tanggal estimasi cair</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Belum Cair / Manual</div>
        <div class="kpi-value num ${overdueItems.length > 0 ? 'danger' : ''}">${overdueItems.length} transaksi</div>
        <div class="kpi-sub">Perlu dicek manual</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Cair Bersih</div>
        <div class="kpi-value num success">${formatIDR(totalClearedNet)}</div>
        <div class="kpi-sub">Sudah masuk rekening</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Biaya Platform Aktual</div>
        <div class="kpi-value num">${formatIDR(totalFees)}</div>
        <div class="kpi-sub">Bruto − Bersih diterima</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar" style="margin:0;width:100%;">
          <div class="toolbar-filters">
            <div class="search-box">
              ${icon('search', 15)}
              <input type="search" id="st-search" placeholder="Cari no. penjualan, pelanggan, IMEI..." value="${escapeHTML(stFilter.search)}" />
            </div>
            <select class="input" id="st-status" style="width:auto;min-width:150px;">
              <option value="">Semua Status</option>
              <option value="PENDING" ${stFilter.status === 'PENDING' ? 'selected' : ''}>Menunggu Cair</option>
              <option value="OVERDUE" ${stFilter.status === 'OVERDUE' ? 'selected' : ''}>Terlambat</option>
              <option value="CLEARED" ${stFilter.status === 'CLEARED' ? 'selected' : ''}>Sudah Cair</option>
            </select>
            <select class="input" id="st-platform" style="width:auto;min-width:150px;">
              <option value="">Semua Platform</option>
              ${engine.state.platforms
                .map((p) => `<option value="${p.id}" ${stFilter.platformId === p.id ? 'selected' : ''}>${escapeHTML(p.name)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
      </div>

      ${
        filtered.length === 0
          ? emptyStateHTML('Tidak ada data pencairan pada filter ini', 'Pembayaran platform yang menunggu pencairan atau sudah cair tampil di sini.', 'clock')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Transaksi & Pelanggan', 'saleNo', stSort)}
                    <th>Unit / IMEI</th>
                    <th>Platform / Metode</th>
                    ${renderSortHeader('Tgl Bayar & Est. Cair', 'estDate', stSort)}
                    ${renderSortHeader('Bruto', 'gross', stSort, 'num')}
                    <th class="num">Biaya / Bersih</th>
                    <th>Akun & Tgl Cair</th>
                    <th>Status</th>
                    <th class="col-actions">Ceklis Cair / Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map(
                      (i) => `<tr>
                        <td>
                          <div style="font-weight:700;">${escapeHTML(i.sale.saleNumber)}</div>
                          <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(i.sale.customerName)} · ${escapeHTML(i.storeName)}</div>
                        </td>
                        <td>
                          <div style="font-weight:500;">${escapeHTML(i.unit?.modelName || '-')} ${escapeHTML(i.unit?.storage || '')}</div>
                          <div class="mono" style="color:var(--muted);">${escapeHTML(i.unit?.imei1 || '-')}</div>
                        </td>
                        <td>
                          <div>${escapeHTML(i.platformName)}</div>
                          <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(i.methodName)}</div>
                        </td>
                        <td>
                          <div>Bayar: ${formatDateID(i.payment.paymentDate)}</div>
                          <div style="font-size:11.5px;color:${i.isOverdue ? 'var(--danger)' : 'var(--primary)'};font-weight:600;">
                            Est: ${formatDateID(i.payment.expectedSettlementDate)}
                          </div>
                        </td>
                        <td class="num" style="font-weight:700;">${formatIDR(i.payment.grossAmount)}</td>
                        <td class="num">
                          ${
                            i.alloc
                              ? `<div style="color:var(--success);font-weight:700;">${formatIDR(i.alloc.netAmount)}</div>
                                 <div style="font-size:11.5px;color:${i.alloc.feeAmount > 0 ? 'var(--danger)' : 'var(--muted)'};">Fee: ${formatIDR(i.alloc.feeAmount)}</div>`
                              : '<span style="color:var(--muted);">-</span>'
                          }
                        </td>
                        <td>
                          ${
                            i.settlement
                              ? `<div><strong>${escapeHTML(i.accountName)}</strong>${i.settlement.isAutoSettled ? ' <span class="badge badge-primary" style="font-size:10px;padding:1px 6px;">Auto</span>' : ''}</div>
                                 <div style="font-size:11.5px;color:var(--muted);">${formatDateID(i.settlement.receivedDate)}</div>`
                              : `<div style="font-size:12px;color:var(--muted);">Rencana: <strong>${escapeHTML(i.accountName)}</strong></div>`
                          }
                        </td>
                        <td>${settlementStatusBadge(i.payment.status, i.isOverdue)}</td>
                        <td class="col-actions">
                          ${
                            i.payment.status === 'PENDING'
                              ? canConfirm
                                ? `<div class="action-group">
                                    <button type="button" class="settle-check-btn" data-quick-settle="${i.payment.id}" title="Ceklis langsung jika dana sudah cair sebelum H+1">${icon('checkCircle', 14)} Sudah Cair</button>
                                    <button type="button" class="act-btn act-icon act-edit" data-confirm-pay="${i.payment.id}" title="Cairkan dengan Biaya Platform / Ubah Akun">${icon('edit', 14)}</button>
                                  </div>`
                                : '<span class="field-hint">Terkunci</span>'
                              : canConfirm && i.settlement
                                ? `<div class="action-group">
                                    <button type="button" class="act-btn act-icon act-edit" data-edit-stl="${i.settlement.id}" title="Edit Pencairan / Biaya Platform">${icon('edit', 14)}</button>
                                    <button type="button" class="act-btn act-icon act-warn" data-revert-stl="${i.settlement.id}" title="Batalkan Cair (Kembalikan ke Pending)">${icon('undo', 14)}</button>
                                  </div>`
                                : `<span class="field-hint">${escapeHTML(i.settlement?.reference || 'Selesai')}</span>`
                          }
                        </td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(pg, { idPrefix: 'stl-pg', itemLabel: 'pencairan' })}`
      }
    </div>
  `;

  bindSortHeaders(container, stSort, () => {
    stFilter.page = 1;
    renderSettlementsPage(container, ctx);
  });

  bindPaginationBar(container, 'stl-pg', pg, (nextPage) => {
    stFilter.page = nextPage;
    renderSettlementsPage(container, ctx);
  });

  container.querySelectorAll('[data-quick-settle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pay = engine.state.payments.find((p) => p.id === btn.dataset.quickSettle);
      if (!pay) return;
      const targetAcc = pay.targetAccountId || engine.state.accounts.find((a) => a.isActive)?.id;
      const accLabel = engine.state.accounts.find((a) => a.id === targetAcc)?.name || 'Rekening Utama';
      openConfirmDialog({
        title: 'Tandai Dana Sudah Cair Sekarang?',
        message: `Dana sebesar ${formatIDR(pay.grossAmount)} akan langsung masuk ke "${accLabel}" hari ini (${formatDateID(todayWIB())}) tanpa menunggu jadwal H+1. (Jika ada biaya platform, klik tombol Edit di sebelah ceklis).`,
        confirmLabel: 'Ya, Tandai Sudah Cair',
        onConfirm: () => {
          try {
            engine.confirmSettlement({
              paymentIds: [pay.id],
              receivedDate: todayWIB(),
              accountId: targetAcc,
              platformFee: 0,
              notes: 'Ceklis cair manual lebih cepat sebelum jadwal H+1',
            });
            showToast(`Dana ${formatIDR(pay.grossAmount)} ditandai sudah cair ke ${accLabel}`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelector('#btn-run-auto-settle')?.addEventListener('click', () => {
    const settled = engine.processAutoSettlements(todayWIB());
    if (settled.length > 0) {
      showToast(`${settled.length} transaksi jatuh tempo berhasil otomatis dicairkan!`);
    } else {
      showToast('Tidak ada transaksi pending yang sudah mencapai estimasi tanggal cair hari ini', 'warning');
    }
  });

  container.querySelector('#st-search')?.addEventListener('input', (e) => {
    stFilter.search = e.target.value;
    stFilter.page = 1;
    renderSettlementsPage(container, ctx);
  });
  container.querySelector('#st-status')?.addEventListener('change', (e) => {
    stFilter.status = e.target.value;
    stFilter.page = 1;
    renderSettlementsPage(container, ctx);
  });
  container.querySelector('#st-platform')?.addEventListener('change', (e) => {
    stFilter.platformId = e.target.value;
    stFilter.page = 1;
    renderSettlementsPage(container, ctx);
  });
  container.querySelectorAll('[data-confirm-pay]').forEach((btn) => {
    btn.addEventListener('click', () => openConfirmSettlementModal(btn.dataset.confirmPay, engine));
  });
  container.querySelectorAll('[data-edit-stl]').forEach((btn) => {
    btn.addEventListener('click', () => openEditSettlementModal(btn.dataset.editStl, engine));
  });
  container.querySelectorAll('[data-revert-stl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stlId = btn.dataset.revertStl;
      openConfirmDialog({
        title: 'Batalkan Pencairan Ini?',
        message: 'Status pembayaran akan dikembalikan menjadi Menunggu Cair (Pending) dan saldo akun dikembalikan.',
        confirmLabel: 'Ya, Kembalikan ke Pending',
        danger: true,
        onConfirm: () => {
          try {
            engine.revertSettlement(stlId);
            showToast('Pencairan dikembalikan ke status Pending');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openConfirmSettlementModal(paymentId, engine) {
  const payment = engine.state.payments.find((p) => p.id === paymentId);
  if (!payment) return;
  const sale = engine.state.sales.find((s) => s.id === payment.saleId);
  const accounts = engine.state.accounts.filter((a) => a.isActive);
  const idempotencyKey = generateId('stl');

  openModal({
    title: `Konfirmasi Pencairan Dana — ${sale?.saleNumber || ''}`,
    bodyHTML: `
      <form id="confirm-settlement-form">
        <div class="form-grid">
          <div class="form-field">
            <label>Tanggal Dana Diterima <span class="req">*</span></label>
            <input class="input" type="date" name="receivedDate" value="${todayWIB()}" required />
          </div>
          <div class="form-field">
            <label>Nominal Bruto (Read-Only)</label>
            <input class="input num" value="${formatIDR(payment.grossAmount)}" readonly style="background:var(--neutral-soft);font-weight:700;" />
          </div>
          <div class="form-field">
            <label>Nominal Bersih Diterima (IDR) <span class="req">*</span></label>
            <input class="input num" name="netAmount" id="stl-net" inputmode="numeric" value="${formatIDRInput(payment.grossAmount)}" required />
          </div>
          <div class="form-field">
            <label>Potongan Biaya Platform (Otomatis)</label>
            <input class="input num" id="stl-fee" value="Rp0" readonly style="background:var(--neutral-soft);color:var(--danger);font-weight:700;" />
          </div>
          <div class="form-field">
            <label>Akun Penerima Dana <span class="req">*</span></label>
            <select class="input" name="accountId" required>
              ${accounts
                .map(
                  (a) =>
                    `<option value="${a.id}" ${payment.targetAccountId === a.id ? 'selected' : ''}>${escapeHTML(a.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="form-field">
            <label>Referensi / Bukti Mutasi (Opsional)</label>
            <input class="input" name="reference" placeholder="No. mutasi rekening / payout ID" />
          </div>
          <div class="form-field full">
            <label class="checkbox-card">
              <input type="checkbox" name="verifiedCheckbox" id="stl-verify-cb" checked />
              <span><strong>Dana dikonfirmasi masuk ke akun tujuan.</strong></span>
            </label>
          </div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="confirm-settlement-form" class="btn btn-success">${icon('checkCircle', 15)} Konfirmasi Dana Cair</button>
    `,
    onMount: (panel) => {
      const netInput = panel.querySelector('#stl-net');
      const feeInput = panel.querySelector('#stl-fee');
      const updateFee = () => {
        const net = parseIDR(netInput.value);
        const fee = payment.grossAmount - net;
        feeInput.value = fee < 0 ? 'Melebihi bruto!' : formatIDR(fee);
      };
      netInput?.addEventListener('input', updateFee);
      updateFee();

      panel.querySelector('#confirm-settlement-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const checked = panel.querySelector('#stl-verify-cb')?.checked === true;
        try {
          engine.confirmSettlement({
            paymentId: payment.id,
            receivedDate: fd.get('receivedDate'),
            netAmount: parseIDR(fd.get('netAmount')),
            accountId: fd.get('accountId'),
            verifiedCheckbox: checked,
            reference: fd.get('reference'),
            idempotencyKey,
          });
          closeModal();
          showToast('Pencairan dana berhasil dikonfirmasi dan saldo akun diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditSettlementModal(settlementId, engine) {
  const stl = engine.state.settlements.find((s) => s.id === settlementId);
  const alloc = engine.state.settlementAllocations.find((a) => a.settlementId === settlementId);
  if (!stl || !alloc) return;
  const accounts = engine.state.accounts.filter((a) => a.isActive);

  openModal({
    title: 'Edit Data Pencairan / Biaya Platform',
    bodyHTML: `
      <form id="edit-stl-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Cair <span class="req">*</span></label>
          <input class="input" type="date" name="receivedDate" value="${stl.receivedDate}" required />
        </div>
        <div class="form-field">
          <label>Nominal Bruto</label>
          <input class="input num" value="${formatIDR(alloc.grossAmount)}" readonly style="background:var(--neutral-soft);font-weight:700;" />
        </div>
        <div class="form-field">
          <label>Nominal Bersih Diterima (IDR) <span class="req">*</span></label>
          <input class="input num" name="netAmount" id="estl-net" inputmode="numeric" value="${formatIDRInput(alloc.netAmount)}" required />
        </div>
        <div class="form-field">
          <label>Potongan Biaya Platform</label>
          <input class="input num" id="estl-fee" value="${formatIDR(alloc.feeAmount)}" readonly style="background:var(--neutral-soft);color:var(--danger);font-weight:700;" />
        </div>
        <div class="form-field">
          <label>Akun Penerima <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${stl.accountId === a.id ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Referensi</label>
          <input class="input" name="reference" value="${escapeHTML(stl.reference || '')}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="edit-stl-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      const netIn = panel.querySelector('#estl-net');
      const feeIn = panel.querySelector('#estl-fee');
      netIn?.addEventListener('input', () => {
        const fee = alloc.grossAmount - parseIDR(netIn.value);
        feeIn.value = fee < 0 ? 'Melebihi bruto!' : formatIDR(fee);
      });
      panel.querySelector('#edit-stl-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateSettlement(stl.id, {
            receivedDate: fd.get('receivedDate'),
            netAmount: parseIDR(fd.get('netAmount')),
            accountId: fd.get('accountId'),
            reference: fd.get('reference'),
          });
          closeModal();
          showToast('Data pencairan berhasil diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}
