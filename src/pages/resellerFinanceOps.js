// Reseller Separate Finance Pages:
// 1. Kas & Rekening Reseller (terpisah 100% dari Kas & Rekening Toko)
// 2. Mutasi Saldo Antar Rekening Reseller
// 3. Pengaturan Reseller (Kelola Akun Kas & Rekening Reseller + Master PJ / Tipper / Supplier)

import { addDays, escapeHTML, formatDateID, formatIDR, formatIDRInput, parseIDR, todayWIB } from '../utils/format.js';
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

const TYPE_LABELS = {
  cash: 'Kas Reseller',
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
  INJECTION: 'Setoran Modal',
  DRAWING: 'Prive / Tarik',
  PINJAMAN: 'Pinjaman Saldo',
  BALIKIN_PINJAMAN: 'Balikin Pinjaman',
  ADJUSTMENT_IN: 'Penyesuaian (+)',
  ADJUSTMENT_OUT: 'Penyesuaian (-)',
  MUTASI_MASUK: 'Mutasi Masuk',
  MUTASI_KELUAR: 'Mutasi Keluar',
  PENJUALAN: 'Penjualan',
  BAYAR_UTANG: 'Bayar Utang',
  BIAYA_ONGKIR: 'Biaya Ongkir',
  PENGELUARAN: 'Pengeluaran',
  TARIK_UNTUNG: 'Tarik Untung',
};

const accView = {
  selectedAccountId: null,
  dateFrom: addDays(todayWIB(), -30),
  dateTo: todayWIB(),
  stmtPage: 1,
  capPage: 1,
  capFilter: 'ALL', // 'ALL' | 'LOAN' | 'CAPITAL'
};
const stmtSort = { key: 'date', dir: 'desc' };

const trfView = {
  dateFrom: '',
  dateTo: '',
  page: 1,
};
const trfSort = { key: 'date', dir: 'desc' };

const setView = {
  tab: 'accounts', // 'accounts' | 'masters'
};

function getCapBadge(c) {
  if (c.txType === 'DRAWING' && c.isLoan) {
    return '<span class="badge badge-danger">Pinjaman Saldo (-)</span>';
  }
  if (c.txType === 'INJECTION' && c.isLoanRepayment) {
    return '<span class="badge badge-info">Balikin Pinjaman (+)</span>';
  }
  return `<span class="badge ${c.direction === 'IN' ? 'badge-success' : 'badge-warning'}">${escapeHTML(CAP_LABELS[c.txType] || c.txType)}</span>`;
}

function getCapTypeLabel(c) {
  if (c.txType === 'DRAWING' && c.isLoan) return 'Pinjaman dari Saldo Reseller (-)';
  if (c.txType === 'INJECTION' && c.isLoanRepayment) return 'Setoran Modal / Balikin Pinjaman (+)';
  return CAP_LABELS[c.txType] || c.txType;
}

// ============================================================================
// SHARED MODAL: TAMBAH / EDIT AKUN KAS & REKENING RESELLER
// ============================================================================
export function openAddResellerAccountModal(engine) {
  openModal({
    title: 'Tambah Akun Kas & Rekening Reseller',
    size: 'sm',
    bodyHTML: `
      <div class="alert alert-info" style="margin-bottom:12px;">
        ${icon('shield', 15)}
        <div>Akun ini khusus untuk keuangan <strong>Workspace Reseller</strong> dan terpisah sepenuhnya dari Kas &amp; Rekening Toko.</div>
      </div>
      <form id="rsl-add-acc-form" class="form-grid">
        <div class="form-field full">
          <label>Nama Akun / Rekening <span class="req">*</span></label>
          <input class="input" name="name" placeholder="Contoh: BCA Reseller / Kas Reseller / DANA Reseller" required />
        </div>
        <div class="form-field full">
          <label>Jenis Akun</label>
          <select class="input" name="type">
            <option value="main_bank">Rekening Utama</option>
            <option value="bank" selected>Rekening Bank</option>
            <option value="cash">Kas Reseller (Tunai)</option>
            <option value="ewallet">E-Wallet (DANA / OVO / GoPay)</option>
            <option value="other">Lainnya</option>
          </select>
        </div>
        <div class="form-field">
          <label>Saldo Awal (IDR)</label>
          <input class="input num" name="openingBalance" inputmode="numeric" value="0" placeholder="0" />
        </div>
        <div class="form-field">
          <label>Tanggal Saldo Awal</label>
          <input class="input" type="date" name="openingDate" value="${todayWIB()}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-add-acc-form" class="btn btn-primary">${icon('plus', 14)} Tambah Rekening</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#rsl-add-acc-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const acc = engine.addResellerAccount({
            name: fd.get('name'),
            type: fd.get('type'),
            openingBalance: parseIDR(fd.get('openingBalance')),
            openingDate: fd.get('openingDate') || todayWIB(),
          });
          accView.selectedAccountId = acc.id;
          closeModal();
          showToast(`Rekening Reseller "${acc.name}" berhasil ditambahkan`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditResellerAccountModal(accId, engine) {
  const a = (engine.state.resellerAccounts || []).find((x) => x.id === accId);
  if (!a) return;
  openModal({
    title: `Edit Rekening Reseller - ${a.name}`,
    size: 'sm',
    bodyHTML: `
      <form id="rsl-edit-acc-form" class="form-grid">
        <div class="form-field full">
          <label>Nama Akun <span class="req">*</span></label>
          <input class="input" name="name" value="${escapeHTML(a.name)}" required />
        </div>
        <div class="form-field full">
          <label>Jenis Akun</label>
          <select class="input" name="type">
            <option value="main_bank" ${a.type === 'main_bank' ? 'selected' : ''}>Rekening Utama</option>
            <option value="bank" ${a.type === 'bank' ? 'selected' : ''}>Rekening Bank</option>
            <option value="cash" ${a.type === 'cash' ? 'selected' : ''}>Kas Reseller (Tunai)</option>
            <option value="ewallet" ${a.type === 'ewallet' ? 'selected' : ''}>E-Wallet</option>
            <option value="other" ${a.type === 'other' ? 'selected' : ''}>Lainnya</option>
          </select>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-edit-acc-form" class="btn btn-primary">Simpan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#rsl-edit-acc-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateResellerAccount(a.id, { name: fd.get('name'), type: fd.get('type') });
          closeModal();
          showToast('Rekening Reseller diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ============================================================================
// 1. KAS & REKENING RESELLER
// ============================================================================
export function renderResellerAccountsPage(container, ctx) {
  const { engine, navigate } = ctx;
  const accounts = (engine.state.resellerAccounts || []).filter((a) => a.isActive);

  if (!accView.selectedAccountId || !accounts.some((a) => a.id === accView.selectedAccountId)) {
    accView.selectedAccountId = accounts[0]?.id || null;
  }

  const totalCash = accounts.reduce((s, a) => s + engine.getResellerAccountBalance(a.id, accView.dateTo || null), 0);
  const selectedAccount = accounts.find((a) => a.id === accView.selectedAccountId) || null;
  const statement = selectedAccount
    ? engine.getResellerAccountStatement(selectedAccount.id, accView.dateFrom || null, accView.dateTo || null)
    : null;
  const accName = (id) => (engine.state.resellerAccounts || []).find((a) => a.id === id)?.name || '-';

  const loanSummary = engine.getResellerLoanSummary();
  const allCapList = [...(engine.state.resellerCapitalTransactions || [])].sort(
    (a, b) => (b.txDate || '').localeCompare(a.txDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  const loanTxCount = allCapList.filter((c) => c.isLoan || c.isLoanRepayment).length;
  const capList = allCapList.filter((c) => {
    if (accView.capFilter === 'LOAN') return Boolean(c.isLoan || c.isLoanRepayment);
    if (accView.capFilter === 'CAPITAL') return !c.isLoan && !c.isLoanRepayment;
    return true;
  });

  const sortedStmtRows = sortRowsBy(statement?.rows || [], stmtSort, (r, k) => {
    if (k === 'amount') return r.debit || r.credit;
    return `${r.date}_${r.createdAt || ''}`;
  });
  const stmtPg = paginateList(sortedStmtRows, accView.stmtPage, 10);
  accView.stmtPage = stmtPg.page;
  const capPg = paginateList(capList, accView.capPage, 10);
  accView.capPage = capPg.page;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
      <div>
        <div style="font-size:12.5px;color:var(--muted);">Total Saldo Kas &amp; Rekening Reseller Aktif ${accView.dateTo ? `(per ${formatDateID(accView.dateTo)})` : ''} · Terpisah dari Keuangan Toko</div>
        <div class="kpi-value num" style="font-size:26px;">${formatIDR(totalCash)}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary" id="rsl-btn-add-acc">${icon('plus', 15)} Tambah Rekening</button>
        ${
          accounts.length > 0
            ? `<button type="button" class="btn btn-secondary" id="rsl-btn-quick-loan">${icon('wallet', 15)} Pinjam dari Saldo</button>
               <button type="button" class="btn btn-primary" id="rsl-btn-capital-tx">${icon('plus', 15)} Setoran Modal / Prive / Penyesuaian</button>`
            : ''
        }
      </div>
    </div>

    ${
      accounts.length === 0
        ? `<div class="card">
            <div class="card-body" style="text-align:center;padding:36px 20px;">
              ${emptyStateHTML(
                'Belum ada Kas & Rekening khusus Reseller',
                'Tambahkan rekening bank, kas tunai, atau e-wallet khusus Workspace Reseller agar pencatatan keuangan Reseller terpisah sepenuhnya dari Toko.',
                'wallet'
              )}
              <div style="display:flex;justify-content:center;gap:8px;margin-top:8px;">
                <button type="button" class="btn btn-primary" id="rsl-empty-add-acc">${icon('plus', 15)} Tambah Rekening Reseller Pertama</button>
                <button type="button" class="btn btn-secondary" id="rsl-empty-goto-set">${icon('settings', 15)} Buka Pengaturan Reseller</button>
              </div>
            </div>
          </div>`
        : `<div class="kpi-grid cols-4" style="margin-bottom:20px;">
            ${accounts
              .map((a) => {
                const bal = engine.getResellerAccountBalance(a.id, accView.dateTo || null);
                const isNeg = bal < 0;
                const active = a.id === accView.selectedAccountId;
                return `
                  <div class="kpi-card" data-rsl-select-acc="${a.id}" style="cursor:pointer;border-color:${active ? 'var(--primary)' : 'var(--border)'};box-shadow:${active ? '0 0 0 2px rgba(18,87,227,0.18)' : 'var(--shadow-sm)'};">
                    <div class="kpi-top">
                      <span class="kpi-label">${escapeHTML(TYPE_LABELS[a.type] || a.type)}</span>
                      <span class="kpi-icon ${isNeg ? 'danger' : 'success'}">${icon('wallet', 15)}</span>
                    </div>
                    <div style="font-weight:700;font-size:14px;">${escapeHTML(a.name)}</div>
                    <div class="kpi-value num ${isNeg ? 'danger' : ''}">${formatIDR(bal)}</div>
                    <div class="kpi-sub">Keuangan Reseller</div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="card" style="margin-bottom:20px;border-color:${loanSummary.remainingLoan > 0 ? '#FDBA74' : 'var(--border)'};">
            <div class="card-header">
              <div>
                <div class="card-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  Akumulasi Pinjaman ke Saldo Reseller
                  ${
                    loanSummary.remainingLoan > 0
                      ? `<span class="badge badge-danger">Sisa Belum Dibayar: ${formatIDR(loanSummary.remainingLoan)}</span>`
                      : loanSummary.totalBorrowed > 0
                        ? `<span class="badge badge-success">LUNAS</span>`
                        : `<span class="badge badge-neutral">Belum Ada Pinjaman</span>`
                  }
                </div>
                <div class="card-desc">Pinjaman khusus saldo Reseller (terpisah dari Pinjaman Saldo Toko).</div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" id="rsl-btn-loan-borrow">${icon('plus', 14)} Catat Pinjaman</button>
                ${
                  loanSummary.remainingLoan > 0
                    ? `<button type="button" class="btn btn-primary btn-sm" id="rsl-btn-loan-repay">${icon('checkCircle', 14)} Balikin Pinjaman</button>`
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
                  <div class="kpi-sub">${loanSummary.remainingLoan > 0 ? 'Wajib diceklis saat menambah setoran modal' : 'Tidak ada tunggakan pinjaman'}</div>
                </div>
              </div>
              ${
                loanSummary.totalBorrowed > 0
                  ? `<div>
                      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:5px;">
                        <span>Progres Pengembalian Pinjaman</span>
                        <strong class="num">${loanSummary.progressPct}%</strong>
                      </div>
                      <div style="height:8px;border-radius:999px;background:var(--border);overflow:hidden;">
                        <div style="height:100%;width:${loanSummary.progressPct}%;background:${loanSummary.remainingLoan === 0 ? 'var(--success)' : 'var(--primary)'};"></div>
                      </div>
                    </div>`
                  : ''
              }
            </div>
          </div>

          <div class="card" style="margin-bottom:20px;">
            <div class="card-header" style="flex-wrap:wrap;gap:10px;">
              <div>
                <div class="card-title">Buku Mutasi Reseller: ${escapeHTML(selectedAccount?.name || '-')}</div>
                <div class="card-desc">Semua arus masuk-keluar pada rekening Reseller ini</div>
              </div>
              <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
                <div class="rsl-date-bar">
                  ${icon('calendar', 14)}
                  <input type="date" id="rsl-acc-from" value="${escapeHTML(accView.dateFrom)}" aria-label="Dari tanggal" />
                  <span>s/d</span>
                  <input type="date" id="rsl-acc-to" value="${escapeHTML(accView.dateTo)}" aria-label="Sampai tanggal" />
                  ${
                    accView.dateFrom || accView.dateTo
                      ? `<button type="button" id="rsl-acc-date-clear" title="Semua tanggal" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
                      : ''
                  }
                </div>
                <div style="display:flex;gap:12px;font-size:12.5px;flex-wrap:wrap;">
                  <span>Awal: <strong class="num">${formatIDR(statement.openingBalance)}</strong></span>
                  <span>Masuk: <strong class="num" style="color:var(--success);">+${formatIDR(statement.totalIn)}</strong></span>
                  <span>Keluar: <strong class="num" style="color:var(--danger);">-${formatIDR(statement.totalOut)}</strong></span>
                  <span>Akhir: <strong class="num">${formatIDR(statement.closingBalance)}</strong></span>
                </div>
              </div>
            </div>
            ${
              statement.rows.length === 0
                ? emptyStateHTML('Belum ada mutasi pada periode ini', 'Penjualan, bayar utang, pengeluaran, mutasi saldo, atau modal pada rekening ini akan muncul otomatis di sini.', 'wallet')
                : `<div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          ${renderSortHeader('Tanggal', 'date', stmtSort)}
                          <th>Aliran &amp; Rekening</th>
                          <th>Jenis</th>
                          <th>Keterangan</th>
                          <th class="num">Masuk</th>
                          <th class="num">Keluar</th>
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
                                  <span class="badge ${r.flowDirection === 'MASUK' ? 'badge-success' : 'badge-danger'}">${r.flowDirection}</span>
                                  <strong style="font-size:12.5px;">${escapeHTML(r.channelLabel)}</strong>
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
                  ${renderPaginationBar(stmtPg, { idPrefix: 'rsl-stmt-pg', itemLabel: 'mutasi' })}`
            }
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Riwayat Modal, Prive, Pinjaman &amp; Penyesuaian Saldo Reseller (${capList.length})</div>
                <div class="card-desc">Bisa diedit atau dihapus untuk koreksi saldo awal, pinjaman, atau setoran modal Reseller.</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm ${accView.capFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}" data-rsl-cap-filter="ALL">Semua (${allCapList.length})</button>
                <button type="button" class="btn btn-sm ${accView.capFilter === 'LOAN' ? 'btn-primary' : 'btn-secondary'}" data-rsl-cap-filter="LOAN">Pinjaman &amp; Balikin (${loanTxCount})</button>
                <button type="button" class="btn btn-sm ${accView.capFilter === 'CAPITAL' ? 'btn-primary' : 'btn-secondary'}" data-rsl-cap-filter="CAPITAL">Modal &amp; Prive (${allCapList.length - loanTxCount})</button>
              </div>
            </div>
            ${
              capList.length === 0
                ? emptyStateHTML('Belum ada transaksi pada filter ini', 'Catat setoran modal, pinjaman saldo, prive, atau penyesuaian lewat tombol di atas.', 'wallet')
                : `<div class="table-wrap">
                    <table>
                      <thead><tr><th>Tanggal</th><th>Jenis</th><th>Rekening Reseller</th><th>Keterangan</th><th class="num">Nominal</th><th class="col-actions">Aksi</th></tr></thead>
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
                                ${getCapBadge(c)}
                                ${c.borrowerName ? `<div style="font-size:11px;color:var(--muted);margin-top:3px;">Peminjam: <strong>${escapeHTML(c.borrowerName)}</strong></div>` : ''}
                                ${extraCap > 0 ? `<div style="font-size:11px;color:var(--muted);margin-top:2px;">Pinjaman ${formatIDR(c.loanRepaymentAmount)} + Modal ${formatIDR(extraCap)}</div>` : ''}
                              </td>
                              <td><strong>${escapeHTML(accName(c.accountId))}</strong></td>
                              <td>${escapeHTML(c.notes || '-')}</td>
                              <td class="num" style="font-weight:700;color:${c.direction === 'IN' ? 'var(--success)' : 'var(--danger)'};">${c.direction === 'IN' ? '+' : '-'}${formatIDR(c.amount)}</td>
                              <td class="col-actions">
                                <div class="action-group">
                                  <button type="button" class="act-btn act-icon act-edit" data-rsl-cap-edit="${c.id}" title="Edit">${icon('edit', 14)}</button>
                                  <button type="button" class="act-btn act-icon act-danger" data-rsl-cap-del="${c.id}" title="Hapus">${icon('trash', 14)}</button>
                                </div>
                              </td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                  ${renderPaginationBar(capPg, { idPrefix: 'rsl-cap-pg', itemLabel: 'transaksi modal' })}`
            }
          </div>`
    }
  `;

  container.querySelector('#rsl-btn-add-acc')?.addEventListener('click', () => openAddResellerAccountModal(engine));
  container.querySelector('#rsl-empty-add-acc')?.addEventListener('click', () => openAddResellerAccountModal(engine));
  container.querySelector('#rsl-empty-goto-set')?.addEventListener('click', () => navigate('reseller', 'settings'));

  container.querySelectorAll('[data-rsl-select-acc]').forEach((card) => {
    card.addEventListener('click', () => {
      accView.selectedAccountId = card.dataset.rslSelectAcc;
      accView.stmtPage = 1;
      renderResellerAccountsPage(container, ctx);
    });
  });

  container.querySelector('#rsl-acc-from')?.addEventListener('change', (e) => {
    accView.dateFrom = e.target.value;
    accView.stmtPage = 1;
    renderResellerAccountsPage(container, ctx);
  });
  container.querySelector('#rsl-acc-to')?.addEventListener('change', (e) => {
    accView.dateTo = e.target.value;
    accView.stmtPage = 1;
    renderResellerAccountsPage(container, ctx);
  });
  container.querySelector('#rsl-acc-date-clear')?.addEventListener('click', () => {
    accView.dateFrom = '';
    accView.dateTo = '';
    accView.stmtPage = 1;
    renderResellerAccountsPage(container, ctx);
  });

  container.querySelectorAll('[data-rsl-cap-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      accView.capFilter = btn.dataset.rslCapFilter || 'ALL';
      accView.capPage = 1;
      renderResellerAccountsPage(container, ctx);
    });
  });

  bindSortHeaders(container, stmtSort, () => {
    accView.stmtPage = 1;
    renderResellerAccountsPage(container, ctx);
  });
  bindPaginationBar(container, 'rsl-stmt-pg', stmtPg, (nextPage) => {
    accView.stmtPage = nextPage;
    renderResellerAccountsPage(container, ctx);
  });
  bindPaginationBar(container, 'rsl-cap-pg', capPg, (nextPage) => {
    accView.capPage = nextPage;
    renderResellerAccountsPage(container, ctx);
  });

  container.querySelector('#rsl-btn-capital-tx')?.addEventListener('click', () => openResellerCapitalModal(engine, accounts));
  container.querySelector('#rsl-btn-quick-loan')?.addEventListener('click', () =>
    openResellerCapitalModal(engine, accounts, { defaultTxType: 'DRAWING', defaultDrawCategory: 'LOAN' })
  );
  container.querySelector('#rsl-btn-loan-borrow')?.addEventListener('click', () =>
    openResellerCapitalModal(engine, accounts, { defaultTxType: 'DRAWING', defaultDrawCategory: 'LOAN' })
  );
  container.querySelector('#rsl-btn-loan-repay')?.addEventListener('click', () =>
    openResellerCapitalModal(engine, accounts, { defaultTxType: 'INJECTION', defaultRepayFull: true })
  );

  container.querySelectorAll('[data-rsl-cap-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerCapitalModal(btn.dataset.rslCapEdit, engine, accounts));
  });
  container.querySelectorAll('[data-rsl-cap-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = (engine.state.resellerCapitalTransactions || []).find((x) => x.id === btn.dataset.rslCapDel);
      if (!c) return;
      openConfirmDialog({
        title: 'Hapus Transaksi Modal / Pinjaman Reseller?',
        message: `${getCapTypeLabel(c)} sebesar ${formatIDR(c.amount)} pada ${accName(c.accountId)} akan dihapus.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerCapitalTransaction(c.id);
            showToast('Transaksi modal Reseller berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openResellerCapitalModal(engine, accounts, opts = {}) {
  const loanSummary = engine.getResellerLoanSummary();
  const hasRemainingLoan = loanSummary.remainingLoan > 0;
  const defaultTxType = opts.defaultTxType || 'INJECTION';
  const defaultDrawCategory = opts.defaultDrawCategory || 'PRIVE';
  const defaultAmountStr = opts.defaultRepayFull && hasRemainingLoan ? formatIDRInput(loanSummary.remainingLoan) : '';

  openModal({
    title: 'Setoran Modal, Prive, Pinjaman & Penyesuaian Reseller',
    bodyHTML: `
      <form id="rsl-cap-form" class="form-grid">
        <div class="form-field">
          <label>Jenis Transaksi <span class="req">*</span></label>
          <select class="input" name="txType" id="rsl-cap-type" required>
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
        <div class="form-field full" id="rsl-draw-cat-wrap" style="display:${defaultTxType === 'DRAWING' ? 'flex' : 'none'};">
          <label>Kategori Penarikan <span class="req">*</span></label>
          <select class="input" name="drawCategory" id="rsl-draw-cat">
            <option value="PRIVE" ${defaultDrawCategory !== 'LOAN' ? 'selected' : ''}>Prive / Tarik Keuntungan Biasa</option>
            <option value="LOAN" ${defaultDrawCategory === 'LOAN' ? 'selected' : ''}>Pinjaman dari Saldo Reseller (Wajib Dikembalikan)</option>
          </select>
        </div>
        <div class="form-field full" id="rsl-borrower-wrap" style="display:${defaultTxType === 'DRAWING' && defaultDrawCategory === 'LOAN' ? 'flex' : 'none'};">
          <label>Nama Peminjam (Opsional)</label>
          <input class="input" name="borrowerName" placeholder="Contoh: Nama Peminjam" />
        </div>
        <div class="form-field full" id="rsl-repay-wrap" style="display:${defaultTxType === 'INJECTION' && hasRemainingLoan ? 'flex' : 'none'};">
          <div style="padding:12px 14px;border-radius:10px;background:#EFF6FF;border:1px solid #93C5FD;">
            <div style="font-size:12px;color:#1E40AF;margin-bottom:8px;">
              <strong>Pinjaman Saldo Reseller Belum Lunas:</strong> Sisa <strong style="color:#B91C1C;">${formatIDR(loanSummary.remainingLoan)}</strong>.
            </div>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;font-size:13px;">
              <input type="checkbox" name="isLoanRepayment" id="rsl-repay-check" value="1" checked style="width:16px;height:16px;accent-color:var(--primary);" />
              <span>Balikin / Bayar Pinjaman ke Saldo Reseller</span>
            </label>
          </div>
        </div>
        <div class="form-field">
          <label>Rekening Reseller <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === accView.selectedAccountId ? 'selected' : ''}>${escapeHTML(a.name)} (${formatIDR(engine.getResellerAccountBalance(a.id))})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <label style="margin:0;">Nominal (IDR) <span class="req">*</span></label>
            ${
              hasRemainingLoan
                ? `<button type="button" id="rsl-fill-lunas" style="display:${defaultTxType === 'INJECTION' ? 'inline-block' : 'none'};border:none;background:transparent;color:var(--primary);font-size:11.5px;font-weight:700;cursor:pointer;padding:0;text-decoration:underline;">Isi Lunas (${formatIDR(loanSummary.remainingLoan)})</button>`
                : ''
            }
          </div>
          <input class="input num" name="amount" id="rsl-cap-amt" inputmode="numeric" value="${defaultAmountStr}" placeholder="Contoh: 10.000.000" required />
        </div>
        <div class="form-field full">
          <label>Keterangan <span class="req">*</span></label>
          <input class="input" name="notes" placeholder="Catatan transaksi..." required />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-cap-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Transaksi</button>
    `,
    onMount: (panel) => {
      const typeSel = panel.querySelector('#rsl-cap-type');
      const drawWrap = panel.querySelector('#rsl-draw-cat-wrap');
      const drawSel = panel.querySelector('#rsl-draw-cat');
      const borWrap = panel.querySelector('#rsl-borrower-wrap');
      const repWrap = panel.querySelector('#rsl-repay-wrap');
      const fillBtn = panel.querySelector('#rsl-fill-lunas');
      const amtInp = panel.querySelector('#rsl-cap-amt');

      const sync = () => {
        const t = typeSel.value;
        const isDraw = t === 'DRAWING';
        const isLoan = isDraw && drawSel.value === 'LOAN';
        if (drawWrap) drawWrap.style.display = isDraw ? 'flex' : 'none';
        if (borWrap) borWrap.style.display = isLoan ? 'flex' : 'none';
        if (repWrap) repWrap.style.display = t === 'INJECTION' && hasRemainingLoan ? 'flex' : 'none';
        if (fillBtn) fillBtn.style.display = t === 'INJECTION' && hasRemainingLoan ? 'inline-block' : 'none';
      };
      typeSel?.addEventListener('change', sync);
      drawSel?.addEventListener('change', sync);
      fillBtn?.addEventListener('click', () => {
        if (amtInp) amtInp.value = formatIDRInput(loanSummary.remainingLoan);
      });

      panel.querySelector('#rsl-cap-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const txType = fd.get('txType');
        const amount = parseIDR(fd.get('amount'));
        try {
          engine.recordResellerCapitalTransaction({
            accountId: fd.get('accountId'),
            txType,
            txDate: fd.get('txDate'),
            amount,
            notes: fd.get('notes'),
            isLoan: txType === 'DRAWING' && fd.get('drawCategory') === 'LOAN',
            borrowerName: fd.get('borrowerName'),
            isLoanRepayment: txType === 'INJECTION' && fd.get('isLoanRepayment') === '1',
          });
          closeModal();
          showToast('Transaksi Kas & Rekening Reseller berhasil dicatat');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditResellerCapitalModal(txId, engine, accounts) {
  const tx = (engine.state.resellerCapitalTransactions || []).find((c) => c.id === txId);
  if (!tx) return;
  openModal({
    title: 'Edit Transaksi Modal / Pinjaman Reseller',
    bodyHTML: `
      <form id="rsl-edit-cap-form" class="form-grid">
        <div class="form-field">
          <label>Jenis Transaksi</label>
          <select class="input" name="txType" id="rsl-ecap-type">
            <option value="OPENING" ${tx.txType === 'OPENING' ? 'selected' : ''}>Saldo Awal (+)</option>
            <option value="INJECTION" ${tx.txType === 'INJECTION' ? 'selected' : ''}>Setoran Modal / Balikin Pinjaman (+)</option>
            <option value="DRAWING" ${tx.txType === 'DRAWING' ? 'selected' : ''}>Prive / Penarikan / Pinjam (-)</option>
            <option value="ADJUSTMENT_IN" ${tx.txType === 'ADJUSTMENT_IN' ? 'selected' : ''}>Penyesuaian Tambah (+)</option>
            <option value="ADJUSTMENT_OUT" ${tx.txType === 'ADJUSTMENT_OUT' ? 'selected' : ''}>Penyesuaian Kurang (-)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="txDate" value="${escapeHTML(tx.txDate)}" required />
        </div>
        <div class="form-field full" id="rsl-edraw-wrap" style="display:${tx.txType === 'DRAWING' ? 'flex' : 'none'};">
          <label>Kategori Penarikan</label>
          <select class="input" name="drawCategory" id="rsl-edraw-cat">
            <option value="PRIVE" ${!tx.isLoan ? 'selected' : ''}>Prive / Tarik Keuntungan Biasa</option>
            <option value="LOAN" ${tx.isLoan ? 'selected' : ''}>Pinjaman dari Saldo Reseller (Wajib Dikembalikan)</option>
          </select>
        </div>
        <div class="form-field full" id="rsl-ebor-wrap" style="display:${tx.txType === 'DRAWING' && tx.isLoan ? 'flex' : 'none'};">
          <label>Nama Peminjam (Opsional)</label>
          <input class="input" name="borrowerName" value="${escapeHTML(tx.borrowerName || '')}" />
        </div>
        <div class="form-field full" id="rsl-erep-wrap" style="display:${tx.txType === 'INJECTION' ? 'flex' : 'none'};">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
            <input type="checkbox" name="isLoanRepayment" value="1" ${tx.isLoanRepayment ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--primary);" />
            <span>Tandai sebagai Pengembalian / Balikin Pinjaman Saldo Reseller</span>
          </label>
        </div>
        <div class="form-field">
          <label>Rekening Reseller <span class="req">*</span></label>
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
      <button type="submit" form="rsl-edit-cap-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      const typeSel = panel.querySelector('#rsl-ecap-type');
      const drawWrap = panel.querySelector('#rsl-edraw-wrap');
      const drawSel = panel.querySelector('#rsl-edraw-cat');
      const borWrap = panel.querySelector('#rsl-ebor-wrap');
      const repWrap = panel.querySelector('#rsl-erep-wrap');
      const sync = () => {
        const isDraw = typeSel.value === 'DRAWING';
        const isLoan = isDraw && drawSel.value === 'LOAN';
        if (drawWrap) drawWrap.style.display = isDraw ? 'flex' : 'none';
        if (borWrap) borWrap.style.display = isLoan ? 'flex' : 'none';
        if (repWrap) repWrap.style.display = typeSel.value === 'INJECTION' ? 'flex' : 'none';
      };
      typeSel?.addEventListener('change', sync);
      drawSel?.addEventListener('change', sync);

      panel.querySelector('#rsl-edit-cap-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const nextType = fd.get('txType');
        try {
          engine.updateResellerCapitalTransaction(tx.id, {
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
          showToast('Transaksi modal Reseller diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ============================================================================
// 2. MUTASI SALDO RESELLER (TRANSFER ANTAR REKENING RESELLER)
// ============================================================================
export function renderResellerTransfersPage(container, ctx) {
  const { engine } = ctx;
  const accounts = (engine.state.resellerAccounts || []).filter((a) => a.isActive);
  const accName = (id) => (engine.state.resellerAccounts || []).find((a) => a.id === id)?.name || '-';

  const rawTransfers = (engine.state.resellerTransfers || []).filter(
    (t) => (!trfView.dateFrom || t.transferDate >= trfView.dateFrom) && (!trfView.dateTo || t.transferDate <= trfView.dateTo)
  );
  const transfers = sortRowsBy(rawTransfers, trfSort, (t, k) => {
    if (k === 'amount') return t.amount;
    return `${t.transferDate}_${t.createdAt || ''}`;
  });
  const pg = paginateList(transfers, trfView.page, 10);
  trfView.page = pg.page;

  container.innerHTML = `
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:10px;">
        <div>
          <div class="card-title">Riwayat Mutasi Saldo Antar Rekening Reseller (${transfers.length})</div>
          <div class="card-desc">Transfer internal antar kas, bank, dan e-wallet khusus Reseller (terpisah dari Toko).</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <div class="rsl-date-bar">
            ${icon('calendar', 14)}
            <input type="date" id="rsl-trf-from" value="${escapeHTML(trfView.dateFrom)}" aria-label="Dari tanggal" />
            <span>s/d</span>
            <input type="date" id="rsl-trf-to" value="${escapeHTML(trfView.dateTo)}" aria-label="Sampai tanggal" />
            ${
              trfView.dateFrom || trfView.dateTo
                ? `<button type="button" id="rsl-trf-clear" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
                : ''
            }
          </div>
          ${
            accounts.length >= 2
              ? `<button type="button" class="btn btn-primary" id="rsl-btn-new-trf">${icon('arrowsLR', 15)} Catat Mutasi Saldo</button>`
              : `<button type="button" class="btn btn-primary" id="rsl-trf-add-acc">${icon('plus', 15)} Tambah Rekening (Min. 2)</button>`
          }
        </div>
      </div>

      ${
        accounts.length < 2
          ? `<div class="card-body">
              <div class="alert alert-warning" style="margin-bottom:0;">
                ${icon('alertTriangle', 16)}
                <div>Untuk mencatat Mutasi Saldo antar rekening, tambahkan minimal <strong>2 akun Kas / Rekening Reseller</strong> terlebih dahulu (saat ini baru ada ${accounts.length} akun).</div>
              </div>
            </div>`
          : transfers.length === 0
            ? emptyStateHTML(
                'Belum ada mutasi saldo Reseller',
                'Klik "Catat Mutasi Saldo" untuk memindahkan saldo antar kas, bank, atau e-wallet khusus Reseller.',
                'arrowsLR'
              )
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      ${renderSortHeader('Tanggal', 'date', trfSort)}
                      <th>Akun Asal</th>
                      <th>Akun Tujuan</th>
                      ${renderSortHeader('Nominal', 'amount', trfSort, 'num')}
                      <th class="num">Biaya Admin</th>
                      <th>Keterangan</th>
                      <th>Pencatat</th>
                      <th class="col-actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${pg.slice
                      .map(
                        (t) => `<tr>
                          <td style="white-space:nowrap;">${formatDateID(t.transferDate)}</td>
                          <td>${escapeHTML(accName(t.sourceAccountId))}</td>
                          <td><strong>${escapeHTML(accName(t.destinationAccountId))}</strong></td>
                          <td class="num" style="font-weight:700;">${formatIDR(t.amount)}</td>
                          <td class="num" style="color:${t.fee > 0 ? 'var(--danger)' : 'var(--muted)'};">${formatIDR(t.fee || 0)}</td>
                          <td>${escapeHTML(t.notes || t.reference || '-')}</td>
                          <td>${escapeHTML(t.createdByName || '-')}</td>
                          <td class="col-actions">
                            <div class="action-group">
                              <button type="button" class="act-btn act-icon act-edit" data-rsl-trf-edit="${t.id}" title="Edit Mutasi">${icon('edit', 14)}</button>
                              <button type="button" class="act-btn act-icon act-danger" data-rsl-trf-del="${t.id}" title="Hapus Mutasi">${icon('trash', 14)}</button>
                            </div>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
              ${renderPaginationBar(pg, { idPrefix: 'rsl-trf-pg', itemLabel: 'mutasi' })}`
      }
    </div>
  `;

  container.querySelector('#rsl-trf-from')?.addEventListener('change', (e) => {
    trfView.dateFrom = e.target.value;
    trfView.page = 1;
    renderResellerTransfersPage(container, ctx);
  });
  container.querySelector('#rsl-trf-to')?.addEventListener('change', (e) => {
    trfView.dateTo = e.target.value;
    trfView.page = 1;
    renderResellerTransfersPage(container, ctx);
  });
  container.querySelector('#rsl-trf-clear')?.addEventListener('click', () => {
    trfView.dateFrom = '';
    trfView.dateTo = '';
    trfView.page = 1;
    renderResellerTransfersPage(container, ctx);
  });
  container.querySelector('#rsl-trf-add-acc')?.addEventListener('click', () => openAddResellerAccountModal(engine));
  container.querySelector('#rsl-btn-new-trf')?.addEventListener('click', () => openCreateResellerTransferModal(engine, accounts));
  container.querySelectorAll('[data-rsl-trf-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerTransferModal(btn.dataset.rslTrfEdit, engine, accounts));
  });
  container.querySelectorAll('[data-rsl-trf-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = (engine.state.resellerTransfers || []).find((x) => x.id === btn.dataset.rslTrfDel);
      if (!t) return;
      openConfirmDialog({
        title: 'Hapus Mutasi Saldo Reseller?',
        message: `Transfer ${formatIDR(t.amount)} dari ${accName(t.sourceAccountId)} ke ${accName(t.destinationAccountId)} akan dihapus dan saldo kedua akun Reseller dikembalikan.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerTransfer(t.id);
            showToast('Mutasi saldo Reseller berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  bindSortHeaders(container, trfSort, () => {
    trfView.page = 1;
    renderResellerTransfersPage(container, ctx);
  });
  bindPaginationBar(container, 'rsl-trf-pg', pg, (nextPage) => {
    trfView.page = nextPage;
    renderResellerTransfersPage(container, ctx);
  });
}

function openCreateResellerTransferModal(engine, accounts) {
  openModal({
    title: 'Catat Mutasi Saldo Antar Rekening Reseller',
    size: 'md',
    bodyHTML: `
      <form id="rsl-trf-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Transfer <span class="req">*</span></label>
          <input class="input" type="date" name="transferDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Referensi Mutasi</label>
          <input class="input" name="reference" placeholder="Opsional" />
        </div>
        <div class="form-field">
          <label>Rekening Asal <span class="req">*</span></label>
          <select class="input" name="sourceAccountId" id="rtrf-src" required>
            ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)} (${formatIDR(engine.getResellerAccountBalance(a.id))})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Rekening Tujuan <span class="req">*</span></label>
          <select class="input" name="destinationAccountId" id="rtrf-dst" required>
            ${accounts.map((a, idx) => `<option value="${a.id}" ${idx === 1 ? 'selected' : ''}>${escapeHTML(a.name)} (${formatIDR(engine.getResellerAccountBalance(a.id))})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nominal Transfer (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="rtrf-amt" inputmode="numeric" placeholder="Contoh: 5.000.000" required />
        </div>
        <div class="form-field">
          <label>Biaya Admin Transfer</label>
          <input class="input num" name="fee" id="rtrf-fee" inputmode="numeric" value="0" />
        </div>
        <div class="form-field full">
          <label>Keterangan</label>
          <input class="input" name="notes" placeholder="Contoh: Pindah saldo ke rekening utama Reseller" />
        </div>
        <div class="form-field full">
          <div id="rtrf-preview" class="summary-box" style="margin-top:0;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-trf-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Transfer</button>
    `,
    onMount: (panel) => {
      const srcSel = panel.querySelector('#rtrf-src');
      const dstSel = panel.querySelector('#rtrf-dst');
      const amtIn = panel.querySelector('#rtrf-amt');
      const feeIn = panel.querySelector('#rtrf-fee');
      const prev = panel.querySelector('#rtrf-preview');

      const refresh = () => {
        const srcBal = engine.getResellerAccountBalance(srcSel.value);
        const dstBal = engine.getResellerAccountBalance(dstSel.value);
        const amt = parseIDR(amtIn.value);
        const fee = parseIDR(feeIn.value);
        prev.innerHTML = `
          <div><div class="summary-item-label">Saldo Asal Setelah</div><div class="summary-item-val num" style="color:${srcBal - amt - fee < 0 ? 'var(--danger)' : 'var(--text)'};">${formatIDR(srcBal - amt - fee)}</div></div>
          <div><div class="summary-item-label">Saldo Tujuan Setelah</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(dstBal + amt)}</div></div>
        `;
      };
      [srcSel, dstSel, amtIn, feeIn].forEach((el) => el?.addEventListener('input', refresh));
      [srcSel, dstSel].forEach((el) => el?.addEventListener('change', refresh));
      refresh();

      panel.querySelector('#rsl-trf-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        const fee = parseIDR(fd.get('fee'));
        if (amount <= 0) {
          showToast('Nominal transfer harus lebih dari 0', 'error');
          return;
        }
        if (fd.get('sourceAccountId') === fd.get('destinationAccountId')) {
          showToast('Akun asal dan tujuan tidak boleh sama', 'error');
          return;
        }
        const fromName = accounts.find((a) => a.id === fd.get('sourceAccountId'))?.name || '-';
        const toName = accounts.find((a) => a.id === fd.get('destinationAccountId'))?.name || '-';

        openSavePreviewModal({
          title: 'Pratinjau Mutasi Saldo Reseller',
          rows: [
            { label: 'Tanggal', value: formatDateID(fd.get('transferDate')) },
            { label: 'Rekening Asal', value: fromName },
            { label: 'Rekening Tujuan', value: toName },
            { label: 'Nominal', value: formatIDR(amount), num: true, highlight: true },
            { label: 'Biaya Admin', value: formatIDR(fee), num: true },
            { label: 'Keterangan', value: fd.get('notes') || fd.get('reference') || '-' },
          ],
          onConfirm: () => {
            try {
              engine.transferResellerBalance({
                transferDate: fd.get('transferDate'),
                sourceAccountId: fd.get('sourceAccountId'),
                destinationAccountId: fd.get('destinationAccountId'),
                amount,
                fee,
                reference: fd.get('reference'),
                notes: fd.get('notes'),
              });
              closeModal();
              showToast(`Mutasi saldo Reseller ${formatIDR(amount)} berhasil dicatat`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openEditResellerTransferModal(trfId, engine, accounts) {
  const t = (engine.state.resellerTransfers || []).find((x) => x.id === trfId);
  if (!t) return;
  openModal({
    title: 'Edit Mutasi Saldo Reseller',
    size: 'md',
    bodyHTML: `
      <form id="rsl-etrf-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Transfer <span class="req">*</span></label>
          <input class="input" type="date" name="transferDate" value="${escapeHTML(t.transferDate)}" required />
        </div>
        <div class="form-field">
          <label>Nominal Transfer (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" value="${formatIDRInput(t.amount)}" required />
        </div>
        <div class="form-field">
          <label>Rekening Asal <span class="req">*</span></label>
          <select class="input" name="sourceAccountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === t.sourceAccountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Rekening Tujuan <span class="req">*</span></label>
          <select class="input" name="destinationAccountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === t.destinationAccountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Biaya Admin</label>
          <input class="input num" name="fee" value="${formatIDRInput(t.fee || 0)}" />
        </div>
        <div class="form-field">
          <label>Referensi</label>
          <input class="input" name="reference" value="${escapeHTML(t.reference || '')}" />
        </div>
        <div class="form-field full">
          <label>Keterangan</label>
          <input class="input" name="notes" value="${escapeHTML(t.notes || '')}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="rsl-etrf-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#rsl-etrf-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          engine.updateResellerTransfer(t.id, {
            transferDate: fd.get('transferDate'),
            sourceAccountId: fd.get('sourceAccountId'),
            destinationAccountId: fd.get('destinationAccountId'),
            amount: parseIDR(fd.get('amount')),
            fee: parseIDR(fd.get('fee')),
            reference: fd.get('reference'),
            notes: fd.get('notes'),
          });
          closeModal();
          showToast('Mutasi saldo Reseller diperbarui');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ============================================================================
// 3. PENGATURAN RESELLER (KAS & REKENING RESELLER + MASTER PJ/TIPPER/SUPPLIER)
// ============================================================================
export function renderResellerSettingsPage(container, ctx) {
  const { engine } = ctx;
  const allAccounts = engine.state.resellerAccounts || [];
  const pjs = engine.state.resellerPjs || [];
  const tippers = engine.state.resellerTippers || [];
  const suppliers = engine.state.resellerSuppliers || [];

  container.innerHTML = `
    <div class="tabs" style="margin-bottom:16px;">
      <button type="button" class="tab-btn ${setView.tab === 'accounts' ? 'active' : ''}" data-rset-tab="accounts">
        ${icon('wallet', 15)} Kas &amp; Rekening Reseller (${allAccounts.length})
      </button>
      <button type="button" class="tab-btn ${setView.tab === 'masters' ? 'active' : ''}" data-rset-tab="masters">
        ${icon('users', 15)} Master PJ, Tipper &amp; Supplier
      </button>
    </div>

    ${
      setView.tab === 'accounts'
        ? `<div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Daftar Akun Kas, Bank &amp; E-Wallet Reseller (${allAccounts.length})</div>
                <div class="card-desc">Kelola rekening bank, kas tunai, dan e-wallet khusus Workspace Reseller (terpisah 100% dari keuangan Toko).</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="rset-add-acc">${icon('plus', 14)} Tambah Akun</button>
            </div>
            ${
              allAccounts.length === 0
                ? emptyStateHTML(
                    'Belum ada akun Kas & Rekening Reseller',
                    'Klik "Tambah Akun" untuk mendaftarkan rekening bank, kas tunai, atau e-wallet khusus Reseller.',
                    'wallet'
                  )
                : `<div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Nama Akun</th>
                          <th>Jenis</th>
                          <th class="num">Saldo Saat Ini</th>
                          <th>Status</th>
                          <th class="col-actions">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${allAccounts
                          .map((a) => {
                            const bal = engine.getResellerAccountBalance(a.id);
                            return `<tr>
                              <td><strong>${escapeHTML(a.name)}</strong></td>
                              <td><span class="badge badge-neutral">${escapeHTML(TYPE_LABELS[a.type] || a.type)}</span></td>
                              <td class="num" style="font-weight:700;color:${bal < 0 ? 'var(--danger)' : 'var(--text)'};">${formatIDR(bal)}</td>
                              <td><span class="badge ${a.isActive ? 'badge-success' : 'badge-neutral'}">${a.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                              <td class="col-actions">
                                <div class="action-group">
                                  <button type="button" class="act-btn act-icon act-edit" data-rset-edit-acc="${a.id}" title="Edit Akun">${icon('edit', 14)}</button>
                                  <button type="button" class="act-btn act-neutral" data-rset-toggle-acc="${a.id}">${a.isActive ? 'Nonaktif' : 'Aktifkan'}</button>
                                  <button type="button" class="act-btn act-icon act-danger" data-rset-del-acc="${a.id}" title="Hapus Akun">${icon('trash', 14)}</button>
                                </div>
                              </td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
          </div>`
        : `<div class="grid-3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;">
            ${[
              { key: 'pj', title: 'Daftar PJ (Pajak)', items: pjs, placeholder: 'Nama PJ baru...' },
              { key: 'tipper', title: 'Daftar Tipper / Pembawa', items: tippers, placeholder: 'Nama Tipper baru...' },
              { key: 'supplier', title: 'Daftar Supplier (Harga Take)', items: suppliers, placeholder: 'Nama Supplier baru...' },
            ]
              .map(
                (sec) => `<div class="card">
                  <div class="card-header">
                    <div class="card-title">${sec.title} (${sec.items.length})</div>
                  </div>
                  <div class="card-body">
                    <form data-rset-add-master="${sec.key}" style="display:flex;gap:6px;margin-bottom:12px;">
                      <input class="input" name="name" placeholder="${sec.placeholder}" required />
                      <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 14)}</button>
                    </form>
                    ${
                      sec.items.length === 0
                        ? `<div class="field-hint">Belum ada data.</div>`
                        : `<div style="display:flex;flex-direction:column;gap:6px;">
                            ${sec.items
                              .map(
                                (nm) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;border:1px solid var(--border);border-radius:8px;font-size:13px;">
                                  <span style="font-weight:600;">${escapeHTML(nm)}</span>
                                  <button type="button" class="act-btn act-icon act-danger" data-rset-del-master="${sec.key}" data-val="${escapeHTML(nm)}" title="Hapus">${icon('trash', 13)}</button>
                                </div>`
                              )
                              .join('')}
                          </div>`
                    }
                  </div>
                </div>`
              )
              .join('')}
          </div>`
    }
  `;

  container.querySelectorAll('[data-rset-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setView.tab = btn.dataset.rsetTab;
      renderResellerSettingsPage(container, ctx);
    });
  });

  container.querySelector('#rset-add-acc')?.addEventListener('click', () => openAddResellerAccountModal(engine));
  container.querySelectorAll('[data-rset-edit-acc]').forEach((btn) => {
    btn.addEventListener('click', () => openEditResellerAccountModal(btn.dataset.rsetEditAcc, engine));
  });
  container.querySelectorAll('[data-rset-toggle-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = (engine.state.resellerAccounts || []).find((x) => x.id === btn.dataset.rsetToggleAcc);
      if (!a) return;
      engine.updateResellerAccount(a.id, { isActive: !a.isActive });
      showToast(`Rekening "${a.name}" ${a.isActive ? 'diaktifkan' : 'dinonaktifkan'}`);
    });
  });
  container.querySelectorAll('[data-rset-del-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = (engine.state.resellerAccounts || []).find((x) => x.id === btn.dataset.rsetDelAcc);
      if (!a) return;
      openConfirmDialog({
        title: `Hapus Rekening "${a.name}"?`,
        message: 'Akun kas/rekening Reseller ini akan dihapus permanen jika belum memiliki transaksi.',
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteResellerAccount(a.id);
            showToast(`Rekening "${a.name}" dihapus`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-rset-add-master]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const key = form.dataset.rsetAddMaster;
      const nm = String(new FormData(form).get('name') || '').trim();
      try {
        if (key === 'pj') engine.addResellerPj(nm);
        else if (key === 'tipper') engine.addResellerTipper(nm);
        else engine.addResellerSupplier(nm);
        showToast(`"${nm}" ditambahkan`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelectorAll('[data-rset-del-master]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.rsetDelMaster;
      const val = btn.dataset.val;
      if (key === 'pj') engine.deleteResellerPj(val);
      else if (key === 'tipper') engine.deleteResellerTipper(val);
      else engine.deleteResellerSupplier(val);
      showToast(`"${val}" dihapus`);
    });
  });
}
