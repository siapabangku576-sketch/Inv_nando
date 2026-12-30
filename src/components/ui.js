// Shared UI Components: Toasts, Modals, Status Badges, Charts, Photo Uploader

import { escapeHTML, formatIDR } from '../utils/format.js';
import { icon } from './icons.js';

let activePopupTimer = null;

export function closeCrudPopup() {
  if (activePopupTimer) {
    clearTimeout(activePopupTimer);
    activePopupTimer = null;
  }
  const root = document.getElementById('crud-popup-root');
  if (root) root.innerHTML = '';
}

/**
 * Luxury animated center pop-up feedback for every CRUD action (Create / Update / Delete / Warning / Error).
 */
export function showCrudPopup({ title, message, variant = 'success', autoCloseMs = 2600 }) {
  const root = document.getElementById('crud-popup-root');
  if (!root) return;
  closeCrudPopup();

  const iconMap = {
    create: icon('checkCircle', 30),
    update: icon('edit', 28),
    delete: icon('trash', 28),
    success: icon('checkCircle', 30),
    warning: icon('alertTriangle', 30),
    error: icon('xCircle', 30),
  };

  root.innerHTML = `
    <div class="crud-popup-overlay" data-crud-close>
      <div class="crud-popup-card variant-${escapeHTML(variant)}" role="alertdialog" aria-modal="true">
        <div class="crud-popup-ring variant-${escapeHTML(variant)}">
          ${iconMap[variant] || iconMap.success}
        </div>
        <h3 class="crud-popup-title">${escapeHTML(title)}</h3>
        <p class="crud-popup-msg">${escapeHTML(message)}</p>
        <div class="crud-popup-actions">
          <button type="button" class="btn ${variant === 'error' ? 'btn-danger' : variant === 'warning' ? 'btn-secondary' : 'btn-primary'} crud-popup-btn" id="crud-popup-ok">
            OK, Mengerti
          </button>
        </div>
        ${
          autoCloseMs > 0
            ? `<div class="crud-popup-progress"><div class="crud-popup-progress-bar variant-${escapeHTML(variant)}" style="animation-duration:${autoCloseMs}ms;"></div></div>`
            : ''
        }
      </div>
    </div>
  `;

  root.querySelector('#crud-popup-ok')?.addEventListener('click', closeCrudPopup);
  const overlay = root.querySelector('[data-crud-close]');
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeCrudPopup();
  });

  if (autoCloseMs > 0) {
    activePopupTimer = setTimeout(closeCrudPopup, autoCloseMs);
  }
}

export function showToast(message, type = 'success', { popup = true, title = null } = {}) {
  const text = String(message || '');
  const lower = text.toLowerCase();

  // Show luxury center CRUD pop-up automatically for all CRUD actions & alerts
  if (popup && document.getElementById('crud-popup-root')) {
    let variant = type;
    let resolvedTitle = title;
    if (type === 'error') {
      variant = 'error';
      resolvedTitle = resolvedTitle || 'Terjadi Kesalahan';
    } else if (type === 'warning') {
      variant = 'warning';
      resolvedTitle = resolvedTitle || 'Perhatian';
    } else if (/dihapus|dibatalkan|dikembalikan|keluar/.test(lower)) {
      variant = 'delete';
      resolvedTitle = resolvedTitle || (/keluar/.test(lower) ? 'Berhasil Keluar' : 'Data Berhasil Dihapus');
    } else if (/diperbarui|diubah|diedit|revisi|dibuka kembali/.test(lower)) {
      variant = 'update';
      resolvedTitle = resolvedTitle || 'Perubahan Berhasil Disimpan';
    } else if (/ditambahkan|dicatat|disimpan|dibuat|cair|selesai|siap|terunduh|disalin|berhasil|selamat datang|cocok/.test(lower)) {
      variant = 'create';
      resolvedTitle = resolvedTitle || 'Berhasil Diproses!';
    } else {
      variant = 'success';
      resolvedTitle = resolvedTitle || 'Berhasil!';
    }

    showCrudPopup({
      title: resolvedTitle,
      message: text,
      variant,
      autoCloseMs: type === 'error' ? 0 : 2500,
    });
    return;
  }

  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = type === 'error' ? icon('xCircle', 16) : type === 'warning' ? icon('alertTriangle', 16) : icon('checkCircle', 16);
  el.innerHTML = `${ic}<span>${escapeHTML(text)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function openModal({ title, bodyHTML, footerHTML = '', size = '', onMount = null }) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = `
    <div class="modal-overlay" data-modal-overlay>
      <div class="modal-panel ${size}" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHTML(title)}</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-modal-close aria-label="Tutup">${icon('close', 18)}</button>
        </div>
        <div class="modal-body">${bodyHTML}</div>
        ${footerHTML ? `<div class="modal-footer">${footerHTML}</div>` : ''}
      </div>
    </div>
  `;

  root.querySelectorAll('[data-modal-close]').forEach((btn) => btn.addEventListener('click', closeModal));
  const overlay = root.querySelector('[data-modal-overlay]');
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });

  if (typeof onMount === 'function') {
    onMount(root.querySelector('.modal-panel'));
  }
}

export function openConfirmDialog({ title, message, confirmLabel = 'Ya, Lanjutkan', danger = false, onConfirm }) {
  openModal({
    title,
    size: 'sm',
    bodyHTML: `<p style="margin:0;color:var(--text);line-height:1.6;">${escapeHTML(message)}</p>`,
    footerHTML: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">${escapeHTML(confirmLabel)}</button>
    `,
    onMount: (panel) => {
      panel.querySelector('#confirm-ok-btn')?.addEventListener('click', () => {
        closeModal();
        onConfirm?.();
      });
    },
  });
}

// Semantic Status Badges (ALWAYS icon + label per Section 13.1 & 13.3)
export function unitStatusBadge(status) {
  switch (status) {
    case 'AVAILABLE':
      return `<span class="badge badge-success">${icon('checkCircle', 12)} Siap Jual</span>`;
    case 'MAINTENANCE':
      return `<span class="badge badge-warning">${icon('wrench', 12)} Maintenance</span>`;
    case 'NOT_READY':
      return `<span class="badge badge-neutral">${icon('clock', 12)} Belum Siap Jual</span>`;
    case 'SOLD':
      return `<span class="badge badge-primary">${icon('shoppingBag', 12)} Terjual</span>`;
    case 'RETURNED_DAMAGED':
      return `<span class="badge badge-danger">${icon('alertTriangle', 12)} Retur / Rusak</span>`;
    default:
      return `<span class="badge badge-neutral">${escapeHTML(status)}</span>`;
  }
}

export function paymentStatusBadge(status) {
  switch (status) {
    case 'PAID':
      return `<span class="badge badge-success">${icon('checkCircle', 12)} Lunas</span>`;
    case 'PARTIAL':
      return `<span class="badge badge-warning">${icon('clock', 12)} Sebagian</span>`;
    case 'UNPAID':
      return `<span class="badge badge-neutral">${icon('clock', 12)} Belum Dibayar</span>`;
    default:
      return `<span class="badge badge-neutral">${escapeHTML(status)}</span>`;
  }
}

export function settlementStatusBadge(status, isOverdue = false) {
  if (status === 'PENDING' && isOverdue) {
    return `<span class="badge badge-danger">${icon('alertTriangle', 12)} Terlambat</span>`;
  }
  switch (status) {
    case 'CLEARED':
      return `<span class="badge badge-success">${icon('checkCircle', 12)} Cair</span>`;
    case 'PENDING':
    case 'PARTIAL_PENDING':
      return `<span class="badge badge-warning">${icon('clock', 12)} Menunggu Cair</span>`;
    case 'REVERSED':
      return `<span class="badge badge-danger">${icon('xCircle', 12)} Dibatalkan</span>`;
    default:
      return `<span class="badge badge-neutral">${icon('clock', 12)} Belum Ada</span>`;
  }
}

export function activeStatusBadge(isActive) {
  return isActive
    ? `<span class="badge badge-success">${icon('checkCircle', 12)} Aktif</span>`
    : `<span class="badge badge-neutral">${icon('xCircle', 12)} Nonaktif</span>`;
}

export function emptyStateHTML(title, subtitle, iconName = 'smartphone') {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">${icon(iconName, 22)}</div>
      <div style="font-weight:700;color:var(--text);margin-bottom:4px;">${escapeHTML(title)}</div>
      <div style="font-size:12.5px;">${escapeHTML(subtitle)}</div>
    </div>
  `;
}

/**
 * Shared Pagination Helper: slices rows, renders fixed-height separated pagination bar, and binds controls.
 */
export function paginateList(items, page, pageSize = 10) {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page || 1), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const slice = items.slice(startIdx, startIdx + pageSize);
  const from = totalItems === 0 ? 0 : startIdx + 1;
  const to = Math.min(startIdx + pageSize, totalItems);
  return { slice, page: safePage, totalPages, totalItems, from, to, pageSize };
}

export function renderPaginationBar(pg, { idPrefix, itemLabel = 'data' }) {
  return `
    <div class="pagination-bar no-print" data-pg-bar="${idPrefix}">
      <div class="pagination-info">
        Menampilkan <strong>${pg.from}-${pg.to}</strong> dari <strong>${pg.totalItems}</strong> ${escapeHTML(itemLabel)}
      </div>
      <div class="pagination-controls">
        <button type="button" class="btn btn-secondary btn-sm" id="${idPrefix}-prev" ${pg.page <= 1 ? 'disabled' : ''}>← Sebelumnya</button>
        <span class="pagination-page-pill">Hal ${pg.page} / ${pg.totalPages}</span>
        <button type="button" class="btn btn-secondary btn-sm" id="${idPrefix}-next" ${pg.page >= pg.totalPages ? 'disabled' : ''}>Berikutnya →</button>
      </div>
    </div>
  `;
}

export function bindPaginationBar(container, idPrefix, pg, onPageChange) {
  container.querySelector(`#${idPrefix}-prev`)?.addEventListener('click', () => {
    if (pg.page > 1) onPageChange(pg.page - 1);
  });
  container.querySelector(`#${idPrefix}-next`)?.addEventListener('click', () => {
    if (pg.page < pg.totalPages) onPageChange(pg.page + 1);
  });
}

/**
 * Validate & compress uploaded unit photo (JPG/PNG/WebP, max 5MB) to a compact DataURL
 * for local preview & storage safety.
 */
export function processPhotoFile(file) {
  return new Promise((resolve, reject) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Format foto wajib JPG, PNG, atau WebP'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Ukuran foto melebihi batas maksimal 5 MB'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File gambar tidak valid'));
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Crisp responsive SVG Bar Chart for Revenue & Gross Profit with Y-axis IDR scale & violet-emerald gradients
 */
export function renderRevenueChartSVG(items) {
  if (!items || items.length === 0) {
    return emptyStateHTML('Belum ada transaksi penjualan pada periode ini', 'Grafik omzet dan laba kotor akan muncul otomatis.', 'barChart');
  }
  const rawMax = Math.max(...items.map((i) => Math.max(i.omzet, i.labaKotor, 1)));
  // Round Y-axis ceiling to nice step (e.g. 5jt / 1jt / 500rb)
  const stepUnit = rawMax >= 10_000_000 ? 5_000_000 : rawMax >= 2_000_000 ? 1_000_000 : 500_000;
  const maxVal = Math.max(stepUnit * 4, Math.ceil(rawMax / stepUnit) * stepUnit);

  const fmtAxis = (v) => {
    if (v === 0) return 'Rp0';
    if (v >= 1_000_000) return `Rp${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1)}jt`;
    return `Rp${Math.round(v / 1_000)}rb`;
  };

  const width = 660;
  const height = 248;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 38;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const groupW = chartW / items.length;
  const barW = Math.min(36, Math.max(12, groupW * 0.28));

  const ticks = 4;
  const gridLines = Array.from({ length: ticks + 1 }, (_, idx) => {
    const val = (maxVal / ticks) * idx;
    const y = padT + chartH - (val / maxVal) * chartH;
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="${idx === 0 ? '#CBD5E6' : '#EEF2F8'}" stroke-width="1" />
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#52627A">${escapeHTML(fmtAxis(val))}</text>
    `;
  }).join('');

  const bars = items
    .map((item, idx) => {
      const cx = padL + idx * groupW + groupW / 2;
      const hRev = Math.max(4, (item.omzet / maxVal) * chartH);
      const hProf = Math.max(4, (Math.max(0, item.labaKotor) / maxVal) * chartH);
      const yRev = padT + chartH - hRev;
      const yProf = padT + chartH - hProf;
      const label = item.date.slice(5);
      return `
        <g>
          <title>${escapeHTML(item.date)} - Omzet: ${formatIDR(item.omzet)} | Laba Kotor: ${formatIDR(item.labaKotor)} (${item.count} unit)</title>
          <rect x="${(cx - barW - 3).toFixed(1)}" y="${yRev.toFixed(1)}" width="${barW.toFixed(1)}" height="${hRev.toFixed(1)}" rx="5" fill="#1257E3" />
          <rect x="${(cx + 3).toFixed(1)}" y="${yProf.toFixed(1)}" width="${barW.toFixed(1)}" height="${hProf.toFixed(1)}" rx="5" fill="#0F7B56" />
          <text x="${cx.toFixed(1)}" y="${height - 12}" text-anchor="middle" font-size="11.5" font-weight="500" fill="#52627A">${escapeHTML(label)}</text>
        </g>
      `;
    })
    .join('');

  return `
    <div>
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;" role="img" aria-label="Grafik omzet dan laba kotor">
        ${gridLines}
        ${bars}
      </svg>
      <div class="chart-legend">
        <span class="chart-legend-item"><span class="chart-swatch primary"></span> Omzet</span>
        <span class="chart-legend-item"><span class="chart-swatch success"></span> Laba Kotor</span>
      </div>
    </div>
  `;
}

export function renderHorizontalBars(items, { labelKey, valueKey, subFormatter, color = 'var(--primary)' }) {
  if (!items || items.length === 0) {
    return emptyStateHTML('Belum ada data', 'Data akan tampil setelah transaksi dicatat.', 'barChart');
  }
  const maxVal = Math.max(...items.map((i) => i[valueKey] || 0), 1);
  return items
    .slice(0, 6)
    .map((item) => {
      const pct = Math.max(6, Math.round(((item[valueKey] || 0) / maxVal) * 100));
      return `
        <div class="bar-row">
          <div class="bar-row-head">
            <span class="bar-row-label">${escapeHTML(item[labelKey])}</span>
            <span class="bar-row-val num">${escapeHTML(subFormatter(item))}</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

/**
 * Modern searchable Combobox (replaces native <datalist>) with keyboard navigation.
 * Options may be strings or objects: { label, value, sub?, hex? }
 */
export function renderCombobox({
  id = '',
  name = '',
  value = '',
  placeholder = 'Cari atau ketik...',
  options = [],
  required = false,
  inputClass = '',
  extraAttrs = '',
} = {}) {
  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { label: opt, value: opt } : { label: opt.label ?? opt.value, value: opt.value ?? opt.label, sub: opt.sub || '', hex: opt.hex || '' }
  );
  const encoded = encodeURIComponent(JSON.stringify(normalized));
  return `
    <div class="combobox-wrap" data-combobox="1" data-options="${encoded}">
      <input
        type="text"
        class="input combobox-input ${inputClass}"
        ${id ? `id="${escapeHTML(id)}"` : ''}
        ${name ? `name="${escapeHTML(name)}"` : ''}
        value="${escapeHTML(value)}"
        placeholder="${escapeHTML(placeholder)}"
        autocomplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded="false"
        ${required ? 'required' : ''}
        ${extraAttrs}
      />
      <button type="button" class="combobox-toggle" tabindex="-1" aria-label="Buka daftar pilihan">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      <div class="combobox-menu" role="listbox" style="display:none;"></div>
    </div>
  `;
}

export function mountComboboxes(root) {
  if (!root) return;
  root.querySelectorAll('[data-combobox="1"]').forEach((wrap) => {
    if (wrap.dataset.mounted === '1') return;
    wrap.dataset.mounted = '1';

    const input = wrap.querySelector('.combobox-input');
    const toggle = wrap.querySelector('.combobox-toggle');
    const menu = wrap.querySelector('.combobox-menu');
    if (!input || !menu) return;

    const getOptions = () => {
      try {
        return JSON.parse(decodeURIComponent(wrap.dataset.options || '%5B%5D'));
      } catch {
        return [];
      }
    };

    let isOpen = false;
    let activeIdx = -1;
    let filtered = getOptions();
    let suppressUntil = 0;

    const isSuppressed = () => Date.now() < suppressUntil;

    const closeMenu = () => {
      isOpen = false;
      wrap.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
      menu.style.display = 'none';
      menu.innerHTML = '';
      activeIdx = -1;
    };

    const selectIndex = (idx) => {
      const opt = filtered[idx];
      if (!opt) return;
      suppressUntil = Date.now() + 300;
      input.value = opt.value;
      closeMenu();
      input.blur();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const renderList = (query = '') => {
      const options = getOptions();
      const q = String(query || '').trim().toLowerCase();
      filtered = q
        ? options.filter((o) => `${o.label} ${o.value} ${o.sub || ''}`.toLowerCase().includes(q))
        : options;

      if (activeIdx >= filtered.length) activeIdx = filtered.length - 1;
      if (filtered.length === 0) {
        menu.innerHTML = `<div class="combobox-empty">Ketik bebas "${escapeHTML(query)}" lalu lanjutkan - tidak ada di daftar preset</div>`;
        return;
      }

      menu.innerHTML = filtered
        .map((o, idx) => {
          const isSel = o.value.toLowerCase() === input.value.trim().toLowerCase();
          return `
            <button
              type="button"
              role="option"
              aria-selected="${isSel}"
              class="combobox-option ${idx === activeIdx ? 'highlighted' : ''} ${isSel ? 'selected' : ''}"
              data-cb-idx="${idx}"
            >
              <span class="combobox-opt-main">
                ${o.hex ? `<span class="combobox-swatch" style="background:${escapeHTML(o.hex)};"></span>` : ''}
                <span>${escapeHTML(o.label)}</span>
              </span>
              ${o.sub ? `<span class="combobox-opt-sub">${escapeHTML(o.sub)}</span>` : ''}
            </button>
          `;
        })
        .join('');

      menu.querySelectorAll('.combobox-option').forEach((btn) => {
        const pick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          selectIndex(Number(btn.dataset.cbIdx));
        };
        btn.addEventListener('pointerdown', pick);
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (isOpen) selectIndex(Number(btn.dataset.cbIdx));
        });
      });
    };

    const openMenu = (showAll = false) => {
      isOpen = true;
      wrap.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
      activeIdx = 0;
      renderList(showAll ? '' : input.value);
      menu.style.display = 'block';
    };

    input.addEventListener('focus', () => {
      if (isSuppressed()) return;
      openMenu(true);
    });
    input.addEventListener('input', () => {
      if (isSuppressed()) return;
      if (!isOpen) openMenu(false);
      else {
        activeIdx = 0;
        renderList(input.value);
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isOpen) {
          openMenu(false);
          return;
        }
        if (filtered.length > 0) {
          activeIdx = (activeIdx + 1) % filtered.length;
          renderList(input.value);
          menu.querySelector('.combobox-option.highlighted')?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isOpen) {
          openMenu(false);
          return;
        }
        if (filtered.length > 0) {
          activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
          renderList(input.value);
          menu.querySelector('.combobox-option.highlighted')?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter' && isOpen && activeIdx >= 0 && filtered[activeIdx]) {
        e.preventDefault();
        selectIndex(activeIdx);
      } else if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      } else if (e.key === 'Tab') {
        closeMenu();
      } else {
        suppressUntil = 0;
      }
    });

    input.addEventListener('blur', () => {
      setTimeout(() => {
        if (!wrap.contains(document.activeElement)) closeMenu();
      }, 100);
    });

    toggle?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) {
        suppressUntil = Date.now() + 200;
        closeMenu();
        input.blur();
      } else {
        suppressUntil = Date.now() + 150;
        input.focus();
        openMenu(true);
      }
    });
  });
}

/**
 * Clickable table sort header helper (supports ASC / DESC toggle on date, number, etc.)
 */
export function renderSortHeader(label, key, sortState, extraClass = '') {
  const isActive = sortState?.key === key;
  const dir = isActive ? sortState.dir : 'desc';
  const arrow = isActive ? (dir === 'asc' ? '↑' : '↓') : '↕';
  return `<th class="${extraClass}"><button type="button" class="sort-th-btn ${isActive ? 'active' : ''}" data-sort-key="${escapeHTML(key)}" title="Klik untuk urutkan ${isActive && dir === 'desc' ? 'terlama (ASC)' : 'terbaru (DESC)'}">${escapeHTML(label)} <span class="sort-arrow">${arrow}</span></button></th>`;
}

export function bindSortHeaders(root, sortState, onChange) {
  if (!root) return;
  root.querySelectorAll('[data-sort-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sortKey;
      if (sortState.key === key) {
        sortState.dir = sortState.dir === 'desc' ? 'asc' : 'desc';
      } else {
        sortState.key = key;
        sortState.dir = 'desc';
      }
      onChange?.();
    });
  });
}

export function sortRowsBy(rows, sortState, getKeyValue) {
  const factor = sortState?.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = getKeyValue(a, sortState.key);
    const vb = getKeyValue(b, sortState.key);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * factor;
    return String(va || '').localeCompare(String(vb || '')) * factor;
  });
}

/**
 * Pre-Save Preview & Confirmation Overlay (sits above active form modal so "Kembali Edit" preserves input!)
 */
export function openSavePreviewModal({
  title = 'Pratinjau Data Sebelum Disimpan',
  subtitle = 'Periksa kembali rincian input Anda agar tidak terjadi kesalahan atau typo.',
  rows = [],
  warning = '',
  confirmLabel = 'Konfirmasi & Simpan',
  onConfirm,
}) {
  const root = document.getElementById('crud-popup-root');
  if (!root) {
    onConfirm?.();
    return;
  }

  root.innerHTML = `
    <div class="modal-overlay preview-overlay" id="save-preview-overlay" style="z-index:135;">
      <div class="modal-panel sm" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}">
        <div class="modal-header">
          <div>
            <h3 style="font-size:16px;">${escapeHTML(title)}</h3>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">${escapeHTML(subtitle)}</div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="preview-close-x" aria-label="Tutup">${icon('close', 16)}</button>
        </div>
        <div class="modal-body">
          ${warning ? `<div class="alert alert-warning" style="margin-bottom:12px;">${icon('alertTriangle', 16)}<div>${escapeHTML(warning)}</div></div>` : ''}
          <div class="preview-review-table">
            ${rows
              .filter((r) => r && r.label)
              .map(
                (r) => `
                  <div class="preview-review-row ${r.highlight ? 'highlight' : ''}">
                    <span class="preview-review-lbl">${escapeHTML(r.label)}</span>
                    <span class="preview-review-val ${r.num ? 'num' : ''}">${escapeHTML(r.value ?? '-')}</span>
                  </div>
                `
              )
              .join('')}
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="preview-back-btn">Kembali Edit</button>
          <button type="button" class="btn btn-primary" id="preview-confirm-btn">${icon('checkCircle', 15)} ${escapeHTML(confirmLabel)}</button>
        </div>
      </div>
    </div>
  `;

  const dismiss = () => {
    root.innerHTML = '';
  };

  root.querySelector('#preview-close-x')?.addEventListener('click', dismiss);
  root.querySelector('#preview-back-btn')?.addEventListener('click', dismiss);
  root.querySelector('#save-preview-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'save-preview-overlay') dismiss();
  });
  root.querySelector('#preview-confirm-btn')?.addEventListener('click', async () => {
    dismiss();
    await onConfirm?.();
  });
}
