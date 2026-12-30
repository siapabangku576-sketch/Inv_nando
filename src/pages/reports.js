// Page: Financial Reports (Laporan Penjualan, Arus Kas, Laba Rugi, Neraca Sederhana)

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
import { generateFullReportPDF, generateTokoFinancePDF } from '../components/reportPdf.js';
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

function getMonthRange(offsetMonths = 0) {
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

function kpiTile({ iconName, tone = 'neutral', label, value, sub, valueClass = '', actionAttr = '' }) {
  const tag = actionAttr ? 'button' : 'div';
  const extraAttrs = actionAttr ? `type="button" ${actionAttr}` : '';
  const cls = `kpi-card kpi-clearday${actionAttr ? ' kpi-clickable' : ''}`;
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

function formatRangeLabel(startDate, endDate) {
  if (!startDate && !endDate) return 'Semua Waktu';
  return `${startDate ? formatDateID(startDate) : 'Awal'} - ${endDate ? formatDateID(endDate) : 'Sekarang'}`;
}

let repSalesPage = 1;
const repSalesSort = { key: 'date', dir: 'desc' };

export function renderReportsPage(container, ctx) {
  const { engine, subPage = 'sales', navigate } = ctx;
  const canViewReports = engine.hasPermission('viewReports') || engine.hasPermission('viewCost');
  const activeTab = ['sales', 'cashflow', 'pnl', 'balance'].includes(subPage) ? subPage : 'sales';

  if (!canViewReports && activeTab !== 'sales') {
    container.innerHTML = `<div class="alert alert-warning">${icon('shield', 18)}<div>Anda tidak memiliki izin melihat laporan laba rugi, arus kas, dan neraca. Hubungi Owner bisnis.</div></div>`;
    return;
  }

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:4px;">
      <div class="tabs" style="margin-bottom:0;flex:1;">
        <button type="button" class="tab-btn ${activeTab === 'sales' ? 'active' : ''}" data-rep-tab="sales">Laporan Penjualan</button>
        <button type="button" class="tab-btn ${activeTab === 'cashflow' ? 'active' : ''}" data-rep-tab="cashflow" ${canViewReports ? '' : 'disabled'}>Arus Kas</button>
        <button type="button" class="tab-btn ${activeTab === 'pnl' ? 'active' : ''}" data-rep-tab="pnl" ${canViewReports ? '' : 'disabled'}>Laba Rugi</button>
        <button type="button" class="tab-btn ${activeTab === 'balance' ? 'active' : ''}" data-rep-tab="balance" ${canViewReports ? '' : 'disabled'}>Neraca Toko</button>
      </div>
      <div class="no-print" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="rsl-date-bar" title="Pilih rentang tanggal laporan">
          ${icon('calendar', 14)}
          <input type="date" id="rep-pdf-start" value="${escapeHTML(ctx.filters.startDate || '')}" aria-label="Dari tanggal" />
          <span>s/d</span>
          <input type="date" id="rep-pdf-end" value="${escapeHTML(ctx.filters.endDate || '')}" aria-label="Sampai tanggal" />
          ${
            ctx.filters.startDate || ctx.filters.endDate
              ? `<button type="button" id="rep-date-clear" title="Tampilkan semua waktu" style="border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0;display:inline-flex;">${icon('close', 13)}</button>`
              : ''
          }
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="rep-download-pdf">${icon('download', 14)} Unduh PDF Lengkap</button>
      </div>
    </div>
    <div id="rep-body" style="margin-top:16px;"></div>
  `;

  container.querySelectorAll('[data-rep-tab]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reports', btn.dataset.repTab));
  });
  container.querySelector('#rep-pdf-start')?.addEventListener('change', (e) => {
    ctx.filters.startDate = e.target.value;
    navigate('reports', activeTab);
  });
  container.querySelector('#rep-pdf-end')?.addEventListener('change', (e) => {
    ctx.filters.endDate = e.target.value;
    navigate('reports', activeTab);
  });
  container.querySelector('#rep-date-clear')?.addEventListener('click', () => {
    ctx.filters.startDate = '';
    ctx.filters.endDate = '';
    navigate('reports', activeTab);
  });
  container.querySelector('#rep-download-pdf')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="btn-spinner"></span> Membuat PDF...`;
    try {
      const startDate = container.querySelector('#rep-pdf-start')?.value || ctx.filters.startDate || '1970-01-01';
      const endDate = container.querySelector('#rep-pdf-end')?.value || ctx.filters.endDate || todayWIB();
      const { filename, pageCount } = await generateFullReportPDF({
        engine,
        startDate,
        endDate,
        storeId: ctx.filters.storeId,
      });
      showToast(`Laporan PDF (${pageCount} halaman + foto stok) langsung tersimpan: ${filename}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  });

  const body = container.querySelector('#rep-body');
  if (activeTab === 'cashflow') renderCashFlowTab(body, ctx);
  else if (activeTab === 'pnl') renderProfitLossTab(body, ctx);
  else if (activeTab === 'balance') renderBalanceSheetTab(body, ctx);
  else renderSalesReportTab(body, ctx);
}

function renderSalesReportTab(container, ctx) {
  const { engine, filters } = ctx;
  const canViewCost = engine.hasPermission('viewCost');
  const rep = engine.getSalesReport({
    startDate: filters.startDate,
    endDate: filters.endDate,
    storeId: filters.storeId,
  });
  const t = rep.totals;
  const sortedRepRows = sortRowsBy(rep.rows, repSalesSort, (r, k) => {
    if (k === 'saleNo') return r.sale.saleNumber;
    if (k === 'price') return r.sale.salePrice;
    return `${r.sale.saleDate}_${r.sale.saleNumber}`;
  });
  const pg = paginateList(sortedRepRows, repSalesPage, 10);
  repSalesPage = pg.page;

  container.innerHTML = `
    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      <div class="kpi-card"><div class="kpi-label">Unit Terjual</div><div class="kpi-value num">${t.unitCount} unit</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Omzet</div><div class="kpi-value num">${formatIDR(t.omzet)}</div></div>
      <div class="kpi-card">
        <div class="kpi-label">Margin Laba Kotor</div>
        <div class="kpi-value num success">${canViewCost ? formatIDR(t.grossProfit) : 'Terkunci'}</div>
        <div class="kpi-sub">${canViewCost ? `Margin: ${formatPercent(t.grossProfit, t.omzet)}` : ''}</div>
      </div>
      <div class="kpi-card"><div class="kpi-label">Dana Tertahan / Piutang</div><div class="kpi-value num warning">${formatIDR(t.pendingAmount)} / ${formatIDR(t.receivable)}</div></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Laporan Penjualan</div>
          <div class="card-desc">Periode ${formatRangeLabel(filters.startDate, filters.endDate)}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm no-print" id="rep-export-sales-csv">${icon('download', 14)} Ekspor CSV</button>
      </div>
      ${
        rep.rows.length === 0
          ? emptyStateHTML('Tidak ada data penjualan pada periode ini', 'Ubah rentang tanggal atau cabang pada filter di atas.', 'barChart')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tanggal', 'date', repSalesSort)}
                    ${renderSortHeader('No. Penjualan', 'saleNo', repSalesSort)}
                    <th>Unit & IMEI</th>
                    <th>Pelanggan</th>
                    <th>Cabang / Platform</th>
                    ${renderSortHeader('Harga Jual', 'price', repSalesSort, 'num')}
                    ${canViewCost ? '<th class="num">HPP</th><th class="num">Biaya Platform</th><th class="num">Laba</th>' : ''}
                    <th class="num">Bayar Bruto</th>
                    <th class="num">Terima Bersih</th>
                    <th class="num">Piutang</th>
                    <th>Pencairan</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map(
                      (r) => `<tr style="${r.sale.status === 'REVERSED' ? 'opacity:0.55;text-decoration:line-through;' : ''}">
                        <td>${formatDateID(r.sale.saleDate)}</td>
                        <td><strong>${escapeHTML(r.sale.saleNumber)}</strong></td>
                        <td>
                          <div>${escapeHTML(r.unit ? `${r.unit.modelName} ${r.unit.storage}` : '-')}</div>
                          <div class="mono" style="color:var(--muted);">${escapeHTML(r.unit?.imei1 || '-')}</div>
                        </td>
                        <td>${escapeHTML(r.sale.customerName)}</td>
                        <td>${escapeHTML(r.storeName)} · ${escapeHTML(r.platformName)}</td>
                        <td class="num">${formatIDR(r.sale.salePrice)}</td>
                        ${
                          canViewCost
                            ? `<td class="num">${formatIDR(r.sale.cogs)}</td>
                               <td class="num">${formatIDR(r.platformFee)}</td>
                               <td class="num" style="font-weight:700;color:${r.netProfitAfterFee >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatIDR(r.netProfitAfterFee)}</td>`
                            : ''
                        }
                        <td class="num">${formatIDR(r.grossPaid)}</td>
                        <td class="num">${formatIDR(r.clearedNet)}</td>
                        <td class="num">${formatIDR(r.receivable)}</td>
                        <td>${r.sale.status === 'REVERSED' ? 'Dibatalkan' : settlementStatusBadge(r.settlementSummary)}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(pg, { idPrefix: 'repsales-pg', itemLabel: 'transaksi' })}`
      }
    </div>
  `;

  bindSortHeaders(container, repSalesSort, () => {
    repSalesPage = 1;
    renderSalesReportTab(container, ctx);
  });

  bindPaginationBar(container, 'repsales-pg', pg, (nextPage) => {
    repSalesPage = nextPage;
    renderSalesReportTab(container, ctx);
  });

  container.querySelector('#rep-export-sales-csv')?.addEventListener('click', () => {
    const headers = [
      'Tanggal',
      'No Penjualan',
      'Model',
      'IMEI 1',
      'Pelanggan',
      'Cabang',
      'Platform',
      'Status',
      'Harga Jual',
      ...(canViewCost ? ['HPP', 'Biaya Platform', 'Laba Bersih Transaksi'] : []),
      'Pembayaran Bruto',
      'Penerimaan Bersih',
      'Piutang',
      'Dana Tertahan',
    ];
    const csvRows = rep.rows.map((r) => [
      r.sale.saleDate,
      r.sale.saleNumber,
      r.unit ? `${r.unit.modelName} ${r.unit.storage}` : '-',
      r.unit?.imei1 || '-',
      r.sale.customerName,
      r.storeName,
      r.platformName,
      r.sale.status,
      r.sale.salePrice,
      ...(canViewCost ? [r.sale.cogs, r.platformFee, r.netProfitAfterFee] : []),
      r.grossPaid,
      r.clearedNet,
      r.receivable,
      r.pendingAmount,
    ]);
    downloadTextFile(
      `istock-laporan-penjualan-${filters.startDate}_${filters.endDate}.csv`,
      toCSV(headers, csvRows),
      'text/csv;charset=utf-8'
    );
    showToast('CSV Laporan Penjualan berhasil diunduh');
  });
}

function renderCashFlowTab(container, ctx) {
  const { engine, filters } = ctx;
  const cf = engine.getCashFlowReport({ startDate: filters.startDate || null, endDate: filters.endDate || null });
  const effEnd = filters.endDate || todayWIB();
  const actualClosingCash = engine.getTotalCashBalance(effEnd);
  const matched = cf.closingCash === actualClosingCash;
  const rangeLabel = formatRangeLabel(filters.startDate, filters.endDate);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Laporan Arus Kas Konsolidasi</div>
          <div class="card-desc">Periode ${rangeLabel} · Penerimaan menggunakan tanggal dana benar-benar diterima (nominal bersih). Transfer internal dikecualikan dari arus kas konsolidasi.</div>
        </div>
        <span class="badge ${matched ? 'badge-success' : 'badge-danger'}">
          ${icon(matched ? 'checkCircle' : 'alertTriangle', 13)} ${matched ? 'Cocok dengan Saldo Akun' : 'Selisih Rekonsiliasi!'}
        </span>
      </div>
      <div class="card-body">
        <table class="fin-table">
          <tbody>
            <tr class="total-row">
              <td>Saldo Kas &amp; Rekening Awal Periode${filters.startDate ? ` (sebelum ${formatDateID(filters.startDate)})` : ''}</td>
              <td class="num">${formatIDR(cf.openingCash)}</td>
            </tr>
            <tr class="section-row"><td colspan="2">Aktivitas Operasional</td></tr>
            <tr class="indent">
              <td>+ Penerimaan penjualan langsung (Tunai / Transfer / QRIS langsung)</td>
              <td class="num" style="color:var(--success);">${formatIDR(cf.salesInflowDirect)}</td>
            </tr>
            <tr class="indent">
              <td>+ Penerimaan pencairan dana platform (neto setelah potongan platform)</td>
              <td class="num" style="color:var(--success);">${formatIDR(cf.salesInflowSettlement)}</td>
            </tr>
            <tr class="indent">
              <td>- Pembayaran pembelian persediaan iPhone</td>
              <td class="num" style="color:var(--danger);">${formatIDR(-cf.inventoryPurchaseOutflow)}</td>
            </tr>
            <tr class="indent">
              <td>- Pengeluaran operasional toko</td>
              <td class="num" style="color:var(--danger);">${formatIDR(-cf.operatingExpenseOutflow)}</td>
            </tr>
            ${
              cf.transferFeeOutflow > 0
                ? `<tr class="indent"><td>- Biaya admin transfer bank</td><td class="num" style="color:var(--danger);">${formatIDR(-cf.transferFeeOutflow)}</td></tr>`
                : ''
            }
            ${
              cf.refundOutflow > 0
                ? `<tr class="indent"><td>- Pengembalian dana retur/pembatalan</td><td class="num" style="color:var(--danger);">${formatIDR(-cf.refundOutflow)}</td></tr>`
                : ''
            }
            <tr>
              <td><strong>Arus Kas Bersih dari Aktivitas Operasional</strong></td>
              <td class="num"><strong>${formatIDR(cf.netOperating)}</strong></td>
            </tr>
            <tr class="section-row"><td colspan="2">Aktivitas Pendanaan (Modal &amp; Prive)</td></tr>
            <tr class="indent">
              <td>+ Saldo awal / setoran modal pemilik</td>
              <td class="num" style="color:var(--success);">${formatIDR(cf.capitalInjectionInflow)}</td>
            </tr>
            <tr class="indent">
              <td>- Penarikan modal (Prive)</td>
              <td class="num" style="color:var(--danger);">${formatIDR(-cf.capitalDrawingOutflow)}</td>
            </tr>
            <tr>
              <td><strong>Arus Kas Bersih dari Aktivitas Pendanaan</strong></td>
              <td class="num"><strong>${formatIDR(cf.netFinancing)}</strong></td>
            </tr>
            <tr class="total-row">
              <td>Saldo Kas &amp; Rekening Akhir Periode (per ${formatDateID(effEnd)})</td>
              <td class="num" style="font-size:16px;">${formatIDR(cf.closingCash)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderProfitLossTab(container, ctx) {
  const { engine, filters } = ctx;
  const pnl = engine.getProfitLossReport({
    startDate: filters.startDate || null,
    endDate: filters.endDate || null,
    storeId: filters.storeId,
  });
  const catEntries = Object.entries(pnl.expenseByCategory).sort((a, b) => b[1] - a[1]);
  const rangeLabel = formatRangeLabel(filters.startDate, filters.endDate);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Laporan Laba Rugi Sederhana</div>
          <div class="card-desc">Periode ${rangeLabel} · Omzet &amp; HPP diakui pada tanggal penjualan; biaya platform diakui saat dana cair (basis aktual).</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="badge badge-primary">Margin Kotor: ${formatPercent(pnl.labaKotor, pnl.omzet)}</span>
          <button type="button" class="btn btn-primary btn-sm no-print" id="toko-pnl-pdf-btn">${icon('download', 13)} Unduh PDF Laba Rugi</button>
        </div>
      </div>
      <div class="card-body">
        <table class="fin-table">
          <tbody>
            <tr class="section-row"><td colspan="2">Pendapatan &amp; Harga Pokok Penjualan</td></tr>
            <tr class="indent"><td>Omzet Penjualan</td><td class="num"><strong>${formatIDR(pnl.omzet)}</strong></td></tr>
            <tr class="indent"><td>- Harga Pokok Penjualan (HPP)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hpp)}</td></tr>
            <tr class="total-row">
              <td>Laba Kotor</td>
              <td class="num" style="color:${pnl.labaKotor >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatIDR(pnl.labaKotor)}</td>
            </tr>
            <tr class="section-row"><td colspan="2">Beban Usaha</td></tr>
            <tr class="indent"><td>- Biaya Platform Aktual (potongan pencairan)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.biayaPlatform)}</td></tr>
            <tr class="indent"><td>- Biaya Operasional Toko</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.biayaOperasional)}</td></tr>
            ${catEntries
              .map(
                ([cat, amt]) =>
                  `<tr class="indent"><td style="padding-left:44px;color:var(--muted);font-size:12.5px;">· ${escapeHTML(cat)}</td><td class="num" style="color:var(--muted);font-size:12.5px;">${formatIDR(amt)}</td></tr>`
              )
              .join('')}
            ${
              pnl.biayaTransfer > 0
                ? `<tr class="indent"><td>- Biaya Transfer Bank</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.biayaTransfer)}</td></tr>`
                : ''
            }
            <tr class="total-row">
              <td>Laba Bersih Sederhana</td>
              <td class="num" style="font-size:16px;color:${pnl.labaBersih >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatIDR(pnl.labaBersih)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#toko-pnl-pdf-btn')?.addEventListener('click', () => {
    try {
      const res = generateTokoFinancePDF({
        engine,
        mode: 'pnl',
        startDate: filters.startDate || '',
        endDate: filters.endDate || '',
        storeId: filters.storeId,
      });
      showToast(`PDF Laba Rugi Toko berhasil diunduh: ${res.filename}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function renderBalanceSheetTab(container, ctx) {
  const { engine, filters, navigate } = ctx;
  const sum = engine.getTokoSimpleSummary({
    startDate: filters.startDate || '',
    endDate: filters.endDate || '',
    storeId: filters.storeId,
  });
  const { unitCount, expenseCount, periodPnl, priveRows, privePeriode, sisaKeuntunganPeriode, safeWithdraw, running } = sum;
  const {
    cadanganKasToko,
    kasBebas,
    batasAmanAmbil,
    untungNyangkutDiStok,
    untungDitahanUntukPegangan,
    sisaKasSetelahTarikAman,
  } = safeWithdraw;
  const accName = (id) => engine.state.accounts.find((a) => a.id === id)?.name || '-';

  const mPrev = getMonthRange(-1);
  const mCurr = getMonthRange(0);
  const mNext = getMonthRange(1);
  const isRange = (r) => filters.startDate === r.startDate && filters.endDate === r.endDate;
  const isAll = !filters.startDate && !filters.endDate;
  const rangeLabel = formatRangeLabel(filters.startDate, filters.endDate);

  const bannerTone = batasAmanAmbil > 0 ? 'alert-success' : sisaKeuntunganPeriode > 0 ? 'alert-warning' : 'alert-info';
  const bannerHint =
    sisaKeuntunganPeriode <= 0
      ? `Belum ada sisa keuntungan untuk ditarik pada periode ${rangeLabel}. Uang real di Kas tetap ${formatIDR(running.kasDanRekening)}.`
      : batasAmanAmbil === 0
        ? `Uang real di Kas (${formatIDR(running.kasDanRekening)}) masih dibutuhkan untuk pegangan toko (${formatIDR(cadanganKasToko)})${running.utangUsaha > 0 ? ` & utang usaha (${formatIDR(running.utangUsaha)})` : ''}. Tunggu stok terjual atau kecilkan nominal uang pegangan.`
        : `Kalau kamu ambil ${formatIDR(batasAmanAmbil)}, uang real di Kas Toko tetap aman tersisa ${formatIDR(sisaKasSetelahTarikAman)} (tidak bakal kosong).`;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span style="font-size:12.5px;color:var(--muted);font-weight:600;">Pilih Bulan Cepat:</span>
        <button type="button" class="btn btn-sm ${isRange(mPrev) ? 'btn-primary' : 'btn-secondary'}" data-toko-month="-1">Bulan Lalu</button>
        <button type="button" class="btn btn-sm ${isRange(mCurr) ? 'btn-primary' : 'btn-secondary'}" data-toko-month="0">Bulan Ini</button>
        <button type="button" class="btn btn-sm ${isRange(mNext) ? 'btn-primary' : 'btn-secondary'}" data-toko-month="1">Bulan Depan</button>
        <button type="button" class="btn btn-sm ${isAll ? 'btn-primary' : 'btn-secondary'}" data-toko-month="all">Semua</button>
      </div>
      <div style="font-size:12px;color:var(--muted);">
        Periode Untung: <strong>${rangeLabel}</strong> · Uang Real &amp; Stok per <strong>${formatDateID(running.asOfDate)}</strong>
      </div>
    </div>

    <div class="alert ${bannerTone}" style="justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:12px;">
      <div style="display:flex;gap:10px;align-items:center;">
        ${icon('shield', 20)}
        <div>
          <div style="font-size:13.5px;"><strong>Batas Aman Keuntungan yang Bisa Diambil Sekarang:</strong></div>
          <div style="font-size:12.5px;margin-top:2px;">${bannerHint}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong class="num" style="font-size:20px;margin-right:4px;">${formatIDR(batasAmanAmbil)}</strong>
        <button type="button" class="btn btn-primary btn-sm no-print" id="toko-neraca-tarik-btn">${icon('wallet', 13)} Tarik Keuntungan</button>
        <button type="button" class="btn btn-secondary btn-sm no-print" id="toko-neraca-reserve-btn" title="Atur minimal uang pegangan yang wajib disisakan di Kas Toko">${icon('settings', 13)} Uang Pegangan: ${formatIDR(cadanganKasToko)}</button>
        <button type="button" class="btn btn-secondary btn-sm no-print" id="toko-neraca-pdf-btn">${icon('download', 13)} PDF</button>
      </div>
    </div>

    <div class="kpi-grid cols-4" style="margin-bottom:16px;">
      ${kpiTile({
        iconName: 'shield',
        tone: batasAmanAmbil > 0 ? 'success' : 'warning',
        label: 'Batas Aman Ambil Sekarang',
        value: formatIDR(batasAmanAmbil),
        sub: `Di toko tetap aman sisa ${formatIDR(sisaKasSetelahTarikAman)}`,
        valueClass: batasAmanAmbil > 0 ? 'success' : 'warning',
      })}
      ${kpiTile({
        iconName: 'trendingUp',
        tone: periodPnl.labaBersih < 0 ? 'danger' : 'success',
        label: 'Total Untung Periode Ini',
        value: `${periodPnl.labaBersih >= 0 ? '+' : ''}${formatIDR(periodPnl.labaBersih)}`,
        sub: `Diambil: ${formatIDR(privePeriode)} · Sisa: ${formatIDR(sisaKeuntunganPeriode)}`,
        valueClass: periodPnl.labaBersih < 0 ? 'danger' : 'success',
      })}
      ${kpiTile({
        iconName: 'wallet',
        tone: 'primary',
        label: 'Uang Real di Kas & Rekening',
        value: formatIDR(running.kasDanRekening),
        sub: `Pegangan toko: ${formatIDR(cadanganKasToko)} · Klik lihat Kas`,
        actionAttr: 'data-toko-goto="accounts"',
      })}
      ${kpiTile({
        iconName: 'box',
        tone: untungNyangkutDiStok > 0 ? 'warning' : 'neutral',
        label: 'Untung Masih di Stok HP',
        value: formatIDR(untungNyangkutDiStok),
        sub: `Total stok: ${formatIDR(running.persediaan)} (${running.totalStockCount} unit)`,
        valueClass: untungNyangkutDiStok > 0 ? 'warning' : '',
        actionAttr: 'data-toko-goto="inventory"',
      })}
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">1. Keuntungan &amp; Batas Aman Ambil</div>
            <div class="card-desc">Periode ${rangeLabel} (reset otomatis jadi Rp0 di bulan berikutnya).</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm no-print" id="toko-neraca-exp-btn">${icon('receipt', 13)} Pengeluaran</button>
        </div>
        <div class="card-body">
          <table class="fin-table">
            <tbody>
              <tr><td>Uang Penjualan (${unitCount} unit laku)</td><td class="num"><strong>${formatIDR(periodPnl.omzet)}</strong></td></tr>
              <tr class="indent"><td>- Modal Beli HP (unit laku)</td><td class="num" style="color:var(--danger);">${formatIDR(-periodPnl.hpp)}</td></tr>
              <tr><td><strong>Keuntungan Kotor Jualan</strong></td><td class="num" style="font-weight:700;color:${periodPnl.labaKotor >= 0 ? 'var(--primary)' : 'var(--danger)'};">${periodPnl.labaKotor >= 0 ? '+' : ''}${formatIDR(periodPnl.labaKotor)}</td></tr>
              ${
                periodPnl.biayaPlatform > 0
                  ? `<tr class="indent"><td>- Potongan / Biaya Platform</td><td class="num" style="color:var(--danger);">${formatIDR(-periodPnl.biayaPlatform)}</td></tr>`
                  : ''
              }
              <tr class="indent"><td>- Pengeluaran Operasional Toko (${expenseCount} transaksi)</td><td class="num" style="color:var(--danger);">${formatIDR(-periodPnl.biayaOperasional)}</td></tr>
              ${
                periodPnl.biayaTransfer > 0
                  ? `<tr class="indent"><td>- Biaya Transfer Bank</td><td class="num" style="color:var(--danger);">${formatIDR(-periodPnl.biayaTransfer)}</td></tr>`
                  : ''
              }
              <tr><td><strong>Keuntungan Bersih Periode Ini</strong></td><td class="num" style="font-weight:700;color:${periodPnl.labaBersih >= 0 ? 'var(--success)' : 'var(--danger)'};">${periodPnl.labaBersih >= 0 ? '+' : ''}${formatIDR(periodPnl.labaBersih)}</td></tr>
              <tr class="indent"><td>- Sudah Diambil / Tarik Untung (${priveRows.length} kali)</td><td class="num" style="color:var(--warning);">${formatIDR(-privePeriode)}</td></tr>
              <tr><td><strong>Sisa Keuntungan Periode Ini</strong></td><td class="num" style="font-weight:700;">${sisaKeuntunganPeriode >= 0 ? '+' : ''}${formatIDR(sisaKeuntunganPeriode)}</td></tr>

              <tr class="section-row"><td colspan="2">Wujud Sisa Keuntungan (Biar Uang Real Toko Nggak Kosong)</td></tr>
              <tr class="total-row">
                <td>Bisa Diambil Tunai Sekarang (Batas Aman)</td>
                <td class="num" style="font-size:16px;color:${batasAmanAmbil > 0 ? 'var(--success)' : 'var(--warning)'};">${formatIDR(batasAmanAmbil)}</td>
              </tr>
              <tr class="indent">
                <td>Disimpan di Kas buat Pegangan Toko <button type="button" class="btn btn-ghost btn-sm no-print" id="toko-neraca-reserve-link" style="padding:1px 6px;font-size:11px;margin-left:4px;">Ubah</button></td>
                <td class="num" style="color:var(--primary);">${formatIDR(untungDitahanUntukPegangan)}</td>
              </tr>
              <tr class="indent">
                <td>Masih Nyangkut di Stok HP (Cair Saat HP Laku)</td>
                <td class="num" style="color:${untungNyangkutDiStok > 0 ? 'var(--warning)' : 'var(--muted)'};">${formatIDR(untungNyangkutDiStok)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">2. Uang Real &amp; Stok Toko Sekarang</div>
            <div class="card-desc">Saldo &amp; barang berjalan sampai ${formatDateID(running.asOfDate)} (tidak reset ke Rp0).</div>
          </div>
        </div>
        <div class="card-body">
          <table class="fin-table">
            <tbody>
              <tr class="section-row"><td colspan="2">Uang Real di Kas &amp; Rekening</td></tr>
              <tr class="indent"><td>Total Uang Real di Kas &amp; Rekening</td><td class="num"><strong>${formatIDR(running.kasDanRekening)}</strong></td></tr>
              <tr class="indent"><td>- Cadangan Uang Pegangan Toko (Biar Tidak Kosong)</td><td class="num" style="color:var(--primary);">${formatIDR(-cadanganKasToko)}</td></tr>
              ${
                running.utangUsaha > 0
                  ? `<tr class="indent"><td>- Cadangan Bayar Utang Usaha</td><td class="num" style="color:var(--danger);">${formatIDR(-running.utangUsaha)}</td></tr>`
                  : ''
              }
              <tr><td><strong>Uang Kas Bebas di Luar Pegangan</strong></td><td class="num" style="font-weight:700;color:${kasBebas > 0 ? 'var(--success)' : 'var(--warning)'};">${formatIDR(kasBebas)}</td></tr>
              ${
                running.danaTertahan > 0
                  ? `<tr class="indent"><td>Dana Platform Menunggu Cair</td><td class="num">${formatIDR(running.danaTertahan)}</td></tr>`
                  : ''
              }
              ${
                running.piutangPelanggan > 0
                  ? `<tr class="indent"><td>Piutang Pembeli (Belum Lunas)</td><td class="num">${formatIDR(running.piutangPelanggan)}</td></tr>`
                  : ''
              }
              ${
                running.remainingLoan > 0
                  ? `<tr class="indent"><td>Sisa Pinjaman Saldo Toko (Wajib Dibalikin)</td><td class="num" style="color:var(--warning);">${formatIDR(running.remainingLoan)}</td></tr>`
                  : ''
              }
              <tr class="section-row"><td colspan="2">Stok HP Belum Terjual</td></tr>
              <tr class="indent"><td>Stok Siap Jual (${running.readyCount} unit)</td><td class="num">${formatIDR(running.persediaanReady)}</td></tr>
              ${
                running.otherStockCount > 0
                  ? `<tr class="indent"><td>Stok Belum Siap / Maintenance (${running.otherStockCount} unit)</td><td class="num">${formatIDR(running.persediaanOther)}</td></tr>`
                  : ''
              }
              ${
                running.openingInvDiff > 0
                  ? `<tr class="indent"><td>Persediaan Awal Belum Rinci Unit</td><td class="num">${formatIDR(running.openingInvDiff)}</td></tr>`
                  : ''
              }
              <tr><td><strong>Total Nilai Stok HP (${running.totalStockCount} unit)</strong></td><td class="num"><strong>${formatIDR(running.persediaan)}</strong></td></tr>
              <tr class="section-row"><td colspan="2">Utang Usaha</td></tr>
              <tr class="total-row">
                <td>Total Sisa Utang Usaha</td>
                <td class="num" style="font-size:15px;color:${running.utangUsaha > 0 ? 'var(--danger)' : 'var(--success)'};">${formatIDR(running.utangUsaha)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Riwayat Tarik Keuntungan Periode Ini (${priveRows.length})</div>
          <div class="card-desc">Penarikan keuntungan pada ${rangeLabel} (otomatis mengurangi Sisa Keuntungan &amp; Uang Real di Kas)</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm no-print" id="toko-neraca-tarik-btn-2">${icon('plus', 13)} Tarik Keuntungan</button>
      </div>
      ${
        priveRows.length === 0
          ? emptyStateHTML(
              'Belum ada penarikan keuntungan pada periode ini',
              'Klik "Tarik Keuntungan" saat kamu mengambil keuntungan sesuai batas aman di atas.',
              'wallet'
            )
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tanggal Tarik</th>
                    <th class="num">Nominal Diambil</th>
                    <th>Rekening</th>
                    <th>Catatan</th>
                    <th class="col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${priveRows
                    .map(
                      (p) => `<tr>
                        <td style="white-space:nowrap;font-weight:600;">${formatDateID(p.txDate)}</td>
                        <td class="num" style="font-weight:700;color:var(--warning);">-${formatIDR(p.amount)}</td>
                        <td>${escapeHTML(accName(p.accountId))}</td>
                        <td style="color:var(--muted);font-size:12.5px;">${escapeHTML(p.notes || '-')}</td>
                        <td class="col-actions">
                          <div class="action-group">
                            <button type="button" class="act-btn act-icon act-edit" data-toko-prive-edit="${p.id}" title="Edit Penarikan">${icon('edit', 14)}</button>
                            <button type="button" class="act-btn act-icon act-danger" data-toko-prive-del="${p.id}" title="Hapus Penarikan">${icon('trash', 14)}</button>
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

  container.querySelectorAll('[data-toko-month]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.tokoMonth;
      if (m === 'all') {
        filters.startDate = '';
        filters.endDate = '';
      } else {
        const r = getMonthRange(Number(m || 0));
        filters.startDate = r.startDate;
        filters.endDate = r.endDate;
      }
      navigate('reports', 'balance');
    });
  });

  container.querySelectorAll('[data-toko-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.tokoGoto));
  });
  container.querySelector('#toko-neraca-exp-btn')?.addEventListener('click', () => navigate('expenses'));

  const openReserveModal = () => openSafeReserveModal(engine, cadanganKasToko, running.kasDanRekening);
  container.querySelector('#toko-neraca-reserve-btn')?.addEventListener('click', openReserveModal);
  container.querySelector('#toko-neraca-reserve-link')?.addEventListener('click', openReserveModal);

  const openWithdraw = () =>
    openTokoWithdrawProfitModal(engine, {
      sisaKeuntungan: sisaKeuntunganPeriode,
      batasAman: batasAmanAmbil,
      kasReal: running.kasDanRekening,
      cadanganKas: cadanganKasToko,
      defaultDate: filters.endDate || todayWIB(),
    });
  container.querySelector('#toko-neraca-tarik-btn')?.addEventListener('click', openWithdraw);
  container.querySelector('#toko-neraca-tarik-btn-2')?.addEventListener('click', openWithdraw);

  container.querySelectorAll('[data-toko-prive-edit]').forEach((btn) => {
    btn.addEventListener('click', () =>
      openTokoWithdrawProfitModal(engine, {
        sisaKeuntungan: sisaKeuntunganPeriode,
        batasAman: batasAmanAmbil,
        kasReal: running.kasDanRekening,
        cadanganKas: cadanganKasToko,
        defaultDate: filters.endDate || todayWIB(),
        editTxId: btn.dataset.tokoPriveEdit,
      })
    );
  });

  container.querySelectorAll('[data-toko-prive-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tx = engine.state.capitalTransactions.find((c) => c.id === btn.dataset.tokoPriveDel);
      if (!tx) return;
      openConfirmDialog({
        title: `Hapus Tarik Keuntungan ${formatIDR(tx.amount)}?`,
        message: `Penarikan tanggal ${formatDateID(tx.txDate)} akan dihapus, saldo rekening kembali, dan batas aman tarik keuntungan akan bertambah lagi.`,
        confirmLabel: 'Ya, Hapus',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteCapitalTransaction(tx.id);
            showToast('Penarikan keuntungan dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });

  container.querySelector('#toko-neraca-pdf-btn')?.addEventListener('click', () => {
    try {
      const res = generateTokoFinancePDF({
        engine,
        mode: 'balance',
        startDate: filters.startDate || '',
        endDate: filters.endDate || '',
        storeId: filters.storeId,
      });
      showToast(`PDF Neraca Toko berhasil diunduh: ${res.filename}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function openSafeReserveModal(engine, currentReserve = 5_000_000, currentCash = 0) {
  const presets = [0, 3_000_000, 5_000_000, 10_000_000, 15_000_000];
  openModal({
    title: 'Atur Uang Pegangan Toko (Cadangan Kas)',
    size: 'sm',
    bodyHTML: `
      <form id="toko-reserve-form" class="form-grid">
        <div class="form-field full">
          <div class="field-hint">
            Tentukan minimal uang tunai yang <strong>wajib tetap tinggal di Kas Toko</strong> supaya toko tidak pernah kosong uang real saat kamu menarik keuntungan.
          </div>
        </div>
        <div class="form-field full">
          <label>Minimal Uang Pegangan di Toko (IDR) <span class="req">*</span></label>
          <input class="input num" name="safeCashReserve" id="toko-reserve-inp" inputmode="numeric" value="${formatIDRInput(currentReserve)}" required />
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
            ${presets
              .map(
                (v) =>
                  `<button type="button" class="btn btn-secondary btn-sm" data-res-preset="${v}">${v === 0 ? 'Rp0' : `Rp${v / 1_000_000} Jt`}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="form-field full">
          <div id="toko-reserve-prev" class="summary-box" style="margin-top:0;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="toko-reserve-form" class="btn btn-primary">${icon('checkCircle', 14)} Simpan Uang Pegangan</button>
    `,
    onMount: (panel) => {
      const inp = panel.querySelector('#toko-reserve-inp');
      const prev = panel.querySelector('#toko-reserve-prev');
      const refresh = () => {
        const resVal = parseIDR(inp?.value);
        const freeCash = Math.max(0, currentCash - resVal);
        if (prev) {
          prev.innerHTML = `
            <div><div class="summary-item-label">Uang Real di Kas Saat Ini</div><div class="summary-item-val num">${formatIDR(currentCash)}</div></div>
            <div><div class="summary-item-label">Kas Bebas Setelah Cadangan</div><div class="summary-item-val num" style="color:${freeCash > 0 ? 'var(--success)' : 'var(--warning)'};">${formatIDR(freeCash)}</div></div>
          `;
        }
      };
      inp?.addEventListener('input', refresh);
      panel.querySelectorAll('[data-res-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (inp) inp.value = formatIDRInput(Number(btn.dataset.resPreset || 0));
          refresh();
        });
      });
      refresh();

      panel.querySelector('#toko-reserve-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = parseIDR(inp?.value);
        try {
          engine.updateBusiness({ safeCashReserve: val });
          closeModal();
          showToast(`Uang pegangan toko diatur ke ${formatIDR(val)}`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openTokoWithdrawProfitModal(
  engine,
  { sisaKeuntungan = 0, batasAman = 0, kasReal = 0, cadanganKas = 5_000_000, defaultDate = todayWIB(), editTxId = null } = {}
) {
  const existing = editTxId ? (engine.state.capitalTransactions || []).find((c) => c.id === editTxId) : null;
  const accounts = (engine.state.accounts || []).filter((a) => a.isActive);
  if (accounts.length === 0) {
    showToast('Belum ada akun kas / rekening aktif', 'error');
    return;
  }
  const effectiveSisaUntung = sisaKeuntungan + (existing ? existing.amount : 0);
  const effectiveKasReal = kasReal + (existing ? existing.amount : 0);
  const effectiveBatasAman = Math.max(0, Math.min(effectiveSisaUntung, Math.max(0, effectiveKasReal - cadanganKas)));
  const txDateVal = existing?.txDate || (defaultDate && defaultDate <= todayWIB() ? defaultDate : todayWIB());

  openModal({
    title: existing ? 'Edit Tarik Keuntungan Toko' : 'Tarik Keuntungan Toko',
    size: 'sm',
    bodyHTML: `
      <form id="toko-wd-form" class="form-grid">
        <div class="form-field full">
          <div class="summary-box" style="margin-top:0;">
            <div>
              <div class="summary-item-label">Batas Aman Ambil</div>
              <div class="summary-item-val num" style="color:${effectiveBatasAman > 0 ? 'var(--success)' : 'var(--warning)'};">${formatIDR(effectiveBatasAman)}</div>
            </div>
            <div>
              <div class="summary-item-label">Uang Real di Kas</div>
              <div class="summary-item-val num">${formatIDR(effectiveKasReal)}</div>
            </div>
            <div>
              <div class="summary-item-label">Sisa Untung Periode</div>
              <div class="summary-item-val num">${formatIDR(effectiveSisaUntung)}</div>
            </div>
          </div>
        </div>
        <div class="form-field full">
          <label>Ambil dari Rekening / Kas <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts
              .map(
                (a) =>
                  `<option value="${a.id}" ${existing?.accountId === a.id ? 'selected' : ''}>${escapeHTML(a.name)} (Saldo: ${formatIDR(engine.getAccountBalance(a.id))})</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-field full">
          <label>Tanggal Ambil <span class="req">*</span></label>
          <input class="input" type="date" name="txDate" value="${escapeHTML(txDateVal)}" required />
        </div>
        <div class="form-field full">
          <label>Nominal Diambil (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="toko-wd-amt" inputmode="numeric" value="${existing ? formatIDRInput(existing.amount) : ''}" placeholder="Contoh: 5.000.000" required />
          ${
            effectiveBatasAman > 0
              ? `<span class="field-hint"><button type="button" class="btn btn-ghost btn-sm" id="toko-wd-fill-safe" style="padding:2px 6px;">Isi Batas Aman (${formatIDR(effectiveBatasAman)})</button></span>`
              : ''
          }
        </div>
        <div class="form-field full">
          <label>Catatan <span class="req">*</span></label>
          <input class="input" name="notes" value="${escapeHTML(existing?.notes || 'Tarik keuntungan toko')}" required />
        </div>
        <div class="form-field full">
          <div id="toko-wd-prev" class="field-hint" style="font-weight:600;line-height:1.45;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="toko-wd-form" class="btn btn-primary">${icon('checkCircle', 14)} ${existing ? 'Simpan Perubahan' : 'Simpan Penarikan'}</button>
    `,
    onMount: (panel) => {
      const amtInp = panel.querySelector('#toko-wd-amt');
      const prevEl = panel.querySelector('#toko-wd-prev');
      const refresh = () => {
        const amt = parseIDR(amtInp?.value);
        const sisaKas = effectiveKasReal - amt;
        if (!prevEl) return;
        if (amt <= 0) {
          prevEl.innerHTML = '';
          return;
        }
        if (sisaKas < 0) {
          prevEl.innerHTML = `<span style="color:var(--danger);">Saldo Kas tidak cukup! Uang real di Kas cuma ${formatIDR(effectiveKasReal)}.</span>`;
        } else if (amt > effectiveBatasAman) {
          prevEl.innerHTML = `<span style="color:var(--warning);">Perhatian: melebihi batas aman (${formatIDR(effectiveBatasAman)}). Uang real di Kas Toko nanti cuma tersisa ${formatIDR(sisaKas)} (di bawah pegangan ${formatIDR(cadanganKas)}).</span>`;
        } else {
          prevEl.innerHTML = `<span style="color:var(--success);">Aman! Setelah diambil ${formatIDR(amt)}, uang real di Kas Toko masih tersisa ${formatIDR(sisaKas)}.</span>`;
        }
      };
      amtInp?.addEventListener('input', refresh);
      refresh();
      panel.querySelector('#toko-wd-fill-safe')?.addEventListener('click', () => {
        if (amtInp) amtInp.value = formatIDRInput(effectiveBatasAman);
        refresh();
      });
      panel.querySelector('#toko-wd-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        try {
          if (existing) {
            engine.updateCapitalTransaction(existing.id, {
              accountId: fd.get('accountId'),
              txType: 'DRAWING',
              txDate: fd.get('txDate'),
              amount,
              notes: fd.get('notes'),
              isLoan: false,
              isLoanRepayment: false,
            });
            showToast('Penarikan keuntungan berhasil diperbarui');
          } else {
            engine.recordCapitalTransaction({
              accountId: fd.get('accountId'),
              txType: 'DRAWING',
              txDate: fd.get('txDate'),
              amount,
              notes: fd.get('notes'),
              isLoan: false,
              isLoanRepayment: false,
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
