// Shared Component: Aesthetic Bukti Pembayaran (Digital Receipt, Zero-Dep PDF Generator, PNG & WhatsApp Sender)

import {
  buildWhatsAppUrl,
  escapeHTML,
  formatDateID,
  formatIDR,
  normalizeWhatsAppPhone,
} from '../utils/format.js';
import { icon } from './icons.js';
import { openModal, showToast } from './ui.js';

export function buildPaymentReceiptData(engine, saleId, paymentId) {
  const summary = engine.getSaleSummary(saleId);
  if (!summary) return null;
  const { sale } = summary;
  const activePayments = engine.state.payments
    .filter((p) => p.saleId === sale.id && p.status !== 'REVERSED')
    .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate) || a.createdAt.localeCompare(b.createdAt));

  const payIndex = activePayments.findIndex((p) => p.id === paymentId);
  const payment = payIndex >= 0 ? activePayments[payIndex] : engine.state.payments.find((p) => p.id === paymentId);
  if (!payment) return null;

  const unit = engine.state.inventoryUnits.find((u) => u.id === sale.unitId);
  const tradeInUnit = sale.tradeInUnitId ? engine.state.inventoryUnits.find((u) => u.id === sale.tradeInUnitId) : null;
  const store = engine.state.stores.find((s) => s.id === sale.storeId);
  const method = engine.state.paymentMethods.find((m) => m.id === payment.methodId);
  const account = payment.targetAccountId ? engine.state.accounts.find((a) => a.id === payment.targetAccountId) : null;
  const platform = engine.state.platforms.find((pl) => pl.id === payment.platformId);

  const paidUpToHere =
    payIndex >= 0
      ? activePayments.slice(0, payIndex + 1).reduce((s, p) => s + p.grossAmount, 0)
      : payment.grossAmount;
  const remainingAfter = Math.max(0, summary.effectiveDue - paidUpToHere);

  return {
    business: engine.state.business,
    store,
    sale,
    summary,
    unit,
    tradeInUnit,
    payment,
    paymentSeq: payIndex >= 0 ? payIndex + 1 : 1,
    totalPaymentCount: activePayments.length || 1,
    methodName: method?.name || '-',
    accountName: account?.name || '-',
    platformName: platform?.name || '-',
    receiptNumber: payment.receiptNumber || `KWT-${sale.saleNumber}-${payIndex + 1}`,
    paidUpToHere,
    remainingAfter,
  };
}

export function formatReceiptWhatsAppText(data) {
  return [
    `Halo Kak *${data.sale.customerName}*,`,
    `Berikut kami kirimkan file PDF *Bukti Pembayaran* resmi dari *${data.business.name}* (${data.receiptNumber}).`,
    `Terima kasih banyak atas kepercayaan Anda! 🙏✨`,
  ].join('\n');
}

/**
 * Build a standards-compliant PDF 1.4 binary wrapping a high-DPI JPEG image.
 * Zero external dependencies — works 100% offline in browser & Node.js.
 */
export function buildJpegPdfBytes(jpegBytes, pxWidth, pxHeight) {
  const enc = new TextEncoder();
  const ptW = 595; // A4 width in PDF points
  const ptH = Math.round((pxHeight / pxWidth) * ptW);
  const contentStr = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = enc.encode(contentStr);

  const chunks = [];
  let offset = 0;
  const pushBytes = (bytes) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (str) => pushBytes(enc.encode(str));

  // PDF 1.4 header + binary marker
  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets = [0]; // obj 0 free

  // 1: Catalog
  offsets.push(offset);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(offset);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(offset);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (JPEG DCTDecode)
  offsets.push(offset);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pxWidth} /Height ${pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page Content Stream
  offsets.push(offset);
  pushStr(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr('endstream\nendobj\n');

  // Cross-reference table
  const xrefOffset = offset;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const total = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    total.set(c, pos);
    pos += c.length;
  }
  return total;
}

function loadImageSafe(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fillRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function renderAestheticReceiptCanvas(data) {
  const scale = 2; // Crisp high-DPI rendering
  const W = 720;
  const H = data.sale.isBarter ? 1020 : 910;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const isPaidOff = data.remainingAfter === 0;
  const logoImg = await loadImageSafe('assets/img/daysheet-logo.png');

  // Soft page backdrop
  ctx.fillStyle = '#F4F7FC';
  ctx.fillRect(0, 0, W, H);

  // Main white card
  const cx = 28;
  const cy = 24;
  const cw = W - 56;
  const ch = H - 48;
  ctx.save();
  ctx.shadowColor = 'rgba(16, 29, 50, 0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#FFFFFF';
  fillRoundRect(ctx, cx, cy, cw, ch, 22);
  ctx.fill();
  ctx.restore();

  // Clip inside card for clean rounded corners
  ctx.save();
  fillRoundRect(ctx, cx, cy, cw, ch, 22);
  ctx.clip();

  // Luxury deep navy -> royal blue gradient header
  const grad = ctx.createLinearGradient(cx, cy, cx + cw, cy + 168);
  grad.addColorStop(0, '#0E1C36');
  grad.addColorStop(0.58, '#1A346B');
  grad.addColorStop(1, '#2852C9');
  ctx.fillStyle = grad;
  ctx.fillRect(cx, cy, cw, 164);

  // Subtle decorative circles in header
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.beginPath();
  ctx.arc(cx + cw - 40, cy + 28, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + cw - 110, cy + 150, 62, 0, Math.PI * 2);
  ctx.fill();

  // Store mark
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  fillRoundRect(ctx, cx + 32, cy + 28, 48, 48, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 21px Inter, Segoe UI, sans-serif';
  ctx.fillText('iS', cx + 46, cy + 60);

  // Business title & branch
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px Inter, Segoe UI, sans-serif';
  ctx.fillText(data.business.name, cx + 94, cy + 50);
  ctx.fillStyle = '#CBD8F0';
  ctx.font = '13.5px Inter, Segoe UI, sans-serif';
  const subLine = [data.store?.name, data.business.contact].filter(Boolean).join('  ·  ') || 'Bukti Pembayaran Resmi';
  ctx.fillText(subLine, cx + 94, cy + 72);

  // Status pill on top-right
  const badgeText = isPaidOff ? 'LUNAS' : `PEMBAYARAN #${data.paymentSeq}`;
  ctx.font = 'bold 12px Inter, Segoe UI, sans-serif';
  const bw = ctx.measureText(badgeText).width + 28;
  ctx.fillStyle = isPaidOff ? '#10B981' : '#F59E0B';
  fillRoundRect(ctx, cx + cw - 32 - bw, cy + 32, bw, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, cx + cw - 32 - bw / 2, cy + 50);
  ctx.textAlign = 'left';

  // Header bottom strip: Receipt No & Date
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fillRect(cx, cy + 112, cw, 52);
  ctx.fillStyle = '#9BB8F8';
  ctx.font = 'bold 11px Inter, Segoe UI, sans-serif';
  ctx.fillText('BUKTI PEMBAYARAN RESMI', cx + 32, cy + 131);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 15px Consolas, monospace';
  ctx.fillText(data.receiptNumber, cx + 32, cy + 151);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9BB8F8';
  ctx.font = 'bold 11px Inter, Segoe UI, sans-serif';
  ctx.fillText('TANGGAL PEMBAYARAN', cx + cw - 32, cy + 131);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14.5px Inter, Segoe UI, sans-serif';
  ctx.fillText(formatDateID(data.payment.paymentDate), cx + cw - 32, cy + 151);
  ctx.textAlign = 'left';

  let y = cy + 198;

  // Prominent Hero Amount Card
  ctx.fillStyle = '#F2F6FF';
  ctx.strokeStyle = '#C9DAFE';
  ctx.lineWidth = 1.5;
  fillRoundRect(ctx, cx + 32, y, cw - 64, 96, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#335EEA';
  ctx.font = 'bold 11.5px Inter, Segoe UI, sans-serif';
  ctx.fillText(`NOMINAL PEMBAYARAN KE-${data.paymentSeq}`, cx + 52, y + 28);
  ctx.fillStyle = '#0F1F3D';
  ctx.font = 'bold 34px Inter, Segoe UI, sans-serif';
  ctx.fillText(formatIDR(data.payment.grossAmount), cx + 52, y + 72);

  // Method & status right aligned inside amount card
  ctx.textAlign = 'right';
  ctx.fillStyle = '#142239';
  ctx.font = 'bold 14px Inter, Segoe UI, sans-serif';
  ctx.fillText(data.methodName, cx + cw - 52, y + 36);
  ctx.fillStyle = '#69788D';
  ctx.font = '12.5px Inter, Segoe UI, sans-serif';
  ctx.fillText(data.accountName !== '-' ? data.accountName : data.platformName, cx + cw - 52, y + 56);
  ctx.fillStyle = data.payment.status === 'CLEARED' ? '#11845A' : '#A56711';
  ctx.font = 'bold 12px Inter, Segoe UI, sans-serif';
  ctx.fillText(data.payment.status === 'CLEARED' ? '● Diterima / Cair' : '● Menunggu Cair', cx + cw - 52, y + 76);
  ctx.textAlign = 'left';

  y += 124;

  // Section helper
  const drawSectionLabel = (title) => {
    ctx.fillStyle = '#335EEA';
    ctx.font = 'bold 11.5px Inter, Segoe UI, sans-serif';
    ctx.fillText(title.toUpperCase(), cx + 32, y);
    y += 12;
    ctx.strokeStyle = '#E5EAF1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + 32, y);
    ctx.lineTo(cx + cw - 32, y);
    ctx.stroke();
    y += 24;
  };

  const drawRow = (label, value, { bold = false, color = '#142239', mono = false } = {}) => {
    ctx.fillStyle = '#69788D';
    ctx.font = '14px Inter, Segoe UI, sans-serif';
    ctx.fillText(label, cx + 32, y);
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}14.5px ${mono ? 'Consolas, monospace' : 'Inter, Segoe UI, sans-serif'}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(value), cx + cw - 32, y);
    ctx.textAlign = 'left';
    y += 30;
  };

  drawSectionLabel('Informasi Pelanggan & Transaksi');
  drawRow('Nama Pelanggan', data.sale.customerName, { bold: true });
  drawRow('No. WhatsApp / HP', data.sale.customerPhone || '-');
  drawRow('No. Transaksi', data.sale.saleNumber, { bold: true, mono: true });
  drawRow('Cabang & Platform', `${data.store?.name || '-'} · ${data.platformName}`);

  y += 10;
  drawSectionLabel('Detail Unit iPhone');
  drawRow('Model & Varian', data.unit ? `${data.unit.modelName} ${data.unit.storage} (${data.unit.color})` : '-', { bold: true });
  drawRow('IMEI (4 Digit)', data.unit?.imei1 || '-', { bold: true, mono: true });

  if (data.sale.isBarter && data.tradeInUnit) {
    drawRow('Jenis Transaksi', 'Barter / Tukar Tambah', { bold: true, color: '#335EEA' });
    drawRow('Unit Barter Masuk', `${data.tradeInUnit.modelName} ${data.tradeInUnit.storage} (${data.tradeInUnit.imei1})`);
    drawRow('Nilai Taksiran Barter', formatIDR(data.sale.tradeInValue), { bold: true });
  }

  y += 10;
  drawSectionLabel('Ringkasan Tagihan');
  drawRow('Total Tagihan', formatIDR(data.summary.effectiveDue));
  drawRow('Total Sudah Dibayar', formatIDR(data.paidUpToHere), { bold: true });

  // Remaining / Lunas highlight row
  ctx.fillStyle = isPaidOff ? '#E9F7F1' : '#FEF6E7';
  fillRoundRect(ctx, cx + 32, y - 16, cw - 64, 42, 10);
  ctx.fill();
  ctx.fillStyle = isPaidOff ? '#0B5D3F' : '#8A530B';
  ctx.font = 'bold 14px Inter, Segoe UI, sans-serif';
  ctx.fillText('Sisa Tagihan', cx + 48, y + 10);
  ctx.textAlign = 'right';
  ctx.font = 'bold 17px Inter, Segoe UI, sans-serif';
  ctx.fillText(isPaidOff ? 'LUNAS ✓' : formatIDR(data.remainingAfter), cx + cw - 48, y + 11);
  ctx.textAlign = 'left';

  // Footer band with thank you note & DaySheet branding
  const fy = cy + ch - 78;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(cx, fy, cw, 78);
  ctx.strokeStyle = '#E5EAF1';
  ctx.beginPath();
  ctx.moveTo(cx, fy);
  ctx.lineTo(cx + cw, fy);
  ctx.stroke();

  ctx.fillStyle = '#142239';
  ctx.font = 'bold 13px Inter, Segoe UI, sans-serif';
  ctx.fillText(`Terima kasih telah bertransaksi di ${data.business.name}!`, cx + 32, fy + 30);
  ctx.fillStyle = '#69788D';
  ctx.font = '12px Inter, Segoe UI, sans-serif';
  ctx.fillText(data.business.address || 'Simpan bukti pembayaran ini sebagai referensi resmi transaksi Anda.', cx + 32, fy + 52);

  // DaySheet logo & credit on bottom right
  if (logoImg) {
    const lh = 26;
    const lw = Math.round((logoImg.width / logoImg.height) * lh);
    ctx.drawImage(logoImg, cx + cw - 32 - lw, fy + 16, lw, lh);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0D9488';
  ctx.font = 'bold 11px Inter, Segoe UI, sans-serif';
  ctx.fillText('daysheet.id', cx + cw - 32, fy + 58);
  ctx.textAlign = 'left';

  ctx.restore();
  return canvas;
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function createReceiptPdfFile(data) {
  const canvas = await renderAestheticReceiptCanvas(data);
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.94);
  const jpegBytes = dataUrlToBytes(jpegUrl);
  const pdfBytes = buildJpegPdfBytes(jpegBytes, canvas.width, canvas.height);
  const filename = `Bukti-Pembayaran-${data.receiptNumber}.pdf`;
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const file = typeof File !== 'undefined' ? new File([blob], filename, { type: 'application/pdf' }) : null;
  return { filename, blob, file };
}

export async function downloadReceiptPDF(data) {
  const { filename, blob, file } = await createReceiptPdfFile(data);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { filename, blob, file };
}

async function downloadReceiptPNG(data) {
  const canvas = await renderAestheticReceiptCanvas(data);
  const a = document.createElement('a');
  a.download = `Bukti-Pembayaran-${data.receiptNumber}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  showToast('Gambar bukti pembayaran (PNG) berhasil diunduh');
}

export async function sendPaymentReceiptWhatsApp(engine, saleId, paymentId, overridePhone = '') {
  const data = buildPaymentReceiptData(engine, saleId, paymentId);
  if (!data) {
    showToast('Data bukti pembayaran tidak ditemukan', 'error');
    return false;
  }
  const phone = String(overridePhone || data.sale.customerPhone || '').trim();
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) {
    showToast('Nomor WhatsApp tujuan belum diisi — simpan nomor di kolom atas terlebih dahulu', 'warning');
    return false;
  }

  const shortCaption = formatReceiptWhatsAppText(data);

  // 1. Try native file sharing (mobile/OS share sheet attaches the real PDF file directly!)
  try {
    const { filename, file, blob } = await createReceiptPdfFile(data);
    if (file && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: filename,
          text: shortCaption,
        });
        showToast('File PDF Bukti Pembayaran siap dikirim!');
        return true;
      } catch (shareErr) {
        if (shareErr?.name === 'AbortError') return false;
        // fallback to download + wa.me below
      }
    }

    // 2. Desktop fallback: download the PDF automatically + open WA chat with ONLY short greeting (no long receipt text!)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch (err) {
    console.warn('Gagal membuat PDF otomatis:', err);
  }

  const waUrl = buildWhatsAppUrl(normalized, shortCaption);
  window.open(waUrl, '_blank', 'noopener,noreferrer');
  showToast(`File PDF terunduh & chat WA ke ${phone} terbuka — tinggal lampirkan/drag PDF ke chat!`);
  return true;
}

export function openPaymentReceiptModal(engine, saleId, paymentId, targetPhone = '') {
  const data = buildPaymentReceiptData(engine, saleId, paymentId);
  if (!data) return;

  const activePhone = targetPhone || data.sale.customerPhone || '';
  const contacts = engine.state.savedContacts || [];
  const isPaidOff = data.remainingAfter === 0;

  openModal({
    title: `Bukti Pembayaran — ${data.receiptNumber}`,
    bodyHTML: `
      <div class="receipt-card" id="printable-receipt">
        <div class="receipt-head">
          <div style="display:flex;align-items:center;gap:12px;">
            <div class="receipt-brand-mark">iS</div>
            <div>
              <div style="font-size:17px;font-weight:800;letter-spacing:-0.02em;">${escapeHTML(data.business.name)}</div>
              <div style="font-size:12px;color:#CBD8F0;">${escapeHTML(data.store?.name || '')}${data.business.contact ? ` · ${escapeHTML(data.business.contact)}` : ''}</div>
            </div>
          </div>
          <div style="text-align:right;">
            <span class="receipt-status-pill ${isPaidOff ? 'paid' : 'partial'}">${isPaidOff ? 'LUNAS ✓' : `PEMBAYARAN #${data.paymentSeq}`}</span>
            <div class="mono" style="color:#fff;font-weight:700;margin-top:6px;">${escapeHTML(data.receiptNumber)}</div>
          </div>
        </div>

        <div class="receipt-body">
          <div class="receipt-highlight">
            <div>
              <div style="font-size:11px;font-weight:700;color:var(--primary);text-transform:uppercase;letter-spacing:0.05em;">Pembayaran ke-${data.paymentSeq} · ${escapeHTML(data.methodName)}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:2px;">${escapeHTML(data.accountName !== '-' ? data.accountName : data.platformName)} · ${data.payment.status === 'CLEARED' ? 'Diterima / Cair' : 'Menunggu Cair'}</div>
            </div>
            <div class="num" style="font-size:24px;font-weight:800;color:#0F1F3D;">${formatIDR(data.payment.grossAmount)}</div>
          </div>

          <div class="receipt-section-lbl">Informasi Transaksi</div>
          <div class="receipt-row"><span>Pelanggan</span><strong>${escapeHTML(data.sale.customerName)}</strong></div>
          <div class="receipt-row"><span>No. WhatsApp / HP</span><strong>${escapeHTML(activePhone || '-')}</strong></div>
          <div class="receipt-row"><span>No. Transaksi</span><strong class="mono">${escapeHTML(data.sale.saleNumber)}</strong></div>
          <div class="receipt-row"><span>Tanggal Pembayaran</span><strong>${formatDateID(data.payment.paymentDate)}</strong></div>

          <div class="receipt-section-lbl">Detail Unit iPhone</div>
          <div class="receipt-row"><span>Model & Varian</span><strong>${escapeHTML(data.unit ? `${data.unit.modelName} ${data.unit.storage} (${data.unit.color})` : '-')}</strong></div>
          <div class="receipt-row"><span>IMEI (4 Digit)</span><strong class="mono">${escapeHTML(data.unit?.imei1 || '-')}</strong></div>
          ${
            data.sale.isBarter && data.tradeInUnit
              ? `<div class="receipt-row"><span>Barter Unit Masuk</span><strong>${escapeHTML(`${data.tradeInUnit.modelName} ${data.tradeInUnit.storage} (${data.tradeInUnit.imei1})`)}</strong></div>
                 <div class="receipt-row"><span>Nilai Taksiran Barter</span><strong class="num">${formatIDR(data.sale.tradeInValue)}</strong></div>`
              : ''
          }

          <div class="receipt-section-lbl">Ringkasan Tagihan</div>
          <div class="receipt-row"><span>Total Tagihan</span><span class="num">${formatIDR(data.summary.effectiveDue)}</span></div>
          <div class="receipt-row"><span>Total Sudah Dibayar</span><strong class="num">${formatIDR(data.paidUpToHere)}</strong></div>
          <div class="receipt-summary-pill ${isPaidOff ? 'paid' : 'partial'}">
            <span>Sisa Tagihan</span>
            <strong class="num">${isPaidOff ? 'LUNAS ✓' : formatIDR(data.remainingAfter)}</strong>
          </div>
        </div>

        <div class="receipt-foot">
          <div>
            <div style="font-weight:700;font-size:12px;color:var(--text);">Terima kasih atas kepercayaan Anda!</div>
            <div style="font-size:11px;color:var(--muted);">Bukti pembayaran digital resmi</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <img src="assets/img/daysheet-logo.png" alt="DaySheet" style="height:18px;width:auto;" />
            <span style="font-size:11px;font-weight:700;color:#0D9488;">daysheet.id</span>
          </div>
        </div>
      </div>

      <div class="form-section no-print" style="margin-top:14px;margin-bottom:0;">
        <div class="form-section-title">${icon('send', 14)} Kirim Bukti PDF ke Nomor WhatsApp Tersimpan</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input class="input" id="rcpt-wa-phone" value="${escapeHTML(activePhone)}" placeholder="08xx-xxxx-xxxx" style="flex:1;min-width:170px;" />
          ${
            contacts.length > 0
              ? `<select class="input" id="rcpt-contact-pick" style="width:auto;min-width:150px;">
                  <option value="">Pilih Nomor Tersimpan...</option>
                  ${contacts.map((c) => `<option value="${escapeHTML(c.phone)}">${escapeHTML(c.name)} (${escapeHTML(c.phone)})</option>`).join('')}
                </select>`
              : ''
          }
          <button type="button" class="btn btn-success" id="rcpt-send-wa">${icon('send', 14)} Kirim WA + Unduh PDF</button>
        </div>
        <div class="field-hint" style="margin-top:6px;">Klik <strong>Kirim WA + Unduh PDF</strong> untuk otomatis mengunduh file PDF bukti pembayaran estetik dan membuka chat WhatsApp tujuan beserta pesan terima kasih.</div>
      </div>
    `,
    footerHTML: `
      <button type="button" class="btn btn-primary" id="rcpt-pdf">${icon('download', 14)} Unduh PDF</button>
      <button type="button" class="btn btn-secondary" id="rcpt-png">${icon('download', 14)} Unduh PNG</button>
      <button type="button" class="btn btn-secondary" id="rcpt-copy">${icon('copy', 14)} Salin Pesan WA</button>
      <button type="button" class="btn btn-secondary" id="rcpt-print">${icon('printer', 14)} Cetak</button>
      <button type="button" class="btn btn-ghost" data-modal-close>Tutup</button>
    `,
    onMount: (panel) => {
      const phoneInput = panel.querySelector('#rcpt-wa-phone');
      panel.querySelector('#rcpt-contact-pick')?.addEventListener('change', (e) => {
        if (e.target.value) phoneInput.value = e.target.value;
      });
      panel.querySelector('#rcpt-send-wa')?.addEventListener('click', () => {
        sendPaymentReceiptWhatsApp(engine, saleId, paymentId, phoneInput.value);
      });
      panel.querySelector('#rcpt-pdf')?.addEventListener('click', async () => {
        try {
          const { filename } = await downloadReceiptPDF(data);
          showToast(`File ${filename} berhasil diunduh`);
        } catch (err) {
          showToast(err.message || 'Gagal membuat PDF', 'error');
        }
      });
      panel.querySelector('#rcpt-png')?.addEventListener('click', () => downloadReceiptPNG(data));
      panel.querySelector('#rcpt-copy')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(formatReceiptWhatsAppText(data));
          showToast('Teks pesan WhatsApp disalin ke clipboard');
        } catch {
          showToast('Gagal menyalin teks', 'error');
        }
      });
      panel.querySelector('#rcpt-print')?.addEventListener('click', () => window.print());
    },
  });
}
