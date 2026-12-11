// Page: Financial Reports (Laporan Penjualan, Arus Kas, Laba Rugi, Neraca Sederhana)

import {
  downloadTextFile,
  escapeHTML,
  formatDateID,
  formatIDR,
  formatPercent,
  toCSV,
} from '../utils/format.js';
import { icon } from '../components/icons.js';
import { generateFullReportPDF } from '../components/reportPdf.js';
import {
  bindPaginationBar,
  bindSortHeaders,
  emptyStateHTML,
  paginateList,
  renderPaginationBar,
  renderSortHeader,
  settlementStatusBadge,
  showToast,
  sortRowsBy,
} from '../components/ui.js';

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
        <button type="button" class="tab-btn ${activeTab === 'balance' ? 'active' : ''}" data-rep-tab="balance" ${canViewReports ? '' : 'disabled'}>Neraca Sederhana</button>
      </div>
      <div class="no-print" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="filter-pill" title="Rentang tanggal unduh PDF laporan">
          <input type="date" id="rep-pdf-start" value="${ctx.filters.startDate}" aria-label="Tanggal mulai PDF" />
          <span style="color:var(--muted);">–</span>
          <input type="date" id="rep-pdf-end" value="${ctx.filters.endDate}" aria-label="Tanggal akhir PDF" />
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="rep-download-pdf">${icon('download', 14)} Unduh PDF Lengkap</button>
      </div>
    </div>
    <div id="rep-body" style="margin-top:16px;"></div>
  `;

  container.querySelectorAll('[data-rep-tab]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('reports', btn.dataset.repTab));
  });
  container.querySelector('#rep-download-pdf')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="btn-spinner"></span> Membuat PDF...`;
    try {
      const startDate = container.querySelector('#rep-pdf-start')?.value || ctx.filters.startDate;
      const endDate = container.querySelector('#rep-pdf-end')?.value || ctx.filters.endDate;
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
          <div class="card-desc">Periode ${formatDateID(filters.startDate)} s.d. ${formatDateID(filters.endDate)}</div>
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
  const cf = engine.getCashFlowReport({ startDate: filters.startDate, endDate: filters.endDate });
  const actualClosingCash = engine.getTotalCashBalance(filters.endDate);
  const matched = cf.closingCash === actualClosingCash;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Laporan Arus Kas Konsolidasi</div>
          <div class="card-desc">Periode ${formatDateID(filters.startDate)} s.d. ${formatDateID(filters.endDate)} · Penerimaan menggunakan tanggal dana benar-benar diterima (nominal bersih). Transfer internal dikecualikan dari arus kas konsolidasi.</div>
        </div>
        <span class="badge ${matched ? 'badge-success' : 'badge-danger'}">
          ${icon(matched ? 'checkCircle' : 'alertTriangle', 13)} ${matched ? 'Cocok dengan Saldo Akun' : 'Selisih Rekonsiliasi!'}
        </span>
      </div>
      <div class="card-body">
        <table class="fin-table">
          <tbody>
            <tr class="total-row">
              <td>Saldo Kas & Rekening Awal Periode (sebelum ${formatDateID(filters.startDate)})</td>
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
              <td>− Pembayaran pembelian persediaan iPhone</td>
              <td class="num" style="color:var(--danger);">${formatIDR(-cf.inventoryPurchaseOutflow)}</td>
            </tr>
            <tr class="indent">
              <td>− Pengeluaran operasional toko</td>
              <td class="num" style="color:var(--danger);">${formatIDR(-cf.operatingExpenseOutflow)}</td>
            </tr>
            ${
              cf.transferFeeOutflow > 0
                ? `<tr class="indent"><td>− Biaya admin transfer bank</td><td class="num" style="color:var(--danger);">${formatIDR(-cf.transferFeeOutflow)}</td></tr>`
                : ''
            }
            ${
              cf.refundOutflow > 0
                ? `<tr class="indent"><td>− Pengembalian dana retur/pembatalan</td><td class="num" style="color:var(--danger);">${formatIDR(-cf.refundOutflow)}</td></tr>`
                : ''
            }
            <tr>
              <td><strong>Arus Kas Bersih dari Aktivitas Operasional</strong></td>
              <td class="num"><strong>${formatIDR(cf.netOperating)}</strong></td>
            </tr>
            <tr class="section-row"><td colspan="2">Aktivitas Pendanaan (Modal & Prive)</td></tr>
            <tr class="indent">
              <td>+ Saldo awal / setoran modal pemilik</td>
              <td class="num" style="color:var(--success);">${formatIDR(cf.capitalInjectionInflow)}</td>
            </tr>
            <tr class="indent">
              <td>− Penarikan modal (Prive)</td>
              <td class="num" style="color:var(--danger);">${formatIDR(-cf.capitalDrawingOutflow)}</td>
            </tr>
            <tr>
              <td><strong>Arus Kas Bersih dari Aktivitas Pendanaan</strong></td>
              <td class="num"><strong>${formatIDR(cf.netFinancing)}</strong></td>
            </tr>
            <tr class="total-row">
              <td>Saldo Kas & Rekening Akhir Periode (per ${formatDateID(filters.endDate)})</td>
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
    startDate: filters.startDate,
    endDate: filters.endDate,
    storeId: filters.storeId,
  });
  const catEntries = Object.entries(pnl.expenseByCategory).sort((a, b) => b[1] - a[1]);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Laporan Laba Rugi Sederhana</div>
          <div class="card-desc">Periode ${formatDateID(filters.startDate)} s.d. ${formatDateID(filters.endDate)} · Omzet & HPP diakui pada tanggal penjualan; biaya platform diakui saat dana cair (basis aktual).</div>
        </div>
        <span class="badge badge-primary">Margin Kotor: ${formatPercent(pnl.labaKotor, pnl.omzet)}</span>
      </div>
      <div class="card-body">
        <table class="fin-table">
          <tbody>
            <tr class="section-row"><td colspan="2">Pendapatan & Harga Pokok Penjualan</td></tr>
            <tr class="indent"><td>Omzet Penjualan</td><td class="num"><strong>${formatIDR(pnl.omzet)}</strong></td></tr>
            <tr class="indent"><td>− Harga Pokok Penjualan (HPP)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.hpp)}</td></tr>
            <tr class="total-row">
              <td>Laba Kotor</td>
              <td class="num" style="color:${pnl.labaKotor >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatIDR(pnl.labaKotor)}</td>
            </tr>
            <tr class="section-row"><td colspan="2">Beban Usaha</td></tr>
            <tr class="indent"><td>− Biaya Platform Aktual (potongan pencairan)</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.biayaPlatform)}</td></tr>
            <tr class="indent"><td>− Biaya Operasional Toko</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.biayaOperasional)}</td></tr>
            ${catEntries
              .map(
                ([cat, amt]) =>
                  `<tr class="indent"><td style="padding-left:44px;color:var(--muted);font-size:12.5px;">· ${escapeHTML(cat)}</td><td class="num" style="color:var(--muted);font-size:12.5px;">${formatIDR(amt)}</td></tr>`
              )
              .join('')}
            ${
              pnl.biayaTransfer > 0
                ? `<tr class="indent"><td>− Biaya Transfer Bank</td><td class="num" style="color:var(--danger);">${formatIDR(-pnl.biayaTransfer)}</td></tr>`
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
}

function renderBalanceSheetTab(container, ctx) {
  const { engine, filters } = ctx;
  const bs = engine.getBalanceSheet(filters.endDate);
  const balanced = bs.selisihNeraca === 0;

  container.innerHTML = `
    <div class="alert ${balanced ? 'alert-success' : 'alert-danger'}" style="justify-content:space-between;align-items:center;">
      <div style="display:flex;gap:10px;align-items:center;">
        ${icon(balanced ? 'checkCircle' : 'alertTriangle', 18)}
        <div>
          <strong>Posisi Neraca per ${formatDateID(bs.asOfDate)} (Kumulatif):</strong>
          Total Aset (<span class="num">${formatIDR(bs.aset.totalAset)}</span>) = Total Liabilitas & Ekuitas (<span class="num">${formatIDR(bs.totalLiabilitasDanEkuitas)}</span>)
        </div>
      </div>
      <strong>Selisih Neraca: <span class="num">${formatIDR(bs.selisihNeraca)}</span></strong>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Aset</div></div>
        <div class="card-body">
          <table class="fin-table">
            <tbody>
              <tr><td>Kas dan Rekening (Tersedia)</td><td class="num">${formatIDR(bs.aset.kasDanRekening)}</td></tr>
              <tr><td>Persediaan Unit iPhone Tersedia</td><td class="num">${formatIDR(bs.aset.persediaan)}</td></tr>
              <tr><td>Piutang Pelanggan</td><td class="num">${formatIDR(bs.aset.piutangPelanggan)}</td></tr>
              <tr><td>Dana Platform Belum Cair (Tertahan)</td><td class="num">${formatIDR(bs.aset.danaTertahan)}</td></tr>
              <tr class="total-row"><td>Total Aset</td><td class="num" style="font-size:15px;">${formatIDR(bs.aset.totalAset)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Liabilitas & Ekuitas</div></div>
        <div class="card-body">
          <table class="fin-table">
            <tbody>
              <tr class="section-row"><td colspan="2">Liabilitas</td></tr>
              <tr class="indent"><td>Utang Usaha</td><td class="num">${formatIDR(bs.liabilitas.utang)}</td></tr>
              <tr class="section-row"><td colspan="2">Ekuitas</td></tr>
              <tr class="indent"><td>Modal Awal & Tambahan Modal</td><td class="num">${formatIDR(bs.ekuitas.modalDisetor)}</td></tr>
              <tr class="indent"><td>− Prive / Penarikan Modal</td><td class="num" style="color:var(--danger);">${formatIDR(-bs.ekuitas.prive)}</td></tr>
              <tr class="indent"><td>Akumulasi Laba / Rugi</td><td class="num" style="color:${bs.ekuitas.akumulasiLabaRugi >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatIDR(bs.ekuitas.akumulasiLabaRugi)}</td></tr>
              <tr class="total-row"><td>Total Liabilitas & Ekuitas</td><td class="num" style="font-size:15px;">${formatIDR(bs.totalLiabilitasDanEkuitas)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="alert alert-warning" style="margin-bottom:0;">
      ${icon('alertTriangle', 16)}
      <div><strong>Catatan Keterbatasan:</strong> Neraca sederhana ini mengasumsikan pembelian stok dibayar langsung dan belum mencakup utang pemasok, pajak, penyusutan aset tetap, maupun jurnal pembukaan komprehensif. Gunakan sebagai alat bantu manajemen internal, bukan laporan keuangan formal siap audit.</div>
    </div>
  `;
}
