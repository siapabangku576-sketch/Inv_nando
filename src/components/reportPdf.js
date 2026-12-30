// Zero-dependency Multi-Page Direct Binary PDF 1.4 Report Generator (Foldline Clearday Executive Design)
// Supports rounded vector cards, right-aligned tabular financials, semantic pills, embedded JPEG photos, and A4 Portrait/Landscape.

import { formatDateID, formatIDR, formatPercent, todayWIB } from '../utils/format.js';

const C = {
  NAVY: '0.05 0.14 0.30',
  COBALT: '0.07 0.34 0.89',
  COBALT_DEEP: '0.05 0.25 0.68',
  SKY: '0.38 0.66 0.98',
  TINT: '0.89 0.94 1.00',
  PAPER: '0.98 0.99 1.00',
  TRAY: '0.94 0.96 0.98',
  WHITE: '1 1 1',
  BORDER: '0.86 0.89 0.94',
  BORDER_DARK: '0.18 0.22 0.30',
  INK: '0.06 0.09 0.16',
  MUTED: '0.36 0.43 0.53',
  MUTED_LIGHT: '0.84 0.91 0.99',
  EMERALD: '0.06 0.48 0.34',
  EMERALD_SOFT: '0.91 0.98 0.95',
  EMERALD_BRIGHT: '0.43 0.91 0.72',
  AMBER: '0.71 0.33 0.04',
  AMBER_SOFT: '1.00 0.96 0.89',
  ROSE: '0.78 0.19 0.26',
  ROSE_SOFT: '0.99 0.93 0.94',
  ROSE_BRIGHT: '0.99 0.64 0.69',
  OBSIDIAN: '0.07 0.09 0.15',
  SLATE_LIGHT: '0.78 0.83 0.90',
};

function pdfEsc(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '–' || ch === '—' || ch === '−') return '-';
      if (ch === '·') return '-';
      return ' ';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function trunc(str, max) {
  const s = String(str ?? '').trim();
  return s.length > max ? `${s.slice(0, Math.max(1, max - 2))}..` : s;
}

// Proportional Helvetica character width estimator (in em units) for razor-sharp right/center alignment
function approxTextWidth(str, size, bold = false) {
  const s = pdfEsc(str);
  let units = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ('ilI|!.,;:\'` '.includes(ch)) units += 0.28;
    else if ('fjrt()[]/\\-'.includes(ch)) units += 0.34;
    else if ('MWm@%'.includes(ch)) units += 0.86;
    else if (ch >= 'A' && ch <= 'Z') units += 0.67;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else units += 0.52;
  }
  return units * size * (bold ? 1.04 : 1.0);
}

async function dataUrlToJpegBytes(dataUrl, maxW = 140, maxH = 140) {
  if (!dataUrl || typeof document === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    const ratio = Math.min(maxW / (img.width || 1), maxH / (img.height || 1), 1);
    const w = Math.max(24, Math.round((img.width || maxW) * ratio));
    const h = Math.max(24, Math.round((img.height || maxH) * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.84);
    const b64 = jpegUrl.split(',')[1] || '';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, width: w, height: h };
  } catch {
    return null;
  }
}

function createCanvasHelpers(ops) {
  const rect = (x, y, w, h, rgb) => ops.push(`${rgb} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const strokeRect = (x, y, w, h, rgb = C.BORDER, lineWidth = 0.65) =>
    ops.push(`${rgb} RG ${lineWidth} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  const line = (x1, y1, x2, y2, rgb = C.BORDER, lineWidth = 0.6) =>
    ops.push(`${rgb} RG ${lineWidth} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);

  // True cubic Bezier rounded rectangle for crisp modern cards & pills
  const roundRect = (x, y, w, h, r = 6, { fill = null, stroke = null, lineWidth = 0.65 } = {}) => {
    const rad = Math.min(r, w / 2, h / 2);
    const k = rad * 0.55228475;
    const x2 = x + w;
    const y2 = y + h;
    const path = [
      `${(x + rad).toFixed(2)} ${y.toFixed(2)} m`,
      `${(x2 - rad).toFixed(2)} ${y.toFixed(2)} l`,
      `${(x2 - rad + k).toFixed(2)} ${y.toFixed(2)} ${x2.toFixed(2)} ${(y + rad - k).toFixed(2)} ${x2.toFixed(2)} ${(y + rad).toFixed(2)} c`,
      `${x2.toFixed(2)} ${(y2 - rad).toFixed(2)} l`,
      `${x2.toFixed(2)} ${(y2 - rad + k).toFixed(2)} ${(x2 - rad + k).toFixed(2)} ${y2.toFixed(2)} ${(x2 - rad).toFixed(2)} ${y2.toFixed(2)} c`,
      `${(x + rad).toFixed(2)} ${y2.toFixed(2)} l`,
      `${(x + rad - k).toFixed(2)} ${y2.toFixed(2)} ${x.toFixed(2)} ${(y2 - rad + k).toFixed(2)} ${x.toFixed(2)} ${(y2 - rad).toFixed(2)} c`,
      `${x.toFixed(2)} ${(y + rad).toFixed(2)} l`,
      `${x.toFixed(2)} ${(y + rad - k).toFixed(2)} ${(x + rad - k).toFixed(2)} ${y.toFixed(2)} ${(x + rad).toFixed(2)} ${y.toFixed(2)} c`,
      'h',
    ].join(' ');

    if (fill && stroke) {
      ops.push(`${fill} rg ${stroke} RG ${lineWidth} w ${path} B`);
    } else if (fill) {
      ops.push(`${fill} rg ${path} f`);
    } else if (stroke) {
      ops.push(`${stroke} RG ${lineWidth} w ${path} S`);
    }
  };

  const text = (x, y, str, { bold = false, size = 9, rgb = C.INK } = {}) => {
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfEsc(str)}) Tj ET`);
  };

  const textRight = (rightX, y, str, opts = {}) => {
    const size = opts.size ?? 9;
    const bold = Boolean(opts.bold);
    const w = approxTextWidth(str, size, bold);
    text(rightX - w, y, str, opts);
  };

  const textCenter = (centerX, y, str, opts = {}) => {
    const size = opts.size ?? 9;
    const bold = Boolean(opts.bold);
    const w = approxTextWidth(str, size, bold);
    text(centerX - w / 2, y, str, opts);
  };

  const pill = (x, y, label, bgRgb, textRgb, { size = 7, alignRight = false, minWidth = 0, borderRgb = null } = {}) => {
    const tw = approxTextWidth(label, size, true);
    const pw = Math.max(minWidth, tw + 12);
    const ph = size + 6;
    const bx = alignRight ? x - pw : x;
    roundRect(bx, y - 3, pw, ph, ph / 2, { fill: bgRgb, stroke: borderRgb, lineWidth: 0.5 });
    textCenter(bx + pw / 2, y + 0.5, label, { bold: true, size, rgb: textRgb });
    return pw;
  };

  const sectionHeading = (x, y, numLabel, title, rightNote = '', width = 523) => {
    roundRect(x, y - 3.5, 22, 15, 4, { fill: C.COBALT });
    textCenter(x + 11, y + 1, numLabel, { bold: true, size: 8, rgb: C.WHITE });
    text(x + 28, y + 1, title, { bold: true, size: 10.5, rgb: C.NAVY });
    if (rightNote) {
      textRight(x + width, y + 1.5, rightNote, { bold: true, size: 8, rgb: C.MUTED });
    }
    line(x, y - 8, x + width, y - 8, C.BORDER, 0.7);
  };

  return { rect, strokeRect, line, roundRect, text, textRight, textCenter, pill, sectionHeading };
}

function buildMultiPagePdf(pages, mediaBox = [0, 0, 595, 842]) {
  const enc = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const offsets = {};

  const pushStr = (s) => {
    const b = enc.encode(s);
    chunks.push(b);
    offset += b.length;
  };
  const pushBytes = (b) => {
    chunks.push(b);
    offset += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  let nextId = 5;
  const pageRecords = [];

  for (const page of pages) {
    const imgIds = [];
    for (const img of page.images || []) {
      const imgId = nextId++;
      imgIds.push({ name: img.name, id: imgId, img });
    }
    const contentId = nextId++;
    const pageId = nextId++;
    pageRecords.push({ pageId, contentId, imgIds, stream: page.stream });
  }

  const writeObj = (id, bodyStr) => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n${bodyStr}\nendobj\n`);
  };

  writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  writeObj(2, `<< /Type /Pages /Kids [${pageRecords.map((p) => `${p.pageId} 0 R`).join(' ')}] /Count ${pageRecords.length} >>`);
  writeObj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  writeObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  for (const pr of pageRecords) {
    for (const ref of pr.imgIds) {
      offsets[ref.id] = offset;
      pushStr(
        `${ref.id} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${ref.img.width} /Height ${ref.img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${ref.img.bytes.length} >>\nstream\n`
      );
      pushBytes(ref.img.bytes);
      pushStr('\nendstream\nendobj\n');
    }

    const streamBytes = enc.encode(pr.stream);
    offsets[pr.contentId] = offset;
    pushStr(`${pr.contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('\nendstream\nendobj\n');

    const xobjDict = pr.imgIds.length
      ? ` /XObject << ${pr.imgIds.map((r) => `/${r.name} ${r.id} 0 R`).join(' ')} >>`
      : '';
    writeObj(
      pr.pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [${mediaBox.join(' ')}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjDict} >> /Contents ${pr.contentId} 0 R >>`
    );
  }

  const xrefPos = offset;
  pushStr(`xref\n0 ${nextId}\n0000000000 65535 f \n`);
  for (let i = 1; i < nextId; i++) {
    pushStr(`${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function triggerBrowserDownload(bytes, filename) {
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export async function generateFullReportPDF({ engine, startDate, endDate, storeId = '' }) {
  const user = engine.getCurrentUser();
  const canViewCost = engine.isMaster(user) && engine.hasPermission('viewCost');
  const salesRep = engine.getSalesReport({ startDate, endDate, storeId });
  const pnl = engine.getProfitLossReport({ startDate, endDate, storeId: storeId || null });
  const bs = engine.getBalanceSheet(endDate);
  const storeName = storeId ? engine.state.stores.find((s) => s.id === storeId)?.name || 'Cabang' : 'Semua Cabang';
  const bizName = String(engine.state.business.name || 'iStock Indonesia').replace(/\s*\(Demo\)\s*/gi, '').trim();

  const expenses = engine.state.expenses
    .filter((e) => e.expenseDate >= startDate && e.expenseDate <= endDate)
    .filter((e) => !storeId || e.storeId === storeId)
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));

  const stockUnits = engine.state.inventoryUnits
    .filter((u) => ['AVAILABLE', 'MAINTENANCE', 'NOT_READY'].includes(u.status))
    .filter((u) => !storeId || u.currentStoreId === storeId)
    .sort((a, b) => a.modelName.localeCompare(b.modelName));

  const pages = [];
  const PAGE_W = 595;
  const MARGIN = 36;
  const CONTENT_W = PAGE_W - MARGIN * 2; // 523pt

  const createPage = (sectionTitle) => {
    const ops = [];
    const images = [];
    const h = createCanvasHelpers(ops);

    // Executive Clearday Navy-Cobalt Masthead
    h.rect(0, 766, PAGE_W, 76, C.NAVY);
    // Subtle geometric accent ribbon on right side of masthead
    ops.push(`${C.COBALT_DEEP} rg 420 766 m 595 766 l 595 842 l 465 842 l h f`);
    h.rect(0, 763, PAGE_W, 3, C.SKY);

    // Crisp Brand Emblem Mark
    h.roundRect(MARGIN, 786, 34, 34, 8, { fill: C.WHITE });
    h.textCenter(MARGIN + 17, 798.5, 'iS', { bold: true, size: 13.5, rgb: C.COBALT });

    h.text(MARGIN + 44, 811, bizName, { bold: true, size: 15, rgb: C.WHITE });
    h.text(MARGIN + 44, 796, sectionTitle, { bold: true, size: 8.5, rgb: C.SKY });
    h.text(MARGIN + 44, 783, `Cabang: ${storeName}  |  Dicetak: ${formatDateID(todayWIB())} WIB`, {
      size: 7.8,
      rgb: C.MUTED_LIGHT,
    });

    // Right Periode Pill Box
    h.roundRect(410, 784, 149, 36, 7, { fill: C.NAVY, stroke: C.SKY, lineWidth: 0.6 });
    h.text(420, 809, 'PERIODE LAPORAN', { bold: true, size: 6.5, rgb: C.SKY });
    h.text(420, 794, trunc(`${formatDateID(startDate)} - ${formatDateID(endDate)}`, 24), {
      bold: true,
      size: 7.8,
      rgb: C.WHITE,
    });

    const pageObj = { ops, images, ...h, y: 744 };
    pages.push(pageObj);
    return pageObj;
  };

  // PAGE 1: Executive Financial Dashboard & Sales Detail
  let p = createPage('LAPORAN EKSEKUTIF PENJUALAN, KEUANGAN & STOK');

  const totalExpAll = (pnl.biayaOperasional || 0) + (pnl.biayaPlatform || 0) + (pnl.biayaTransfer || 0);
  const activeSales = salesRep.rows.filter((r) => r.sale.status === 'ACTIVE');
  const kasSaldo = bs.aset?.kasDanRekening || 0;

  const kpis = [
    {
      lbl: 'OMZET PENJUALAN',
      val: formatIDR(pnl.omzet || 0),
      sub: `${activeSales.length} transaksi aktif`,
      accent: C.COBALT,
      valRgb: C.COBALT,
    },
    {
      lbl: 'TOTAL PENGELUARAN',
      val: formatIDR(totalExpAll),
      sub: `${expenses.length} item operasional`,
      accent: C.ROSE,
      valRgb: C.ROSE,
    },
    {
      lbl: canViewCost ? 'LABA BERSIH' : 'UNIT TERJUAL',
      val: canViewCost ? formatIDR(pnl.labaBersih || 0) : `${salesRep.totals.activeCount} unit`,
      sub: canViewCost ? `Margin ${formatPercent(pnl.labaBersih || 0, pnl.omzet || 0)}` : 'Periode terpilih',
      accent: canViewCost && (pnl.labaBersih || 0) < 0 ? C.ROSE : C.EMERALD,
      valRgb: canViewCost && (pnl.labaBersih || 0) < 0 ? C.ROSE : C.EMERALD,
    },
    {
      lbl: 'SALDO KAS & BANK',
      val: formatIDR(kasSaldo),
      sub: 'Dana tersedia per akhir periode',
      accent: C.NAVY,
      valRgb: C.NAVY,
    },
  ];

  kpis.forEach((k, i) => {
    const cardW = 124;
    const gap = 9;
    const x = MARGIN + i * (cardW + gap);
    const y = 684;
    p.roundRect(x, y, cardW, 56, 8, { fill: C.PAPER, stroke: C.BORDER, lineWidth: 0.7 });
    p.roundRect(x + 1, y + 53, cardW - 2, 3, 1.5, { fill: k.accent });
    p.text(x + 10, y + 40, k.lbl, { bold: true, size: 6.8, rgb: C.MUTED });
    p.text(x + 10, y + 23, trunc(k.val, 18), { bold: true, size: 10.5, rgb: k.valRgb });
    p.text(x + 10, y + 10, trunc(k.sub, 23), { size: 7, rgb: C.MUTED });
  });

  // Compact 2-Column Financial Snapshot Card (Laba Rugi & Posisi Aset)
  const snapY = 594;
  p.roundRect(MARGIN, snapY, CONTENT_W, 78, 8, { fill: C.WHITE, stroke: C.BORDER, lineWidth: 0.7 });
  p.rect(MARGIN + CONTENT_W / 2, snapY + 10, 0.7, 58, C.BORDER);

  // Left half: Ringkasan Laba Rugi
  p.text(MARGIN + 12, snapY + 62, 'RINGKASAN LABA RUGI', { bold: true, size: 7.5, rgb: C.COBALT });
  const leftMetrics = [
    { k: 'Pendapatan / Omzet', v: formatIDR(pnl.omzet || 0), bold: false },
    { k: 'Harga Pokok (HPP)', v: canViewCost ? formatIDR(pnl.hpp || 0) : 'Terkunci', bold: false },
    { k: 'Laba Kotor', v: canViewCost ? formatIDR(pnl.labaKotor || 0) : 'Terkunci', bold: true },
    { k: 'Laba Bersih Periode', v: canViewCost ? formatIDR(pnl.labaBersih || 0) : 'Terkunci', bold: true, rgb: (pnl.labaBersih || 0) >= 0 ? C.EMERALD : C.ROSE },
  ];
  leftMetrics.forEach((m, idx) => {
    const ry = snapY + 48 - idx * 12;
    p.text(MARGIN + 12, ry, m.k, { bold: m.bold, size: 7.8, rgb: m.bold ? C.INK : C.MUTED });
    p.textRight(MARGIN + CONTENT_W / 2 - 12, ry, m.v, { bold: m.bold, size: 7.8, rgb: m.rgb || C.INK });
  });

  // Right half: Posisi Keuangan (Neraca)
  const rx = MARGIN + CONTENT_W / 2 + 12;
  p.text(rx, snapY + 62, 'POSISI ASET & LIKUIDITAS', { bold: true, size: 7.5, rgb: C.COBALT });
  const rightMetrics = [
    { k: 'Kas & Rekening Bank', v: formatIDR(kasSaldo), bold: false },
    { k: 'Nilai Persediaan iPhone', v: canViewCost ? formatIDR(bs.aset?.persediaan || 0) : 'Terkunci', bold: false },
    { k: 'Piutang Pelanggan', v: formatIDR(bs.aset?.piutangPelanggan || 0), bold: false },
    { k: 'Dana Tertahan Platform', v: formatIDR(bs.aset?.danaTertahan ?? bs.aset?.danaTertahanPlatform ?? 0), bold: true, rgb: C.AMBER },
  ];
  rightMetrics.forEach((m, idx) => {
    const ry = snapY + 48 - idx * 12;
    p.text(rx, ry, m.k, { bold: m.bold, size: 7.8, rgb: m.bold ? C.INK : C.MUTED });
    p.textRight(MARGIN + CONTENT_W - 12, ry, m.v, { bold: m.bold, size: 7.8, rgb: m.rgb || C.INK });
  });

  // SECTION 01: RINCIAN PENJUALAN
  p.y = 570;
  p.sectionHeading(
    MARGIN,
    p.y,
    '01',
    'RINCIAN PEMASUKAN & PENJUALAN',
    `${activeSales.length} Transaksi Aktif`,
    CONTENT_W
  );
  p.y -= 20;

  const drawSalesHeader = (pg) => {
    pg.roundRect(MARGIN, pg.y - 5, CONTENT_W, 20, 5, { fill: C.TRAY });
    pg.text(MARGIN + 8, pg.y + 2, 'TANGGAL', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.text(MARGIN + 64, pg.y + 2, 'NO. TRANSAKSI', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.text(MARGIN + 154, pg.y + 2, 'UNIT / IMEI', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.text(MARGIN + 298, pg.y + 2, 'PELANGGAN', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.textRight(MARGIN + 454, pg.y + 2, 'HARGA JUAL', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.textRight(MARGIN + CONTENT_W - 8, pg.y + 2, 'STATUS', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.y -= 20;
  };
  drawSalesHeader(p);

  if (activeSales.length === 0) {
    p.roundRect(MARGIN, p.y - 16, CONTENT_W, 26, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada transaksi penjualan aktif pada periode ini.', { size: 8.5, rgb: C.MUTED });
    p.y -= 32;
  } else {
    let salesSum = 0;
    activeSales.forEach((r, idx) => {
      if (p.y < 68) {
        p = createPage('LANJUTAN RINCIAN PENJUALAN');
        drawSalesHeader(p);
      }
      salesSum += r.sale.salePrice || 0;
      const rowY = p.y - 5;
      if (idx % 2 === 1) p.rect(MARGIN, rowY, CONTENT_W, 18, C.PAPER);

      p.text(MARGIN + 8, p.y + 1, r.sale.saleDate, { size: 8, rgb: C.MUTED });
      p.text(MARGIN + 64, p.y + 1, trunc(r.sale.saleNumber, 15), { bold: true, size: 8, rgb: C.INK });
      p.text(MARGIN + 154, p.y + 1, trunc(`${r.unit?.modelName || '-'} (${r.unit?.imei1 || '-'})`, 26), { size: 8, rgb: C.INK });
      p.text(MARGIN + 298, p.y + 1, trunc(r.sale.customerName, 17), { size: 8, rgb: C.INK });
      p.textRight(MARGIN + 454, p.y + 1, formatIDR(r.sale.salePrice), { bold: true, size: 8, rgb: C.INK });

      if (r.paymentStatus === 'PAID') {
        p.pill(MARGIN + CONTENT_W - 6, p.y + 0.5, 'LUNAS', C.EMERALD_SOFT, C.EMERALD, { alignRight: true, size: 6.5, minWidth: 46 });
      } else if (r.paymentStatus === 'PARTIAL') {
        p.pill(MARGIN + CONTENT_W - 6, p.y + 0.5, 'SEBAGIAN', C.AMBER_SOFT, C.AMBER, { alignRight: true, size: 6.5, minWidth: 46 });
      } else {
        p.pill(MARGIN + CONTENT_W - 6, p.y + 0.5, 'BELUM', C.ROSE_SOFT, C.ROSE, { alignRight: true, size: 6.5, minWidth: 46 });
      }

      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
      p.y -= 18;
    });

    // Total Penjualan Bar
    if (p.y < 60) p = createPage('RINGKASAN TOTAL PENJUALAN');
    p.roundRect(MARGIN, p.y - 6, CONTENT_W, 20, 5, { fill: C.TINT });
    p.text(MARGIN + 10, p.y + 1, `TOTAL PENJUALAN (${activeSales.length} Transaksi)`, { bold: true, size: 8.2, rgb: C.NAVY });
    p.textRight(MARGIN + 454, p.y + 1, formatIDR(salesSum), { bold: true, size: 8.8, rgb: C.COBALT });
    p.y -= 26;
  }

  // SECTION 02: PENGELUARAN OPERASIONAL
  if (p.y < 140) p = createPage('RINCIAN PENGELUARAN OPERASIONAL');
  else p.y -= 8;

  const totalExp = expenses.reduce((s, e) => s + e.amount, 0);
  p.sectionHeading(
    MARGIN,
    p.y,
    '02',
    'RINCIAN PENGELUARAN OPERASIONAL',
    `${expenses.length} Item  |  ${formatIDR(totalExp)}`,
    CONTENT_W
  );
  p.y -= 20;

  const drawExpHeader = (pg) => {
    pg.roundRect(MARGIN, pg.y - 5, CONTENT_W, 20, 5, { fill: C.TRAY });
    pg.text(MARGIN + 8, pg.y + 2, 'TANGGAL', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.text(MARGIN + 68, pg.y + 2, 'KATEGORI', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.text(MARGIN + 180, pg.y + 2, 'AKUN / E-WALLET', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.text(MARGIN + 306, pg.y + 2, 'KETERANGAN', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.textRight(MARGIN + CONTENT_W - 8, pg.y + 2, 'NOMINAL', { bold: true, size: 7.4, rgb: C.MUTED });
    pg.y -= 20;
  };
  drawExpHeader(p);

  if (expenses.length === 0) {
    p.roundRect(MARGIN, p.y - 16, CONTENT_W, 26, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada pengeluaran operasional pada periode ini.', { size: 8.5, rgb: C.MUTED });
    p.y -= 32;
  } else {
    expenses.forEach((e, idx) => {
      if (p.y < 68) {
        p = createPage('LANJUTAN RINCIAN PENGELUARAN');
        drawExpHeader(p);
      }
      const cat = engine.state.expenseCategories.find((c) => c.id === e.categoryId)?.name || '-';
      const acc = engine.state.accounts.find((a) => a.id === e.accountId)?.name || '-';
      const rowY = p.y - 5;
      if (idx % 2 === 1) p.rect(MARGIN, rowY, CONTENT_W, 18, C.PAPER);

      p.text(MARGIN + 8, p.y + 1, e.expenseDate, { size: 8, rgb: C.MUTED });
      p.text(MARGIN + 68, p.y + 1, trunc(cat, 20), { bold: true, size: 8, rgb: C.INK });
      p.text(MARGIN + 180, p.y + 1, trunc(acc, 22), { size: 8, rgb: C.INK });
      p.text(MARGIN + 306, p.y + 1, trunc(e.notes || '-', 26), { size: 8, rgb: C.MUTED });
      p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, formatIDR(e.amount), { bold: true, size: 8, rgb: C.ROSE });
      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
      p.y -= 18;
    });

    if (p.y < 60) p = createPage('RINGKASAN TOTAL PENGELUARAN');
    p.roundRect(MARGIN, p.y - 6, CONTENT_W, 20, 5, { fill: C.ROSE_SOFT });
    p.text(MARGIN + 10, p.y + 1, `TOTAL PENGELUARAN OPERASIONAL (${expenses.length} Item)`, { bold: true, size: 8.2, rgb: C.ROSE });
    p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, formatIDR(totalExp), { bold: true, size: 8.8, rgb: C.ROSE });
    p.y -= 26;
  }

  // SECTION 03: GALLERY STOK UNIT TERSEDIA + FOTO ASLI
  p = createPage(`DAFTAR STOK UNIT TERSEDIA (${stockUnits.length} UNIT)`);
  const totalStockVal = stockUnits.reduce((s, u) => s + (u.purchasePrice || 0), 0);
  p.sectionHeading(
    MARGIN,
    p.y,
    '03',
    `STOK UNIT TERSEDIA PER ${formatDateID(endDate)}`,
    `${stockUnits.length} Unit${canViewCost ? `  |  Modal ${formatIDR(totalStockVal)}` : ''}`,
    CONTENT_W
  );
  p.y -= 24;

  if (stockUnits.length === 0) {
    p.roundRect(MARGIN, p.y - 18, CONTENT_W, 30, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada unit stok tersedia saat ini.', { size: 9, rgb: C.MUTED });
  } else {
    let imgCounter = 0;
    for (const u of stockUnits) {
      if (p.y < 108) {
        p = createPage('LANJUTAN DAFTAR STOK UNIT TERSEDIA');
        p.y -= 4;
      }
      const cardH = 60;
      const cardY = p.y - cardH + 10;
      p.roundRect(MARGIN, cardY, CONTENT_W, cardH, 8, { fill: C.WHITE, stroke: C.BORDER, lineWidth: 0.7 });

      // Rounded Photo Frame (48x48)
      const photoX = MARGIN + 8;
      const photoY = cardY + 6;
      const jpeg = u.photoDataUrl ? await dataUrlToJpegBytes(u.photoDataUrl, 132, 132) : null;
      if (jpeg) {
        imgCounter += 1;
        const imgName = `Im${imgCounter}`;
        p.images.push({ name: imgName, bytes: jpeg.bytes, width: jpeg.width, height: jpeg.height });
        p.roundRect(photoX - 1, photoY - 1, 50, 50, 6, { fill: C.TRAY, stroke: C.BORDER, lineWidth: 0.5 });
        p.ops.push(`q 48 0 0 48 ${photoX} ${photoY} cm /${imgName} Do Q`);
      } else {
        p.roundRect(photoX, photoY, 48, 48, 6, { fill: C.TRAY, stroke: C.BORDER, lineWidth: 0.5 });
        p.textCenter(photoX + 24, photoY + 21, 'iPhone', { bold: true, size: 7.8, rgb: C.MUTED });
      }

      const stName = engine.state.stores.find((s) => s.id === u.currentStoreId)?.name || '-';
      const statusLabel = u.status === 'AVAILABLE' ? 'SIAP JUAL' : u.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'BELUM SIAP';
      const statusBg = u.status === 'AVAILABLE' ? C.EMERALD_SOFT : u.status === 'MAINTENANCE' ? C.AMBER_SOFT : C.TRAY;
      const statusFg = u.status === 'AVAILABLE' ? C.EMERALD : u.status === 'MAINTENANCE' ? C.AMBER : C.MUTED;

      const textX = MARGIN + 68;
      p.text(textX, cardY + 42, trunc(`${u.modelName} ${u.storage} - ${u.color}`, 44), { bold: true, size: 10, rgb: C.INK });
      p.text(
        textX,
        cardY + 26,
        `IMEI 1: ${u.imei1}${u.imei2 ? `  |  IMEI 2: ${u.imei2}` : ''}  |  BH: ${u.batteryHealth ? `${u.batteryHealth}%` : '-'}  |  ${trunc(u.conditionGrade || '-', 18)}`,
        { size: 8, rgb: C.MUTED }
      );
      p.text(
        textX,
        cardY + 11,
        `Cabang: ${trunc(stName, 24)}  |  Tgl Masuk: ${formatDateID(u.receivedDate)}`,
        { size: 7.8, rgb: C.MUTED }
      );

      // Right Side: Status Pill + Price
      p.pill(MARGIN + CONTENT_W - 10, cardY + 41, statusLabel, statusBg, statusFg, {
        alignRight: true,
        size: 6.8,
        minWidth: 56,
      });

      if (canViewCost) {
        p.textRight(MARGIN + CONTENT_W - 10, cardY + 24, 'Harga Modal', { size: 7, rgb: C.MUTED });
        p.textRight(MARGIN + CONTENT_W - 10, cardY + 11, formatIDR(u.purchasePrice), {
          bold: true,
          size: 9.8,
          rgb: C.COBALT,
        });
      }

      p.y -= cardH + 9;
    }

    if (canViewCost) {
      if (p.y < 66) p = createPage('TOTAL NILAI PERSEDIAAN');
      p.roundRect(MARGIN, p.y - 8, CONTENT_W, 24, 6, { fill: C.NAVY });
      p.text(MARGIN + 12, p.y + 1, `TOTAL NILAI PERSEDIAAN (${stockUnits.length} Unit Tersedia)`, {
        bold: true,
        size: 8.5,
        rgb: C.WHITE,
      });
      p.textRight(MARGIN + CONTENT_W - 12, p.y + 1, formatIDR(totalStockVal), {
        bold: true,
        size: 10,
        rgb: C.SKY,
      });
    }
  }

  // Pass 2: Stamp Crisp Footer with Accurate "Hal. X / Y" on Every Page
  const totalPages = pages.length;
  pages.forEach((pg, idx) => {
    pg.line(MARGIN, 38, PAGE_W - MARGIN, 38, C.BORDER, 0.6);
    pg.text(MARGIN, 23, `Laporan Resmi ${bizName} - iStock Financial & Inventory System`, {
      size: 7.6,
      rgb: C.MUTED,
    });
    pg.textRight(PAGE_W - MARGIN, 23, `Powered by daysheet.id   |   Hal. ${idx + 1} / ${totalPages}`, {
      bold: true,
      size: 7.6,
      rgb: C.MUTED,
    });
  });

  const finalPages = pages.map((pg) => ({
    stream: pg.ops.join('\n'),
    images: pg.images,
  }));
  const bytes = buildMultiPagePdf(finalPages, [0, 0, PAGE_W, 842]);
  const filename = `Laporan-iStock-${startDate}_sd_${endDate}.pdf`;
  triggerBrowserDownload(bytes, filename);

  return { bytes, filename, pageCount: finalPages.length };
}

/**
 * Direct Binary PDF 1.4 (A4 Landscape 842x595) for Reseller Inventory, Modal & Sales Report.
 * Foldline Clearday Executive Design with Putih (OTW), Hijau (Sampai Toko), and Hitam (Terjual) rows.
 */
export function generateResellerReportPDF({
  engine,
  rows = [],
  startDate = '',
  endDate = '',
  scopeLabel = 'Semua Unit Reseller',
}) {
  const bizName = String(engine?.state?.business?.name || 'iStock Indonesia')
    .replace(/\s*\(Demo\)\s*/gi, '')
    .trim();

  const getModal = (r) =>
    Number(r.hargaModal ?? r.hargaTotal ?? (r.hargaBeli || 0) + (r.pajak || 0) + (r.biayaPengiriman ?? r.fee ?? 0));
  const getShip = (r) => Number(r.biayaPengiriman ?? r.fee ?? 0);
  const isSold = (r) => Boolean(r.sold) || r.readinessStatus === 'SOLD';
  const isArrived = (r) => !isSold(r) && Boolean(r.arrivedAtStore);

  const soldRows = rows.filter(isSold);
  const arrivedRows = rows.filter((r) => isArrived(r));
  const otwRows = rows.filter((r) => !isSold(r) && !isArrived(r));
  const activeRows = rows.filter((r) => !isSold(r));

  const valueAktif = activeRows.reduce((s, r) => s + getModal(r), 0);
  const totalModalAll = rows.reduce((s, r) => s + getModal(r), 0);
  const totalPajakAll = rows.reduce((s, r) => s + (r.pajak || 0), 0);
  const totalShipAll = rows.reduce((s, r) => s + getShip(r), 0);
  const omzetJual = soldRows.reduce((s, r) => s + (r.hargaJual || 0), 0);
  const totalProfit = soldRows
    .filter((r) => r.hargaJual > 0)
    .reduce((s, r) => s + (r.hargaJual - getModal(r)), 0);

  const periodLabel =
    startDate && endDate
      ? `${formatDateID(startDate)} s.d. ${formatDateID(endDate)}`
      : startDate
        ? `Mulai ${formatDateID(startDate)}`
        : endDate
          ? `Sampai ${formatDateID(endDate)}`
          : 'Semua Tanggal';

  const pages = [];
  const PAGE_W = 842;
  const MARGIN = 30;
  const CONTENT_W = PAGE_W - MARGIN * 2; // 782pt

  const createLandscapePage = (subtitle) => {
    const ops = [];
    const h = createCanvasHelpers(ops);

    // Executive Navy-Cobalt Masthead (842 x 66)
    h.rect(0, 529, PAGE_W, 66, C.NAVY);
    ops.push(`${C.COBALT_DEEP} rg 620 529 m 842 529 l 842 595 l 670 595 l h f`);
    h.rect(0, 526, PAGE_W, 3, C.SKY);

    h.roundRect(MARGIN, 545, 32, 32, 7, { fill: C.WHITE });
    h.textCenter(MARGIN + 16, 557, 'iR', { bold: true, size: 12.5, rgb: C.COBALT });

    h.text(MARGIN + 42, 567, `${bizName} - LAPORAN RESELLER`, { bold: true, size: 14, rgb: C.WHITE });
    h.text(MARGIN + 42, 553, `${subtitle}  |  Filter: ${scopeLabel}`, { bold: true, size: 8.2, rgb: C.SKY });
    h.text(MARGIN + 42, 541, `Dicetak: ${formatDateID(todayWIB())} WIB  |  Total Data: ${rows.length} unit`, {
      size: 7.6,
      rgb: C.MUTED_LIGHT,
    });

    // Right Periode Box
    h.roundRect(646, 543, 166, 35, 7, { fill: C.NAVY, stroke: C.SKY, lineWidth: 0.6 });
    h.text(656, 567, 'PERIODE DATA', { bold: true, size: 6.5, rgb: C.SKY });
    h.text(656, 552, trunc(periodLabel, 26), { bold: true, size: 8, rgb: C.WHITE });

    const pg = { ops, images: [], ...h, y: 508 };
    pages.push(pg);
    return pg;
  };

  let p = createLandscapePage('INVENTORY RESELLER, MODAL & REALISASI PENJUALAN');

  // 5 Rounded Executive KPI Cards across 782pt
  const kpiCards = [
    {
      lbl: 'NILAI MODAL AKTIF',
      val: formatIDR(valueAktif),
      sub: `${activeRows.length} unit aktif`,
      accent: C.COBALT,
      valRgb: C.COBALT,
    },
    {
      lbl: 'AKUMULASI PAJAK & ONGKIR',
      val: formatIDR(totalPajakAll),
      sub: `Ongkir: ${formatIDR(totalShipAll)}`,
      accent: C.NAVY,
      valRgb: C.NAVY,
    },
    {
      lbl: 'TOTAL KEUNTUNGAN',
      val: formatIDR(totalProfit),
      sub: `Omzet ${formatIDR(omzetJual)} (${formatPercent(totalProfit, omzetJual)})`,
      accent: totalProfit < 0 ? C.ROSE : C.EMERALD,
      valRgb: totalProfit < 0 ? C.ROSE : C.EMERALD,
    },
    {
      lbl: 'OTW / SAMPAI TOKO',
      val: `${otwRows.length} / ${arrivedRows.length} unit`,
      sub: 'Putih (OTW) / Hijau (Sampai)',
      accent: C.EMERALD,
      valRgb: C.INK,
    },
    {
      lbl: 'UNIT TERJUAL (HITAM)',
      val: `${soldRows.length} unit`,
      sub: `Dari total ${rows.length} unit`,
      accent: C.OBSIDIAN,
      valRgb: C.INK,
    },
  ];

  kpiCards.forEach((k, idx) => {
    const cardW = 148;
    const gap = 10.5;
    const x = MARGIN + idx * (cardW + gap);
    const y = 456;
    p.roundRect(x, y, cardW, 52, 7, { fill: C.PAPER, stroke: C.BORDER, lineWidth: 0.7 });
    p.roundRect(x + 1, y + 49, cardW - 2, 3, 1.5, { fill: k.accent });
    p.text(x + 9, y + 37, k.lbl, { bold: true, size: 6.7, rgb: C.MUTED });
    p.text(x + 9, y + 21, trunc(k.val, 20), { bold: true, size: 10, rgb: k.valRgb });
    p.text(x + 9, y + 9, trunc(k.sub, 25), { size: 7, rgb: C.MUTED });
  });

  p.y = 436;

  const drawTableHeader = (pg) => {
    pg.roundRect(MARGIN, pg.y - 6, CONTENT_W, 22, 5, { fill: C.TRAY });
    pg.text(MARGIN + 7, pg.y + 2, 'TGL KIRIM', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 64, pg.y + 2, 'TGL SAMPAI', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 124, pg.y + 2, 'TGL JUAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 184, pg.y + 2, 'TIPPER / PJ / SUPPLIER', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 306, pg.y + 2, 'UNIT, BC & IMEI 1/2', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + 506, pg.y + 2, 'HARGA MODAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 520, pg.y + 2, 'CUSTOMER & HARGA JUAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + 706, pg.y + 2, 'KEUNTUNGAN', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + CONTENT_W - 8, pg.y + 2, 'STATUS', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.y -= 24;
  };
  drawTableHeader(p);

  if (rows.length === 0) {
    p.roundRect(MARGIN, p.y - 18, CONTENT_W, 28, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 7, 'Tidak ada data unit reseller pada rentang tanggal ini.', {
      size: 8.8,
      rgb: C.MUTED,
    });
  } else {
    for (const r of rows) {
      if (p.y < 64) {
        p = createLandscapePage('LANJUTAN DAFTAR BARANG & PENJUALAN RESELLER');
        drawTableHeader(p);
      }
      const sold = isSold(r);
      const arrived = isArrived(r);
      const modal = getModal(r);
      const ship = getShip(r);
      const rowH = 26;
      const rowY = p.y - 13;

      if (sold) {
        p.rect(MARGIN, rowY, CONTENT_W, rowH, C.OBSIDIAN);
        p.rect(MARGIN, rowY, 3, rowH, C.SKY);
      } else if (arrived) {
        p.rect(MARGIN, rowY, CONTENT_W, rowH, C.EMERALD_SOFT);
        p.rect(MARGIN, rowY, 3, rowH, C.EMERALD);
      } else {
        p.rect(MARGIN, rowY, CONTENT_W, rowH, C.WHITE);
      }

      const fg = sold ? C.WHITE : arrived ? '0.02 0.30 0.22' : C.INK;
      const mutedFg = sold ? C.SLATE_LIGHT : C.MUTED;
      const profit = sold && r.hargaJual > 0 ? r.hargaJual - modal : 0;
      const profitFg =
        !sold || r.hargaJual <= 0
          ? mutedFg
          : profit >= 0
            ? sold
              ? C.EMERALD_BRIGHT
              : C.EMERALD
            : sold
              ? C.ROSE_BRIGHT
              : C.ROSE;

      const yTop = p.y + 1.5;
      const yBot = p.y - 8.5;

      p.text(MARGIN + 7, yTop, r.tanggalKirim || '-', { size: 7.5, rgb: fg });
      p.text(MARGIN + 7, yBot, trunc(r.orderCode, 12), { size: 6.7, rgb: mutedFg });

      p.text(MARGIN + 64, yTop, r.tanggalSampai || '-', { bold: arrived, size: 7.5, rgb: fg });
      p.text(MARGIN + 64, yBot, trunc(r.noResi || '-', 12), { size: 6.7, rgb: mutedFg });

      p.text(MARGIN + 124, yTop, r.tanggalJual || '-', { bold: sold, size: 7.5, rgb: fg });
      p.text(MARGIN + 124, yBot, sold ? 'TERJUAL' : '-', { size: 6.7, rgb: mutedFg });

      p.text(MARGIN + 184, yTop, trunc(r.namaTipper || r.namaSeller || '-', 21), { bold: true, size: 7.7, rgb: fg });
      p.text(MARGIN + 184, yBot, trunc(`PJ:${r.pj || '-'} | Sup:${r.namaSeller || '-'}`, 25), { size: 6.7, rgb: mutedFg });

      const bcTxt = r.arrivedAtStore ? (r.isBc ? '[BC] ' : '[Non-BC] ') : '';
      p.text(MARGIN + 306, yTop, trunc(`${bcTxt}${r.tipeHp} ${r.kapasitas || ''}`, 26), { bold: true, size: 7.7, rgb: fg });
      p.text(
        MARGIN + 306,
        yBot,
        r.arrivedAtStore ? trunc(`I1:${r.imei1 || '-'}  I2:${r.imei2 || '-'}`, 26) : 'OTW (IMEI terkunci)',
        { size: 6.7, rgb: mutedFg }
      );

      p.textRight(MARGIN + 506, yTop, formatIDR(modal), { bold: true, size: 7.8, rgb: fg });
      p.textRight(MARGIN + 506, yBot, trunc(`T:${formatIDR(r.hargaBeli)} O:${formatIDR(ship)}`, 22), { size: 6.4, rgb: mutedFg });

      p.text(MARGIN + 520, yTop, trunc(r.customerName || 'Belum terjual', 20), {
        bold: Boolean(r.customerName),
        size: 7.5,
        rgb: fg,
      });
      p.text(MARGIN + 520, yBot, sold && r.hargaJual > 0 ? formatIDR(r.hargaJual) : '-', { size: 7.2, rgb: mutedFg });

      p.textRight(MARGIN + 706, yTop, sold && r.hargaJual > 0 ? `${profit >= 0 ? '+' : ''}${formatIDR(profit)}` : '-', {
        bold: sold && r.hargaJual > 0,
        size: 7.8,
        rgb: profitFg,
      });

      if (sold) {
        p.pill(MARGIN + CONTENT_W - 6, yTop - 0.5, 'TERJUAL', '0 0 0', C.WHITE, {
          alignRight: true,
          size: 6.4,
          minWidth: 54,
          borderRgb: C.SLATE_LIGHT,
        });
      } else if (arrived) {
        const rdLabel =
          r.readinessStatus === 'MAINTENANCE'
            ? 'MAINT'
            : r.readinessStatus === 'NOT_READY'
              ? 'BLM SIAP'
              : 'SIAP JUAL';
        p.pill(MARGIN + CONTENT_W - 6, yTop - 0.5, rdLabel, C.WHITE, C.EMERALD, {
          alignRight: true,
          size: 6.4,
          minWidth: 54,
          borderRgb: C.EMERALD,
        });
      } else {
        p.pill(MARGIN + CONTENT_W - 6, yTop - 0.5, 'OTW', C.TRAY, C.MUTED, {
          alignRight: true,
          size: 6.4,
          minWidth: 54,
        });
      }

      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, sold ? C.BORDER_DARK : C.BORDER, 0.45);
      p.y -= rowH;
    }

    // Grand Total Bar at end of table
    if (p.y < 60) p = createLandscapePage('RINGKASAN GRAND TOTAL RESELLER');
    p.roundRect(MARGIN, p.y - 10, CONTENT_W, 24, 6, { fill: C.NAVY });
    p.text(MARGIN + 12, p.y - 1, `GRAND TOTAL (${rows.length} Unit: ${otwRows.length} OTW, ${arrivedRows.length} Sampai Toko, ${soldRows.length} Terjual)`, {
      bold: true,
      size: 8,
      rgb: C.WHITE,
    });
    p.textRight(MARGIN + 506, p.y - 1, formatIDR(totalModalAll), { bold: true, size: 8.5, rgb: C.SKY });
    p.text(MARGIN + 520, p.y - 1, `Omzet: ${formatIDR(omzetJual)}`, { bold: true, size: 8, rgb: C.WHITE });
    p.textRight(MARGIN + 706, p.y - 1, `${totalProfit >= 0 ? '+' : ''}${formatIDR(totalProfit)}`, {
      bold: true,
      size: 8.8,
      rgb: totalProfit >= 0 ? C.EMERALD_BRIGHT : C.ROSE_BRIGHT,
    });
  }

  // Pass 2: Stamp Crisp Footer with Accurate "Hal. X / Y"
  const totalPages = pages.length;
  pages.forEach((pg, idx) => {
    pg.line(MARGIN, 32, PAGE_W - MARGIN, 32, C.BORDER, 0.6);
    pg.text(MARGIN, 19, `Laporan Resmi Reseller ${bizName} - iStock by daysheet.id`, {
      size: 7.5,
      rgb: C.MUTED,
    });
    pg.textCenter(PAGE_W / 2, 19, 'Putih = OTW   |   Hijau = Sampai Toko (BC / Non-BC)   |   Hitam = Terjual', {
      size: 7.3,
      rgb: C.MUTED,
    });
    pg.textRight(PAGE_W - MARGIN, 19, `Hal. ${idx + 1} / ${totalPages}`, {
      bold: true,
      size: 7.8,
      rgb: C.NAVY,
    });
  });

  const finalPages = pages.map((pg) => ({ stream: pg.ops.join('\n'), images: [] }));
  const bytes = buildMultiPagePdf(finalPages, [0, 0, PAGE_W, 595]);
  const safeStart = startDate || 'awal';
  const safeEnd = endDate || todayWIB();
  const filename = `Laporan-Reseller-${safeStart}_sd_${safeEnd}.pdf`;
  triggerBrowserDownload(bytes, filename);

  return { bytes, filename, pageCount: finalPages.length };
}

/**
 * Direct Binary PDF 1.4 (A4 Portrait 595x842) for Reseller Executive Financial & Stock Report.
 * Matches Toko's generateFullReportPDF visual design & sections (Masthead, 4 KPI Cards,
 * 2-Column Laba Rugi & Neraca Snapshot, Penjualan, Pengeluaran, Utang Pembelian Supplier/PJ,
 * and Stock Unit Cards) - WITHOUT customer debt/platform pending, focused on purchase debts.
 */
export function generateResellerFinancePDF({
  engine,
  mode = 'all',
  startDate = '',
  endDate = '',
  asOfDate = todayWIB(),
}) {
  const bizName = String(engine?.state?.business?.name || 'iStock Indonesia')
    .replace(/\s*\(Demo\)\s*/gi, '')
    .trim();

  const cutoff = asOfDate || endDate || todayWIB();
  const effStart = startDate || '';
  const effEnd = endDate || '';

  const simpleSum = engine.getResellerSimpleSummary({ startDate: effStart, endDate: effEnd });
  const pnl = simpleSum.periodPnl;
  const running = simpleSum.running;
  const withdrawalRows = simpleSum.withdrawalRows;
  const ditarikPeriode = simpleSum.ditarikPeriode;
  const sisaAmbil = simpleSum.sisaKeuntunganPeriode;
  const debtSummary = engine.getResellerDebtSummary(cutoff);

  const getModal = (r) =>
    Number(r.hargaModal ?? r.hargaTotal ?? (r.hargaBeli || 0) + (r.pajak || 0) + Number(r.biayaPengiriman ?? r.fee ?? 0));

  const stockUnits = (engine.state.resellerOrders || [])
    .filter((r) => !r.sold && (!r.tanggalKirim || r.tanggalKirim <= cutoff))
    .sort((a, b) => `${a.arrivedAtStore ? '0' : '1'}_${a.tipeHp || ''}`.localeCompare(`${b.arrivedAtStore ? '0' : '1'}_${b.tipeHp || ''}`));

  const periodLabel =
    effStart && effEnd
      ? `${formatDateID(effStart)} - ${formatDateID(effEnd)}`
      : effStart
        ? `Mulai ${formatDateID(effStart)}`
        : effEnd
          ? `s/d ${formatDateID(effEnd)}`
          : `Per ${formatDateID(cutoff)}`;

  const PAGE_W = 595;
  const MARGIN = 36;
  const CONTENT_W = PAGE_W - MARGIN * 2; // 523pt
  const pages = [];

  const createPage = (sectionTitle) => {
    const ops = [];
    const h = createCanvasHelpers(ops);

    // Executive Clearday Navy-Cobalt Masthead (identical to Toko Full Report PDF)
    h.rect(0, 766, PAGE_W, 76, C.NAVY);
    ops.push(`${C.COBALT_DEEP} rg 420 766 m 595 766 l 595 842 l 465 842 l h f`);
    h.rect(0, 763, PAGE_W, 3, C.SKY);

    // Crisp Brand Emblem Mark
    h.roundRect(MARGIN, 786, 34, 34, 8, { fill: C.WHITE });
    h.textCenter(MARGIN + 17, 798.5, 'iR', { bold: true, size: 13.5, rgb: C.COBALT });

    h.text(MARGIN + 44, 811, `${bizName} - RESELLER`, { bold: true, size: 14.5, rgb: C.WHITE });
    h.text(MARGIN + 44, 796, sectionTitle, { bold: true, size: 8.5, rgb: C.SKY });
    h.text(MARGIN + 44, 783, `Workspace Reseller  |  Dicetak: ${formatDateID(todayWIB())} WIB`, {
      size: 7.8,
      rgb: C.MUTED_LIGHT,
    });

    // Right Periode Pill Box
    h.roundRect(410, 784, 149, 36, 7, { fill: C.NAVY, stroke: C.SKY, lineWidth: 0.6 });
    h.text(420, 809, 'PERIODE LAPORAN', { bold: true, size: 6.5, rgb: C.SKY });
    h.text(420, 794, trunc(periodLabel, 24), { bold: true, size: 7.8, rgb: C.WHITE });

    const pageObj = { ops, images: [], ...h, y: 744 };
    pages.push(pageObj);
    return pageObj;
  };

  // PAGE 1: Executive Financial Dashboard, Laba Rugi, Neraca & Sales Detail
  let p = createPage('LAPORAN EKSEKUTIF LABA RUGI, NERACA & STOK RESELLER');

  const kpis = [
    {
      lbl: 'OMZET PENJUALAN',
      val: formatIDR(pnl.omzet || 0),
      sub: `${pnl.unitCount} unit terjual`,
      accent: C.COBALT,
      valRgb: C.COBALT,
    },
    {
      lbl: 'TOTAL PENGELUARAN',
      val: formatIDR(pnl.totalPengeluaran || 0),
      sub: `${pnl.expenseCount} item operasional`,
      accent: C.ROSE,
      valRgb: C.ROSE,
    },
    {
      lbl: 'KEUNTUNGAN BERSIH',
      val: formatIDR(pnl.labaBersih || 0),
      sub: `Margin ${formatPercent(pnl.labaBersih || 0, pnl.omzet || 0)}`,
      accent: (pnl.labaBersih || 0) < 0 ? C.ROSE : C.EMERALD,
      valRgb: (pnl.labaBersih || 0) < 0 ? C.ROSE : C.EMERALD,
    },
    {
      lbl: 'SISA BISA DIAMBIL',
      val: formatIDR(sisaAmbil),
      sub: `Diambil: ${formatIDR(ditarikPeriode)}`,
      accent: sisaAmbil < 0 ? C.ROSE : C.NAVY,
      valRgb: sisaAmbil < 0 ? C.ROSE : C.EMERALD,
    },
  ];

  kpis.forEach((k, i) => {
    const cardW = 124;
    const gap = 9;
    const x = MARGIN + i * (cardW + gap);
    const y = 684;
    p.roundRect(x, y, cardW, 56, 8, { fill: C.PAPER, stroke: C.BORDER, lineWidth: 0.7 });
    p.roundRect(x + 1, y + 53, cardW - 2, 3, 1.5, { fill: k.accent });
    p.text(x + 10, y + 40, k.lbl, { bold: true, size: 6.8, rgb: C.MUTED });
    p.text(x + 10, y + 23, trunc(k.val, 18), { bold: true, size: 10.2, rgb: k.valRgb });
    p.text(x + 10, y + 10, trunc(k.sub, 23), { size: 7, rgb: C.MUTED });
  });

  // Compact 2-Column Financial Snapshot Card (persis Toko: Laba Rugi kiri, Neraca & Utang Pembelian kanan)
  const snapY = 582;
  const snapH = 90;
  p.roundRect(MARGIN, snapY, CONTENT_W, snapH, 8, { fill: C.WHITE, stroke: C.BORDER, lineWidth: 0.7 });
  p.rect(MARGIN + CONTENT_W / 2, snapY + 10, 0.7, snapH - 20, C.BORDER);

  // Left half: Ringkasan Laba Rugi
  p.text(MARGIN + 12, snapY + 74, 'RINGKASAN LABA RUGI', { bold: true, size: 7.5, rgb: C.COBALT });
  const leftMetrics = [
    { k: 'Pendapatan / Omzet', v: formatIDR(pnl.omzet || 0), bold: false },
    { k: 'Harga Modal (Take+Pjk+Ongkir)', v: formatIDR(pnl.hppTotal || 0), bold: false },
    { k: 'Keuntungan Kotor Jualan', v: formatIDR(pnl.labaKotor || 0), bold: true },
    { k: 'Pengeluaran Operasional', v: formatIDR(-(pnl.totalPengeluaran || 0)), bold: false, rgb: C.ROSE },
    {
      k: 'Keuntungan Bersih',
      v: formatIDR(pnl.labaBersih || 0),
      bold: true,
      rgb: (pnl.labaBersih || 0) >= 0 ? C.EMERALD : C.ROSE,
    },
  ];
  leftMetrics.forEach((m, idx) => {
    const ry = snapY + 59 - idx * 12;
    p.text(MARGIN + 12, ry, m.k, { bold: m.bold, size: 7.7, rgb: m.bold ? C.INK : C.MUTED });
    p.textRight(MARGIN + CONTENT_W / 2 - 12, ry, m.v, { bold: m.bold, size: 7.7, rgb: m.rgb || C.INK });
  });

  // Right half: Posisi Stok & Utang Pembelian Berjalan (tidak reset ke Rp0)
  const rx = MARGIN + CONTENT_W / 2 + 12;
  p.text(rx, snapY + 74, 'STOK & UTANG PEMBELIAN (BERJALAN)', { bold: true, size: 7.5, rgb: C.COBALT });
  const rightMetrics = [
    { k: 'Nilai Stok HP (OTW & Toko)', v: formatIDR(running.persediaanTotal || 0), bold: false },
    {
      k: 'Utang Pembelian Supplier (Take)',
      v: formatIDR(running.utangSupplier || 0),
      bold: false,
      rgb: (running.utangSupplier || 0) > 0 ? C.ROSE : C.EMERALD,
    },
    {
      k: 'Utang Pembelian PJ (Pajak)',
      v: formatIDR(running.utangPj || 0),
      bold: false,
      rgb: (running.utangPj || 0) > 0 ? C.AMBER : C.EMERALD,
    },
    {
      k: 'Total Sisa Utang Pembelian',
      v: formatIDR(running.totalUtangPembelian || 0),
      bold: true,
      rgb: (running.totalUtangPembelian || 0) > 0 ? C.ROSE : C.EMERALD,
    },
    {
      k: 'Sisa Keuntungan Periode Ini',
      v: `${sisaAmbil >= 0 ? '+' : ''}${formatIDR(sisaAmbil)}`,
      bold: true,
      rgb: sisaAmbil >= 0 ? C.EMERALD : C.ROSE,
    },
  ];
  rightMetrics.forEach((m, idx) => {
    const ry = snapY + 59 - idx * 12;
    p.text(rx, ry, m.k, { bold: m.bold, size: 7.7, rgb: m.bold ? C.INK : C.MUTED });
    p.textRight(MARGIN + CONTENT_W - 12, ry, m.v, { bold: m.bold, size: 7.7, rgb: m.rgb || C.INK });
  });

  // SECTION 01: RINCIAN PEMASUKAN & PENJUALAN (persis Toko)
  p.y = 558;
  p.sectionHeading(MARGIN, p.y, '01', 'RINCIAN PEMASUKAN & PENJUALAN', `${pnl.rows.length} Unit Terjual`, CONTENT_W);
  p.y -= 20;

  const drawSalesHeader = (pg) => {
    pg.roundRect(MARGIN, pg.y - 5, CONTENT_W, 20, 5, { fill: C.TRAY });
    pg.text(MARGIN + 8, pg.y + 2, 'TANGGAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 64, pg.y + 2, 'NO. RESI / KODE', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 154, pg.y + 2, 'UNIT / IMEI', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 292, pg.y + 2, 'CUSTOMER', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + 444, pg.y + 2, 'HARGA JUAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + CONTENT_W - 8, pg.y + 2, 'KEUNTUNGAN', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.y -= 20;
  };
  drawSalesHeader(p);

  if (pnl.rows.length === 0) {
    p.roundRect(MARGIN, p.y - 16, CONTENT_W, 26, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada transaksi penjualan reseller pada periode ini.', { size: 8.5, rgb: C.MUTED });
    p.y -= 32;
  } else {
    pnl.rows.forEach((x, idx) => {
      if (p.y < 68) {
        p = createPage('LANJUTAN RINCIAN PENJUALAN RESELLER');
        drawSalesHeader(p);
      }
      const rowY = p.y - 5;
      if (idx % 2 === 1) p.rect(MARGIN, rowY, CONTENT_W, 18, C.PAPER);

      p.text(MARGIN + 8, p.y + 1, x.order.tanggalJual || '-', { size: 7.9, rgb: C.MUTED });
      p.text(MARGIN + 64, p.y + 1, trunc(x.order.noResi || x.order.orderCode || '-', 15), { bold: true, size: 7.9, rgb: C.INK });
      p.text(
        MARGIN + 154,
        p.y + 1,
        trunc(`${x.order.tipeHp || '-'} (${x.order.imei1 || '-'})`, 25),
        { size: 7.9, rgb: C.INK }
      );
      p.text(MARGIN + 292, p.y + 1, trunc(x.order.customerName || '-', 17), { size: 7.9, rgb: C.INK });
      p.textRight(MARGIN + 444, p.y + 1, formatIDR(x.jual), { bold: true, size: 7.9, rgb: C.INK });
      p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, `${x.profit >= 0 ? '+' : ''}${formatIDR(x.profit)}`, {
        bold: true,
        size: 7.9,
        rgb: x.profit >= 0 ? C.EMERALD : C.ROSE,
      });
      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
      p.y -= 18;
    });

    if (p.y < 60) p = createPage('RINGKASAN TOTAL PENJUALAN RESELLER');
    p.roundRect(MARGIN, p.y - 6, CONTENT_W, 20, 5, { fill: C.TINT });
    p.text(MARGIN + 10, p.y + 1, `TOTAL PENJUALAN (${pnl.rows.length} Unit)`, { bold: true, size: 8.2, rgb: C.NAVY });
    p.textRight(MARGIN + 444, p.y + 1, formatIDR(pnl.omzet), { bold: true, size: 8.6, rgb: C.COBALT });
    p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, `${pnl.labaKotor >= 0 ? '+' : ''}${formatIDR(pnl.labaKotor)}`, {
      bold: true,
      size: 8.6,
      rgb: pnl.labaKotor >= 0 ? C.EMERALD : C.ROSE,
    });
    p.y -= 26;
  }

  // SECTION 02: RINCIAN PENGELUARAN OPERASIONAL (persis Toko)
  if (p.y < 140) p = createPage('RINCIAN PENGELUARAN OPERASIONAL RESELLER');
  else p.y -= 6;

  p.sectionHeading(
    MARGIN,
    p.y,
    '02',
    'RINCIAN PENGELUARAN OPERASIONAL',
    `${pnl.expenseRows.length} Item  |  ${formatIDR(pnl.totalPengeluaran)}`,
    CONTENT_W
  );
  p.y -= 20;

  const drawExpHeader = (pg) => {
    pg.roundRect(MARGIN, pg.y - 5, CONTENT_W, 20, 5, { fill: C.TRAY });
    pg.text(MARGIN + 8, pg.y + 2, 'TANGGAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 68, pg.y + 2, 'KATEGORI', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 186, pg.y + 2, 'METODE BAYAR', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 292, pg.y + 2, 'KETERANGAN', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + CONTENT_W - 8, pg.y + 2, 'NOMINAL', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.y -= 20;
  };
  drawExpHeader(p);

  if (pnl.expenseRows.length === 0) {
    p.roundRect(MARGIN, p.y - 16, CONTENT_W, 26, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada pengeluaran operasional pada periode ini.', { size: 8.5, rgb: C.MUTED });
    p.y -= 32;
  } else {
    pnl.expenseRows.forEach((e, idx) => {
      if (p.y < 68) {
        p = createPage('LANJUTAN RINCIAN PENGELUARAN RESELLER');
        drawExpHeader(p);
      }
      const rowY = p.y - 5;
      if (idx % 2 === 1) p.rect(MARGIN, rowY, CONTENT_W, 18, C.PAPER);

      p.text(MARGIN + 8, p.y + 1, e.expenseDate || '-', { size: 8, rgb: C.MUTED });
      p.text(MARGIN + 68, p.y + 1, trunc(e.category || 'Operasional Toko', 21), { bold: true, size: 8, rgb: C.INK });
      p.text(MARGIN + 186, p.y + 1, trunc(e.paymentMethod || '-', 17), { size: 8, rgb: C.INK });
      p.text(MARGIN + 292, p.y + 1, trunc(e.notes || '-', 27), { size: 8, rgb: C.MUTED });
      p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, formatIDR(e.amount), { bold: true, size: 8, rgb: C.ROSE });
      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
      p.y -= 18;
    });

    if (p.y < 60) p = createPage('RINGKASAN TOTAL PENGELUARAN RESELLER');
    p.roundRect(MARGIN, p.y - 6, CONTENT_W, 20, 5, { fill: C.ROSE_SOFT });
    p.text(MARGIN + 10, p.y + 1, `TOTAL PENGELUARAN OPERASIONAL (${pnl.expenseRows.length} Item)`, {
      bold: true,
      size: 8.2,
      rgb: C.ROSE,
    });
    p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, formatIDR(pnl.totalPengeluaran), { bold: true, size: 8.8, rgb: C.ROSE });
    p.y -= 26;
  }

  // SECTION 03: RINCIAN UTANG PEMBELIAN (SUPPLIER HARGA TAKE & PJ PAJAK) + TARIK KEUNTUNGAN
  if (p.y < 140) p = createPage('RINCIAN UTANG PEMBELIAN (SUPPLIER & PJ)');
  else p.y -= 6;

  const allDebtRows = [
    ...debtSummary.suppliers.map((x) => ({ ...x, jenis: 'SUPPLIER (TAKE)' })),
    ...debtSummary.pjs.map((x) => ({ ...x, jenis: 'PJ (PAJAK)' })),
  ];

  p.sectionHeading(
    MARGIN,
    p.y,
    '03',
    'RINCIAN UTANG PEMBELIAN (SUPPLIER TAKE & PJ PAJAK)',
    `Sisa Utang: ${formatIDR(debtSummary.totals.sisaUtangAll)}`,
    CONTENT_W
  );
  p.y -= 20;

  const drawDebtHeader = (pg) => {
    pg.roundRect(MARGIN, pg.y - 5, CONTENT_W, 20, 5, { fill: C.TRAY });
    pg.text(MARGIN + 8, pg.y + 2, 'NAMA SUPPLIER / PJ', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.text(MARGIN + 150, pg.y + 2, 'JENIS UTANG', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + 266, pg.y + 2, 'UNIT', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + 356, pg.y + 2, 'TOTAL TAGIHAN', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + 440, pg.y + 2, 'DIBAYAR', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.textRight(MARGIN + CONTENT_W - 8, pg.y + 2, 'SISA UTANG', { bold: true, size: 7.3, rgb: C.MUTED });
    pg.y -= 20;
  };
  drawDebtHeader(p);

  if (allDebtRows.length === 0) {
    p.roundRect(MARGIN, p.y - 16, CONTENT_W, 26, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada tagihan utang pembelian Supplier maupun PJ.', { size: 8.5, rgb: C.MUTED });
    p.y -= 32;
  } else {
    allDebtRows.forEach((d, idx) => {
      if (p.y < 68) {
        p = createPage('LANJUTAN RINCIAN UTANG PEMBELIAN');
        drawDebtHeader(p);
      }
      const rowY = p.y - 5;
      if (idx % 2 === 1) p.rect(MARGIN, rowY, CONTENT_W, 18, C.PAPER);

      p.text(MARGIN + 8, p.y + 1, trunc(d.partyName, 24), { bold: true, size: 7.9, rgb: C.INK });
      const isSup = d.partyType === 'SUPPLIER';
      p.pill(MARGIN + 150, p.y + 0.5, isSup ? 'SUPPLIER TAKE' : 'PJ PAJAK', isSup ? C.TINT : C.AMBER_SOFT, isSup ? C.COBALT : C.AMBER, {
        size: 6.4,
        minWidth: 64,
      });
      p.textRight(MARGIN + 266, p.y + 1, `${d.unitCount} unit`, { size: 7.8, rgb: C.MUTED });
      p.textRight(MARGIN + 356, p.y + 1, formatIDR(d.totalUtang), { size: 7.9, rgb: C.INK });
      p.textRight(MARGIN + 440, p.y + 1, formatIDR(d.totalDibayar), { size: 7.9, rgb: C.EMERALD });
      p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, formatIDR(d.sisaUtang), {
        bold: true,
        size: 7.9,
        rgb: d.sisaUtang > 0 ? C.ROSE : C.EMERALD,
      });
      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
      p.y -= 18;
    });

    if (p.y < 60) p = createPage('RINGKASAN TOTAL UTANG PEMBELIAN');
    p.roundRect(MARGIN, p.y - 6, CONTENT_W, 20, 5, {
      fill: debtSummary.totals.sisaUtangAll > 0 ? C.ROSE_SOFT : C.EMERALD_SOFT,
    });
    p.text(MARGIN + 10, p.y + 1, `TOTAL UTANG PEMBELIAN (Sup: ${formatIDR(debtSummary.totals.sisaUtangSupplier)} | PJ: ${formatIDR(debtSummary.totals.sisaUtangPj)})`, {
      bold: true,
      size: 7.8,
      rgb: debtSummary.totals.sisaUtangAll > 0 ? C.ROSE : C.EMERALD,
    });
    p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, formatIDR(debtSummary.totals.sisaUtangAll), {
      bold: true,
      size: 8.8,
      rgb: debtSummary.totals.sisaUtangAll > 0 ? C.ROSE : C.EMERALD,
    });
    p.y -= 26;
  }

  // Optional compact Penarikan Keuntungan block if any withdrawals exist in selected period
  if (withdrawalRows.length > 0) {
    if (p.y < 110) p = createPage('RIWAYAT PENARIKAN KEUNTUNGAN RESELLER');
    p.roundRect(MARGIN, p.y - 5, CONTENT_W, 20, 5, { fill: C.TRAY });
    p.text(MARGIN + 8, p.y + 2, `RIWAYAT TARIK KEUNTUNGAN PERIODE INI (${withdrawalRows.length} Kali)`, { bold: true, size: 7.4, rgb: C.NAVY });
    p.textRight(MARGIN + CONTENT_W - 8, p.y + 2, `Diambil: ${formatIDR(ditarikPeriode)} | Sisa Periode: ${formatIDR(sisaAmbil)}`, {
      bold: true,
      size: 7.4,
      rgb: sisaAmbil >= 0 ? C.EMERALD : C.ROSE,
    });
    p.y -= 20;
    withdrawalRows.forEach((w, idx) => {
      if (p.y < 68) p = createPage('LANJUTAN RIWAYAT TARIK KEUNTUNGAN');
      const rowY = p.y - 5;
      if (idx % 2 === 1) p.rect(MARGIN, rowY, CONTENT_W, 18, C.PAPER);
      p.text(MARGIN + 8, p.y + 1, w.withdrawalDate || '-', { size: 7.9, rgb: C.MUTED });
      p.text(MARGIN + 76, p.y + 1, trunc(w.paymentMethod || '-', 20), { bold: true, size: 7.9, rgb: C.INK });
      p.text(MARGIN + 200, p.y + 1, trunc(w.notes || 'Penarikan keuntungan', 38), { size: 7.9, rgb: C.MUTED });
      p.textRight(MARGIN + CONTENT_W - 8, p.y + 1, `-${formatIDR(w.amount)}`, { bold: true, size: 7.9, rgb: C.AMBER });
      p.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
      p.y -= 18;
    });
  }

  // SECTION 04: DAFTAR STOK UNIT TERSEDIA (persis Toko Gallery Card Layout!)
  p = createPage(`DAFTAR STOK UNIT RESELLER TERSEDIA (${stockUnits.length} UNIT)`);
  const totalStockVal = stockUnits.reduce((s, u) => s + getModal(u), 0);
  p.sectionHeading(
    MARGIN,
    p.y,
    '04',
    `STOK UNIT TERSEDIA PER ${formatDateID(cutoff)}`,
    `${stockUnits.length} Unit  |  Modal ${formatIDR(totalStockVal)}`,
    CONTENT_W
  );
  p.y -= 24;

  if (stockUnits.length === 0) {
    p.roundRect(MARGIN, p.y - 18, CONTENT_W, 30, 6, { fill: C.PAPER, stroke: C.BORDER });
    p.text(MARGIN + 12, p.y - 6, 'Tidak ada unit stok reseller tersedia saat ini.', { size: 9, rgb: C.MUTED });
  } else {
    for (const u of stockUnits) {
      if (p.y < 104) {
        p = createPage('LANJUTAN DAFTAR STOK UNIT RESELLER');
        p.y -= 4;
      }
      const cardH = 58;
      const cardY = p.y - cardH + 10;
      p.roundRect(MARGIN, cardY, CONTENT_W, cardH, 8, { fill: C.WHITE, stroke: C.BORDER, lineWidth: 0.7 });

      // Left Unit Box Badge (matching Toko's 48x48 card slot)
      const boxX = MARGIN + 8;
      const boxY = cardY + 5;
      p.roundRect(boxX, boxY, 48, 48, 6, { fill: u.arrivedAtStore ? C.EMERALD_SOFT : C.TRAY, stroke: C.BORDER, lineWidth: 0.5 });
      p.textCenter(boxX + 24, boxY + 27, u.arrivedAtStore ? (u.isBc ? 'BC' : 'Non-BC') : 'OTW', {
        bold: true,
        size: 8.2,
        rgb: u.arrivedAtStore ? C.EMERALD : C.MUTED,
      });
      p.textCenter(boxX + 24, boxY + 14, trunc(u.kapasitas || 'iPhone', 8), { size: 6.8, rgb: C.MUTED });

      const statusLabel = !u.arrivedAtStore
        ? 'OTW'
        : u.readinessStatus === 'MAINTENANCE'
          ? 'MAINTENANCE'
          : u.readinessStatus === 'NOT_READY'
            ? 'BELUM SIAP'
            : 'SIAP JUAL';
      const statusBg = !u.arrivedAtStore
        ? C.TINT
        : u.readinessStatus === 'MAINTENANCE'
          ? C.AMBER_SOFT
          : u.readinessStatus === 'NOT_READY'
            ? C.TRAY
            : C.EMERALD_SOFT;
      const statusFg = !u.arrivedAtStore
        ? C.COBALT
        : u.readinessStatus === 'MAINTENANCE'
          ? C.AMBER
          : u.readinessStatus === 'NOT_READY'
            ? C.MUTED
            : C.EMERALD;

      const textX = MARGIN + 68;
      p.text(textX, cardY + 41, trunc(`${u.tipeHp || '-'} ${u.kapasitas || ''} - ${u.warna || '-'}`, 44), {
        bold: true,
        size: 10,
        rgb: C.INK,
      });
      p.text(
        textX,
        cardY + 25,
        u.arrivedAtStore
          ? `Resi: ${trunc(u.noResi || '-', 16)}  |  IMEI 1: ${u.imei1 || '-'}${u.imei2 ? `  |  IMEI 2: ${u.imei2}` : ''}`
          : `Resi: ${trunc(u.noResi || '-', 18)}  |  Dalam perjalanan (OTW - IMEI diisi saat sampai)`,
        { size: 8, rgb: C.MUTED }
      );
      p.text(
        textX,
        cardY + 11,
        `Supplier: ${trunc(u.namaSeller || '-', 18)}  |  PJ: ${trunc(u.pj || '-', 16)}  |  ${u.tanggalSampai ? `Sampai: ${formatDateID(u.tanggalSampai)}` : `Kirim: ${u.tanggalKirim ? formatDateID(u.tanggalKirim) : '-'}`}`,
        { size: 7.6, rgb: C.MUTED }
      );

      // Right Side: Status Pill + Harga Modal
      p.pill(MARGIN + CONTENT_W - 10, cardY + 40, statusLabel, statusBg, statusFg, {
        alignRight: true,
        size: 6.8,
        minWidth: 56,
      });
      p.textRight(MARGIN + CONTENT_W - 10, cardY + 23, 'Harga Modal', { size: 7, rgb: C.MUTED });
      p.textRight(MARGIN + CONTENT_W - 10, cardY + 10, formatIDR(getModal(u)), {
        bold: true,
        size: 9.8,
        rgb: C.COBALT,
      });

      p.y -= cardH + 9;
    }

    if (p.y < 66) p = createPage('TOTAL NILAI PERSEDIAAN RESELLER');
    p.roundRect(MARGIN, p.y - 8, CONTENT_W, 24, 6, { fill: C.NAVY });
    p.text(MARGIN + 12, p.y + 1, `TOTAL NILAI PERSEDIAAN (${stockUnits.length} Unit Tersedia)`, {
      bold: true,
      size: 8.5,
      rgb: C.WHITE,
    });
    p.textRight(MARGIN + CONTENT_W - 12, p.y + 1, formatIDR(totalStockVal), {
      bold: true,
      size: 10,
      rgb: C.SKY,
    });
  }

  // Pass 2: Stamp Crisp Footer with Accurate "Hal. X / Y" on Every Page (identical to Toko)
  const totalPages = pages.length;
  pages.forEach((pg, idx) => {
    pg.line(MARGIN, 38, PAGE_W - MARGIN, 38, C.BORDER, 0.6);
    pg.text(MARGIN, 23, `Laporan Resmi Reseller ${bizName} - iStock Financial & Inventory System`, {
      size: 7.6,
      rgb: C.MUTED,
    });
    pg.textRight(PAGE_W - MARGIN, 23, `Powered by daysheet.id   |   Hal. ${idx + 1} / ${totalPages}`, {
      bold: true,
      size: 7.6,
      rgb: C.MUTED,
    });
  });

  const finalPages = pages.map((pg) => ({ stream: pg.ops.join('\n'), images: [] }));
  const bytes = buildMultiPagePdf(finalPages, [0, 0, PAGE_W, 842]);
  const safeStart = effStart || 'awal';
  const safeEnd = effEnd || cutoff;
  const filename = `Laporan-Keuangan-Reseller-${safeStart}_sd_${safeEnd}.pdf`;
  triggerBrowserDownload(bytes, filename);
  return { bytes, filename, pageCount: finalPages.length };
}

/**
 * Direct Binary PDF 1.4 (A4 Portrait 595x842) for Toko Laba Rugi (mode='pnl')
 * or Neraca Toko (mode='balance').
 */
export function generateTokoFinancePDF({ engine, mode = 'pnl', startDate = '', endDate = '', storeId = '' }) {
  const bizName = String(engine?.state?.business?.name || 'iStock Indonesia')
    .replace(/\s*\(Demo\)\s*/gi, '')
    .trim();
  const storeName = storeId ? engine.state.stores.find((s) => s.id === storeId)?.name || 'Cabang' : 'Semua Cabang';
  const isBalance = mode === 'balance';
  const effStart = startDate || '';
  const effEnd = endDate || '';
  const periodLabel =
    effStart && effEnd
      ? `${formatDateID(effStart)} - ${formatDateID(effEnd)}`
      : effStart
        ? `Mulai ${formatDateID(effStart)}`
        : effEnd
          ? `s/d ${formatDateID(effEnd)}`
          : 'Semua Waktu';

  const PAGE_W = 595;
  const MARGIN = 36;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const pages = [];

  const createPortraitPage = (sectionTitle) => {
    const ops = [];
    const h = createCanvasHelpers(ops);
    h.rect(0, 766, PAGE_W, 76, C.NAVY);
    ops.push(`${C.COBALT_DEEP} rg 420 766 m 595 766 l 595 842 l 465 842 l h f`);
    h.rect(0, 763, PAGE_W, 3, C.SKY);
    h.roundRect(MARGIN, 786, 34, 34, 8, { fill: C.WHITE });
    h.textCenter(MARGIN + 17, 798.5, 'iS', { bold: true, size: 13.5, rgb: C.COBALT });
    h.text(MARGIN + 44, 811, bizName, { bold: true, size: 14.5, rgb: C.WHITE });
    h.text(MARGIN + 44, 796, sectionTitle, { bold: true, size: 8.5, rgb: C.SKY });
    h.text(MARGIN + 44, 783, `Cabang: ${storeName}  |  Dicetak: ${formatDateID(todayWIB())} WIB`, { size: 7.8, rgb: C.MUTED_LIGHT });
    h.roundRect(410, 784, 149, 36, 7, { fill: C.NAVY, stroke: C.SKY, lineWidth: 0.6 });
    h.text(420, 809, isBalance ? 'POSISI NERACA' : 'PERIODE LABA RUGI', { bold: true, size: 6.5, rgb: C.SKY });
    h.text(420, 794, trunc(periodLabel, 24), { bold: true, size: 7.8, rgb: C.WHITE });
    const pg = { ops, images: [], ...h, y: 742 };
    pages.push(pg);
    return pg;
  };

  const drawFinRow = (pg, label, value, { indent = false, bold = false, rgb = C.INK, bg = null, size = 8.4 } = {}) => {
    const rowH = bold ? 21 : 18;
    const rowY = pg.y - 5;
    if (bg) pg.roundRect(MARGIN, rowY, CONTENT_W, rowH, 4, { fill: bg });
    pg.text(MARGIN + (indent ? 20 : 10), pg.y + (bold ? 2 : 1), trunc(label, 64), {
      bold,
      size,
      rgb: bold ? C.INK : C.MUTED,
    });
    pg.textRight(MARGIN + CONTENT_W - 10, pg.y + (bold ? 2 : 1), value, { bold, size, rgb });
    if (!bg) pg.line(MARGIN, rowY, MARGIN + CONTENT_W, rowY, C.BORDER, 0.45);
    pg.y -= rowH;
  };

  if (!isBalance) {
    const pnl = engine.getProfitLossReport({
      startDate: effStart || null,
      endDate: effEnd || null,
      storeId: storeId || null,
    });
    const catEntries = Object.entries(pnl.expenseByCategory || {}).sort((a, b) => b[1] - a[1]);
    let p = createPortraitPage('LAPORAN LABA RUGI TOKO');

    p.sectionHeading(MARGIN, p.y, '01', 'RINGKASAN LABA RUGI TOKO', `Margin Kotor ${formatPercent(pnl.labaKotor, pnl.omzet)}`, CONTENT_W);
    p.y -= 20;
    drawFinRow(p, 'Omzet Penjualan', formatIDR(pnl.omzet), { bold: true });
    drawFinRow(p, '- Harga Pokok Penjualan (HPP)', formatIDR(-pnl.hpp), { indent: true, rgb: C.ROSE });
    drawFinRow(p, 'Laba Kotor', formatIDR(pnl.labaKotor), { bold: true, bg: C.PAPER, rgb: pnl.labaKotor >= 0 ? C.COBALT : C.ROSE });
    drawFinRow(p, '- Biaya Platform Aktual', formatIDR(-pnl.biayaPlatform), { indent: true, rgb: C.ROSE });
    drawFinRow(p, '- Biaya Operasional Toko', formatIDR(-pnl.biayaOperasional), { indent: true, rgb: C.ROSE });
    for (const [cat, amt] of catEntries) {
      if (p.y < 76) p = createPortraitPage('LANJUTAN LABA RUGI TOKO');
      drawFinRow(p, `   * ${cat}`, formatIDR(amt), { indent: true, size: 7.7, rgb: C.MUTED });
    }
    if (pnl.biayaTransfer > 0) {
      drawFinRow(p, '- Biaya Transfer Bank', formatIDR(-pnl.biayaTransfer), { indent: true, rgb: C.ROSE });
    }
    drawFinRow(p, 'KEUNTUNGAN BERSIH PERIODE', `${pnl.labaBersih >= 0 ? '+' : ''}${formatIDR(pnl.labaBersih)}`, {
      bold: true,
      size: 9.5,
      bg: pnl.labaBersih >= 0 ? C.EMERALD_SOFT : C.ROSE_SOFT,
      rgb: pnl.labaBersih >= 0 ? C.EMERALD : C.ROSE,
    });
  } else {
    const sum = engine.getTokoSimpleSummary({ startDate: effStart, endDate: effEnd, storeId });
    const {
      unitCount,
      expenseCount,
      periodPnl,
      priveRows,
      privePeriode,
      sisaKeuntunganPeriode: sisaAmbil,
      safeWithdraw,
      running,
    } = sum;
    const {
      cadanganKasToko,
      kasBebas,
      batasAmanAmbil,
      untungNyangkutDiStok,
      untungDitahanUntukPegangan,
      sisaKasSetelahTarikAman,
    } = safeWithdraw;
    const accName = (id) => (engine.state.accounts || []).find((a) => a.id === id)?.name || '-';

    let p = createPortraitPage('LAPORAN NERACA TOKO');

    const bannerY = 696;
    p.roundRect(MARGIN, bannerY, CONTENT_W, 44, 8, {
      fill: batasAmanAmbil > 0 ? C.EMERALD_SOFT : C.AMBER_SOFT,
      stroke: batasAmanAmbil > 0 ? C.EMERALD : C.AMBER,
      lineWidth: 0.9,
    });
    p.text(MARGIN + 14, bannerY + 28, 'BATAS AMAN KEUNTUNGAN YANG BISA DIAMBIL SEKARANG', {
      bold: true,
      size: 8.4,
      rgb: batasAmanAmbil > 0 ? C.EMERALD : C.AMBER,
    });
    p.text(
      MARGIN + 14,
      bannerY + 12,
      `Uang Real Kas ${formatIDR(running.kasDanRekening)} - Pegangan Toko ${formatIDR(cadanganKasToko)} | Sisa Kas Aman ${formatIDR(sisaKasSetelahTarikAman)}`,
      { size: 7.4, rgb: C.MUTED }
    );
    p.textRight(MARGIN + CONTENT_W - 14, bannerY + 17, formatIDR(batasAmanAmbil), {
      bold: true,
      size: 14,
      rgb: batasAmanAmbil > 0 ? C.EMERALD : C.AMBER,
    });

    p.y = 674;
    p.sectionHeading(
      MARGIN,
      p.y,
      '01',
      'KEUNTUNGAN & BATAS AMAN AMBIL (PERIODE DIPILIH)',
      periodLabel,
      CONTENT_W
    );
    p.y -= 20;
    drawFinRow(p, `Uang Penjualan (${unitCount} unit laku)`, formatIDR(periodPnl.omzet), { bold: true });
    drawFinRow(p, '- Modal Beli HP (unit laku)', formatIDR(-periodPnl.hpp), { indent: true, rgb: C.ROSE });
    drawFinRow(p, 'Keuntungan Kotor Jualan', `${periodPnl.labaKotor >= 0 ? '+' : ''}${formatIDR(periodPnl.labaKotor)}`, {
      bold: true,
      rgb: periodPnl.labaKotor >= 0 ? C.COBALT : C.ROSE,
    });
    if (periodPnl.biayaPlatform > 0) {
      drawFinRow(p, '- Potongan / Biaya Platform', formatIDR(-periodPnl.biayaPlatform), { indent: true, rgb: C.ROSE });
    }
    drawFinRow(p, `- Pengeluaran Operasional Toko (${expenseCount} transaksi)`, formatIDR(-periodPnl.biayaOperasional), {
      indent: true,
      rgb: C.ROSE,
    });
    if (periodPnl.biayaTransfer > 0) {
      drawFinRow(p, '- Biaya Transfer Bank', formatIDR(-periodPnl.biayaTransfer), { indent: true, rgb: C.ROSE });
    }
    drawFinRow(p, 'Keuntungan Bersih Periode Ini', `${periodPnl.labaBersih >= 0 ? '+' : ''}${formatIDR(periodPnl.labaBersih)}`, {
      bold: true,
      rgb: periodPnl.labaBersih >= 0 ? C.EMERALD : C.ROSE,
    });
    drawFinRow(p, `- Sudah Diambil / Tarik Untung (${priveRows.length} kali)`, formatIDR(-privePeriode), {
      indent: true,
      rgb: C.AMBER,
    });
    drawFinRow(p, 'Sisa Keuntungan Periode Ini', `${sisaAmbil >= 0 ? '+' : ''}${formatIDR(sisaAmbil)}`, { bold: true });
    drawFinRow(p, 'BISA DIAMBIL TUNAI SEKARANG (BATAS AMAN)', formatIDR(batasAmanAmbil), {
      bold: true,
      size: 9.2,
      bg: batasAmanAmbil > 0 ? C.EMERALD_SOFT : C.AMBER_SOFT,
      rgb: batasAmanAmbil > 0 ? C.EMERALD : C.AMBER,
    });
    drawFinRow(p, 'Disimpan di Kas buat Pegangan Toko', formatIDR(untungDitahanUntukPegangan), { indent: true, rgb: C.COBALT });
    drawFinRow(p, 'Masih Nyangkut di Stok HP (Cair Saat HP Laku)', formatIDR(untungNyangkutDiStok), { indent: true, rgb: C.AMBER });
    p.y -= 12;

    if (p.y < 190) p = createPortraitPage('POSISI UANG REAL & STOK TOKO');
    p.sectionHeading(
      MARGIN,
      p.y,
      '02',
      'UANG REAL & STOK TOKO SEKARANG (TIDAK RESET)',
      `Per ${formatDateID(running.asOfDate)}`,
      CONTENT_W
    );
    p.y -= 20;
    drawFinRow(p, 'Total Uang Real di Kas & Rekening', formatIDR(running.kasDanRekening), { indent: true, bold: true });
    drawFinRow(p, '- Cadangan Uang Pegangan Toko', formatIDR(-cadanganKasToko), { indent: true, rgb: C.COBALT });
    if (running.utangUsaha > 0) {
      drawFinRow(p, '- Cadangan Bayar Utang Usaha', formatIDR(-running.utangUsaha), { indent: true, rgb: C.ROSE });
    }
    drawFinRow(p, 'Uang Kas Bebas di Luar Pegangan', formatIDR(kasBebas), {
      bold: true,
      rgb: kasBebas > 0 ? C.EMERALD : C.AMBER,
    });
    if (running.danaTertahan > 0) {
      drawFinRow(p, 'Dana Platform Menunggu Cair', formatIDR(running.danaTertahan), { indent: true });
    }
    if (running.piutangPelanggan > 0) {
      drawFinRow(p, 'Piutang Pembeli (Belum Lunas)', formatIDR(running.piutangPelanggan), { indent: true });
    }
    if (running.remainingLoan > 0) {
      drawFinRow(p, 'Sisa Pinjaman Saldo Toko (Wajib Dibalikin)', formatIDR(running.remainingLoan), { indent: true, rgb: C.AMBER });
    }
    drawFinRow(p, `Stok Siap Jual (${running.readyCount} unit)`, formatIDR(running.persediaanReady), { indent: true });
    if (running.otherStockCount > 0) {
      drawFinRow(p, `Stok Belum Siap / Maintenance (${running.otherStockCount} unit)`, formatIDR(running.persediaanOther), { indent: true });
    }
    if (running.openingInvDiff > 0) {
      drawFinRow(p, 'Persediaan Awal Belum Rinci Unit', formatIDR(running.openingInvDiff), { indent: true });
    }
    drawFinRow(p, `Total Nilai Stok HP (${running.totalStockCount} unit)`, formatIDR(running.persediaan), {
      bold: true,
      bg: C.PAPER,
    });
    drawFinRow(p, 'Total Sisa Utang Usaha', formatIDR(running.utangUsaha), {
      bold: true,
      rgb: running.utangUsaha > 0 ? C.ROSE : C.EMERALD,
    });

    if (priveRows.length > 0) {
      p.y -= 14;
      if (p.y < 140) p = createPortraitPage('RIWAYAT TARIK KEUNTUNGAN TOKO');
      p.sectionHeading(MARGIN, p.y, '03', `RIWAYAT TARIK KEUNTUNGAN (${priveRows.length})`, periodLabel, CONTENT_W);
      p.y -= 20;
      for (const tx of priveRows) {
        if (p.y < 76) p = createPortraitPage('LANJUTAN RIWAYAT TARIK KEUNTUNGAN');
        drawFinRow(
          p,
          `${formatDateID(tx.txDate)} - ${accName(tx.accountId)}${tx.notes ? ` (${tx.notes})` : ''}`,
          `-${formatIDR(tx.amount)}`,
          { indent: true, rgb: C.AMBER, size: 8 }
        );
      }
    }
  }

  const totalPages = pages.length;
  pages.forEach((pg, idx) => {
    pg.line(MARGIN, 38, PAGE_W - MARGIN, 38, C.BORDER, 0.6);
    pg.text(MARGIN, 23, `Laporan Resmi ${bizName} - iStock by daysheet.id`, { size: 7.6, rgb: C.MUTED });
    pg.textRight(PAGE_W - MARGIN, 23, `Hal. ${idx + 1} / ${totalPages}`, { bold: true, size: 7.6, rgb: C.NAVY });
  });

  const finalPages = pages.map((pg) => ({ stream: pg.ops.join('\n'), images: [] }));
  const bytes = buildMultiPagePdf(finalPages, [0, 0, PAGE_W, 842]);
  const safeStart = effStart || 'awal';
  const safeEnd = effEnd || todayWIB();
  const filename = isBalance
    ? `Laporan-Neraca-Toko-${safeEnd}.pdf`
    : `Laporan-Laba-Rugi-Toko-${safeStart}_sd_${safeEnd}.pdf`;
  triggerBrowserDownload(bytes, filename);
  return { bytes, filename, pageCount: finalPages.length };
}
