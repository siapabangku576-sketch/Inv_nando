// Pengeluaran Operasional — Clean Modal Form, Pre-Save Preview, Sortable Table & Full CRUD.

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

let expPage = 1;
const expSort = { key: 'date', dir: 'desc' };

export function renderExpensesPage(container, ctx) {
  const { engine, filters } = ctx;
  const user = engine.getCurrentUser();
  const canManage = engine.hasPermission('manageExpenses');
  const stores = engine.getAccessibleStores(user);
  const categories = engine.state.expenseCategories.filter((c) => c.isActive);
  const accounts = engine.state.accounts
    .filter((a) => a.isActive)
    .filter((a) => !a.storeId || engine.canAccessStore(a.storeId, user));

  const rawList = engine.state.expenses
    .filter((e) => e.status === 'ACTIVE')
    .filter((e) => !e.storeId || engine.canAccessStore(e.storeId, user))
    .filter((e) => !filters.storeId || e.storeId === filters.storeId)
    .filter((e) => (!filters.startDate || e.expenseDate >= filters.startDate) && (!filters.endDate || e.expenseDate <= filters.endDate));

  const list = sortRowsBy(rawList, expSort, (e, k) => {
    if (k === 'amount') return e.amount;
    return `${e.expenseDate}_${e.createdAt || ''}`;
  });

  const totalExpenses = list.reduce((s, e) => s + e.amount, 0);
  const pg = paginateList(list, expPage, 10);
  expPage = pg.page;

  const storeName = (id) => (id ? engine.state.stores.find((s) => s.id === id)?.name || '-' : 'Pusat / Umum');
  const catName = (id) => engine.state.expenseCategories.find((c) => c.id === id)?.name || '-';
  const accName = (id) => engine.state.accounts.find((a) => a.id === id)?.name || '-';

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Daftar Pengeluaran Operasional (${list.length})</div>
          <div class="card-desc">Total pengeluaran periode terpilih: <strong class="num" style="color:var(--danger);">${formatIDR(totalExpenses)}</strong></div>
        </div>
        ${
          canManage
            ? `<button type="button" class="btn btn-primary" id="btn-open-new-exp">${icon('plus', 15)} Catat Pengeluaran</button>`
            : ''
        }
      </div>
      ${
        list.length === 0
          ? emptyStateHTML('Belum ada pengeluaran operasional', 'Klik "Catat Pengeluaran" untuk menambahkan biaya operasional toko.', 'receipt')
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${renderSortHeader('Tanggal', 'date', expSort)}
                    <th>Cabang</th>
                    <th>Kategori</th>
                    <th>Akun Pembayaran</th>
                    <th>Keterangan</th>
                    <th>Pencatat</th>
                    ${renderSortHeader('Nominal', 'amount', expSort, 'num')}
                    ${canManage ? '<th class="col-actions">Aksi</th>' : ''}
                  </tr>
                </thead>
                <tbody>
                  ${pg.slice
                    .map(
                      (e) => `<tr>
                        <td style="white-space:nowrap;">${formatDateID(e.expenseDate)}</td>
                        <td>${escapeHTML(storeName(e.storeId))}</td>
                        <td><span class="badge badge-neutral">${escapeHTML(catName(e.categoryId))}</span></td>
                        <td>${escapeHTML(accName(e.accountId))}</td>
                        <td>
                          <div>${escapeHTML(e.notes || '-')}</div>
                          ${e.attachmentName ? `<div style="font-size:11px;color:var(--muted);">Ref: ${escapeHTML(e.attachmentName)}</div>` : ''}
                        </td>
                        <td>${escapeHTML(e.createdByName || '-')}</td>
                        <td class="num" style="font-weight:700;color:var(--danger);">${formatIDR(e.amount)}</td>
                        ${
                          canManage
                            ? `<td class="col-actions">
                                <div class="action-group">
                                  <button type="button" class="act-btn act-icon act-edit" data-exp-edit="${e.id}" title="Edit Pengeluaran">${icon('edit', 14)}</button>
                                  <button type="button" class="act-btn act-icon act-danger" data-exp-del="${e.id}" title="Hapus Pengeluaran">${icon('trash', 14)}</button>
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
            ${renderPaginationBar(pg, { idPrefix: 'exp-pg', itemLabel: 'pengeluaran' })}`
      }
    </div>
  `;

  bindSortHeaders(container, expSort, () => {
    expPage = 1;
    renderExpensesPage(container, ctx);
  });

  bindPaginationBar(container, 'exp-pg', pg, (nextPage) => {
    expPage = nextPage;
    renderExpensesPage(container, ctx);
  });

  container.querySelector('#btn-open-new-exp')?.addEventListener('click', () =>
    openCreateExpenseModal(engine, user, stores, categories, accounts, filters.storeId)
  );

  container.querySelectorAll('[data-exp-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditExpenseModal(btn.dataset.expEdit, engine, stores, categories, accounts));
  });

  container.querySelectorAll('[data-exp-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const exp = engine.state.expenses.find((x) => x.id === btn.dataset.expDel);
      if (!exp) return;
      openConfirmDialog({
        title: 'Hapus Pengeluaran Ini?',
        message: `Pengeluaran sebesar ${formatIDR(exp.amount)} (${exp.notes || catName(exp.categoryId)}) akan dihapus dan saldo rekening dikembalikan otomatis.`,
        confirmLabel: 'Ya, Hapus Pengeluaran',
        danger: true,
        onConfirm: () => {
          try {
            engine.deleteExpense(exp.id);
            showToast('Pengeluaran berhasil dihapus');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  });
}

function openCreateExpenseModal(engine, user, stores, categories, accounts, defaultStoreId) {
  const formKey = generateId('exp');
  openModal({
    title: 'Catat Pengeluaran Operasional',
    size: 'md',
    bodyHTML: `
      <form id="expense-modal-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="expenseDate" value="${todayWIB()}" required />
        </div>
        <div class="form-field">
          <label>Cabang</label>
          <select class="input" name="storeId">
            ${user.role === 'owner' ? '<option value="">Pusat / Semua Cabang</option>' : ''}
            ${stores.map((s) => `<option value="${s.id}" ${defaultStoreId === s.id ? 'selected' : ''}>${escapeHTML(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Kategori Pengeluaran <span class="req">*</span></label>
          <select class="input" name="categoryId" required>
            ${categories.map((c) => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nominal (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" id="exp-amount" inputmode="numeric" placeholder="Contoh: 250.000" required />
          <span class="field-hint" id="exp-preview">Rp0</span>
        </div>
        <div class="form-field">
          <label>Akun / E-Wallet Pembayaran <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}">${escapeHTML(a.name)} (Saldo: ${formatIDR(engine.getAccountBalance(a.id))})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Referensi / Bukti Nota</label>
          <input class="input" name="attachmentName" placeholder="No. kwitansi / nota (opsional)" />
        </div>
        <div class="form-field full">
          <label>Keterangan Pengeluaran</label>
          <input class="input" name="notes" placeholder="Rincian kebutuhan operasional..." />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="expense-modal-form" class="btn btn-primary">${icon('eye', 14)} Pratinjau &amp; Simpan</button>
    `,
    onMount: (panel) => {
      const amtIn = panel.querySelector('#exp-amount');
      const prev = panel.querySelector('#exp-preview');
      amtIn?.addEventListener('input', () => {
        prev.textContent = formatIDR(parseIDR(amtIn.value));
      });
      panel.querySelector('#expense-modal-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        if (amount <= 0) {
          showToast('Nominal pengeluaran harus lebih dari 0', 'error');
          return;
        }
        const cat = categories.find((c) => c.id === fd.get('categoryId'))?.name || '-';
        const acc = accounts.find((a) => a.id === fd.get('accountId'))?.name || '-';
        const st = stores.find((s) => s.id === fd.get('storeId'))?.name || 'Pusat / Semua Cabang';

        openSavePreviewModal({
          title: 'Pratinjau Pengeluaran Operasional',
          rows: [
            { label: 'Tanggal', value: formatDateID(fd.get('expenseDate')) },
            { label: 'Cabang', value: st },
            { label: 'Kategori', value: cat },
            { label: 'Akun / E-Wallet', value: acc },
            { label: 'Nominal', value: formatIDR(amount), num: true, highlight: true },
            { label: 'Keterangan', value: fd.get('notes') || '-' },
          ],
          onConfirm: () => {
            try {
              engine.recordExpense({
                expenseDate: fd.get('expenseDate'),
                storeId: fd.get('storeId') || null,
                categoryId: fd.get('categoryId'),
                amount,
                accountId: fd.get('accountId'),
                attachmentName: fd.get('attachmentName'),
                notes: fd.get('notes'),
                idempotencyKey: formKey,
              });
              closeModal();
              showToast('Pengeluaran operasional berhasil dicatat');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}

function openEditExpenseModal(expenseId, engine, stores, categories, accounts) {
  const exp = engine.state.expenses.find((x) => x.id === expenseId);
  if (!exp) return;

  openModal({
    title: 'Edit Pengeluaran Operasional',
    size: 'md',
    bodyHTML: `
      <form id="edit-exp-form" class="form-grid">
        <div class="form-field">
          <label>Tanggal <span class="req">*</span></label>
          <input class="input" type="date" name="expenseDate" value="${exp.expenseDate}" required />
        </div>
        <div class="form-field">
          <label>Cabang</label>
          <select class="input" name="storeId">
            <option value="">Pusat / Semua Cabang</option>
            ${stores.map((s) => `<option value="${s.id}" ${s.id === exp.storeId ? 'selected' : ''}>${escapeHTML(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Kategori <span class="req">*</span></label>
          <select class="input" name="categoryId" required>
            ${categories.map((c) => `<option value="${c.id}" ${c.id === exp.categoryId ? 'selected' : ''}>${escapeHTML(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Nominal (IDR) <span class="req">*</span></label>
          <input class="input num" name="amount" value="${formatIDRInput(exp.amount)}" required />
        </div>
        <div class="form-field">
          <label>Akun Pembayaran <span class="req">*</span></label>
          <select class="input" name="accountId" required>
            ${accounts.map((a) => `<option value="${a.id}" ${a.id === exp.accountId ? 'selected' : ''}>${escapeHTML(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>Referensi / Bukti Nota</label>
          <input class="input" name="attachmentName" value="${escapeHTML(exp.attachmentName || '')}" />
        </div>
        <div class="form-field full">
          <label>Keterangan</label>
          <input class="input" name="notes" value="${escapeHTML(exp.notes || '')}" />
        </div>
      </form>
    `,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="submit" form="edit-exp-form" class="btn btn-primary">Simpan Perubahan</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#edit-exp-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amount = parseIDR(fd.get('amount'));
        if (amount <= 0) {
          showToast('Nominal harus lebih dari 0', 'error');
          return;
        }
        openSavePreviewModal({
          title: 'Pratinjau Perubahan Pengeluaran',
          rows: [
            { label: 'Tanggal', value: formatDateID(fd.get('expenseDate')) },
            { label: 'Kategori', value: categories.find((c) => c.id === fd.get('categoryId'))?.name || '-' },
            { label: 'Akun', value: accounts.find((a) => a.id === fd.get('accountId'))?.name || '-' },
            { label: 'Nominal Baru', value: formatIDR(amount), num: true, highlight: true },
            { label: 'Keterangan', value: fd.get('notes') || '-' },
          ],
          onConfirm: () => {
            try {
              engine.updateExpense(exp.id, {
                expenseDate: fd.get('expenseDate'),
                storeId: fd.get('storeId') || null,
                categoryId: fd.get('categoryId'),
                amount,
                accountId: fd.get('accountId'),
                attachmentName: fd.get('attachmentName'),
                notes: fd.get('notes'),
              });
              closeModal();
              showToast('Pengeluaran berhasil diperbarui');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      });
    },
  });
}
