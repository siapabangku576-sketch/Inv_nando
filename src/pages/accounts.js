// Page: Accounts (Kas & Rekening, Mutasi per Akun, Modal / Prive / Pinjaman Saldo Toko - Full CRUD)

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
let capFilter = 'ALL'; // 'ALL' | 'LOAN' | 'CAPITAL'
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

const STMT_TYPE_LABELS = {
  OPENING: 'Saldo Awal',
  OPENING_BALANCE: 'Saldo Awal',
  OPENING_FINANCE: 'Saldo Awal',
  INJECTION: 'Setoran Modal',
  DRAWING: 'Prive / Tarik',
  ADJUSTMENT_IN: 'Penyesuaian (+)',
  ADJUSTMENT_OUT: 'Penyesuaian (-)',
  TRANSFER: 'Mutasi Saldo',
  SALE: 'Penjualan',
  PAYMENT: 'Pembayaran Penjualan',
  PAYMENT_REVERSAL: 'Batal Pembayaran',
  SETTLEMENT: 'Pencairan Dana',
  EXPENSE: 'Pengeluaran',
  UNIT_PURCHASE: 'Beli Stok HP',
};

function getCapitalRowBadge(c) {
  if (c.txType === 'DRAWING' && c.isLoan) {
    return '<span class="badge badge-danger">Pinjaman Saldo (-)</span>';
  }
  if (c.txType === 'INJECTION' && c.isLoanRepayment) {
    return '<span class="badge badge-info">Balikin Pinjaman (+)</span>';
  }
  return `<span class="badge ${c.direction === 'IN' ? 'badge-success' : 'badge-warning'}">${escapeHTML(CAP_LABELS[c.txType] || c.txType)}</span>`;
}

function getCapitalRowTypeLabel(c) {
  if (c.txType === 'DRAWING' && c.isLoan) return 'Pinjaman dari Saldo Toko (-)';
  if (c.txType === 'INJECTION' && c.isLoanRepayment) return 'Setoran Modal / Balikin Pinjaman (+)';
  return CAP_LABELS[c.txType] || c.txType;
}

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

  const loanSummary = engine.getLoanSummary();

  const allCapList = [...(engine.state.capitalTransactions || [])].sort(
    (a, b) => b.txDate.localeCompare(a.txDate) || (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  const loanTxCount = allCapList.filter((c) => c.isLoan || c.isLoanRepayment).length;
  const capList = allCapList.filter((c) => {
    if (capFilter === 'LOAN') return Boolean(c.isLoan || c.isLoanRepayment);
    if (capFilter === 'CAPITAL') return !c.isLoan && !c.isLoanRepayment;
    return true;
  });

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
        <div style="font-size:12.5px;color:var(--muted);">Total Saldo Kas &amp; Rekening Aktif (per ${formatDateID(filters.endDate)})</div>
        <div class="kpi-value num" style="font-size:26px;">${formatIDR(totalCash)}</div>
      </div>
      ${
        isOwner && accounts.length > 0
          ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary" id="btn-quick-loan">${icon('wallet', 15)} Pinjam dari Saldo</button>
              <button type="button" class="btn btn-primary" id="btn-capital-tx">${icon('plus', 15)} Setoran Modal / Prive / Penyesuaian</button>
            </div>`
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

          ${
            isOwner
              ? `<div class="card" style="margin-bottom:20px;border-color:${loanSummary.remainingLoan > 0 ? '#FDBA74' : 'var(--border)'};">
                  <div class="card-header">
                    <div>
                      <div class="card-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        Akumulasi Pinjaman ke Saldo Toko
                        ${
                          loanSummary.remainingLoan > 0
                            ? `<span class="badge badge-danger">Sisa Belum Dibayar: ${formatIDR(loanSummary.remainingLoan)}</span>`
                            : loanSummary.totalBorrowed > 0
                              ? `<span class="badge badge-success">LUNAS</span>`
                              : `<span class="badge badge-neutral">Belum Ada Pinjaman</span>`
                        }
                      </div>
                      <div class="card-desc">Pantau total pinjaman dari saldo toko, total yang sudah dikembalikan, dan sisa kewajiban yang belum dibayar.</div>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-loan-borrow">${icon('plus', 14)} Catat Pinjaman</button>
                      ${
                        loanSummary.remainingLoan > 0
                          ? `<button type="button" class="btn btn-primary btn-sm" id="btn-loan-repay">${icon('checkCircle', 14)} Balikin Pinjaman</button>`
                          : ''
                      }
                    </div>
                  </div>
                  <div class="card-body">
                    <div class="kpi-grid cols-3" style="margin-bottom:${loanSummary.totalBorrowed > 0 ? '14px' : '0'};">
                      <div class="kpi-card" style="box-shadow:none;background:var(--surface-subtle);">
                        <div class="kpi-label">Total Akumulasi Pinjam</div>
                        <div class="kpi-value num" style="font-size:20px;">${formatIDR(loanSummary.totalBorrowed)}</div>
                        <div class="kpi-sub">${loanSummary.loanCount} kali penarikan pinjaman</div>
                      </div>
                      <div class="kpi-card" style="box-shadow:none;background:var(--surface-subtle);">
                        <div class="kpi-label">Total Sudah Dikembalikan</div>
                        <div class="kpi-value num success" style="font-size:20px;">${formatIDR(loanSummary.totalRepaid)}</div>
                        <div class="kpi-sub">${loanSummary.repaymentCount} kali pengembalian (${loanSummary.progressPct}%)</div>
                      </div>
                      <div class="kpi-card" style="box-shadow:none;background:${loanSummary.remainingLoan > 0 ? '#FFF7ED' : '#F0FDF4'};border-color:${loanSummary.remainingLoan > 0 ? '#FDBA74' : '#BBF7D0'};">
                        <div class="kpi-label">Sisa Belum Dibayar</div>
                        <div class="kpi-value num ${loanSummary.remainingLoan > 0 ? 'danger' : 'success'}" style="font-size:20px;">${formatIDR(loanSummary.remainingLoan)}</div>
                        <div class="kpi-sub">${loanSummary.remainingLoan > 0 ? 'Wajib diceklis saat menambah setoran modal' : 'Tidak ada tunggakan pinjaman saldo'}</div>
                      </div>
                    </div>
                    ${
                      loanSummary.totalBorrowed > 0
                        ? `<div>
                            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:5px;">
                              <span>Progres Pengembalian Pinjaman</span>
                              <strong class="num" style="color:var(--ink);">${loanSummary.progressPct}%</strong>
                            </div>
                            <div style="height:8px;border-radius:999px;background:var(--border);overflow:hidden;">
                              <div style="height:100%;width:${loanSummary.progressPct}%;background:${loanSummary.remainingLoan === 0 ? 'var(--success)' : 'var(--primary)'};transition:width .25s ease;"></div>
                            </div>
                          </div>`
                        : ''
                    }
                  </div>
                </div>`
              : ''
          }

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
                              <td><span class="badge badge-neutral">${escapeHTML(STMT_TYPE_LABELS[r.sourceType] || r.sourceType)}</span></td>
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
                      <div class="card-title">Riwayat Modal, Prive, Pinjaman &amp; Penyesuaian Saldo (${capList.length})</div>
                      <div class="card-desc">Dapat diedit atau dihapus untuk koreksi saldo awal, pinjaman saldo, atau setoran modal.</div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm ${capFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}" data-cap-filter="ALL">Semua (${allCapList.length})</button>
                      <button type="button" class="btn btn-sm ${capFilter === 'LOAN' ? 'btn-primary' : 'btn-secondary'}" data-cap-filter="LOAN">Pinjaman &amp; Balikin (${loanTxCount})</button>
                      <button type="button" class="btn btn-sm ${capFilter === 'CAPITAL' ? 'btn-primary' : 'btn-secondary'}" data-cap-filter="CAPITAL">Modal &amp; Prive (${allCapList.length - loanTxCount})</button>
                    </div>
                  </div>
                  ${
                    capList.length === 0
                      ? emptyStateHTML('Belum ada transaksi pada filter ini', 'Catat setoran modal, pinjaman saldo, prive, atau penyesuaian lewat tombol di atas.', 'wallet')
                      : `<div class="table-wrap">
                          <table>
                            <thead><tr><th>Tanggal</th><th>Jenis</th><th>Akun</th><th>Keterangan</th><th class="num">Nominal</th><th>Aksi</th></tr></thead>
                            <tbody>
                              ${capPg.slice
                                .map((c) => {
                                  const extraCap =
                                    c.isLoanRepayment && typeof c.loanRepaymentAmount === 'number' && c.amount > c.loanRepaymentAmount
                                      ? c.amount - c.loanRepaymentAmount
                                      : 0;
                                  return `<tr>
                                    <td style="white-space:nowrap;">${formatDateID(c.txDate)}</td>
                                    <td>
                                      ${getCapitalRowBadge(c)}
                                      ${c.borrowerName ? `<div style="font-size:11px;color:var(--muted);margin-top:3px;">Peminjam: <strong>${escapeHTML(c.borrowerName)}</strong></div>` : ''}
                                      ${
                                        extraCap > 0
                                          ? `<div style="font-size:11px;color:var(--muted);margin-top:2px;">Pinjaman ${formatIDR(c.loanRepaymentAmount)} + Modal ${formatIDR(extraCap)}</div>`
                                          : ''
                                      }
                                    </td>
                                    <td><strong>${escapeHTML(accName(c.accountId))}</strong></td>
                                    <td>${escapeHTML(c.notes || '-')}</td>
                                    <td class="num" style="font-weight:700;color:${c.direction === 'IN' ? 'var(--success)' : 'var(--danger)'};">${c.direction === 'IN' ? '+' : '-'}${formatIDR(c.amount)}</td>
                                    <td class="col-actions">
                                      <div class="action-group">
                                        <button type="button" class="act-btn act-icon act-edit" data-cap-edit="${c.id}" title="Edit">${icon('edit', 14)}</button>
                                        <button type="button" class="act-btn act-icon act-danger" data-cap-del="${c.id}" title="Hapus">${icon('trash', 14)}</button>
                                      </div>
                                    </td>
                                  </tr>`;
                                })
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

  container.querySelectorAll('[data-cap-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      capFilter = btn.dataset.capFilter || 'ALL';
      capPage = 1;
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
  container.querySelector('#btn-quick-loan')?.addEventListener('click', () =>
    openCapitalTxModal(engine, accounts, { defaultTxType: 'DRAWING', defaultDrawCategory: 'LOAN' })
  );
  container.querySelector('#btn-loan-borrow')?.addEventListener('click', () =>
    openCapitalTxModal(engine, accounts, { defaultTxType: 'DRAWING', defaultDrawCategory: 'LOAN' })
  );
  container.querySelector('#btn-loan-repay')?.addEventListener('click', () =>
    openCapitalTxModal(engine, accounts, {
      defaultTxType: 'INJECTION',
      defaultRepayFull: true,
    })
  );

  container.querySelectorAll('[data-cap-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditCapitalModal(btn.dataset.capEdit, engine, accounts));
  });
  container.querySelectorAll('[data-cap-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = engine.state.capitalTransactions.find((x) => x.id === btn.dataset.capDel);
      if (!c) return;
      openConfirmDialog({
        title: 'Hapus Transaksi Modal / Pinjaman?',
        message: `${getCapitalRowTypeLabel(c)} sebesar ${formatIDR(c.amount)} pada ${accName(c.accountId)} akan dihapus beserta jurnalnya.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteCapitalTransaction(c.id);
            showToast('Transaksi modal / pinjaman berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openCapitalTxModal(engine, accounts, opts = {}) {
  const loanSummary = engine.getLoanSummary();
  const hasRemainingLoan = loanSummary.remainingLoan > 0;
  const defaultTxType = opts.defaultTxType || 'INJECTION';
  const defaultDrawCategory = opts.defaultDrawCategory || 'PRIVE';
  const defaultAmountStr =
    opts.defaultRepayFull && hasRemainingLoan ? formatIDRInput(loanSummary.remainingLoan) : '';

  openModal({
    title: 'Setoran Modal, Prive, Pinjaman & Penyesuaian Saldo',
    bodyHTML: `
      <div class="alert alert-info">
        ${icon('shield', 16)}
        <div>Setoran modal <em>bukan</em> omzet, dan prive/pinjaman <em>bukan</em> biaya operasional. Pinjaman saldo otomatis terakumulasi hingga dilunasi saat setoran modal.</div>
      </div>
      <form id="capital-tx-form" class="form-grid">
        <div class="form-field">
          <label>Jenis Transaksi <span class="req">*</span></label>
          <select class="input" name="txType" id="cap-tx-type" required>
            <option value="INJECTION" ${defaultTxType === 'INJECTION' ? 'selected' : ''}>Setoran Modal / Balikin Pinjaman (+)</option>
            <option value="DRAWING" ${defaultTxType === 'DRAWING' ? 'selected' : ''}>Penarikan Modal / Prive / Pinjam (-)</option>
            <option value="ADJUSTMENT_IN" ${defaultTxType === 'ADJUSTMENT_IN' ? 'selected' : ''}>Penyesuaian Saldo Tambah (+)</option>
            <option value="ADJUSTMENT_OUT" ${defaultTxType === 'ADJUSTMENT_OUT' ? 'selected' : ''}>Penyesuaian Saldo Kurang (-)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="txDate" value="${todayWIB()}" required />
        </div>

        <div class="form-field full" id="cap-draw-category-wrap" style="display:${defaultTxType === 'DRAWING' ? 'flex' : 'none'};">
          <label>Kategori Penarikan <span class="req">*</span></label>
          <select class="input" name="drawCategory" id="cap-draw-category">
            <option value="PRIVE" ${defaultDrawCategory !== 'LOAN' ? 'selected' : ''}>Prive / Penarikan Modal Biasa</option>
            <option value="LOAN" ${defaultDrawCategory === 'LOAN' ? 'selected' : ''}>Pinjaman dari Saldo Toko (Akumulasi &amp; Wajib Dikembalikan)</option>
          </select>
        </div>

        <div class="form-field full" id="cap-borrower-wrap" style="display:${defaultTxType === 'DRAWING' && defaultDrawCategory === 'LOAN' ? 'flex' : 'none'};">
          <label>Nama Peminjam (Opsional)</label>
          <input class="input" name="borrowerName" placeholder="Contoh: Owner / Nama Peminjam" />
          <div id="cap-loan-preview-box" style="margin-top:6px;padding:9px 12px;border-radius:9px;background:#FFF7ED;border:1px solid #FDBA74;color:#9A3412;font-size:12px;line-height:1.45;">
            Total pinjaman saat ini: <strong>${formatIDR(loanSummary.totalBorrowed)}</strong> · Sisa belum dibayar: <strong>${formatIDR(loanSummary.remainingLoan)}</strong>
          </div>
        </div>

        <div class="form-field full" id="cap-repay-wrap" style="display:${defaultTxType === 'INJECTION' && hasRemainingLoan ? 'flex' : 'none'};">
          <div style="padding:12px 14px;border-radius:10px;background:#EFF6FF;border:1px solid #93C5FD;">
            <div style="font-size:12px;color:#1E40AF;margin-bottom:8px;line-height:1.45;">
              <strong>Pinjaman Saldo Belum Lunas:</strong> Total pinjaman <strong>${formatIDR(loanSummary.totalBorrowed)}</strong> · Sudah dibayar <strong>${formatIDR(loanSummary.totalRepaid)}</strong> · Sisa belum dibayar <strong style="color:#B91C1C;">${formatIDR(loanSummary.remainingLoan)}</strong>.
            </div>
            <label style="display:flex;align-items:flex-start;gap:9px;cursor:pointer;font-weight:700;font-size:13px;color:#0F172A;">
              <input type="checkbox" name="isLoanRepayment" id="cap-repay-check" value="1" checked style="margin-top:2px;width:16px;height:16px;accent-color:var(--primary);" />
              <span>Balikin / Bayar Pinjaman ke Saldo Toko <span class="req">*</span></span>
            </label>
            <div id="cap-repay-live-hint" style="margin-top:6px;font-size:12px;color:#1E3A8A;line-height:1.45;">
              Wajib diceklis selama masih ada sisa pinjaman ke saldo toko.
            </div>
          </div>
        </div>

        <div class="form-field">
          <label>Akun Kas / Rekening <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === selectedAccountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <label style="margin:0;">Nominal (IDR) <span class="req">*</span></label>
            ${
              hasRemainingLoan
                ? `<button type="button" id="btn-fill-loan-lunas" style="display:${defaultTxType === 'INJECTION' ? 'inline-block' : 'none'};border:none;background:transparent;color:var(--primary);font-size:11.5px;font-weight:700;cursor:pointer;padding:0;text-decoration:underline;">Isi Lunas (${formatIDR(loanSummary.remainingLoan)})</button>`
                : ''
            }
          </div>
          <input class="input num" name="amount" id="cap-amount-input" inputmode="numeric" value="${defaultAmountStr}" placeholder="Contoh: 10.000.000" required />
        </div>
        <div class="form-field full">
          <label>Keterangan / Alasan Rekonsiliasi <span class="req">*</span></label>
          <input class="input" name="notes" id="cap-notes-input" placeholder="Wajib diisi untuk audit log" required />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="capital-tx-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      const txTypeSel = panel.querySelector('#cap-tx-type');
      const drawCatWrap = panel.querySelector('#cap-draw-category-wrap');
      const drawCatSel = panel.querySelector('#cap-draw-category');
      const borrowerWrap = panel.querySelector('#cap-borrower-wrap');
      const loanPreviewBox = panel.querySelector('#cap-loan-preview-box');
      const repayWrap = panel.querySelector('#cap-repay-wrap');
      const repayCheck = panel.querySelector('#cap-repay-check');
      const repayLiveHint = panel.querySelector('#cap-repay-live-hint');
      const amountInput = panel.querySelector('#cap-amount-input');
      const fillLunasBtn = panel.querySelector('#btn-fill-loan-lunas');

      const updateDynamicUI = () => {
        const t = txTypeSel.value;
        const isDraw = t === 'DRAWING';
        const isLoan = isDraw && drawCatSel.value === 'LOAN';
        const isInj = t === 'INJECTION';
        const amt = parseIDR(amountInput?.value || 0);

        if (drawCatWrap) drawCatWrap.style.display = isDraw ? 'flex' : 'none';
        if (borrowerWrap) borrowerWrap.style.display = isLoan ? 'flex' : 'none';
        if (repayWrap) repayWrap.style.display = isInj && hasRemainingLoan ? 'flex' : 'none';
        if (fillLunasBtn) fillLunasBtn.style.display = isInj && hasRemainingLoan ? 'inline-block' : 'none';

        if (isLoan && loanPreviewBox) {
          const nextTotal = loanSummary.totalBorrowed + amt;
          const nextRemain = loanSummary.remainingLoan + amt;
          loanPreviewBox.innerHTML = amt > 0
            ? `Akumulasi total pinjaman menjadi <strong>${formatIDR(nextTotal)}</strong> · Sisa belum dibayar menjadi <strong style="color:#B91C1C;">${formatIDR(nextRemain)}</strong>.`
            : `Total pinjaman saat ini: <strong>${formatIDR(loanSummary.totalBorrowed)}</strong> · Sisa belum dibayar: <strong>${formatIDR(loanSummary.remainingLoan)}</strong>.`;
        }

        if (isInj && hasRemainingLoan && repayLiveHint) {
          if (amt <= 0) {
            repayLiveHint.innerHTML = 'Wajib diceklis selama masih ada sisa pinjaman ke saldo toko.';
          } else if (amt < loanSummary.remainingLoan) {
            const sisa = loanSummary.remainingLoan - amt;
            repayLiveHint.innerHTML = `Mengurangi pinjaman <strong>${formatIDR(amt)}</strong> · Sisa belum dibayar menjadi <strong>${formatIDR(sisa)}</strong>.`;
          } else if (amt === loanSummary.remainingLoan) {
            repayLiveHint.innerHTML = `<strong style="color:#15803D;">Pinjaman LUNAS (${formatIDR(amt)})!</strong> Sisa belum dibayar menjadi <strong>Rp0</strong>.`;
          } else {
            const extra = amt - loanSummary.remainingLoan;
            repayLiveHint.innerHTML = `<strong style="color:#15803D;">Melunasi sisa pinjaman ${formatIDR(loanSummary.remainingLoan)} (LUNAS)</strong> + Setoran Modal tambahan <strong>${formatIDR(extra)}</strong>.`;
          }
        }
      };

      txTypeSel?.addEventListener('change', updateDynamicUI);
      drawCatSel?.addEventListener('change', updateDynamicUI);
      amountInput?.addEventListener('input', updateDynamicUI);
      fillLunasBtn?.addEventListener('click', () => {
        if (amountInput) {
          amountInput.value = formatIDRInput(loanSummary.remainingLoan);
          updateDynamicUI();
        }
      });
      updateDynamicUI();

      panel.querySelector('#capital-tx-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const txType = fd.get('txType');
        const isLoan = txType === 'DRAWING' && fd.get('drawCategory') === 'LOAN';
        const isLoanRepayment = txType === 'INJECTION' && hasRemainingLoan && Boolean(repayCheck?.checked);
        const borrowerName = String(fd.get('borrowerName') || '').trim();
        const amount = parseIDR(fd.get('amount'));
        const acc = accounts.find((a) => a.id === fd.get('accountId'));

        if (txType === 'INJECTION' && hasRemainingLoan && !isLoanRepayment) {
          showToast(
            `Masih ada sisa pinjaman ${formatIDR(loanSummary.remainingLoan)}. Wajib ceklis "Balikin Pinjaman" saat menyetor modal!`,
            'error'
          );
          repayCheck?.focus();
          return;
        }

        const previewRows = [
          {
            label: 'Jenis Transaksi',
            value: isLoan
              ? 'Pinjaman dari Saldo Toko (-)'
              : isLoanRepayment
                ? 'Setoran Modal / Balikin Pinjaman (+)'
                : CAP_LABELS[txType] || txType,
          },
          { label: 'Tanggal', value: formatDateID(fd.get('txDate')) },
          { label: 'Akun Kas / Rekening', value: acc?.name || '-' },
          ...(isLoan && borrowerName ? [{ label: 'Peminjam', value: borrowerName }] : []),
          { label: 'Nominal', value: formatIDR(amount), num: true, highlight: true },
        ];

        if (isLoan) {
          previewRows.push({
            label: 'Total Akumulasi Pinjam Baru',
            value: formatIDR(loanSummary.totalBorrowed + amount),
            num: true,
          });
          previewRows.push({
            label: 'Sisa Belum Dibayar Baru',
            value: formatIDR(loanSummary.remainingLoan + amount),
            num: true,
          });
        } else if (isLoanRepayment) {
          const applied = Math.min(amount, loanSummary.remainingLoan);
          const extra = amount - applied;
          previewRows.push({ label: 'Pengembalian Pinjaman', value: formatIDR(applied), num: true });
          if (extra > 0) {
            previewRows.push({ label: 'Setoran Modal Tambahan', value: formatIDR(extra), num: true });
          }
          previewRows.push({
            label: 'Sisa Belum Dibayar Setelah Ini',
            value: formatIDR(Math.max(0, loanSummary.remainingLoan - applied)),
            num: true,
          });
        }
        previewRows.push({ label: 'Keterangan', value: fd.get('notes') || '-' });

        openSavePreviewModal({
          title: isLoan
            ? 'Pratinjau Pinjaman Saldo Toko'
            : isLoanRepayment
              ? 'Pratinjau Pengembalian Pinjaman'
              : 'Pratinjau Transaksi Modal / Penyesuaian',
          rows: previewRows,
          onConfirm: () => {
            try {
              engine.recordCapitalTransaction({
                accountId: fd.get('accountId'),
                txType,
                txDate: fd.get('txDate'),
                amount,
                notes: fd.get('notes'),
                isLoan,
                borrowerName,
                isLoanRepayment,
              });
              closeModal();
              showToast(
                isLoan
                  ? 'Pinjaman dari saldo toko berhasil dicatat ke akumulasi pinjaman'
                  : isLoanRepayment
                    ? 'Pengembalian pinjaman ke saldo toko berhasil dicatat'
                    : 'Transaksi modal / penyesuaian berhasil dicatat'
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

function openEditCapitalModal(txId, engine, accounts) {
  const tx = engine.state.capitalTransactions.find((c) => c.id === txId);
  if (!tx) return;
  openModal({
    title: 'Edit Transaksi Modal / Pinjaman / Penyesuaian',
    bodyHTML: `
      <form id="edit-cap-form" class="form-grid">
        <div class="form-field">
          <label>Jenis Transaksi</label>
          <select class="input" name="txType" id="edit-cap-type">
            <option value="OPENING" ${tx.txType === 'OPENING' ? 'selected' : ''}>Saldo Awal (+)</option>
            <option value="INJECTION" ${tx.txType === 'INJECTION' ? 'selected' : ''}>Setoran Modal / Balikin Pinjaman (+)</option>
            <option value="DRAWING" ${tx.txType === 'DRAWING' ? 'selected' : ''}>Prive / Penarikan / Pinjam (-)</option>
            <option value="ADJUSTMENT_IN" ${tx.txType === 'ADJUSTMENT_IN' ? 'selected' : ''}>Penyesuaian Tambah (+)</option>
            <option value="ADJUSTMENT_OUT" ${tx.txType === 'ADJUSTMENT_OUT' ? 'selected' : ''}>Penyesuaian Kurang (-)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="txDate" value="${tx.txDate}" required />
        </div>
        <div class="form-field full" id="edit-draw-cat-wrap" style="display:${tx.txType === 'DRAWING' ? 'flex' : 'none'};">
          <label>Kategori Penarikan</label>
          <select class="input" name="drawCategory" id="edit-draw-cat">
            <option value="PRIVE" ${!tx.isLoan ? 'selected' : ''}>Prive / Penarikan Modal Biasa</option>
            <option value="LOAN" ${tx.isLoan ? 'selected' : ''}>Pinjaman dari Saldo Toko (Wajib Dikembalikan)</option>
          </select>
        </div>
        <div class="form-field full" id="edit-borrower-wrap" style="display:${tx.txType === 'DRAWING' && tx.isLoan ? 'flex' : 'none'};">
          <label>Nama Peminjam (Opsional)</label>
          <input class="input" name="borrowerName" value="${escapeHTML(tx.borrowerName || '')}" placeholder="Nama peminjam" />
        </div>
        <div class="form-field full" id="edit-repay-wrap" style="display:${tx.txType === 'INJECTION' ? 'flex' : 'none'};">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
            <input type="checkbox" name="isLoanRepayment" value="1" ${tx.isLoanRepayment ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--primary);" />
            <span>Tandai sebagai Pengembalian / Balikin Pinjaman Saldo Toko</span>
          </label>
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
      const typeSel = panel.querySelector('#edit-cap-type');
      const drawCatWrap = panel.querySelector('#edit-draw-cat-wrap');
      const drawCatSel = panel.querySelector('#edit-draw-cat');
      const borrowerWrap = panel.querySelector('#edit-borrower-wrap');
      const repayWrap = panel.querySelector('#edit-repay-wrap');
      const syncEditFields = () => {
        const isDraw = typeSel.value === 'DRAWING';
        const isLoan = isDraw && drawCatSel.value === 'LOAN';
        if (drawCatWrap) drawCatWrap.style.display = isDraw ? 'flex' : 'none';
        if (borrowerWrap) borrowerWrap.style.display = isLoan ? 'flex' : 'none';
        if (repayWrap) repayWrap.style.display = typeSel.value === 'INJECTION' ? 'flex' : 'none';
      };
      typeSel?.addEventListener('change', syncEditFields);
      drawCatSel?.addEventListener('change', syncEditFields);

      panel.querySelector('#edit-cap-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const nextType = fd.get('txType');
        try {
          engine.updateCapitalTransaction(tx.id, {
            txType: nextType,
            txDate: fd.get('txDate'),
            accountId: fd.get('accountId'),
            amount: parseIDR(fd.get('amount')),
            notes: fd.get('notes'),
            isLoan: nextType === 'DRAWING' && fd.get('drawCategory') === 'LOAN',
            borrowerName: fd.get('borrowerName'),
            isLoanRepayment: nextType === 'INJECTION' && fd.get('isLoanRepayment') === '1',
          });
          closeModal();
          showToast('Transaksi modal / pinjaman diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}
