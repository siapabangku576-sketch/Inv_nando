// Dashboard overview built on Clearday DESIGN.md tokens and anti-slop discipline.

import { escapeHTML, formatDateID, formatIDR, formatPercent, todayWIB } from '../utils/format.js';
import { icon } from '../components/icons.js';
import {
  emptyStateHTML,
  paymentStatusBadge,
  renderHorizontalBars,
  renderRevenueChartSVG,
  settlementStatusBadge,
} from '../components/ui.js';

function kpiTile({ iconName, tone = 'neutral', label, value, sub, valueClass = '' }) {
  return `
    <div class="kpi-card kpi-clearday">
      <div class="kpi-tray-icon ${tone}">${icon(iconName, 18)}</div>
      <div class="kpi-clearday-body">
        <div class="kpi-label">${escapeHTML(label)}</div>
        <div class="kpi-value num ${valueClass}">${escapeHTML(value)}</div>
        <div class="kpi-sub">${escapeHTML(sub)}</div>
      </div>
    </div>
  `;
}

export function renderDashboardPage(container, ctx) {
  const { engine, filters, navigate } = ctx;
  const user = engine.getCurrentUser();
  const isMaster = engine.isMaster(user);
  const canViewCost = isMaster && engine.hasPermission('viewCost');
  const data = engine.getDashboard({
    startDate: filters.startDate,
    endDate: filters.endDate,
    storeId: filters.storeId,
  });
  const k = data.kpis;
  const overdueCount = data.pendingSettlements.filter((x) => x.isOverdue).length;
  const cleanGreetingName = String(user.displayName || 'Pengguna').replace(/\s*\([^)]*\)\s*$/g, '').trim() || user.displayName;

  // Staff role sees only operational sales and stock readiness (no capital/cost/cash exposure).
  if (!isMaster) {
    container.innerHTML = `
      <div class="dash-hero-banner">
        <div class="dash-hero-bg" aria-hidden="true"></div>
        <div class="dash-hero-content">
          <div class="dash-hero-greeting">Halo, ${escapeHTML(cleanGreetingName)}</div>
          <div class="dash-hero-sub">Kelola penjualan, barter, stok unit cabang, dan Stock Opname per ${formatDateID(todayWIB())}.</div>
          <div class="dash-hero-actions">
            <button type="button" class="btn btn-hero-solid" id="staff-go-sales">${icon('plus', 15)} Buat Penjualan</button>
            <button type="button" class="btn btn-hero-outline" id="staff-go-inv">${icon('smartphone', 15)} Stok Unit</button>
            <button type="button" class="btn btn-hero-outline" id="staff-go-so">${icon('clipboardCheck', 15)} Stock Opname</button>
          </div>
        </div>
        <div class="dash-hero-visual" aria-hidden="true">
          <img src="assets/img/hero-iphones.png?v=4" alt="" width="476" height="612" fetchpriority="high" />
        </div>
      </div>

      <div class="kpi-grid cols-4">
        ${kpiTile({ iconName: 'checkCircle', tone: 'success', label: 'Unit Siap Jual', value: `${k.readyUnitsCount} unit`, sub: 'Tersedia untuk penjualan', valueClass: 'success' })}
        ${kpiTile({ iconName: 'wrench', tone: 'warning', label: 'Maintenance', value: `${k.maintenanceUnitsCount} unit`, sub: 'Sedang servis / QC', valueClass: k.maintenanceUnitsCount > 0 ? 'warning' : '' })}
        ${kpiTile({ iconName: 'clock', tone: 'neutral', label: 'Belum Siap Jual', value: `${k.notReadyUnitsCount} unit`, sub: 'Menunggu pengecekan' })}
        ${kpiTile({ iconName: 'shoppingBag', tone: 'primary', label: 'Unit Terjual', value: `${k.unitTerjual} unit`, sub: 'Periode terpilih' })}
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Komposisi Stok Cabang Anda</div>
              <div class="card-desc">Jumlah unit aktif per ${formatDateID(filters.endDate)}</div>
            </div>
          </div>
          <div class="card-body">
            ${renderHorizontalBars(data.stockByBranch, {
              labelKey: 'storeName',
              valueKey: 'count',
              subFormatter: (i) => `${i.count} unit`,
            })}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Transaksi Penjualan Terbaru</div>
              <div class="card-desc">6 transaksi terakhir cabang Anda</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="dash-go-sales">Semua Penjualan</button>
          </div>
          <div class="card-body" style="padding:0;">
            ${
              data.recentSales.length === 0
                ? emptyStateHTML('Belum ada penjualan', 'Catat penjualan unit Siap Jual dari menu Penjualan.', 'shoppingBag')
                : `<div class="table-wrap">
                    <table>
                      <thead><tr><th>Tanggal</th><th>Unit &amp; Pembeli</th><th>Status Bayar</th></tr></thead>
                      <tbody>
                        ${data.recentSales
                          .map(
                            (r) => `<tr>
                              <td>${formatDateID(r.sale.saleDate)}</td>
                              <td>
                                <div style="font-weight:600;">${escapeHTML(r.unit?.modelName || '-')} ${escapeHTML(r.unit?.storage || '')}</div>
                                <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.sale.customerName)} · IMEI ${escapeHTML(r.unit?.imei1 || '-')}</div>
                              </td>
                              <td>${paymentStatusBadge(r.paymentStatus)}</td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
          </div>
        </div>
      </div>
    `;

    container.querySelector('#staff-go-sales')?.addEventListener('click', () => navigate('sales'));
    container.querySelector('#staff-go-inv')?.addEventListener('click', () => navigate('inventory', 'list'));
    container.querySelector('#staff-go-so')?.addEventListener('click', () => navigate('stockOpname'));
    container.querySelector('#dash-go-sales')?.addEventListener('click', () => navigate('sales'));
    return;
  }

  container.innerHTML = `
    <div class="dash-hero-banner">
      <div class="dash-hero-bg" aria-hidden="true"></div>
      <div class="dash-hero-content">
        <div class="dash-hero-greeting">Halo, ${escapeHTML(cleanGreetingName)}</div>
        <div class="dash-hero-sub">Pantau posisi stok IMEI, arus penjualan, pencairan dana platform, dan kesehatan kas toko dalam satu tampilan.</div>
        <div class="dash-hero-actions">
          <button type="button" class="btn btn-hero-solid" id="master-quick-sale">${icon('plus', 15)} Buat Penjualan</button>
          <button type="button" class="btn btn-hero-outline" id="master-quick-receive">${icon('box', 15)} Barang Masuk</button>
          <button type="button" class="btn btn-hero-outline" id="master-quick-so">${icon('clipboardCheck', 15)} Stock Opname</button>
        </div>
      </div>
      <div class="dash-hero-visual" aria-hidden="true">
        <img src="assets/img/hero-iphones.png?v=4" alt="" width="476" height="612" fetchpriority="high" />
      </div>
    </div>

    ${
      overdueCount > 0
        ? `<div class="alert alert-danger" style="justify-content:space-between;align-items:center;">
            <div style="display:flex;gap:10px;align-items:center;">
              ${icon('clock', 18)}
              <div><strong>${overdueCount} pencairan dana platform melewati estimasi cair</strong> dan belum dikonfirmasi masuk ke rekening.</div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" id="dash-go-settlements">Tinjau Pencairan</button>
          </div>`
        : ''
    }

    <div class="kpi-grid">
      ${kpiTile({ iconName: 'box', tone: 'neutral', label: 'Total Unit Aktif', value: `${k.totalUnitTersedia} unit`, sub: `${k.readyUnitsCount} Siap Jual · ${k.maintenanceUnitsCount} Maint` })}
      ${kpiTile({ iconName: 'layers', tone: 'neutral', label: 'Nilai Persediaan', value: canViewCost ? formatIDR(k.nilaiPersediaan) : 'Terkunci', sub: 'Total harga modal stok' })}
      ${kpiTile({ iconName: 'shoppingBag', tone: 'neutral', label: 'Unit Terjual', value: `${k.unitTerjual} unit`, sub: 'Periode terpilih' })}
      ${kpiTile({ iconName: 'trendingUp', tone: 'primary', label: 'Omzet Penjualan', value: formatIDR(k.omzet), sub: 'Total penjualan periode' })}
      ${kpiTile({ iconName: 'wallet', tone: canViewCost && k.labaBersih < 0 ? 'danger' : 'success', label: 'Laba Bersih', value: canViewCost ? formatIDR(k.labaBersih) : 'Terkunci', sub: `Margin: ${formatPercent(k.labaBersih, k.omzet)}`, valueClass: canViewCost && k.labaBersih < 0 ? 'danger' : '' })}
    </div>

    <div class="grid-main-side">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Omzet &amp; Laba Kotor per Tanggal</div>
            <div class="card-desc">Berdasarkan tanggal transaksi penjualan pada periode terpilih</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="dash-go-reports">Lihat Laporan</button>
        </div>
        <div class="card-body">
          ${renderRevenueChartSVG(data.revenueTrend)}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Penjualan per Model iPhone</div>
            <div class="card-desc">Model terlaris pada periode ini</div>
          </div>
        </div>
        <div class="card-body">
          ${renderHorizontalBars(data.salesByModel, {
            labelKey: 'model',
            valueKey: 'omzet',
            subFormatter: (i) => `${i.count} unit · ${formatIDR(i.omzet)}`,
          })}
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      ${kpiTile({ iconName: 'wallet', tone: 'success', label: 'Saldo Kas & Bank', value: formatIDR(k.saldoKasBank), sub: 'Dana benar-benar tersedia' })}
      ${kpiTile({ iconName: 'receipt', tone: 'neutral', label: 'HPP', value: canViewCost ? formatIDR(k.hpp) : 'Terkunci', sub: 'Modal unit terjual' })}
      ${kpiTile({ iconName: 'barChart', tone: 'neutral', label: 'Laba Kotor', value: canViewCost ? formatIDR(k.labaKotor) : 'Terkunci', sub: 'Omzet − HPP' })}
      ${kpiTile({ iconName: 'clock', tone: k.danaTertahan > 0 ? 'warning' : 'neutral', label: 'Dana Tertahan', value: formatIDR(k.danaTertahan), sub: 'Menunggu cair otomatis', valueClass: k.danaTertahan > 0 ? 'warning' : '' })}
      ${kpiTile({ iconName: 'receipt', tone: k.piutangPelanggan > 0 ? 'warning' : 'neutral', label: 'Piutang Pelanggan', value: formatIDR(k.piutangPelanggan), sub: 'Sisa tagihan belum lunas', valueClass: k.piutangPelanggan > 0 ? 'warning' : '' })}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Komposisi Stok per Cabang</div>
            <div class="card-desc">Unit aktif per ${formatDateID(filters.endDate)}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="dash-go-inventory">Kelola Stok</button>
        </div>
        <div class="card-body">
          ${renderHorizontalBars(data.stockByBranch, {
            labelKey: 'storeName',
            valueKey: 'count',
            color: 'var(--success)',
            subFormatter: (i) => `${i.count} unit${canViewCost ? ' · ' + formatIDR(i.value) : ''}`,
          })}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Ringkasan Saldo per Rekening</div>
            <div class="card-desc">Posisi kas &amp; e-wallet per ${formatDateID(filters.endDate)}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="dash-go-accounts">Mutasi Rekening</button>
        </div>
        <div class="card-body" style="padding:0;">
          ${
            data.accountBalances.length === 0
              ? emptyStateHTML('Belum ada rekening', 'Tambahkan kas/rekening melalui menu Pengaturan.', 'wallet')
              : `<div class="table-wrap">
                  <table>
                    <thead><tr><th>Akun</th><th>Tipe</th><th class="num">Saldo</th></tr></thead>
                    <tbody>
                      ${data.accountBalances
                        .map(
                          (a) => `<tr>
                            <td><strong>${escapeHTML(a.name)}</strong></td>
                            <td><span class="badge badge-neutral">${escapeHTML(a.type)}</span></td>
                            <td class="num" style="font-weight:700;">${formatIDR(a.balance)}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Pencairan Dana Pending</div>
            <div class="card-desc">Otomatis cair ke akun rencana saat mencapai tanggal estimasi cair</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="dash-open-settle">Buka Pencairan</button>
        </div>
        <div class="card-body" style="padding:0;">
          ${
            data.pendingSettlements.length === 0
              ? emptyStateHTML('Tidak ada dana tertahan', 'Semua pembayaran platform telah cair.', 'checkCircle')
              : `<div class="table-wrap">
                  <table>
                    <thead><tr><th>Transaksi</th><th>Platform</th><th>Est. Cair</th><th class="num">Bruto</th><th>Status</th></tr></thead>
                    <tbody>
                      ${data.pendingSettlements
                        .slice(0, 6)
                        .map(
                          (item) => `<tr>
                            <td>
                              <div style="font-weight:600;">${escapeHTML(item.sale.saleNumber)}</div>
                              <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(item.sale.customerName)}</div>
                            </td>
                            <td>${escapeHTML(item.platformName)}</td>
                            <td>${formatDateID(item.payment.expectedSettlementDate)}</td>
                            <td class="num" style="font-weight:600;">${formatIDR(item.payment.grossAmount)}</td>
                            <td>${settlementStatusBadge('PENDING', item.isOverdue)}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Transaksi Penjualan Terbaru</div>
            <div class="card-desc">6 transaksi terakhir pada periode terpilih</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="dash-go-sales">Semua Penjualan</button>
        </div>
        <div class="card-body" style="padding:0;">
          ${
            data.recentSales.length === 0
              ? emptyStateHTML('Belum ada penjualan', 'Catat penjualan unit Siap Jual dari menu Penjualan.', 'shoppingBag')
              : `<div class="table-wrap">
                  <table>
                    <thead><tr><th>Tanggal</th><th>Unit &amp; Pelanggan</th><th class="num">Harga Jual</th><th>Bayar</th></tr></thead>
                    <tbody>
                      ${data.recentSales
                        .map(
                          (r) => `<tr>
                            <td>${formatDateID(r.sale.saleDate)}</td>
                            <td>
                              <div style="font-weight:600;">${escapeHTML(r.unit?.modelName || '-')} ${escapeHTML(r.unit?.storage || '')}</div>
                              <div style="font-size:11.5px;color:var(--muted);">${escapeHTML(r.sale.customerName)} · ${escapeHTML(r.platformName)}</div>
                            </td>
                            <td class="num" style="font-weight:600;">${formatIDR(r.sale.salePrice)}</td>
                            <td>${paymentStatusBadge(r.paymentStatus)}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>
    </div>
  `;

  container.querySelector('#master-quick-sale')?.addEventListener('click', () => navigate('sales'));
  container.querySelector('#master-quick-receive')?.addEventListener('click', () => navigate('inventory', 'receive'));
  container.querySelector('#master-quick-so')?.addEventListener('click', () => navigate('stockOpname'));
  container.querySelector('#dash-go-settlements')?.addEventListener('click', () => navigate('settlements'));
  container.querySelector('#dash-open-settle')?.addEventListener('click', () => navigate('settlements'));
  container.querySelector('#dash-go-reports')?.addEventListener('click', () => navigate('reports', 'pnl'));
  container.querySelector('#dash-go-inventory')?.addEventListener('click', () => navigate('inventory', 'list'));
  container.querySelector('#dash-go-accounts')?.addEventListener('click', () => navigate('accounts'));
  container.querySelector('#dash-go-sales')?.addEventListener('click', () => navigate('sales'));
}
