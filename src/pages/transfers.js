// Mutasi Saldo Antar Akun — Clean Modal Form, Pre-Save Preview, Sortable Table & Full CRUD.

import { escapeHTML, formatDateID, formatIDR, formatIDRInput, generateId, parseIDR, todayWIB } from '../utils/format.js';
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

let trfPage = 1;
const trfSort = { key: 'date', dir: 'desc' };

export function renderTransfersPage(container, ctx) {
  const { engine, filters } = ctx;
  const canTransfer = engine.hasPermission('transferBalance');
  const accounts = engine.state.accounts.filter((a) => a.isActive);

  const rawTransfers = engine.state.transfers.filter(
    (t) => (!filters.startDate || t.transferDate >= filters.startDate) && (!filters.endDate || t.transferDate <= filters.endDate)
  );
  const transfers = sortRowsBy(rawTransfers, trfSort, (t, k) => {
    if (k === 'amount') return t.amount;
    return `${t.transferDate}_${t.createdAt || ''}`;
  });

  const pg = paginateList(transfers, trfPage, 10);
  trfPage = pg.page;
  const accName = (id) => engine.state.accounts.find((a) => a.id === id)?.name || '-';

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Riwayat Mutasi Saldo Antar Rekening (${transfers.length})</div>
          <div class="card-desc">Transfer internal antar kas, bank, dan e-wallet tidak menambah omzet dan menjaga total kas tetap seimbang.</div>
        </div>
        ${
          canTransfer && accounts.length >= 2
            ? `<button type="button" class="btn btn-primary" id="btn-open-new-trf">${icon('arrowsLR', 15)} Catat Mutasi Saldo</button>`
            : ''
        }
      </div>
      ${
        transfers.length === 0
          ? emptyStateHTML('Belum ada transfer saldo pada periode ini', 'Klik "Catat Mutasi Saldo" untuk memindahkan saldo antar rekening atau e-wallet.', 'arrowsLR')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tanggal', 'date', trfSort)}
                    <th>Akun Asal</th>
                    <th>Akun Tujuan</th>
                    ${renderSortHeader('Nominal', 'amount', trfSort, 'num')}
                    <th class="num">Biaya</th>
                    <th>Keterangan</th>
                    <th>Pencatat</th>
                    ${canTransfer ? '<th class="col-actions">Aksi</th>' : ''}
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
                        <td class="num" style="color:${t.fee > 0 ? 'var(--danger)' : 'var(--muted)'};">${formatIDR(t.fee)}</td>
                        <td>${escapeHTML(t.notes || t.reference || '-')}</td>
                        <td>${escapeHTML(t.createdByName || '-')}</td>
                        ${
                          canTransfer
                            ? `<td class="col-actions">
                                <div class="action-group">
                                  <button type="button" class="act-btn act-icon act-edit" data-trf-edit="${t.id}" title="Edit Transfer">${icon('edit', 14)}</button>
                                  <button type="button" class="act-btn act-icon act-danger" data-trf-del="${t.id}" title="Hapus Transfer">${icon('trash', 14)}</button>
                                </div>
                              </td>`
                            : ''
                        }
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(pg, { idPrefix: 'trf-pg', itemLabel: 'transfer' })}`
      }
    </div>
  `;

  bindSortHeaders(container, trfSort, () => {
    trfPage = 1;
    renderTransfersPage(container, ctx);
  });

  bindPaginationBar(container, 'trf-pg', pg, (nextPage) => {
    trfPage = nextPage;
    renderTransfersPage(container, ctx);
  });

  container.querySelector('#btn-open-new-trf')?.addEventListener('click', () => openCreateTransferModal(engine, accounts));

  container.querySelectorAll('[data-trf-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditTransferModal(btn.dataset.trfEdit, engine, accounts));
  });

  container.querySelectorAll('[data-trf-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = engine.state.transfers.find((x) => x.id === btn.dataset.trfDel);
      if (!t) return;
      openConfirmDialog({
        title: 'Hapus Mutasi Transfer?',
        message: `Transfer ${formatIDR(t.amount)} dari ${accName(t.sourceAccountId)} ke ${accName(t.destinationAccountId)} akan dihapus dan saldo kedua akun dikembalikan.`,
        confirmLabel: 'Ya, Hapus Transfer',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteTransfer(t.id);
            showToast('Mutasi transfer berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openCreateTransferModal(engine, accounts) {
  const formKey = generateId('trf');
  openModal({
    title: 'Catat Mutasi Saldo Antar Rekening',
    size: 'md',
    bodyHTML: `
      <form id="transfer-modal-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Transfer <span class="req">*</span></label>
          <input class="input" type="date" name="transferDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Referensi Mutasi</label>
          <input class="input" name="reference" placeholder="Opsional" />
        </div>
        <div class="form-field">
          <label>Akun / E-Wallet Asal <span class="req">*</span></label>
          <select class="input" name="sourceAccountId" id="trf-src" required>
            ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)} (${formatIDR(engine.getAccountBalance(a.id))})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Akun / E-Wallet Tujuan <span class="req">*</span></label>
          <select class="input" name="destinationAccountId" id="trf-dst" required>
            ${accounts.map((a, idx) => `<option value="${a.id}" ${idx === 1 ? 'selected' : ''}>${escapeHTML(a.name)} (${formatIDR(engine.getAccountBalance(a.id))})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nominal Transfer (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="trf-amount" inputmode="numeric" placeholder="Contoh: 5.000.000" required />
        </div>
        <div class="form-field">
          <label>Biaya Admin Transfer</label>
          <input class="input num" name="fee" id="trf-fee" inputmode="numeric" value="0" />
        </div>
        <div class="form-field full">
          <label>Keterangan</label>
          <input class="input" name="notes" placeholder="Contoh: Tarik saldo e-wallet ke rekening utama" />
        </div>
        <div class="form-field full">
          <div id="trf-preview" class="summary-box" style="margin-top:0;"></div>
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="transfer-modal-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Transfer</button>
    `,
    onMount: (panel) => {
      const srcSel = panel.querySelector('#trf-src');
      const dstSel = panel.querySelector('#trf-dst');
      const amtIn = panel.querySelector('#trf-amount');
      const feeIn = panel.querySelector('#trf-fee');
      const preview = panel.querySelector('#trf-preview');

      const updatePreview = () => {
        const srcBal = engine.getAccountBalance(srcSel.value);
        const dstBal = engine.getAccountBalance(dstSel.value);
        const amt = parseIDR(amtIn.value);
        const fee = parseIDR(feeIn.value);
        preview.innerHTML = `
          <div><div class="summary-item-label">Saldo Asal Setelah</div><div class="summary-item-val num" style="color:${srcBal - amt - fee < 0 ? 'var(--danger)' : 'var(--text)'};">${formatIDR(srcBal - amt - fee)}</div></div>
          <div><div class="summary-item-label">Saldo Tujuan Setelah</div><div class="summary-item-val num" style="color:var(--success);">${formatIDR(dstBal + amt)}</div></div>
        `;
      };
      [srcSel, dstSel, amtIn, feeIn].forEach((el) => el?.addEventListener('input', updatePreview));
      [srcSel, dstSel].forEach((el) => el?.addEventListener('change', updatePreview));
      updatePreview();

      panel.querySelector('#transfer-modal-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        const fee = parseIDR(fd.get('fee'));
        if (amount <= 0) {
          showToast('Nominal transfer harus lebih dari 0', 'error');
          return;
        }
        if (fd.get('sourceAccountId') === fd.get('destinationAccountId')) {
          showToast('Akun asal dan akun tujuan tidak boleh sama', 'error');
          return;
        }
        const fromName = accounts.find((a) => a.id === fd.get('sourceAccountId'))?.name || '-';
        const toName = accounts.find((a) => a.id === fd.get('destinationAccountId'))?.name || '-';

        openSavePreviewModal({
          title: 'Pratinjau Mutasi Saldo',
          rows: [
            { label: 'Tanggal', value: formatDateID(fd.get('transferDate')) },
            { label: 'Akun Asal (Keluar)', value: fromName },
            { label: 'Akun Tujuan (Masuk)', value: toName },
            { label: 'Nominal Transfer', value: formatIDR(amount), num: true, highlight: true },
            { label: 'Biaya Admin', value: formatIDR(fee), num: true },
            { label: 'Keterangan', value: fd.get('notes') || fd.get('reference') || '-' },
          ],
          onConfirm: () => {
            try {
              engine.transferBalance({
                transferDate: fd.get('transferDate'),
                sourceAccountId: fd.get('sourceAccountId'),
                destinationAccountId: fd.get('destinationAccountId'),
                amount,
                fee,
                reference: fd.get('reference'),
                notes: fd.get('notes'),
                idempotencyKey: formKey,
              });
              closeModal();
              showToast(`Transfer ${formatIDR(amount)} berhasil dicatat`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openEditTransferModal(transferId, engine, accounts) {
  const t = engine.state.transfers.find((x) => x.id === transferId);
  if (!t) return;

  openModal({
    title: 'Edit Mutasi Transfer Antar Akun',
    size: 'md',
    bodyHTML: `
      <form id="edit-trf-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal Transfer <span class="req">*</span></label>
          <input class="input" type="date" name="transferDate" value="${t.transferDate}" required />
        </div>
        <div class="form-field">
          <label>Nominal Transfer (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" value="${formatIDRInput(t.amount)}" required />
        </div>
        <div class="form-field">
          <label>Akun Asal <span class="req">*</span></label>
          <select class="input" name="sourceAccountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === t.sourceAccountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Akun Tujuan <span class="req">*</span></label>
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
      <button type="submit" form="edit-trf-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#edit-trf-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        const fee = parseIDR(fd.get('fee'));
        openSavePreviewModal({
          title: 'Pratinjau Perubahan Mutasi',
          rows: [
            { label: 'Tanggal', value: formatDateID(fd.get('transferDate')) },
            { label: 'Akun Asal', value: accounts.find((a) => a.id === fd.get('sourceAccountId'))?.name || '-' },
            { label: 'Akun Tujuan', value: accounts.find((a) => a.id === fd.get('destinationAccountId'))?.name || '-' },
            { label: 'Nominal', value: formatIDR(amount), num: true, highlight: true },
            { label: 'Biaya Admin', value: formatIDR(fee), num: true },
          ],
          onConfirm: () => {
            try {
              engine.updateTransfer(t.id, {
                transferDate: fd.get('transferDate'),
                sourceAccountId: fd.get('sourceAccountId'),
                destinationAccountId: fd.get('destinationAccountId'),
                amount,
                fee,
                reference: fd.get('reference'),
                notes: fd.get('notes'),
              });
              closeModal();
              showToast('Mutasi transfer berhasil diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}
