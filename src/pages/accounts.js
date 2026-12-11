// Page: Accounts (Kas & Rekening, Mutasi per Akun, Modal / Prive / Penyesuaian — Full CRUD)

import { escapeHTML, formatDateID, formatIDR, formatIDRInput, parseIDR, todayWIB } from '../utils/format.js';
import { icon } from '../components/icons.js';
import {
  bindPaginationBar,
  bindSortHeaders,
  closeModal,
  emptyStateHTML,
  openConfirmDialog,
  openModal,
  openSavePreviewModal,
  paginateList,
  renderPaginationBar,
  renderSortHeader,
  showToast,
  sortRowsBy,
} from '../components/ui.js';

let selectedAccountId = null;
let stmtPage = 1;
let capPage = 1;
const stmtSort = { key: 'date', dir: 'desc' };

const TYPE_LABELS = {
  cash: 'Kas Toko',
  bank: 'Rekening Bank',
  main_bank: 'Rekening Utama',
  ewallet: 'E-Wallet',
  other: 'Lainnya',
};

const CAP_LABELS = {
  OPENING: 'Saldo Awal',
  INJECTION: 'Setoran Modal (+)',
  DRAWING: 'Prive / Tarik (-)',
  ADJUSTMENT_IN: 'Penyesuaian (+)',
  ADJUSTMENT_OUT: 'Penyesuaian (-)',
};

export function renderAccountsPage(container, ctx) {
  const { engine, filters } = ctx;
  const user = engine.getCurrentUser();
  const isOwner = user.role === 'owner';

  const accounts = engine.state.accounts
    .filter((a) => a.isActive)
    .filter((a) => !a.storeId || engine.canAccessStore(a.storeId, user));

  if (!selectedAccountId || !accounts.some((a) => a.id === selectedAccountId)) {
    selectedAccountId = accounts[0]?.id || null;
  }

  const totalCash = accounts.reduce((s, a) => s + engine.getAccountBalance(a.id, filters.endDate), 0);
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const statement = selectedAccount
    ? engine.getAccountStatement(selectedAccount.id, filters.startDate, filters.endDate)
    : null;
  const accName = (id) => engine.state.accounts.find((a) => a.id === id)?.name || '-';

  const capList = [...(engine.state.capitalTransactions || [])].sort(
    (a, b) => b.txDate.localeCompare(a.txDate) || (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  const sortedStmtRows = sortRowsBy(statement?.rows || [], stmtSort, (r, k) => {
    if (k === 'amount') return r.debit || r.credit;
    return r.date;
  });
  const stmtPg = paginateList(sortedStmtRows, stmtPage, 10);
  stmtPage = stmtPg.page;
  const capPg = paginateList(capList, capPage, 10);
  capPage = capPg.page;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
      <div>
        <div style="font-size:12.5px;color:var(--muted);">Total Saldo Kas & Rekening Aktif (per ${formatDateID(filters.endDate)})</div>
        <div class="kpi-value num" style="font-size:26px;">${formatIDR(totalCash)}</div>
      </div>
      ${
        isOwner && accounts.length > 0
          ? `<button type="button" class="btn btn-primary" id="btn-capital-tx">${icon('plus', 15)} Setoran Modal / Prive / Penyesuaian</button>`
          : ''
      }
    </div>

    ${
      accounts.length === 0
        ? `<div class="card">${emptyStateHTML('Belum ada akun kas/rekening', 'Tambahkan kas toko, rekening bank, atau e-wallet di menu Pengaturan.', 'wallet')}</div>`
        : `<div class="kpi-grid cols-4" style="margin-bottom:20px;">
            ${accounts
              .map((a) => {
                const bal = engine.getAccountBalance(a.id, filters.endDate);
                const isLow = bal < (engine.state.business.lowBalanceThreshold || 0);
                const active = a.id === selectedAccountId;
                const store = a.storeId ? engine.state.stores.find((s) => s.id === a.storeId)?.name : 'Pusat';
                return `
                  <div class="kpi-card" data-select-acc="${a.id}" style="cursor:pointer;border-color:${active ? 'var(--primary)' : 'var(--border)'};box-shadow:${active ? '0 0 0 2px rgba(51,94,234,0.18)' : 'var(--shadow-sm)'};">
                    <div class="kpi-top">
                      <span class="kpi-label">${escapeHTML(TYPE_LABELS[a.type] || a.type)}</span>
                      <span class="kpi-icon ${isLow ? 'danger' : 'success'}">${icon('wallet', 15)}</span>
                    </div>
                    <div style="font-weight:700;font-size:14px;">${escapeHTML(a.name)}</div>
                    <div class="kpi-value num ${isLow ? 'danger' : ''}">${formatIDR(bal)}</div>
                    <div class="kpi-sub">${escapeHTML(store || 'Pusat')}</div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="card" style="margin-bottom:20px;">
            <div class="card-header">
              <div>
                <div class="card-title">Buku Mutasi: ${escapeHTML(selectedAccount?.name || '-')}</div>
                <div class="card-desc">Periode ${formatDateID(filters.startDate)} s.d. ${formatDateID(filters.endDate)}</div>
              </div>
              <div style="display:flex;gap:16px;font-size:13px;flex-wrap:wrap;">
                <span>Saldo Awal: <strong class="num">${formatIDR(statement.openingBalance)}</strong></span>
                <span>Masuk: <strong class="num" style="color:var(--success);">+${formatIDR(statement.totalIn)}</strong></span>
                <span>Keluar: <strong class="num" style="color:var(--danger);">-${formatIDR(statement.totalOut)}</strong></span>
                <span>Saldo Akhir: <strong class="num">${formatIDR(statement.closingBalance)}</strong></span>
              </div>
            </div>
            ${
              statement.rows.length === 0
                ? emptyStateHTML('Belum ada mutasi pada periode ini', 'Transaksi pada akun ini akan muncul otomatis di buku mutasi.', 'wallet')
                : `<div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          ${renderSortHeader('Tanggal', 'date', stmtSort)}
                          <th>Aliran &amp; Akun / E-Wallet</th>
                          <th>Jenis</th>
                          <th>Keterangan</th>
                          <th class="num">Masuk (Debit)</th>
                          <th class="num">Keluar (Kredit)</th>
                          <th class="num">Saldo Berjalan</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${stmtPg.slice
                          .map(
                            (r) => `<tr>
                              <td style="white-space:nowrap;">${formatDateID(r.date)}</td>
                              <td>
                                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                  <span class="badge ${r.flowDirection === 'MASUK' ? 'badge-success' : 'badge-danger'}">${r.flowDirection === 'MASUK' ? 'MASUK' : 'KELUAR'}</span>
                                  <strong style="font-size:12.5px;">${escapeHTML(r.channelLabel || selectedAccount?.name || '-')}</strong>
                                </div>
                                ${r.counterpart ? `<div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${escapeHTML(r.counterpart)}</div>` : ''}
                              </td>
                              <td><span class="badge badge-neutral">${escapeHTML(r.sourceType)}</span></td>
                              <td>${escapeHTML(r.description)}</td>
                              <td class="num" style="color:var(--success);font-weight:600;">${r.debit > 0 ? formatIDR(r.debit) : '-'}</td>
                              <td class="num" style="color:var(--danger);font-weight:600;">${r.credit > 0 ? formatIDR(r.credit) : '-'}</td>
                              <td class="num" style="font-weight:700;">${formatIDR(r.runningBalance)}</td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                  ${renderPaginationBar(stmtPg, { idPrefix: 'stmt-pg', itemLabel: 'mutasi' })}`
            }
          </div>

          ${
            isOwner
              ? `<div class="card">
                  <div class="card-header">
                    <div>
                      <div class="card-title">Riwayat Modal, Prive & Penyesuaian Saldo (${capList.length})</div>
                      <div class="card-desc">Dapat diedit atau dihapus untuk koreksi saldo awal / setoran modal.</div>
                    </div>
                  </div>
                  ${
                    capList.length === 0
                      ? emptyStateHTML('Belum ada transaksi modal/penyesuaian', 'Catat setoran modal, prive, atau penyesuaian lewat tombol di atas.', 'wallet')
                      : `<div class="table-wrap">
                          <table>
                            <thead><tr><th>Tanggal</th><th>Jenis</th><th>Akun</th><th>Keterangan</th><th class="num">Nominal</th><th>Aksi</th></tr></thead>
                            <tbody>
                              ${capPg.slice
                                .map(
                                  (c) => `<tr>
                                    <td>${formatDateID(c.txDate)}</td>
                                    <td><span class="badge ${c.direction === 'IN' ? 'badge-success' : 'badge-warning'}">${escapeHTML(CAP_LABELS[c.txType] || c.txType)}</span></td>
                                    <td><strong>${escapeHTML(accName(c.accountId))}</strong></td>
                                    <td>${escapeHTML(c.notes || '-')}</td>
                                    <td class="num" style="font-weight:700;color:${c.direction === 'IN' ? 'var(--success)' : 'var(--danger)'};">${c.direction === 'IN' ? '+' : '-'}${formatIDR(c.amount)}</td>
                                    <td class="col-actions">
                                      <div class="action-group">
                                        <button type="button" class="act-btn act-icon act-edit" data-cap-edit="${c.id}" title="Edit">${icon('edit', 14)}</button>
                                        <button type="button" class="act-btn act-icon act-danger" data-cap-del="${c.id}" title="Hapus">${icon('trash', 14)}</button>
                                      </div>
                                    </td>
                                  </tr>`
                                )
                                .join('')}
                            </tbody>
                          </table>
                        </div>
                        ${renderPaginationBar(capPg, { idPrefix: 'cap-pg', itemLabel: 'transaksi modal' })}`
                  }
                </div>`
              : ''
          }`
    }
  `;

  container.querySelectorAll('[data-select-acc]').forEach((card) => {
    card.addEventListener('click', () => {
      selectedAccountId = card.dataset.selectAcc;
      stmtPage = 1;
      renderAccountsPage(container, ctx);
    });
  });

  bindSortHeaders(container, stmtSort, () => {
    stmtPage = 1;
    renderAccountsPage(container, ctx);
  });

  bindPaginationBar(container, 'stmt-pg', stmtPg, (nextPage) => {
    stmtPage = nextPage;
    renderAccountsPage(container, ctx);
  });
  bindPaginationBar(container, 'cap-pg', capPg, (nextPage) => {
    capPage = nextPage;
    renderAccountsPage(container, ctx);
  });

  container.querySelector('#btn-capital-tx')?.addEventListener('click', () => openCapitalTxModal(engine, accounts));
  container.querySelectorAll('[data-cap-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditCapitalModal(btn.dataset.capEdit, engine, accounts));
  });
  container.querySelectorAll('[data-cap-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = engine.state.capitalTransactions.find((x) => x.id === btn.dataset.capDel);
      if (!c) return;
      openConfirmDialog({
        title: 'Hapus Transaksi Modal / Penyesuaian?',
        message: `${CAP_LABELS[c.txType] || c.txType} sebesar ${formatIDR(c.amount)} pada ${accName(c.accountId)} akan dihapus beserta jurnalnya.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteCapitalTransaction(c.id);
            showToast('Transaksi modal / penyesuaian berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openCapitalTxModal(engine, accounts) {
  openModal({
    title: 'Setoran Modal, Prive & Penyesuaian Saldo',
    bodyHTML: `
      <div class="alert alert-info">
        ${icon('shield', 16)}
        <div>Setoran modal <em>bukan</em> omzet, dan prive <em>bukan</em> biaya operasional. Semua penyesuaian dicatat ke buku besar & audit log.</div>
      </div>
      <form id="capital-tx-form" class="form-grid">
        <div class="form-field">
          <label>Jenis Transaksi <span class="req">*</span></label>
          <select class="input" name="txType" required>
            <option value="INJECTION">Setoran Modal (+)</option>
            <option value="DRAWING">Penarikan Modal / Prive (-)</option>
            <option value="ADJUSTMENT_IN">Penyesuaian Saldo Tambah (+)</option>
            <option value="ADJUSTMENT_OUT">Penyesuaian Saldo Kurang (-)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="txDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Akun Kas / Rekening <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nominal (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" inputmode="numeric" placeholder="Contoh: 10.000.000" required />
        </div>
        <div class="form-field full">
          <label>Keterangan / Alasan Rekonsiliasi <span class="req">*</span></label>
          <input class="input" name="notes" placeholder="Wajib diisi untuk audit log" required />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="capital-tx-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#capital-tx-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const txType = fd.get('txType');
        const amount = parseIDR(fd.get('amount'));
        const acc = accounts.find((a) => a.id === fd.get('accountId'));
        openSavePreviewModal({
          title: 'Pratinjau Transaksi Modal / Penyesuaian',
          rows: [
            { label: 'Jenis Transaksi', value: CAP_LABELS[txType] || txType },
            { label: 'Tanggal', value: formatDateID(fd.get('txDate')) },
            { label: 'Akun Kas / Rekening', value: acc?.name || '-' },
            { label: 'Nominal', value: formatIDR(amount), num: true, highlight: true },
            { label: 'Keterangan', value: fd.get('notes') || '-' },
          ],
          onConfirm: () => {
            try {
              engine.recordCapitalTransaction({
                accountId: fd.get('accountId'),
                txType,
                txDate: fd.get('txDate'),
                amount,
                notes: fd.get('notes'),
              });
              closeModal();
              showToast('Transaksi modal / penyesuaian berhasil dicatat');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openEditCapitalModal(txId, engine, accounts) {
  const tx = engine.state.capitalTransactions.find((c) => c.id === txId);
  if (!tx) return;
  openModal({
    title: 'Edit Transaksi Modal / Penyesuaian',
    bodyHTML: `
      <form id="edit-cap-form" class="form-grid">
        <div class="form-field">
          <label>Jenis Transaksi</label>
          <select class="input" name="txType">
            <option value="OPENING" ${tx.txType === 'OPENING' ? 'selected' : ''}>Saldo Awal (+)</option>
            <option value="INJECTION" ${tx.txType === 'INJECTION' ? 'selected' : ''}>Setoran Modal (+)</option>
            <option value="DRAWING" ${tx.txType === 'DRAWING' ? 'selected' : ''}>Prive / Penarikan (-)</option>
            <option value="ADJUSTMENT_IN" ${tx.txType === 'ADJUSTMENT_IN' ? 'selected' : ''}>Penyesuaian Tambah (+)</option>
            <option value="ADJUSTMENT_OUT" ${tx.txType === 'ADJUSTMENT_OUT' ? 'selected' : ''}>Penyesuaian Kurang (-)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="txDate" value="${tx.txDate}" required />
        </div>
        <div class="form-field">
          <label>Akun Kas / Rekening <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${tx.accountId === a.id ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nominal (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" inputmode="numeric" value="${formatIDRInput(tx.amount)}" required />
        </div>
        <div class="form-field full">
          <label>Keterangan <span class="req">*</span></label>
          <input class="input" name="notes" value="${escapeHTML(tx.notes || '')}" required />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="edit-cap-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#edit-cap-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateCapitalTransaction(tx.id, {
            txType: fd.get('txType'),
            txDate: fd.get('txDate'),
            accountId: fd.get('accountId'),
            amount: parseIDR(fd.get('amount')),
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Transaksi modal / penyesuaian diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}
