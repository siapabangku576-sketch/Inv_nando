// ============================================================================
// iStock - Core Transactional & Double-Entry Accounting Engine
// Pure ES module: runs identically in Browser (LocalStorage) & Node.js (Tests).
// All money values are strict safe integer IDR (never floating point).
// All financial balances & reports derive from balanced double-entry journals.
// ============================================================================

import { addDays, generateId, hashPassword, sanitizeImageDataUrl, todayWIB, validateIMEI } from '../utils/format.js';

export const COA_CODES = {
  INVENTORY: '1200',
  RECEIVABLE: '1300',
  PENDING_PLATFORM: '1400',
  PAYABLE: '2100',
  CAPITAL: '3100',
  DRAWING: '3200',
  REVENUE: '4100',
  COGS: '5100',
  PLATFORM_FEE: '6100',
  OPERATING_EXPENSE: '6200',
  TRANSFER_FEE: '6300',
};

export const UNSOLD_UNIT_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'NOT_READY'];
export const RESELLER_ARRIVED_UNSOLD_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'NOT_READY'];
export const RESELLER_READINESS_STATUSES = ['OTW', 'AVAILABLE', 'MAINTENANCE', 'NOT_READY', 'SOLD'];

export function splitShippingEvenly(totalCost, count) {
  const total = Math.max(0, Math.trunc(Number(totalCost) || 0));
  const n = Math.max(1, Math.trunc(Number(count) || 1));
  const base = Math.floor(total / n);
  const rem = total - base * n;
  return Array.from({ length: n }, (_, idx) => base + (idx < rem ? 1 : 0));
}

export function createEmptyState(overrides = {}) {
  const businessId = overrides.businessId || generateId('biz');
  const today = overrides.today || todayWIB();
  const ownerId = overrides.ownerId || generateId('usr');

  const ownerSalt = generateId('slt');
  const initialPassword = overrides.ownerPassword || 'master123';

  const state = {
    schemaVersion: 4,
    isDemo: Boolean(overrides.isDemo),
    business: {
      id: businessId,
      name: overrides.businessName || 'iStock Store',
      logoDataUrl: '',
      address: overrides.address || '',
      contact: overrides.contact || '',
      timezone: 'Asia/Jakarta',
      allowNegativeCash: Boolean(overrides.allowNegativeCash),
      lowBalanceThreshold: 0,
      safeCashReserve: 5_000_000,
    },
    users: [
      {
        id: ownerId,
        displayName: overrides.ownerName || 'Owner Bisnis',
        email: overrides.ownerEmail || 'master@istock.id',
        role: 'owner', // 'owner' (Master) | 'staff' (Karyawan Penjualan)
        storeIds: [], // empty for owner = all stores
        passwordSalt: ownerSalt,
        passwordHash: hashPassword(initialPassword, ownerSalt),
        permissions: {
          viewCost: true,
          confirmSettlement: true,
          transferBalance: true,
          manageExpenses: true,
          manageInventory: true,
          manageSales: true,
          performOpname: true,
          viewReports: true,
          manageSettings: true,
        },
        isActive: true,
      },
    ],
    currentUserId: ownerId,
    stores: [],
    productModels: [],
    iphoneColors: [
      { id: 'clr_nat_ti', name: 'Natural Titanium', hex: '#B9B4AA', isActive: true },
      { id: 'clr_des_ti', name: 'Desert Titanium', hex: '#C6A992', isActive: true },
      { id: 'clr_blk_ti', name: 'Black Titanium', hex: '#2B2B2E', isActive: true },
      { id: 'clr_wht_ti', name: 'White Titanium', hex: '#EFECE6', isActive: true },
      { id: 'clr_blu_ti', name: 'Blue Titanium', hex: '#3E4C5E', isActive: true },
      { id: 'clr_mid', name: 'Midnight', hex: '#1F2937', isActive: true },
      { id: 'clr_star', name: 'Starlight', hex: '#F3EFE7', isActive: true },
      { id: 'clr_pink', name: 'Pink', hex: '#F4C6D7', isActive: true },
      { id: 'clr_dp', name: 'Deep Purple', hex: '#594A6E', isActive: true },
      { id: 'clr_ultra', name: 'Ultramarine', hex: '#4B63D1', isActive: true },
      { id: 'clr_teal', name: 'Teal', hex: '#4E8F8A', isActive: true },
    ],
    productVariants: [],
    accounts: [],
    paymentMethods: [],
    platforms: [],
    settlementRules: [],
    expenseCategories: [],
    inventoryUnits: [],
    stockMovements: [],
    sales: [],
    barters: [],
    resellerOrders: [],
    resellerDebtPayments: [],
    resellerShippingPayments: [],
    resellerWithdrawals: [],
    resellerExpenses: [],
    resellerStockOpnames: [],
    resellerAccounts: [],
    resellerTransfers: [],
    resellerCapitalTransactions: [],
    resellerPjs: [],
    resellerTippers: [],
    resellerSuppliers: [],
    unitOrigins: ['iBox', 'Inter', 'Cukai'],
    storageOptions: ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB', '2 TB'],
    openingFinance: null,
    payments: [],
    settlements: [],
    settlementAllocations: [],
    expenses: [],
    transfers: [],
    capitalTransactions: [],
    stockOpnames: [],
    savedContacts: [],
    chartOfAccounts: [
      { code: COA_CODES.INVENTORY, name: 'Persediaan iPhone', type: 'ASSET', cashAccountId: null },
      { code: COA_CODES.RECEIVABLE, name: 'Piutang Pelanggan', type: 'ASSET', cashAccountId: null },
      { code: COA_CODES.PENDING_PLATFORM, name: 'Dana Tertahan Platform', type: 'ASSET', cashAccountId: null },
      { code: COA_CODES.PAYABLE, name: 'Utang Usaha', type: 'LIABILITY', cashAccountId: null },
      { code: COA_CODES.CAPITAL, name: 'Modal Pemilik', type: 'EQUITY', cashAccountId: null },
      { code: COA_CODES.DRAWING, name: 'Prive / Penarikan Modal', type: 'EQUITY', cashAccountId: null },
      { code: COA_CODES.REVENUE, name: 'Pendapatan Penjualan', type: 'REVENUE', cashAccountId: null },
      { code: COA_CODES.COGS, name: 'Harga Pokok Penjualan (HPP)', type: 'COGS', cashAccountId: null },
      { code: COA_CODES.PLATFORM_FEE, name: 'Biaya Platform', type: 'EXPENSE', cashAccountId: null },
      { code: COA_CODES.OPERATING_EXPENSE, name: 'Biaya Operasional', type: 'EXPENSE', cashAccountId: null },
      { code: COA_CODES.TRANSFER_FEE, name: 'Biaya Transfer Bank', type: 'EXPENSE', cashAccountId: null },
    ],
    journalEntries: [],
    auditLogs: [],
    sequences: { sale: 0, barter: 0, payment: 0, stockOpname: 0, reseller: 0, resellerStockOpname: 0 },
    createdAt: today,
  };

  return state;
}

export class IStockEngine {
  constructor(initialState = createEmptyState(), onChange = null) {
    this.state = structuredClone(initialState);
    this.normalizeState();
    this.onChange = onChange;
  }

  normalizeState() {
    // Safe non-destructive migration for older saved / cloud-pulled states
    if (!this.state || typeof this.state !== 'object') {
      this.state = createEmptyState();
    }
    const empty = createEmptyState();
    const arrayFields = [
      'stores',
      'productModels',
      'variants',
      'paymentMethods',
      'platforms',
      'settlementRules',
      'accounts',
      'expenseCategories',
      'users',
      'inventoryUnits',
      'stockMovements',
      'sales',
      'barters',
      'payments',
      'settlements',
      'expenses',
      'transfers',
      'stockOpnames',
      'resellerOrders',
      'resellerDebtPayments',
      'resellerShippingPayments',
      'resellerWithdrawals',
      'resellerExpenses',
      'resellerStockOpnames',
      'resellerAccounts',
      'resellerTransfers',
      'resellerCapitalTransactions',
      'resellerPjs',
      'resellerTippers',
      'resellerSuppliers',
      'savedContacts',
      'chartOfAccounts',
      'journalEntries',
      'auditLogs',
      'capitalTransactions',
      'settlementAllocations',
      'draftTransactions',
    ];
    for (const k of arrayFields) {
      if (!Array.isArray(this.state[k])) this.state[k] = empty[k] || [];
    }
    if (!Array.isArray(this.state.unitOrigins) || this.state.unitOrigins.length === 0) {
      this.state.unitOrigins = ['iBox', 'Inter', 'Cukai'];
    }
    if (!Array.isArray(this.state.storageOptions) || this.state.storageOptions.length === 0) {
      this.state.storageOptions = ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB', '2 TB'];
    }
    if (!Array.isArray(this.state.iphoneColors) || this.state.iphoneColors.length === 0) {
      this.state.iphoneColors = empty.iphoneColors;
    }
    if (!this.state.business || typeof this.state.business !== 'object') {
      this.state.business = empty.business;
    }
    if (typeof this.state.business.safeCashReserve !== 'number' || Number.isNaN(this.state.business.safeCashReserve)) {
      this.state.business.safeCashReserve = 5_000_000;
    }
    if (this.state.openingFinance === undefined) this.state.openingFinance = null;
    if (!this.state.sequences) this.state.sequences = { sale: 0, barter: 0, payment: 0, stockOpname: 0, reseller: 0 };
    if (typeof this.state.sequences.payment !== 'number') this.state.sequences.payment = this.state.payments.length;
    if (typeof this.state.sequences.stockOpname !== 'number') this.state.sequences.stockOpname = this.state.stockOpnames.length;
    if (typeof this.state.sequences.barter !== 'number') this.state.sequences.barter = this.state.barters.length;
    if (typeof this.state.sequences.reseller !== 'number') this.state.sequences.reseller = this.state.resellerOrders.length;
    // Normalize reseller orders for arrival checklist, BC flag, split shipping, Harga Modal, debt flags & readiness status
    for (const r of this.state.resellerOrders) {
      if (!r || typeof r !== 'object') continue;
      const legacyTxt = String(r.statusLanding || '').trim().toLowerCase();
      const isLegacyNotArrived =
        legacyTxt.includes('belum') ||
        legacyTxt === 'po' ||
        legacyTxt.includes('otw') ||
        legacyTxt.includes('proses') ||
        legacyTxt.includes('pending');
      if (typeof r.arrivedAtStore !== 'boolean') {
        r.arrivedAtStore = Boolean(
          r.sold ||
            (!isLegacyNotArrived &&
              (Boolean(String(r.tanggalSampai || r.tanggalLanding || '').trim()) || Boolean(legacyTxt)))
        );
      }
      if (r.tanggalSampai === undefined) {
        r.tanggalSampai = r.arrivedAtStore ? String(r.tanggalLanding || '').trim() : '';
      }
      if (typeof r.isBc !== 'boolean') r.isBc = false;
      if (r.biayaPengiriman === undefined) {
        r.biayaPengiriman = Math.max(0, Math.trunc(Number(r.fee || 0)));
      } else {
        r.biayaPengiriman = Math.max(0, Math.trunc(Number(r.biayaPengiriman || 0)));
      }
      if (r.biayaPengirimanTotal === undefined) {
        r.biayaPengirimanTotal = r.biayaPengiriman;
      } else {
        r.biayaPengirimanTotal = Math.max(0, Math.trunc(Number(r.biayaPengirimanTotal || 0)));
      }
      r.fee = r.biayaPengiriman;
      r.hargaBeli = Math.max(0, Math.trunc(Number(r.hargaBeli || 0)));
      r.pajak = Math.max(0, Math.trunc(Number(r.pajak || 0)));
      r.hargaModal = r.hargaBeli + r.pajak + r.biayaPengiriman;
      r.hargaTotal = r.hargaModal;
      if (r.sold) {
        r.arrivedAtStore = true;
        r.readinessStatus = 'SOLD';
      } else if (!r.arrivedAtStore) {
        r.readinessStatus = 'OTW';
      } else if (!RESELLER_ARRIVED_UNSOLD_STATUSES.includes(r.readinessStatus)) {
        r.readinessStatus = 'AVAILABLE';
      }
      r.isSupplierDebt = Boolean(String(r.namaSeller || '').trim() && (r.hargaBeli || 0) > 0);
      r.isPjDebt = Boolean(String(r.pj || '').trim() && (r.pajak || 0) > 0);
      if (r.customerAddress === undefined) r.customerAddress = '';
      if (r.salePaymentMethod === undefined) r.salePaymentMethod = '';
      if (r.saleNotes === undefined) r.saleNotes = '';
      if (!Array.isArray(r.salePayments)) r.salePayments = [];
      if (r.salePaidAmount === undefined) {
        r.salePaidAmount = r.sold ? Math.max(0, Math.trunc(Number(r.hargaJual || 0))) : 0;
      }
    }
    // Ensure staff/admin accounts always have operational edit/delete permissions (without exposing cost/finance)
    for (const u of this.state.users) {
      if (u && u.role !== 'owner') {
        u.permissions = {
          viewCost: false,
          confirmSettlement: false,
          transferBalance: false,
          manageExpenses: false,
          viewReports: false,
          manageSettings: false,
          ...(u.permissions || {}),
          manageInventory: true,
          manageSales: true,
          performOpname: true,
        };
      }
    }
    return this.state;
  }

  _removeJournalsBySource(sourceId, sourceTypes = null) {
    const allowed = sourceTypes ? new Set(Array.isArray(sourceTypes) ? sourceTypes : [sourceTypes]) : null;
    this.state.journalEntries = this.state.journalEntries.filter((j) => {
      if (j.sourceId !== sourceId) return true;
      if (allowed && !allowed.has(j.sourceType)) return true;
      return false;
    });
  }

  _notify() {
    if (typeof this.onChange === 'function') {
      this.onChange(this.state);
    }
  }

  _assertIntegerAmount(value, fieldName, { allowZero = false } = {}) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      throw new Error(`${fieldName} harus berupa bilangan bulat IDR yang valid`);
    }
    if (allowZero ? value < 0 : value <= 0) {
      throw new Error(`${fieldName} harus ${allowZero ? 'minimal 0' : 'lebih dari 0'}`);
    }
  }

  _assertDate(dateStr, fieldName) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new Error(`${fieldName} tidak valid (gunakan YYYY-MM-DD)`);
    }
  }

  getCurrentUser() {
    return this.state.users.find((u) => u.id === this.state.currentUserId) || this.state.users[0];
  }

  isMaster(user = this.getCurrentUser()) {
    return user?.role === 'owner';
  }

  authenticateUser(emailRaw, passwordRaw) {
    const email = String(emailRaw || '').trim().toLowerCase();
    const password = String(passwordRaw || '');
    if (!email || !password) throw new Error('Email dan password wajib diisi');
    const user = this.state.users.find((u) => (u.email || '').toLowerCase() === email && u.isActive);
    if (!user) throw new Error('Akun tidak ditemukan atau sudah dinonaktifkan');
    if (!user.passwordHash || !user.passwordSalt) {
      throw new Error('Akun ini belum memiliki password - hubungi Master untuk mengatur password');
    }
    const candidate = hashPassword(password, user.passwordSalt);
    if (candidate !== user.passwordHash) {
      throw new Error('Password tidak sesuai');
    }
    this.state.currentUserId = user.id;
    this._logAudit('LOGIN', 'auth', user.id, null, { email: user.email, role: user.role });
    this._notify();
    return user;
  }

  syncExternalAuthUser({ id, email, displayName, role = 'staff', storeIds = [], password = '' }, { silent = false } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    let user = this.state.users.find((u) => u.id === id || (cleanEmail && (u.email || '').toLowerCase() === cleanEmail));
    const resolvedRole = role === 'owner' ? 'owner' : 'staff';
    if (!user) {
      const salt = password ? generateId('slt') : '';
      user = {
        id: id || generateId('usr'),
        displayName: displayName || cleanEmail || 'Pengguna',
        email: cleanEmail,
        role: resolvedRole,
        storeIds: resolvedRole === 'owner' ? [] : [...storeIds],
        ...(salt ? { passwordSalt: salt, passwordHash: hashPassword(String(password), salt) } : {}),
        permissions:
          resolvedRole === 'owner'
            ? {
                viewCost: true,
                confirmSettlement: true,
                transferBalance: true,
                manageExpenses: true,
                manageInventory: true,
                manageSales: true,
                performOpname: true,
                viewReports: true,
                manageSettings: true,
              }
            : {
                viewCost: false,
                confirmSettlement: false,
                transferBalance: false,
                manageExpenses: false,
                manageInventory: true,
                manageSales: true,
                performOpname: true,
                viewReports: false,
                manageSettings: false,
              },
        isActive: true,
      };
      this.state.users.push(user);
    } else {
      user.displayName = displayName || user.displayName;
      user.role = resolvedRole;
      if (resolvedRole === 'owner') {
        user.storeIds = [];
      } else if (storeIds.length > 0) {
        const validStoreSet = new Set((this.state.stores || []).map((s) => s.id));
        const incomingValid = storeIds.some((sid) => validStoreSet.has(sid));
        const existingValid = Array.isArray(user.storeIds) && user.storeIds.some((sid) => validStoreSet.has(sid));
        if (incomingValid || !existingValid) {
          user.storeIds = [...storeIds];
        }
      }
      user.isActive = true;
      if (password && String(password).length >= 6) {
        const salt = generateId('slt');
        user.passwordSalt = salt;
        user.passwordHash = hashPassword(String(password), salt);
      }
    }
    this.state.currentUserId = user.id;
    if (!silent) this._notify();
    return user;
  }

  registerPublicAccount({ displayName, email, password, role = 'staff', storeIds = [] }) {
    const cleanName = String(displayName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const pass = String(password || '');
    if (!cleanName) throw new Error('Nama lengkap wajib diisi');
    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Email tidak valid');
    if (pass.length < 6) throw new Error('Password minimal 6 karakter');
    if (this.state.users.some((u) => (u.email || '').toLowerCase() === cleanEmail)) {
      throw new Error('Email sudah terdaftar - silakan masuk menggunakan akun tersebut');
    }
    const resolvedRole = role === 'owner' ? 'owner' : 'staff';
    const salt = generateId('slt');
    const assignedStores =
      resolvedRole === 'owner'
        ? []
        : storeIds.length > 0
          ? [...storeIds]
          : this.state.stores.filter((s) => s.isActive).map((s) => s.id);
    const user = {
      id: generateId('usr'),
      displayName: cleanName,
      email: cleanEmail,
      role: resolvedRole,
      storeIds: assignedStores,
      passwordSalt: salt,
      passwordHash: hashPassword(pass, salt),
      permissions:
        resolvedRole === 'owner'
          ? {
              viewCost: true,
              confirmSettlement: true,
              transferBalance: true,
              manageExpenses: true,
              manageInventory: true,
              manageSales: true,
              performOpname: true,
              viewReports: true,
              manageSettings: true,
            }
          : {
              viewCost: false,
              confirmSettlement: false,
              transferBalance: false,
              manageExpenses: false,
              manageInventory: true,
              manageSales: true,
              performOpname: true,
              viewReports: false,
              manageSettings: false,
            },
      isActive: true,
    };
    this.state.users.push(user);
    this.state.currentUserId = user.id;
    this._logAudit('REGISTER_USER', 'users', user.id, null, { email: cleanEmail, role: resolvedRole });
    this._notify();
    return user;
  }

  setCurrentUser(userId) {
    const user = this.state.users.find((u) => u.id === userId && u.isActive);
    if (!user) throw new Error('Pengguna tidak ditemukan atau nonaktif');
    this.state.currentUserId = user.id;
    this._notify();
    return user;
  }

  canAccessStore(storeId, user = this.getCurrentUser()) {
    if (!user) return false;
    if (user.role === 'owner') return true;
    if (!storeId) return false;
    return Array.isArray(user.storeIds) && user.storeIds.includes(storeId);
  }

  getAccessibleStores(user = this.getCurrentUser(), { includeInactive = false } = {}) {
    return this.state.stores.filter((s) => {
      if (!includeInactive && !s.isActive) return false;
      return this.canAccessStore(s.id, user);
    });
  }

  hasPermission(perm, user = this.getCurrentUser()) {
    if (!user) return false;
    if (user.role === 'owner') return true;
    return Boolean(user.permissions?.[perm]);
  }

  _assertPermission(perm, message) {
    if (!this.hasPermission(perm)) {
      throw new Error(message || 'Anda tidak memiliki hak akses untuk tindakan ini');
    }
  }

  _assertStoreAccess(storeId) {
    if (!this.canAccessStore(storeId)) {
      throw new Error('Akses cabang ditolak: pengguna tidak memiliki izin pada cabang ini');
    }
  }

  _logAudit(action, entityType, entityId, beforeData = null, afterData = null) {
    const user = this.getCurrentUser();
    this.state.auditLogs.unshift({
      id: generateId('aud'),
      userId: user?.id || null,
      userName: user?.displayName || 'System',
      action,
      entityType,
      entityId,
      beforeData,
      afterData,
      createdAt: new Date().toISOString(),
    });
    if (this.state.auditLogs.length > 2000) {
      this.state.auditLogs.length = 2000;
    }
  }

  _cashCoaCode(accountId) {
    return `1100:${accountId}`;
  }

  _ensureCashCoa(account) {
    const code = this._cashCoaCode(account.id);
    let coa = this.state.chartOfAccounts.find((c) => c.code === code);
    if (!coa) {
      coa = {
        code,
        name: `Kas/Rekening: ${account.name}`,
        type: 'ASSET',
        cashAccountId: account.id,
      };
      this.state.chartOfAccounts.push(coa);
    } else {
      coa.name = `Kas/Rekening: ${account.name}`;
    }
    return code;
  }

  _postJournal({ entryDate, sourceType, sourceId, description, idempotencyKey = null, lines }) {
    this._assertDate(entryDate, 'Tanggal jurnal');
    if (idempotencyKey) {
      const existing = this.state.journalEntries.find((j) => j.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }
    if (!Array.isArray(lines) || lines.length < 2) {
      throw new Error('Jurnal membutuhkan minimal 2 baris');
    }

    let totalDebit = 0;
    let totalCredit = 0;
    const normalizedLines = lines.map((line) => {
      const debit = Math.trunc(line.debit || 0);
      const credit = Math.trunc(line.credit || 0);
      if (debit < 0 || credit < 0 || (debit === 0 && credit === 0) || (debit > 0 && credit > 0)) {
        throw new Error('Setiap baris jurnal harus memiliki tepat satu sisi debit atau kredit > 0');
      }
      totalDebit += debit;
      totalCredit += credit;
      return {
        coaCode: line.coaCode,
        debit,
        credit,
        storeId: line.storeId || null,
        categoryId: line.categoryId || null,
        meta: line.meta || null,
      };
    });

    if (totalDebit !== totalCredit || totalDebit <= 0) {
      throw new Error(`Jurnal tidak seimbang (Debit: ${totalDebit}, Kredit: ${totalCredit})`);
    }

    const user = this.getCurrentUser();
    const entry = {
      id: generateId('jrn'),
      entryDate,
      sourceType,
      sourceId,
      description,
      idempotencyKey,
      status: 'ACTIVE',
      lines: normalizedLines,
      createdBy: user?.id || null,
      createdAt: new Date().toISOString(),
    };
    this.state.journalEntries.push(entry);
    return entry;
  }

  // --------------------------------------------------------------------------
  // Master Data Operations (No Hardcoded Business Entities)
  // --------------------------------------------------------------------------
  updateBusiness(patch) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat mengubah identitas bisnis');
    const before = { ...this.state.business };
    Object.assign(this.state.business, {
      name: patch.name !== undefined ? String(patch.name).trim() || before.name : before.name,
      address: patch.address !== undefined ? String(patch.address).trim() : before.address,
      contact: patch.contact !== undefined ? String(patch.contact).trim() : before.contact,
      logoDataUrl: patch.logoDataUrl !== undefined ? patch.logoDataUrl : before.logoDataUrl,
      allowNegativeCash:
        patch.allowNegativeCash !== undefined ? Boolean(patch.allowNegativeCash) : before.allowNegativeCash,
      lowBalanceThreshold:
        patch.lowBalanceThreshold !== undefined
          ? Math.max(0, Math.trunc(Number(patch.lowBalanceThreshold) || 0))
          : before.lowBalanceThreshold,
      safeCashReserve:
        patch.safeCashReserve !== undefined
          ? Math.max(0, Math.trunc(Number(patch.safeCashReserve) || 0))
          : typeof before.safeCashReserve === 'number'
            ? before.safeCashReserve
            : 5_000_000,
    });
    this._logAudit('UPDATE_BUSINESS', 'business', this.state.business.id, before, this.state.business);
    this._notify();
    return this.state.business;
  }

  addStore({ name, code = '', address = '', phone = '' }) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menambah cabang');
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Nama cabang wajib diisi');
    if (this.state.stores.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error(`Cabang "${cleanName}" sudah ada`);
    }
    const store = {
      id: generateId('str'),
      name: cleanName,
      code: String(code || '').trim().toUpperCase(),
      address: String(address || '').trim(),
      phone: String(phone || '').trim(),
      isActive: true,
    };
    this.state.stores.push(store);
    this._logAudit('ADD_STORE', 'stores', store.id, null, store);
    this._notify();
    return store;
  }

  updateStore(storeId, patch) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat mengubah cabang');
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) throw new Error('Cabang tidak ditemukan');
    const before = { ...store };
    if (patch.name !== undefined) {
      const cleanName = String(patch.name).trim();
      if (!cleanName) throw new Error('Nama cabang wajib diisi');
      if (this.state.stores.some((s) => s.id !== storeId && s.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error(`Cabang "${cleanName}" sudah ada`);
      }
      store.name = cleanName;
    }
    if (patch.code !== undefined) store.code = String(patch.code).trim().toUpperCase();
    if (patch.address !== undefined) store.address = String(patch.address).trim();
    if (patch.phone !== undefined) store.phone = String(patch.phone).trim();
    if (patch.isActive !== undefined) store.isActive = Boolean(patch.isActive);
    this._logAudit('UPDATE_STORE', 'stores', store.id, before, store);
    this._notify();
    return store;
  }

  deleteStore(storeId) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menghapus cabang');
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) throw new Error('Cabang tidak ditemukan');
    const inUse =
      this.state.inventoryUnits.some((u) => u.currentStoreId === storeId || u.purchaseStoreId === storeId) ||
      this.state.sales.some((s) => s.storeId === storeId) ||
      this.state.expenses.some((e) => e.storeId === storeId);
    if (inUse) throw new Error('Cabang masih terhubung ke data unit atau transaksi - nonaktifkan saja');
    for (const acc of this.state.accounts || []) {
      if (acc.storeId === storeId) acc.storeId = null;
    }
    this.state.stores = this.state.stores.filter((s) => s.id !== storeId);
    this._logAudit('DELETE_STORE', 'stores', storeId, store, null);
    this._notify();
  }

  addProductModel({ name }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Nama model iPhone wajib diisi');
    const existing = this.state.productModels.find((m) => m.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) {
      if (!existing.isActive) existing.isActive = true;
      return existing;
    }
    const model = { id: generateId('mdl'), name: cleanName, isActive: true };
    this.state.productModels.push(model);
    this._logAudit('ADD_MODEL', 'productModels', model.id, null, model);
    this._notify();
    return model;
  }

  toggleProductModel(modelId, isActive) {
    const model = this.state.productModels.find((m) => m.id === modelId);
    if (!model) throw new Error('Model tidak ditemukan');
    model.isActive = Boolean(isActive);
    this._notify();
    return model;
  }

  updateProductModel(modelId, { name, isActive }) {
    this._assertPermission('manageSettings');
    const model = this.state.productModels.find((m) => m.id === modelId);
    if (!model) throw new Error('Model tidak ditemukan');
    const before = { ...model };
    if (name !== undefined) {
      const clean = String(name || '').trim();
      if (!clean) throw new Error('Nama model wajib diisi');
      if (this.state.productModels.some((m) => m.id !== modelId && m.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error(`Model "${clean}" sudah ada`);
      }
      model.name = clean;
    }
    if (isActive !== undefined) model.isActive = Boolean(isActive);
    this._logAudit('UPDATE_MODEL', 'productModels', model.id, before, model);
    this._notify();
    return model;
  }

  deleteProductModel(modelId) {
    this._assertPermission('manageSettings');
    const model = this.state.productModels.find((m) => m.id === modelId);
    if (!model) throw new Error('Model tidak ditemukan');
    const inUse = this.state.inventoryUnits.some((u) => u.modelName.toLowerCase() === model.name.toLowerCase());
    if (inUse) throw new Error('Model sedang digunakan oleh unit inventory - nonaktifkan saja');
    this.state.productModels = this.state.productModels.filter((m) => m.id !== modelId);
    this._logAudit('DELETE_MODEL', 'productModels', modelId, model, null);
    this._notify();
  }

  ensureVariant({ modelName, storage, color }) {
    const cleanModel = String(modelName || '').trim();
    const cleanStorage = String(storage || '').trim();
    const cleanColor = String(color || '').trim();
    if (!cleanModel || !cleanStorage || !cleanColor) {
      throw new Error('Model, kapasitas internal, dan warna wajib diisi');
    }
    let model = this.state.productModels.find((m) => m.name.toLowerCase() === cleanModel.toLowerCase());
    if (!model) {
      model = this.addProductModel({ name: cleanModel });
    }
    let variant = this.state.productVariants.find(
      (v) =>
        v.modelId === model.id &&
        v.storage.toLowerCase() === cleanStorage.toLowerCase() &&
        v.color.toLowerCase() === cleanColor.toLowerCase()
    );
    if (!variant) {
      variant = {
        id: generateId('var'),
        modelId: model.id,
        modelName: model.name,
        storage: cleanStorage,
        color: cleanColor,
        isActive: true,
      };
      this.state.productVariants.push(variant);
    }
    return variant;
  }

  addPaymentMethod({ name }) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menambah metode pembayaran');
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Nama metode pembayaran wajib diisi');
    if (this.state.paymentMethods.some((m) => m.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error(`Metode pembayaran "${cleanName}" sudah ada`);
    }
    const pm = { id: generateId('pm'), name: cleanName, isActive: true };
    this.state.paymentMethods.push(pm);
    this._logAudit('ADD_PAYMENT_METHOD', 'paymentMethods', pm.id, null, pm);
    this._notify();
    return pm;
  }

  togglePaymentMethod(id, isActive) {
    this._assertPermission('manageSettings');
    const pm = this.state.paymentMethods.find((m) => m.id === id);
    if (!pm) throw new Error('Metode tidak ditemukan');
    pm.isActive = Boolean(isActive);
    this._notify();
    return pm;
  }

  updatePaymentMethod(id, { name, isActive }) {
    this._assertPermission('manageSettings');
    const pm = this.state.paymentMethods.find((m) => m.id === id);
    if (!pm) throw new Error('Metode tidak ditemukan');
    const before = { ...pm };
    if (name !== undefined) {
      const clean = String(name || '').trim();
      if (!clean) throw new Error('Nama metode wajib diisi');
      if (this.state.paymentMethods.some((m) => m.id !== id && m.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error(`Metode "${clean}" sudah ada`);
      }
      pm.name = clean;
    }
    if (isActive !== undefined) pm.isActive = Boolean(isActive);
    this._logAudit('UPDATE_PAYMENT_METHOD', 'paymentMethods', pm.id, before, pm);
    this._notify();
    return pm;
  }

  deletePaymentMethod(id) {
    this._assertPermission('manageSettings');
    const pm = this.state.paymentMethods.find((m) => m.id === id);
    if (!pm) throw new Error('Metode tidak ditemukan');
    const inUse =
      this.state.payments.some((p) => p.methodId === id) ||
      this.state.inventoryUnits.some((u) => u.purchaseMethodId === id);
    if (inUse) throw new Error('Metode pembayaran sudah dipakai di transaksi - nonaktifkan saja');
    this.state.paymentMethods = this.state.paymentMethods.filter((m) => m.id !== id);
    this.state.settlementRules = this.state.settlementRules.filter((r) => r.paymentMethodId !== id);
    this._logAudit('DELETE_PAYMENT_METHOD', 'paymentMethods', id, pm, null);
    this._notify();
  }

  addPlatform({ name, requiresSettlement = false, settlementDays = 0 }) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menambah platform');
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Nama platform wajib diisi');
    if (this.state.platforms.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error(`Platform "${cleanName}" sudah ada`);
    }
    const days = Math.max(0, Math.trunc(Number(settlementDays) || 0));
    const platform = {
      id: generateId('plt'),
      name: cleanName,
      requiresSettlement: Boolean(requiresSettlement),
      settlementDays: Boolean(requiresSettlement) ? days : 0,
      isActive: true,
    };
    this.state.platforms.push(platform);
    this._logAudit('ADD_PLATFORM', 'platforms', platform.id, null, platform);
    this._notify();
    return platform;
  }

  updatePlatform(id, patch) {
    this._assertPermission('manageSettings');
    const platform = this.state.platforms.find((p) => p.id === id);
    if (!platform) throw new Error('Platform tidak ditemukan');
    const before = { ...platform };
    if (patch.name !== undefined) {
      const clean = String(patch.name || '').trim();
      if (!clean) throw new Error('Nama platform wajib diisi');
      if (this.state.platforms.some((p) => p.id !== id && p.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error(`Platform "${clean}" sudah ada`);
      }
      platform.name = clean;
    }
    if (patch.requiresSettlement !== undefined) platform.requiresSettlement = Boolean(patch.requiresSettlement);
    if (patch.settlementDays !== undefined) {
      platform.settlementDays = platform.requiresSettlement ? Math.max(0, Math.trunc(Number(patch.settlementDays) || 0)) : 0;
    } else if (!platform.requiresSettlement) {
      platform.settlementDays = 0;
    }
    if (patch.isActive !== undefined) platform.isActive = Boolean(patch.isActive);
    this._logAudit('UPDATE_PLATFORM', 'platforms', platform.id, before, platform);
    this._notify();
    return platform;
  }

  setSettlementRule({ platformId, paymentMethodId, requiresSettlement, settlementDays = 1 }) {
    this._assertPermission('manageSettings');
    const existing = this.state.settlementRules.find(
      (r) => r.platformId === platformId && r.paymentMethodId === paymentMethodId
    );
    const days = Math.max(0, Math.trunc(Number(settlementDays) || 0));
    if (existing) {
      existing.requiresSettlement = Boolean(requiresSettlement);
      existing.settlementDays = Boolean(requiresSettlement) ? days : 0;
      this._notify();
      return existing;
    }
    const rule = {
      id: generateId('rul'),
      platformId,
      paymentMethodId,
      requiresSettlement: Boolean(requiresSettlement),
      settlementDays: Boolean(requiresSettlement) ? days : 0,
    };
    this.state.settlementRules.push(rule);
    this._notify();
    return rule;
  }

  deleteSettlementRule(ruleId) {
    this._assertPermission('manageSettings');
    this.state.settlementRules = this.state.settlementRules.filter((r) => r.id !== ruleId);
    this._notify();
  }

  deletePlatform(platformId) {
    this._assertPermission('manageSettings');
    const p = this.state.platforms.find((x) => x.id === platformId);
    if (!p) throw new Error('Platform tidak ditemukan');
    const inUse =
      this.state.sales.some((s) => s.platformId === platformId) ||
      this.state.payments.some((pay) => pay.platformId === platformId);
    if (inUse) throw new Error('Platform sudah dipakai di transaksi - nonaktifkan saja');
    this.state.platforms = this.state.platforms.filter((x) => x.id !== platformId);
    this.state.settlementRules = this.state.settlementRules.filter((r) => r.platformId !== platformId);
    this._logAudit('DELETE_PLATFORM', 'platforms', platformId, p, null);
    this._notify();
  }

  resolveSettlementPolicy(platformId, paymentMethodId) {
    const rule = this.state.settlementRules.find(
      (r) => r.platformId === platformId && r.paymentMethodId === paymentMethodId
    );
    if (rule) {
      return { requiresSettlement: rule.requiresSettlement, settlementDays: rule.settlementDays };
    }
    const platform = this.state.platforms.find((p) => p.id === platformId);
    return {
      requiresSettlement: Boolean(platform?.requiresSettlement),
      settlementDays: platform?.settlementDays || 0,
    };
  }

  addAccount({ name, type = 'cash', storeId = null, openingBalance = 0, openingDate = todayWIB() }) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menambah akun kas/rekening');
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Nama akun wajib diisi');
    if (this.state.accounts.some((a) => a.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error(`Akun "${cleanName}" sudah ada`);
    }
    this._assertIntegerAmount(openingBalance, 'Saldo awal', { allowZero: true });
    this._assertDate(openingDate, 'Tanggal saldo awal');

    const account = {
      id: generateId('acc'),
      name: cleanName,
      type, // 'cash' | 'bank' | 'main_bank' | 'ewallet' | 'other'
      storeId: storeId || null,
      openingBalance,
      openingDate,
      isActive: true,
    };
    this.state.accounts.push(account);
    const cashCoa = this._ensureCashCoa(account);

    if (openingBalance > 0) {
      const capTx = {
        id: generateId('cap'),
        accountId: account.id,
        txType: 'OPENING',
        txDate: openingDate,
        amount: openingBalance,
        direction: 'IN',
        notes: `Saldo awal ${cleanName}`,
        createdAt: new Date().toISOString(),
      };
      this.state.capitalTransactions.push(capTx);
      this._postJournal({
        entryDate: openingDate,
        sourceType: 'OPENING_BALANCE',
        sourceId: capTx.id,
        description: `Saldo awal akun ${cleanName}`,
        lines: [
          { coaCode: cashCoa, debit: openingBalance, credit: 0, storeId: account.storeId },
          { coaCode: COA_CODES.CAPITAL, debit: 0, credit: openingBalance, storeId: account.storeId },
        ],
      });
    }

    this._logAudit('ADD_ACCOUNT', 'accounts', account.id, null, account);
    this._notify();
    return account;
  }

  toggleAccount(accountId, isActive) {
    this._assertPermission('manageSettings');
    const acc = this.state.accounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Akun tidak ditemukan');
    acc.isActive = Boolean(isActive);
    this._notify();
    return acc;
  }

  updateAccount(accountId, patch) {
    this._assertPermission('manageSettings');
    const acc = this.state.accounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Akun tidak ditemukan');
    const before = { ...acc };
    if (patch.name !== undefined) {
      const clean = String(patch.name || '').trim();
      if (!clean) throw new Error('Nama akun wajib diisi');
      if (this.state.accounts.some((a) => a.id !== accountId && a.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error(`Akun "${clean}" sudah ada`);
      }
      acc.name = clean;
      this._ensureCashCoa(acc);
    }
    if (patch.type !== undefined) acc.type = patch.type;
    if (patch.storeId !== undefined) acc.storeId = patch.storeId || null;
    if (patch.isActive !== undefined) acc.isActive = Boolean(patch.isActive);
    this._logAudit('UPDATE_ACCOUNT', 'accounts', acc.id, before, acc);
    this._notify();
    return acc;
  }

  deleteAccount(accountId) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menghapus rekening');
    const acc = this.state.accounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Akun tidak ditemukan');
    const coaCode = this._cashCoaCode(accountId);
    const inUse =
      this.state.journalEntries.some((j) => (j.lines || []).some((l) => l.coaCode === coaCode)) ||
      this.state.inventoryUnits.some((u) => u.purchaseAccountId === accountId) ||
      this.state.payments.some((p) => p.targetAccountId === accountId || p.settledAccountId === accountId) ||
      this.state.expenses.some((e) => e.accountId === accountId) ||
      this.state.transfers.some((t) => t.sourceAccountId === accountId || t.destinationAccountId === accountId);
    if (inUse) throw new Error('Akun kas/rekening sudah dipakai dalam transaksi - nonaktifkan saja');
    this.state.accounts = this.state.accounts.filter((a) => a.id !== accountId);
    this.state.chartOfAccounts = this.state.chartOfAccounts.filter((c) => c.cashAccountId !== accountId);
    this._logAudit('DELETE_ACCOUNT', 'accounts', accountId, acc, null);
    this._notify();
  }

  addExpenseCategory({ name }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Nama kategori pengeluaran wajib diisi');
    if (this.state.expenseCategories.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error(`Kategori "${cleanName}" sudah ada`);
    }
    const cat = { id: generateId('cat'), name: cleanName, isActive: true };
    this.state.expenseCategories.push(cat);
    this._logAudit('ADD_EXPENSE_CATEGORY', 'expenseCategories', cat.id, null, cat);
    this._notify();
    return cat;
  }

  toggleExpenseCategory(id, isActive) {
    const cat = this.state.expenseCategories.find((c) => c.id === id);
    if (!cat) throw new Error('Kategori tidak ditemukan');
    cat.isActive = Boolean(isActive);
    this._notify();
    return cat;
  }

  updateExpenseCategory(id, { name, isActive }) {
    this._assertPermission('manageSettings');
    const cat = this.state.expenseCategories.find((c) => c.id === id);
    if (!cat) throw new Error('Kategori tidak ditemukan');
    const before = { ...cat };
    if (name !== undefined) {
      const clean = String(name || '').trim();
      if (!clean) throw new Error('Nama kategori wajib diisi');
      if (this.state.expenseCategories.some((c) => c.id !== id && c.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error(`Kategori "${clean}" sudah ada`);
      }
      cat.name = clean;
    }
    if (isActive !== undefined) cat.isActive = Boolean(isActive);
    this._logAudit('UPDATE_EXPENSE_CATEGORY', 'expenseCategories', cat.id, before, cat);
    this._notify();
    return cat;
  }

  deleteExpenseCategory(id) {
    this._assertPermission('manageSettings');
    const cat = this.state.expenseCategories.find((c) => c.id === id);
    if (!cat) throw new Error('Kategori tidak ditemukan');
    if (this.state.expenses.some((e) => e.categoryId === id)) {
      throw new Error('Kategori sudah dipakai di transaksi pengeluaran - nonaktifkan saja');
    }
    this.state.expenseCategories = this.state.expenseCategories.filter((c) => c.id !== id);
    this._logAudit('DELETE_EXPENSE_CATEGORY', 'expenseCategories', id, cat, null);
    this._notify();
  }

  // Saved WhatsApp / Receipt Contacts
  addSavedContact({ name, phone, label = 'Pelanggan' }) {
    const cleanName = String(name || '').trim();
    const cleanPhone = String(phone || '').trim();
    if (!cleanName || !cleanPhone) throw new Error('Nama dan nomor WhatsApp wajib diisi');
    const contact = {
      id: generateId('ctc'),
      name: cleanName,
      phone: cleanPhone,
      label: String(label || 'Pelanggan').trim(),
    };
    this.state.savedContacts.push(contact);
    this._logAudit('ADD_CONTACT', 'savedContacts', contact.id, null, contact);
    this._notify();
    return contact;
  }

  updateSavedContact(contactId, patch) {
    const contact = this.state.savedContacts.find((c) => c.id === contactId);
    if (!contact) throw new Error('Kontak tidak ditemukan');
    if (patch.name !== undefined) contact.name = String(patch.name).trim() || contact.name;
    if (patch.phone !== undefined) contact.phone = String(patch.phone).trim() || contact.phone;
    if (patch.label !== undefined) contact.label = String(patch.label).trim();
    this._notify();
    return contact;
  }

  deleteSavedContact(contactId) {
    this.state.savedContacts = this.state.savedContacts.filter((c) => c.id !== contactId);
    this._notify();
  }

  addUser({ displayName, email = '', password = '', role = 'staff', storeIds = [], permissions = {} }) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengelola pengguna');
    const cleanName = String(displayName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanName) throw new Error('Nama pengguna wajib diisi');
    if (cleanEmail && this.state.users.some((u) => (u.email || '').toLowerCase() === cleanEmail)) {
      throw new Error(`Email "${cleanEmail}" sudah terdaftar`);
    }
    const normalizedRole = role === 'owner' ? 'owner' : 'staff';
    const defaultPermsByRole = {
      owner: {
        viewCost: true,
        confirmSettlement: true,
        transferBalance: true,
        manageExpenses: true,
        manageInventory: true,
        manageSales: true,
        performOpname: true,
        viewReports: true,
        manageSettings: true,
      },
      staff: {
        viewCost: false,
        confirmSettlement: false,
        transferBalance: false,
        manageExpenses: false,
        manageInventory: true,
        manageSales: true,
        performOpname: true,
        viewReports: false,
        manageSettings: false,
      },
    };
    const salt = generateId('slt');
    const rawPass = String(password || '').trim();
    if (rawPass.length < 6) {
      throw new Error('Password wajib diisi minimal 6 karakter');
    }
    const user = {
      id: generateId('usr'),
      displayName: cleanName,
      email: cleanEmail,
      role: normalizedRole,
      storeIds: normalizedRole === 'owner' ? [] : [...storeIds],
      passwordSalt: salt,
      passwordHash: hashPassword(rawPass, salt),
      permissions: { ...(defaultPermsByRole[normalizedRole] || defaultPermsByRole.staff), ...permissions },
      isActive: true,
    };
    this.state.users.push(user);
    this._logAudit('ADD_USER', 'users', user.id, null, { displayName: user.displayName, email: user.email, role: user.role, storeIds: user.storeIds });
    this._notify();
    return user;
  }

  updateUser(userId, patch) {
    this._assertPermission('manageSettings');
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Pengguna tidak ditemukan');
    if (patch.displayName !== undefined) user.displayName = String(patch.displayName).trim() || user.displayName;
    if (patch.email !== undefined) {
      const cleanEmail = String(patch.email || '').trim().toLowerCase();
      if (cleanEmail && this.state.users.some((u) => u.id !== userId && (u.email || '').toLowerCase() === cleanEmail)) {
        throw new Error(`Email "${cleanEmail}" sudah digunakan pengguna lain`);
      }
      user.email = cleanEmail;
    }
    if (patch.role !== undefined) {
      const nextRole = patch.role === 'owner' ? 'owner' : 'staff';
      if (user.role === 'owner' && nextRole !== 'owner') {
        const activeOwners = this.state.users.filter((u) => u.role === 'owner' && u.isActive && u.id !== userId);
        if (activeOwners.length === 0) {
          throw new Error('Minimal harus ada 1 akun Master aktif di sistem');
        }
      }
      user.role = nextRole;
      if (user.role === 'owner') {
        user.storeIds = [];
        user.permissions = {
          viewCost: true,
          confirmSettlement: true,
          transferBalance: true,
          manageExpenses: true,
          manageInventory: true,
          manageSales: true,
          performOpname: true,
          viewReports: true,
          manageSettings: true,
        };
      } else {
        user.permissions = {
          viewCost: false,
          confirmSettlement: false,
          transferBalance: false,
          manageExpenses: false,
          manageInventory: true,
          manageSales: true,
          performOpname: true,
          viewReports: false,
          manageSettings: false,
        };
      }
    }
    if (patch.storeIds !== undefined) user.storeIds = user.role === 'owner' ? [] : [...patch.storeIds];
    if (patch.permissions !== undefined) user.permissions = { ...user.permissions, ...patch.permissions };
    if (patch.password !== undefined && String(patch.password).trim() !== '') {
      const cleanPass = String(patch.password).trim();
      if (cleanPass.length < 6) {
        throw new Error('Password baru minimal harus 6 karakter');
      }
      const salt = generateId('slt');
      user.passwordSalt = salt;
      user.passwordHash = hashPassword(cleanPass, salt);
    }
    if (patch.isActive !== undefined) {
      if (user.id === this.state.currentUserId && !patch.isActive) {
        throw new Error('Tidak dapat menonaktifkan pengguna yang sedang aktif');
      }
      if (user.role === 'owner' && !patch.isActive) {
        const otherActiveOwners = this.state.users.filter((u) => u.role === 'owner' && u.isActive && u.id !== userId);
        if (otherActiveOwners.length === 0) {
          throw new Error('Minimal harus ada 1 akun Master aktif di sistem');
        }
      }
      user.isActive = Boolean(patch.isActive);
    }
    this._logAudit('UPDATE_USER', 'users', user.id, null, { displayName: user.displayName, role: user.role, storeIds: user.storeIds });
    this._notify();
    return user;
  }

  updateOwnProfile({ displayName, email, password = '' }) {
    const user = this.getCurrentUser();
    if (!user) throw new Error('Akun aktif tidak ditemukan');
    const cleanName = String(displayName || '').trim();
    if (!cleanName) throw new Error('Nama akun wajib diisi');
    if (email !== undefined) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Format email tidak valid');
      if (this.state.users.some((u) => u.id !== user.id && (u.email || '').toLowerCase() === cleanEmail)) {
        throw new Error(`Email "${cleanEmail}" sudah digunakan pengguna lain`);
      }
      user.email = cleanEmail;
    }
    user.displayName = cleanName;
    if (password !== undefined && String(password).trim() !== '') {
      const cleanPass = String(password).trim();
      if (cleanPass.length < 6) {
        throw new Error('Password baru minimal 6 karakter');
      }
      const salt = generateId('slt');
      user.passwordSalt = salt;
      user.passwordHash = hashPassword(cleanPass, salt);
    }
    this._logAudit('UPDATE_OWN_PROFILE', 'users', user.id, null, {
      displayName: user.displayName,
      email: user.email,
      passwordChanged: Boolean(password && String(password).trim()),
    });
    this._notify();
    return user;
  }

  updateUserPasswordDirect(userId, newPassword) {
    const cleanPass = String(newPassword || '').trim();
    if (cleanPass.length < 6) throw new Error('Password baru minimal 6 karakter');
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Akun tidak ditemukan');
    const salt = generateId('slt');
    user.passwordSalt = salt;
    user.passwordHash = hashPassword(cleanPass, salt);
    this._logAudit('RESET_PASSWORD', 'users', user.id, null, { email: user.email });
    this._notify();
    return user;
  }

  deleteUser(userId) {
    this._assertPermission('manageSettings');
    if (userId === this.state.currentUserId) {
      throw new Error('Tidak dapat menghapus akun yang sedang aktif login');
    }
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Pengguna tidak ditemukan');
    this.state.users = this.state.users.filter((u) => u.id !== userId);
    this._logAudit('DELETE_USER', 'users', userId, { displayName: user.displayName, email: user.email }, null);
    this._notify();
  }

  // --------------------------------------------------------------------------
  // IMEI Format Validation (Strict 4-digit Text; duplicate 4-digit IMEIs allowed)
  // --------------------------------------------------------------------------
  _validateUnitIMEIs(imei1Raw, imei2Raw = '') {
    const imei1 = String(imei1Raw || '').trim();
    const imei2 = String(imei2Raw || '').trim();

    if (!validateIMEI(imei1)) {
      throw new Error('IMEI 1 wajib terdiri dari tepat 4 digit angka');
    }
    if (imei2 !== '' && !validateIMEI(imei2)) {
      throw new Error('IMEI 2 harus terdiri dari tepat 4 digit angka jika diisi');
    }

    return { imei1, imei2 };
  }

  // --------------------------------------------------------------------------
  // 1. INVENTORY: Receive Unit (Barang Masuk), Edit, Status, Delete, Move Unit
  // --------------------------------------------------------------------------
  receiveUnit({
    receivedDate,
    modelName,
    storage,
    color,
    imei1,
    imei2 = '',
    storeId,
    purchasePrice,
    purchaseMethodId,
    purchaseAccountId,
    description = '',
    photoDataUrl = '',
    supplierName = '',
    purchaseInvoice = '',
    originType = '',
    conditionGrade = '',
    batteryHealth = null,
    serialNumber = '',
    status = 'AVAILABLE',
    idempotencyKey = null,
  }) {
    this._assertPermission('manageInventory', 'Anda tidak memiliki izin mencatat barang masuk');
    if (!this.isMaster()) {
      throw new Error('Hanya Master yang dapat mencatat pembelian barang masuk');
    }
    this._assertStoreAccess(storeId);
    this._assertDate(receivedDate, 'Tanggal masuk');
    this._assertIntegerAmount(purchasePrice, 'Harga beli');

    const resolvedStatus = UNSOLD_UNIT_STATUSES.includes(status) ? status : 'AVAILABLE';

    if (idempotencyKey) {
      const existing = this.state.inventoryUnits.find((u) => u.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const store = this.state.stores.find((s) => s.id === storeId && s.isActive);
    if (!store) throw new Error('Cabang toko tidak valid atau nonaktif');

    const account = this.state.accounts.find((a) => a.id === purchaseAccountId && a.isActive);
    if (!account) throw new Error('Akun sumber pembayaran tidak valid atau nonaktif');

    const method = this.state.paymentMethods.find((m) => m.id === purchaseMethodId && m.isActive);
    if (!method) throw new Error('Metode pembayaran tidak valid atau nonaktif');

    const { imei1: cleanImei1, imei2: cleanImei2 } = this._validateUnitIMEIs(imei1, imei2);

    // Check available cash balance policy
    const currentBalance = this.getAccountBalance(account.id);
    if (!this.state.business.allowNegativeCash && currentBalance < purchasePrice) {
      throw new Error(
        `Saldo ${account.name} tidak mencukupi (Tersedia: Rp${currentBalance.toLocaleString('id-ID')}, Dibutuhkan: Rp${purchasePrice.toLocaleString('id-ID')})`
      );
    }

    const variant = this.ensureVariant({ modelName, storage, color });
    const bh = batteryHealth === '' || batteryHealth === null || batteryHealth === undefined ? null : Math.trunc(Number(batteryHealth));
    if (bh !== null && (bh < 0 || bh > 100)) {
      throw new Error('Battery health harus antara 0 hingga 100%');
    }

    if (!Array.isArray(this.state.unitOrigins)) this.state.unitOrigins = ['iBox', 'Inter', 'Cukai'];
    const cleanOrigin = String(originType || '').trim();
    if (cleanOrigin && !this.state.unitOrigins.some((x) => x.toLowerCase() === cleanOrigin.toLowerCase())) {
      this.state.unitOrigins.push(cleanOrigin);
    }

    const unit = {
      id: generateId('unt'),
      receivedDate,
      variantId: variant.id,
      modelName: variant.modelName,
      storage: variant.storage,
      color: variant.color,
      originType: cleanOrigin,
      imei1: cleanImei1,
      imei2: cleanImei2,
      purchaseStoreId: store.id,
      currentStoreId: store.id,
      purchasePrice,
      purchaseMethodId: method.id,
      purchaseAccountId: account.id,
      supplierName: String(supplierName || '').trim(),
      purchaseInvoice: String(purchaseInvoice || '').trim(),
      conditionGrade: String(conditionGrade || '').trim(),
      batteryHealth: bh,
      serialNumber: String(serialNumber || '').trim(),
      description: String(description || '').trim(),
      photoDataUrl: sanitizeImageDataUrl(photoDataUrl),
      status: resolvedStatus,
      idempotencyKey,
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };

    const cashCoa = this._ensureCashCoa(account);
    this._postJournal({
      entryDate: receivedDate,
      sourceType: 'PURCHASE',
      sourceId: unit.id,
      description: `Pembelian ${unit.modelName} ${unit.storage} (${unit.imei1})`,
      idempotencyKey: idempotencyKey ? `jrn_${idempotencyKey}` : null,
      lines: [
        { coaCode: COA_CODES.INVENTORY, debit: purchasePrice, credit: 0, storeId: store.id },
        { coaCode: cashCoa, debit: 0, credit: purchasePrice, storeId: store.id },
      ],
    });

    this.state.inventoryUnits.push(unit);
    this._logAudit('RECEIVE_UNIT', 'inventoryUnits', unit.id, null, {
      model: `${unit.modelName} ${unit.storage} ${unit.color}`,
      imei1: unit.imei1,
      storeId: store.id,
      purchasePrice,
      status: resolvedStatus,
    });
    this._notify();
    return unit;
  }

  updateUnitStatus(unitId, newStatus) {
    this._assertPermission('manageInventory', 'Anda tidak memiliki izin mengubah status unit');
    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    if (!unit) throw new Error('Unit tidak ditemukan');
    this._assertStoreAccess(unit.currentStoreId);
    if (!UNSOLD_UNIT_STATUSES.includes(unit.status)) {
      throw new Error('Status unit yang sudah terjual atau rusak tidak dapat diubah langsung');
    }
    if (!UNSOLD_UNIT_STATUSES.includes(newStatus)) {
      throw new Error('Status kesiapan tidak valid (gunakan Siap Jual, Maintenance, atau Belum Siap Jual)');
    }
    const beforeStatus = unit.status;
    unit.status = newStatus;
    this._logAudit('UPDATE_UNIT_STATUS', 'inventoryUnits', unit.id, { status: beforeStatus }, { status: newStatus });
    this._notify();
    return unit;
  }

  editAvailableUnit(unitId, patch) {
    this._assertPermission('manageInventory', 'Anda tidak memiliki izin mengubah data unit');
    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    if (!unit) throw new Error('Unit tidak ditemukan');
    this._assertStoreAccess(unit.currentStoreId);
    if (!UNSOLD_UNIT_STATUSES.includes(unit.status)) {
      throw new Error('Unit yang sudah terjual tidak dapat diedit');
    }

    const before = { ...unit };
    if (patch.imei1 !== undefined || patch.imei2 !== undefined) {
      const { imei1, imei2 } = this._validateUnitIMEIs(
        patch.imei1 !== undefined ? patch.imei1 : unit.imei1,
        patch.imei2 !== undefined ? patch.imei2 : unit.imei2,
        unit.id
      );
      unit.imei1 = imei1;
      unit.imei2 = imei2;
    }

    if (patch.status !== undefined) {
      if (!UNSOLD_UNIT_STATUSES.includes(patch.status)) {
        throw new Error('Status unit harus Siap Jual, Maintenance, atau Belum Siap Jual');
      }
      unit.status = patch.status;
    }

    if (patch.modelName || patch.storage || patch.color) {
      const variant = this.ensureVariant({
        modelName: patch.modelName || unit.modelName,
        storage: patch.storage || unit.storage,
        color: patch.color || unit.color,
      });
      unit.variantId = variant.id;
      unit.modelName = variant.modelName;
      unit.storage = variant.storage;
      unit.color = variant.color;
    }

    if (patch.description !== undefined) unit.description = String(patch.description).trim();
    if (patch.originType !== undefined) {
      if (!Array.isArray(this.state.unitOrigins)) this.state.unitOrigins = ['iBox', 'Inter', 'Cukai'];
      const cleanOrigin = String(patch.originType || '').trim();
      unit.originType = cleanOrigin;
      if (cleanOrigin && !this.state.unitOrigins.some((x) => x.toLowerCase() === cleanOrigin.toLowerCase())) {
        this.state.unitOrigins.push(cleanOrigin);
      }
    }
    if (patch.conditionGrade !== undefined) unit.conditionGrade = String(patch.conditionGrade).trim();
    if (patch.supplierName !== undefined) unit.supplierName = String(patch.supplierName).trim();
    if (patch.purchaseInvoice !== undefined) unit.purchaseInvoice = String(patch.purchaseInvoice).trim();
    if (patch.serialNumber !== undefined) unit.serialNumber = String(patch.serialNumber).trim();
    if (patch.batteryHealth !== undefined) {
      const bh = patch.batteryHealth === '' || patch.batteryHealth === null ? null : Math.trunc(Number(patch.batteryHealth));
      if (bh !== null && (bh < 0 || bh > 100)) throw new Error('Battery health harus 0-100%');
      unit.batteryHealth = bh;
    }
    if (patch.photoDataUrl !== undefined) unit.photoDataUrl = sanitizeImageDataUrl(patch.photoDataUrl);

    // Allow editing financial purchase fields for regular purchased units (Master only, not barter trade-in units)
    const finChanged =
      this.isMaster() &&
      !unit.sourceSaleId &&
      (patch.purchasePrice !== undefined ||
        patch.purchaseAccountId !== undefined ||
        patch.receivedDate !== undefined ||
        patch.purchaseMethodId !== undefined);

    if (finChanged) {
      const nextPrice = patch.purchasePrice !== undefined ? patch.purchasePrice : unit.purchasePrice;
      const nextDate = patch.receivedDate !== undefined ? patch.receivedDate : unit.receivedDate;
      const nextAccId = patch.purchaseAccountId !== undefined ? patch.purchaseAccountId : unit.purchaseAccountId;
      const nextMethodId = patch.purchaseMethodId !== undefined ? patch.purchaseMethodId : unit.purchaseMethodId;

      this._assertDate(nextDate, 'Tanggal masuk');
      this._assertIntegerAmount(nextPrice, 'Harga beli');
      const nextAcc = this.state.accounts.find((a) => a.id === nextAccId && a.isActive);
      if (!nextAcc) throw new Error('Akun sumber pembayaran tidak valid atau nonaktif');
      const nextMethod = this.state.paymentMethods.find((m) => m.id === nextMethodId && m.isActive);
      if (!nextMethod) throw new Error('Metode pembayaran tidak valid');

      // Temporarily compute balance if old PURCHASE journal is removed
      const oldJournals = this.state.journalEntries.filter((j) => j.sourceId === unit.id && j.sourceType === 'PURCHASE');
      this._removeJournalsBySource(unit.id, 'PURCHASE');
      const availBal = this.getAccountBalance(nextAcc.id);
      if (!this.state.business.allowNegativeCash && availBal < nextPrice) {
        // Rollback old journals
        this.state.journalEntries.push(...oldJournals);
        throw new Error(`Saldo ${nextAcc.name} tidak mencukupi (Tersedia: Rp${availBal.toLocaleString('id-ID')})`);
      }

      unit.purchasePrice = nextPrice;
      unit.receivedDate = nextDate;
      unit.purchaseAccountId = nextAcc.id;
      unit.purchaseMethodId = nextMethod.id;

      const cashCoa = this._ensureCashCoa(nextAcc);
      this._postJournal({
        entryDate: nextDate,
        sourceType: 'PURCHASE',
        sourceId: unit.id,
        description: `Pembelian ${unit.modelName} ${unit.storage} (${unit.imei1})`,
        lines: [
          { coaCode: COA_CODES.INVENTORY, debit: nextPrice, credit: 0, storeId: unit.purchaseStoreId },
          { coaCode: cashCoa, debit: 0, credit: nextPrice, storeId: unit.purchaseStoreId },
        ],
      });
    }

    this._logAudit('EDIT_UNIT', 'inventoryUnits', unit.id, { imei1: before.imei1, model: before.modelName, status: before.status, purchasePrice: before.purchasePrice }, { imei1: unit.imei1, model: unit.modelName, status: unit.status, purchasePrice: unit.purchasePrice });
    this._notify();
    return unit;
  }

  deleteUnit(unitId) {
    this._assertPermission('manageInventory', 'Anda tidak memiliki izin menghapus unit');
    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    if (!unit) throw new Error('Unit tidak ditemukan');
    this._assertStoreAccess(unit.currentStoreId);
    if (unit.status === 'SOLD' || this.state.sales.some((s) => s.unitId === unit.id && s.status === 'ACTIVE')) {
      throw new Error('Unit yang sudah terjual tidak dapat dihapus - batalkan transaksi penjualannya terlebih dahulu');
    }
    if (unit.sourceSaleId && this.state.sales.some((s) => s.id === unit.sourceSaleId && s.status === 'ACTIVE')) {
      throw new Error('Unit hasil barter ini terikat pada penjualan aktif - batalkan/hapus penjualan barter tersebut terlebih dahulu');
    }

    this._removeJournalsBySource(unit.id, 'PURCHASE');
    this.state.stockMovements = this.state.stockMovements.filter((m) => m.unitId !== unit.id);
    this.state.inventoryUnits = this.state.inventoryUnits.filter((u) => u.id !== unit.id);
    this._logAudit('DELETE_UNIT', 'inventoryUnits', unit.id, { model: unit.modelName, imei1: unit.imei1, purchasePrice: unit.purchasePrice }, null);
    this._notify();
  }

  moveUnit({ unitId, toStoreId, movedDate, notes = '' }) {
    this._assertPermission('manageInventory', 'Anda tidak memiliki izin memindahkan stok');
    this._assertDate(movedDate, 'Tanggal perpindahan');

    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    if (!unit) throw new Error('Unit tidak ditemukan');
    this._assertStoreAccess(unit.currentStoreId);

    if (!UNSOLD_UNIT_STATUSES.includes(unit.status)) {
      throw new Error('Unit yang sudah terjual atau rusak tidak boleh dipindahkan');
    }
    const targetStore = this.state.stores.find((s) => s.id === toStoreId && s.isActive);
    if (!targetStore) throw new Error('Cabang tujuan tidak valid atau nonaktif');
    if (unit.currentStoreId === toStoreId) {
      throw new Error('Cabang tujuan harus berbeda dengan cabang asal');
    }

    const lastMoveDate = this.getUnitLastEventDate(unit.id);
    if (movedDate < lastMoveDate) {
      throw new Error(`Tanggal perpindahan tidak boleh lebih awal dari ${lastMoveDate}`);
    }

    const fromStoreId = unit.currentStoreId;
    unit.currentStoreId = toStoreId;

    const movement = {
      id: generateId('mov'),
      unitId: unit.id,
      fromStoreId,
      toStoreId,
      movedDate,
      notes: String(notes || '').trim(),
      createdBy: this.getCurrentUser()?.id || null,
      createdByName: this.getCurrentUser()?.displayName || 'System',
      createdAt: new Date().toISOString(),
    };
    this.state.stockMovements.push(movement);

    this._logAudit('MOVE_UNIT', 'inventoryUnits', unit.id, { currentStoreId: fromStoreId }, { currentStoreId: toStoreId, movedDate });
    this._notify();
    return movement;
  }

  getUnitLastEventDate(unitId) {
    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    if (!unit) return '1970-01-01';
    let latest = unit.receivedDate;
    for (const m of this.state.stockMovements) {
      if (m.unitId === unitId && m.movedDate > latest) latest = m.movedDate;
    }
    return latest;
  }

  // --------------------------------------------------------------------------
  // 2. SALES, BARTER / TRADE-IN & PAYMENTS (Full CRUD)
  // --------------------------------------------------------------------------
  createSale({
    unitId,
    saleDate,
    customerName,
    customerPhone = '',
    salePrice,
    transactionType = 'Retail',
    platformId,
    notes = '',
    // Barter / Trade-in support
    isBarter = false,
    tradeIn = null,
    // Initial payment (optional)
    initialPaymentAmount = 0,
    paymentMethodId = null,
    paymentDate = null,
    targetAccountId = null,
    requiresSettlement = null,
    expectedSettlementDate = null,
    paymentReference = '',
    idempotencyKey = null,
  }) {
    this._assertDate(saleDate, 'Tanggal terjual');
    this._assertIntegerAmount(salePrice, 'Harga jual');
    this._assertIntegerAmount(initialPaymentAmount, 'Nominal pembayaran awal', { allowZero: true });

    if (idempotencyKey) {
      const existing = this.state.sales.find((s) => s.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const cleanCustomer = String(customerName || '').trim();
    if (!cleanCustomer) throw new Error('Nama pemesan wajib diisi');

    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    if (!unit) throw new Error('Unit tidak ditemukan');
    this._assertStoreAccess(unit.currentStoreId);

    if (unit.status !== 'AVAILABLE') {
      throw new Error('Hanya unit berstatus Siap Jual yang dapat dijual - unit ini sudah terjual atau belum siap jual');
    }
    if (this.state.sales.some((s) => s.unitId === unit.id && s.status === 'ACTIVE')) {
      throw new Error('Unit ini sudah memiliki transaksi penjualan aktif');
    }

    const minSaleDate = this.getUnitLastEventDate(unit.id);
    if (saleDate < minSaleDate) {
      throw new Error(`Tanggal terjual (${saleDate}) tidak boleh lebih awal dari tanggal masuk/perpindahan terakhir (${minSaleDate})`);
    }

    const platform = this.state.platforms.find((p) => p.id === platformId && p.isActive);
    if (!platform) throw new Error('Platform pembelian tidak valid atau nonaktif');

    // Pre-validate barter / trade-in BEFORE mutating state
    let tradeInValue = 0;
    let tradeInImei1 = '';
    let tradeInImei2 = '';
    let tradeInVariant = null;
    let tradeInStatus = 'NOT_READY';
    let tradeInBH = null;
    let storeTopUpAccount = null;

    if (isBarter) {
      if (!tradeIn) throw new Error('Data unit barter masuk wajib diisi');
      this._assertIntegerAmount(tradeIn.tradeInValue, 'Nilai taksiran barang barter masuk');
      tradeInValue = tradeIn.tradeInValue;
      const validated = this._validateUnitIMEIs(tradeIn.imei1, tradeIn.imei2 || '');
      tradeInImei1 = validated.imei1;
      tradeInImei2 = validated.imei2;
      tradeInVariant = this.ensureVariant({
        modelName: tradeIn.modelName,
        storage: tradeIn.storage,
        color: tradeIn.color,
      });
      tradeInStatus = UNSOLD_UNIT_STATUSES.includes(tradeIn.status) ? tradeIn.status : 'NOT_READY';
      tradeInBH =
        tradeIn.batteryHealth === '' || tradeIn.batteryHealth === null || tradeIn.batteryHealth === undefined
          ? null
          : Math.trunc(Number(tradeIn.batteryHealth));
      if (tradeInBH !== null && (tradeInBH < 0 || tradeInBH > 100)) {
        throw new Error('Battery health unit barter harus 0-100%');
      }
    }

    const customerDue = isBarter ? Math.max(0, salePrice - tradeInValue) : salePrice;
    const storeTopUpAmount = isBarter ? Math.max(0, tradeInValue - salePrice) : 0;
    const barterDirection = !isBarter
      ? 'NONE'
      : salePrice > tradeInValue
        ? 'CUSTOMER_TOPS_UP'
        : tradeInValue > salePrice
          ? 'STORE_TOPS_UP'
          : 'EVEN';

    if (storeTopUpAmount > 0) {
      storeTopUpAccount = this.state.accounts.find((a) => a.id === tradeIn?.storeTopUpAccountId && a.isActive);
      if (!storeTopUpAccount) {
        throw new Error('Pilih akun kas/rekening sumber untuk membayar selisih tambahan barter dari toko');
      }
      const bal = this.getAccountBalance(storeTopUpAccount.id);
      if (!this.state.business.allowNegativeCash && bal < storeTopUpAmount) {
        throw new Error(
          `Saldo ${storeTopUpAccount.name} tidak mencukupi untuk tambah barter (Tersedia: Rp${bal.toLocaleString('id-ID')}, Dibutuhkan: Rp${storeTopUpAmount.toLocaleString('id-ID')})`
        );
      }
    }

    if (initialPaymentAmount > customerDue) {
      throw new Error(
        isBarter
          ? `Nominal pembayaran awal tidak boleh melebihi sisa tambahan pelanggan (Rp${customerDue.toLocaleString('id-ID')})`
          : 'Nominal pembayaran awal tidak boleh melebihi harga jual'
      );
    }

    // Pre-validate initial payment BEFORE mutating state (atomic guarantee)
    let resolvedPending = false;
    let resolvedExpectedDate = null;
    let payMethod = null;
    let targetAccount = null;
    const payDate = paymentDate || saleDate;

    if (initialPaymentAmount > 0) {
      this._assertDate(payDate, 'Tanggal pembayaran');
      payMethod = this.state.paymentMethods.find((m) => m.id === paymentMethodId && m.isActive);
      if (!payMethod) throw new Error('Metode pembayaran wajib dipilih');

      const policy = this.resolveSettlementPolicy(platform.id, payMethod.id);
      resolvedPending = requiresSettlement !== null ? Boolean(requiresSettlement) : policy.requiresSettlement;

      if (resolvedPending) {
        resolvedExpectedDate = expectedSettlementDate || addDays(payDate, policy.settlementDays || 1);
        this._assertDate(resolvedExpectedDate, 'Estimasi tanggal cair');
        if (targetAccountId) {
          targetAccount = this.state.accounts.find((a) => a.id === targetAccountId && a.isActive) || null;
        }
      } else {
        targetAccount = this.state.accounts.find((a) => a.id === targetAccountId && a.isActive);
        if (!targetAccount) throw new Error('Akun penerima wajib dipilih untuk pembayaran langsung');
      }
    }

    this.state.sequences.sale = (this.state.sequences.sale || 0) + 1;
    const seqStr = String(this.state.sequences.sale).padStart(4, '0');
    const saleNumber = `${isBarter ? 'BT' : 'SL'}-${saleDate.replace(/-/g, '')}-${seqStr}`;
    const saleId = generateId('sal');

    // Create incoming barter unit if applicable
    let tradeInUnit = null;
    if (isBarter) {
      tradeInUnit = {
        id: generateId('unt'),
        receivedDate: saleDate,
        variantId: tradeInVariant.id,
        modelName: tradeInVariant.modelName,
        storage: tradeInVariant.storage,
        color: tradeInVariant.color,
        originType: String(tradeIn.originType || '').trim(),
        imei1: tradeInImei1,
        imei2: tradeInImei2,
        purchaseStoreId: unit.currentStoreId,
        currentStoreId: unit.currentStoreId,
        purchasePrice: tradeInValue,
        purchaseMethodId: null,
        purchaseAccountId: storeTopUpAccount?.id || null,
        supplierName: `Barter: ${cleanCustomer}`,
        purchaseInvoice: saleNumber,
        conditionGrade: String(tradeIn.conditionGrade || '').trim(),
        batteryHealth: tradeInBH,
        serialNumber: String(tradeIn.serialNumber || '').trim(),
        description: String(tradeIn.description || `Unit masuk dari barter ${saleNumber}`).trim(),
        photoDataUrl: sanitizeImageDataUrl(tradeIn.photoDataUrl),
        status: tradeInStatus,
        sourceSaleId: saleId,
        createdBy: this.getCurrentUser()?.id || null,
        createdAt: new Date().toISOString(),
      };
      this.state.inventoryUnits.push(tradeInUnit);
    }

    const sale = {
      id: saleId,
      saleNumber,
      unitId: unit.id,
      storeId: unit.currentStoreId,
      saleDate,
      customerName: cleanCustomer,
      customerPhone: String(customerPhone || '').trim(),
      salePrice,
      cogs: unit.purchasePrice,
      transactionType: isBarter ? 'Barter' : transactionType,
      platformId: platform.id,
      notes: String(notes || '').trim(),
      isBarter: Boolean(isBarter),
      barterDirection,
      tradeInUnitId: tradeInUnit?.id || null,
      tradeInValue,
      customerDue,
      storeTopUpAmount,
      storeTopUpAccountId: storeTopUpAccount?.id || null,
      status: 'ACTIVE',
      idempotencyKey,
      createdBy: this.getCurrentUser()?.id || null,
      createdByName: this.getCurrentUser()?.displayName || 'System',
      createdAt: new Date().toISOString(),
    };

    // Atomic state update: mark outgoing unit SOLD + post balanced Revenue, Inventory & COGS
    unit.status = 'SOLD';
    this.state.sales.push(sale);

    const saleLines = [];
    if (isBarter) {
      // Dr Inventory (incoming trade-in unit)
      saleLines.push({ coaCode: COA_CODES.INVENTORY, debit: tradeInValue, credit: 0, storeId: sale.storeId });
      // Dr Receivable if customer tops up
      if (customerDue > 0) {
        saleLines.push({ coaCode: COA_CODES.RECEIVABLE, debit: customerDue, credit: 0, storeId: sale.storeId });
      }
      // Cr Revenue (outgoing unit sale price)
      saleLines.push({ coaCode: COA_CODES.REVENUE, debit: 0, credit: salePrice, storeId: sale.storeId });
      // Cr Cash if store tops up cash to customer
      if (storeTopUpAmount > 0 && storeTopUpAccount) {
        const topUpCoa = this._ensureCashCoa(storeTopUpAccount);
        saleLines.push({ coaCode: topUpCoa, debit: 0, credit: storeTopUpAmount, storeId: sale.storeId });
      }
      // Dr COGS, Cr Inventory (outgoing unit cost)
      saleLines.push({ coaCode: COA_CODES.COGS, debit: unit.purchasePrice, credit: 0, storeId: sale.storeId });
      saleLines.push({ coaCode: COA_CODES.INVENTORY, debit: 0, credit: unit.purchasePrice, storeId: sale.storeId });
    } else {
      saleLines.push(
        { coaCode: COA_CODES.RECEIVABLE, debit: salePrice, credit: 0, storeId: sale.storeId },
        { coaCode: COA_CODES.REVENUE, debit: 0, credit: salePrice, storeId: sale.storeId },
        { coaCode: COA_CODES.COGS, debit: unit.purchasePrice, credit: 0, storeId: sale.storeId },
        { coaCode: COA_CODES.INVENTORY, debit: 0, credit: unit.purchasePrice, storeId: sale.storeId }
      );
    }

    this._postJournal({
      entryDate: saleDate,
      sourceType: 'SALE',
      sourceId: sale.id,
      description: isBarter
        ? `Barter ${saleNumber} - ${cleanCustomer} (${unit.modelName} ↔ ${tradeInUnit.modelName})`
        : `Penjualan ${saleNumber} - ${cleanCustomer} (${unit.modelName} ${unit.storage})`,
      idempotencyKey: idempotencyKey ? `jrn_sale_${idempotencyKey}` : null,
      lines: saleLines,
    });

    if (initialPaymentAmount > 0) {
      this._recordPaymentInternal({
        sale,
        methodId: payMethod.id,
        platformId: platform.id,
        targetAccount,
        paymentDate: payDate,
        grossAmount: initialPaymentAmount,
        requiresSettlement: resolvedPending,
        expectedSettlementDate: resolvedExpectedDate,
        reference: paymentReference,
        idempotencyKey: idempotencyKey ? `pay_init_${idempotencyKey}` : null,
      });
    }

    this._logAudit(isBarter ? 'CREATE_BARTER_SALE' : 'CREATE_SALE', 'sales', sale.id, null, {
      saleNumber,
      unitId: unit.id,
      imei1: unit.imei1,
      salePrice,
      isBarter,
      tradeInValue,
      storeTopUpAmount,
      initialPaymentAmount,
    });
    this._notify();
    return sale;
  }

  updateSale(saleId, patch) {
    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Transaksi penjualan tidak ditemukan');
    this._assertStoreAccess(sale.storeId);
    if (sale.status !== 'ACTIVE') throw new Error('Transaksi yang dibatalkan tidak dapat diedit');

    const before = { ...sale };
    if (patch.customerName !== undefined) {
      const clean = String(patch.customerName || '').trim();
      if (!clean) throw new Error('Nama pemesan wajib diisi');
      sale.customerName = clean;
    }
    if (patch.customerPhone !== undefined) sale.customerPhone = String(patch.customerPhone || '').trim();
    if (patch.notes !== undefined) sale.notes = String(patch.notes || '').trim();
    if (patch.transactionType !== undefined && !sale.isBarter) sale.transactionType = String(patch.transactionType || 'Retail');
    if (patch.platformId !== undefined) {
      const plt = this.state.platforms.find((p) => p.id === patch.platformId && p.isActive);
      if (!plt) throw new Error('Platform tidak valid');
      sale.platformId = plt.id;
    }

    const priceChanged = patch.salePrice !== undefined && patch.salePrice !== sale.salePrice;
    const dateChanged = patch.saleDate !== undefined && patch.saleDate !== sale.saleDate;

    if (dateChanged) {
      this._assertDate(patch.saleDate, 'Tanggal terjual');
      sale.saleDate = patch.saleDate;
    }

    if (priceChanged) {
      if (sale.isBarter) {
        throw new Error('Harga jual transaksi barter tidak diedit langsung - batalkan/hapus dan buat ulang agar nilai barter & kas tetap konsisten');
      }
      this._assertIntegerAmount(patch.salePrice, 'Harga jual');
      const summary = this.getSaleSummary(sale.id);
      if (patch.salePrice < summary.grossPaid) {
        throw new Error(`Harga jual baru tidak boleh lebih kecil dari total yang sudah dibayar (Rp${summary.grossPaid.toLocaleString('id-ID')})`);
      }
      sale.salePrice = patch.salePrice;
      sale.customerDue = patch.salePrice;
    }

    if (priceChanged || dateChanged) {
      const unit = this.state.inventoryUnits.find((u) => u.id === sale.unitId);
      const oldSaleJournal = this.state.journalEntries.find((j) => j.sourceId === sale.id && j.sourceType === 'SALE');
      if (oldSaleJournal && !sale.isBarter) {
        this._removeJournalsBySource(sale.id, 'SALE');
        this._postJournal({
          entryDate: sale.saleDate,
          sourceType: 'SALE',
          sourceId: sale.id,
          description: `Penjualan ${sale.saleNumber} - ${sale.customerName} (${unit?.modelName || ''} ${unit?.storage || ''})`,
          lines: [
            { coaCode: COA_CODES.RECEIVABLE, debit: sale.salePrice, credit: 0, storeId: sale.storeId },
            { coaCode: COA_CODES.REVENUE, debit: 0, credit: sale.salePrice, storeId: sale.storeId },
            { coaCode: COA_CODES.COGS, debit: sale.cogs, credit: 0, storeId: sale.storeId },
            { coaCode: COA_CODES.INVENTORY, debit: 0, credit: sale.cogs, storeId: sale.storeId },
          ],
        });
      } else if (oldSaleJournal && sale.isBarter && dateChanged) {
        oldSaleJournal.entryDate = sale.saleDate;
      }
    }

    this._logAudit('UPDATE_SALE', 'sales', sale.id, { customerName: before.customerName, customerPhone: before.customerPhone, salePrice: before.salePrice }, { customerName: sale.customerName, customerPhone: sale.customerPhone, salePrice: sale.salePrice });
    this._notify();
    return sale;
  }

  deleteSale(saleId) {
    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Transaksi penjualan tidak ditemukan');
    this._assertStoreAccess(sale.storeId);

    // If barter, ensure incoming trade-in unit hasn't been sold
    if (sale.isBarter && sale.tradeInUnitId) {
      const inUnit = this.state.inventoryUnits.find((u) => u.id === sale.tradeInUnitId);
      if (inUnit && (inUnit.status === 'SOLD' || this.state.sales.some((s) => s.unitId === inUnit.id && s.status === 'ACTIVE'))) {
        throw new Error('Unit hasil barter sudah terjual - hapus/batalkan penjualan unit hasil barter terlebih dahulu');
      }
      this.state.stockMovements = this.state.stockMovements.filter((m) => m.unitId !== sale.tradeInUnitId);
      this.state.inventoryUnits = this.state.inventoryUnits.filter((u) => u.id !== sale.tradeInUnitId);
    }

    // Remove linked payments, settlements, allocations, and journals
    const linkedPayments = this.state.payments.filter((p) => p.saleId === sale.id);
    for (const p of linkedPayments) {
      const allocs = this.state.settlementAllocations.filter((a) => a.paymentId === p.id);
      for (const al of allocs) {
        this._removeJournalsBySource(al.settlementId, 'SETTLEMENT');
        this.state.settlements = this.state.settlements.filter((st) => st.id !== al.settlementId);
      }
      this.state.settlementAllocations = this.state.settlementAllocations.filter((a) => a.paymentId !== p.id);
      this._removeJournalsBySource(p.id, ['PAYMENT_DIRECT', 'PAYMENT_PENDING']);
    }
    this.state.payments = this.state.payments.filter((p) => p.saleId !== sale.id);
    this._removeJournalsBySource(sale.id, ['SALE', 'SALE_REVERSAL']);

    // Restore outgoing unit to AVAILABLE
    const unit = this.state.inventoryUnits.find((u) => u.id === sale.unitId);
    if (unit) unit.status = 'AVAILABLE';

    this.state.sales = this.state.sales.filter((s) => s.id !== sale.id);
    this._logAudit('DELETE_SALE', 'sales', sale.id, { saleNumber: sale.saleNumber, salePrice: sale.salePrice }, null);
    this._notify();
  }

  _recordPaymentInternal({
    sale,
    methodId,
    platformId,
    targetAccount,
    paymentDate,
    grossAmount,
    requiresSettlement,
    expectedSettlementDate,
    reference = '',
    autoSettle = true,
    idempotencyKey = null,
  }) {
    this.state.sequences.payment = (this.state.sequences.payment || 0) + 1;
    const seqStr = String(this.state.sequences.payment).padStart(4, '0');
    const receiptNumber = `KWT-${paymentDate.replace(/-/g, '')}-${seqStr}`;

    const payment = {
      id: generateId('pay'),
      receiptNumber,
      saleId: sale.id,
      methodId,
      platformId,
      targetAccountId: targetAccount?.id || null,
      paymentDate,
      grossAmount,
      requiresSettlement: Boolean(requiresSettlement),
      expectedSettlementDate: requiresSettlement ? expectedSettlementDate : null,
      autoSettle: requiresSettlement ? Boolean(autoSettle) : false,
      status: requiresSettlement ? 'PENDING' : 'CLEARED',
      reference: String(reference || '').trim(),
      idempotencyKey,
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };
    this.state.payments.push(payment);

    if (requiresSettlement) {
      this._postJournal({
        entryDate: paymentDate,
        sourceType: 'PAYMENT_PENDING',
        sourceId: payment.id,
        description: `Pembayaran platform tertahan ${sale.saleNumber}`,
        idempotencyKey: idempotencyKey ? `jrn_${idempotencyKey}` : null,
        lines: [
          { coaCode: COA_CODES.PENDING_PLATFORM, debit: grossAmount, credit: 0, storeId: sale.storeId },
          { coaCode: COA_CODES.RECEIVABLE, debit: 0, credit: grossAmount, storeId: sale.storeId },
        ],
      });
    } else {
      const cashCoa = this._ensureCashCoa(targetAccount);
      this._postJournal({
        entryDate: paymentDate,
        sourceType: 'PAYMENT_DIRECT',
        sourceId: payment.id,
        description: `Pembayaran langsung ${sale.saleNumber} ke ${targetAccount.name}`,
        idempotencyKey: idempotencyKey ? `jrn_${idempotencyKey}` : null,
        lines: [
          { coaCode: cashCoa, debit: grossAmount, credit: 0, storeId: sale.storeId },
          { coaCode: COA_CODES.RECEIVABLE, debit: 0, credit: grossAmount, storeId: sale.storeId },
        ],
      });
    }

    return payment;
  }

  addPayment({
    saleId,
    paymentDate,
    grossAmount,
    methodId,
    platformId = null,
    targetAccountId = null,
    requiresSettlement = null,
    expectedSettlementDate = null,
    reference = '',
    autoSettle = true,
    idempotencyKey = null,
  }) {
    this._assertDate(paymentDate, 'Tanggal pembayaran');
    this._assertIntegerAmount(grossAmount, 'Nominal pembayaran');

    if (idempotencyKey) {
      const existing = this.state.payments.find((p) => p.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Transaksi penjualan tidak ditemukan');
    this._assertStoreAccess(sale.storeId);
    if (sale.status !== 'ACTIVE') throw new Error('Tidak dapat menambah pembayaran pada penjualan yang dibatalkan');

    const summary = this.getSaleSummary(sale.id);
    if (grossAmount > summary.receivable) {
      throw new Error(`Nominal pembayaran melebihi sisa piutang (Sisa: Rp${summary.receivable.toLocaleString('id-ID')})`);
    }

    const method = this.state.paymentMethods.find((m) => m.id === methodId && m.isActive);
    if (!method) throw new Error('Metode pembayaran tidak valid');

    const usePlatformId = platformId || sale.platformId;
    const policy = this.resolveSettlementPolicy(usePlatformId, method.id);
    const resolvedPending = requiresSettlement !== null ? Boolean(requiresSettlement) : policy.requiresSettlement;

    let targetAccount = null;
    let resolvedExpectedDate = null;
    if (resolvedPending) {
      resolvedExpectedDate = expectedSettlementDate || addDays(paymentDate, policy.settlementDays || 1);
      this._assertDate(resolvedExpectedDate, 'Estimasi tanggal cair');
      if (targetAccountId) {
        targetAccount = this.state.accounts.find((a) => a.id === targetAccountId && a.isActive) || null;
      }
    } else {
      targetAccount = this.state.accounts.find((a) => a.id === targetAccountId && a.isActive);
      if (!targetAccount) throw new Error('Akun penerima wajib dipilih untuk pembayaran langsung');
    }

    const payment = this._recordPaymentInternal({
      sale,
      methodId: method.id,
      platformId: usePlatformId,
      targetAccount,
      paymentDate,
      grossAmount,
      requiresSettlement: resolvedPending,
      expectedSettlementDate: resolvedExpectedDate,
      reference,
      autoSettle,
      idempotencyKey,
    });

    this._logAudit('ADD_PAYMENT', 'payments', payment.id, null, {
      saleNumber: sale.saleNumber,
      receiptNumber: payment.receiptNumber,
      grossAmount,
      status: payment.status,
    });
    this._notify();
    return payment;
  }

  updatePayment(paymentId, patch) {
    const payment = this.state.payments.find((p) => p.id === paymentId);
    if (!payment) throw new Error('Data pembayaran tidak ditemukan');
    const sale = this.state.sales.find((s) => s.id === payment.saleId);
    if (!sale) throw new Error('Transaksi penjualan terkait tidak ditemukan');
    this._assertStoreAccess(sale.storeId);
    if (sale.status !== 'ACTIVE' || payment.status === 'REVERSED') {
      throw new Error('Pembayaran yang sudah dibatalkan tidak dapat diedit');
    }

    const before = { ...payment };
    const nextDate = patch.paymentDate !== undefined ? patch.paymentDate : payment.paymentDate;
    const nextGross = patch.grossAmount !== undefined ? patch.grossAmount : payment.grossAmount;
    const nextMethodId = patch.methodId !== undefined ? patch.methodId : payment.methodId;
    const nextPending = patch.requiresSettlement !== undefined ? Boolean(patch.requiresSettlement) : payment.requiresSettlement;
    const nextAccId = patch.targetAccountId !== undefined ? patch.targetAccountId : payment.targetAccountId;
    const nextExpected = nextPending
      ? patch.expectedSettlementDate !== undefined
        ? patch.expectedSettlementDate
        : payment.expectedSettlementDate || addDays(nextDate, 1)
      : null;

    this._assertDate(nextDate, 'Tanggal pembayaran');
    this._assertIntegerAmount(nextGross, 'Nominal pembayaran');
    if (nextPending) this._assertDate(nextExpected, 'Estimasi tanggal cair');

    const method = this.state.paymentMethods.find((m) => m.id === nextMethodId && m.isActive);
    if (!method) throw new Error('Metode pembayaran tidak valid');

    const summary = this.getSaleSummary(sale.id);
    const maxAllowed = summary.receivable + payment.grossAmount;
    if (nextGross > maxAllowed) {
      throw new Error(`Nominal melebihi batas tagihan tersisa (Maks: Rp${maxAllowed.toLocaleString('id-ID')})`);
    }

    let targetAccount = null;
    if (nextPending) {
      targetAccount = nextAccId ? this.state.accounts.find((a) => a.id === nextAccId && a.isActive) || null : null;
    } else {
      targetAccount = this.state.accounts.find((a) => a.id === nextAccId && a.isActive);
      if (!targetAccount) throw new Error('Akun penerima wajib dipilih untuk pembayaran langsung');
    }

    // If payment was already settled as platform settlement, remove old settlement first
    const oldAllocs = this.state.settlementAllocations.filter((a) => a.paymentId === payment.id);
    for (const al of oldAllocs) {
      this._removeJournalsBySource(al.settlementId, 'SETTLEMENT');
      this.state.settlements = this.state.settlements.filter((st) => st.id !== al.settlementId);
    }
    this.state.settlementAllocations = this.state.settlementAllocations.filter((a) => a.paymentId !== payment.id);

    // Replace payment journal
    this._removeJournalsBySource(payment.id, ['PAYMENT_DIRECT', 'PAYMENT_PENDING']);

    payment.paymentDate = nextDate;
    payment.grossAmount = nextGross;
    payment.methodId = method.id;
    payment.targetAccountId = targetAccount?.id || null;
    payment.requiresSettlement = nextPending;
    payment.expectedSettlementDate = nextExpected;
    payment.status = nextPending ? 'PENDING' : 'CLEARED';
    payment.autoSettle = nextPending ? (patch.autoSettle !== undefined ? Boolean(patch.autoSettle) : true) : false;
    if (patch.reference !== undefined) payment.reference = String(patch.reference || '').trim();
    if (!nextPending) payment.actualSettlementDate = nextDate;
    else delete payment.actualSettlementDate;

    if (nextPending) {
      this._postJournal({
        entryDate: nextDate,
        sourceType: 'PAYMENT_PENDING',
        sourceId: payment.id,
        description: `Pembayaran platform tertahan ${sale.saleNumber}`,
        lines: [
          { coaCode: COA_CODES.PENDING_PLATFORM, debit: nextGross, credit: 0, storeId: sale.storeId },
          { coaCode: COA_CODES.RECEIVABLE, debit: 0, credit: nextGross, storeId: sale.storeId },
        ],
      });
    } else {
      const cashCoa = this._ensureCashCoa(targetAccount);
      this._postJournal({
        entryDate: nextDate,
        sourceType: 'PAYMENT_DIRECT',
        sourceId: payment.id,
        description: `Pembayaran langsung ${sale.saleNumber} ke ${targetAccount.name}`,
        lines: [
          { coaCode: cashCoa, debit: nextGross, credit: 0, storeId: sale.storeId },
          { coaCode: COA_CODES.RECEIVABLE, debit: 0, credit: nextGross, storeId: sale.storeId },
        ],
      });
    }

    this._logAudit('UPDATE_PAYMENT', 'payments', payment.id, { grossAmount: before.grossAmount, paymentDate: before.paymentDate }, { grossAmount: payment.grossAmount, paymentDate: payment.paymentDate });
    this._notify();
    return payment;
  }

  deletePayment(paymentId) {
    const payment = this.state.payments.find((p) => p.id === paymentId);
    if (!payment) throw new Error('Data pembayaran tidak ditemukan');
    const sale = this.state.sales.find((s) => s.id === payment.saleId);
    if (sale) this._assertStoreAccess(sale.storeId);

    const allocs = this.state.settlementAllocations.filter((a) => a.paymentId === payment.id);
    for (const al of allocs) {
      this._removeJournalsBySource(al.settlementId, 'SETTLEMENT');
      this.state.settlements = this.state.settlements.filter((st) => st.id !== al.settlementId);
    }
    this.state.settlementAllocations = this.state.settlementAllocations.filter((a) => a.paymentId !== payment.id);
    this._removeJournalsBySource(payment.id, ['PAYMENT_DIRECT', 'PAYMENT_PENDING']);
    this.state.payments = this.state.payments.filter((p) => p.id !== payment.id);

    this._logAudit('DELETE_PAYMENT', 'payments', payment.id, { saleId: payment.saleId, grossAmount: payment.grossAmount }, null);
    this._notify();
  }

  getSaleSummary(saleId) {
    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) return null;

    const activePayments = this.state.payments.filter((p) => p.saleId === saleId && p.status !== 'REVERSED');
    let grossPaid = 0;
    let pendingAmount = 0;
    let clearedNet = 0;
    let platformFee = 0;

    for (const p of activePayments) {
      grossPaid += p.grossAmount;
      if (p.status === 'PENDING') {
        pendingAmount += p.grossAmount;
      } else if (p.status === 'CLEARED') {
        if (p.requiresSettlement) {
          const allocs = this.state.settlementAllocations.filter((a) => a.paymentId === p.id);
          for (const al of allocs) {
            clearedNet += al.netAmount;
            platformFee += al.feeAmount;
          }
        } else {
          clearedNet += p.grossAmount;
        }
      }
    }

    const effectiveDue = sale.isBarter ? Math.max(0, sale.salePrice - (sale.tradeInValue || 0)) : sale.salePrice;
    const receivable = sale.status === 'ACTIVE' ? Math.max(0, effectiveDue - grossPaid) : 0;
    let paymentStatus = 'UNPAID';
    if (effectiveDue === 0 || grossPaid >= effectiveDue) paymentStatus = 'PAID';
    else if (grossPaid > 0) paymentStatus = 'PARTIAL';

    let settlementSummary = 'NONE';
    if (effectiveDue === 0 && activePayments.length === 0) settlementSummary = 'CLEARED';
    else if (activePayments.length === 0) settlementSummary = 'UNPAID';
    else if (pendingAmount > 0 && clearedNet > 0) settlementSummary = 'PARTIAL_PENDING';
    else if (pendingAmount > 0) settlementSummary = 'PENDING';
    else settlementSummary = 'CLEARED';

    return {
      sale,
      effectiveDue,
      grossPaid,
      receivable,
      pendingAmount,
      clearedNet,
      platformFee,
      grossProfit: sale.salePrice - sale.cogs,
      netProfitAfterFee: sale.salePrice - sale.cogs - platformFee,
      paymentStatus,
      settlementSummary,
      payments: activePayments,
    };
  }

  // --------------------------------------------------------------------------
  // 3. SETTLEMENTS: Auto-Settlement (today >= expectedDate) & Manual CRUD
  // --------------------------------------------------------------------------
  _postSettlementInternal({
    payment,
    account,
    receivedDate,
    netAmount,
    reference = '',
    isAutoSettled = false,
    confirmedByName = null,
    idempotencyKey = null,
  }) {
    const sale = this.state.sales.find((s) => s.id === payment.saleId);
    const feeAmount = payment.grossAmount - netAmount;

    const settlement = {
      id: generateId('stl'),
      accountId: account.id,
      receivedDate,
      reference: String(reference || '').trim(),
      isAutoSettled: Boolean(isAutoSettled),
      idempotencyKey,
      confirmedBy: isAutoSettled ? null : this.getCurrentUser()?.id || null,
      confirmedByName: confirmedByName || (isAutoSettled ? 'Sistem (Otomatis)' : this.getCurrentUser()?.displayName || 'System'),
      createdAt: new Date().toISOString(),
    };

    const allocation = {
      id: generateId('alc'),
      settlementId: settlement.id,
      paymentId: payment.id,
      grossAmount: payment.grossAmount,
      feeAmount,
      netAmount,
    };

    payment.status = 'CLEARED';
    payment.targetAccountId = account.id;
    payment.actualSettlementDate = receivedDate;

    this.state.settlements.push(settlement);
    this.state.settlementAllocations.push(allocation);

    const cashCoa = this._ensureCashCoa(account);
    const lines = [];
    if (netAmount > 0) {
      lines.push({ coaCode: cashCoa, debit: netAmount, credit: 0, storeId: sale?.storeId || null });
    }
    if (feeAmount > 0) {
      lines.push({ coaCode: COA_CODES.PLATFORM_FEE, debit: feeAmount, credit: 0, storeId: sale?.storeId || null });
    }
    lines.push({ coaCode: COA_CODES.PENDING_PLATFORM, debit: 0, credit: payment.grossAmount, storeId: sale?.storeId || null });

    this._postJournal({
      entryDate: receivedDate,
      sourceType: 'SETTLEMENT',
      sourceId: settlement.id,
      description: `${isAutoSettled ? 'Pencairan otomatis' : 'Pencairan dana'} ${sale?.saleNumber || payment.id} ke ${account.name}`,
      idempotencyKey: idempotencyKey ? `jrn_${idempotencyKey}` : null,
      lines,
    });

    return { settlement, allocation };
  }

  /**
   * Automatically settles any PENDING platform payments whose expectedSettlementDate <= asOfDate
   * into their planned target account (fallback: first active main_bank or first active account).
   */
  processAutoSettlements(asOfDate = todayWIB()) {
    this._assertDate(asOfDate, 'Tanggal proses pencairan otomatis');
    const settled = [];
    const fallbackAccount =
      this.state.accounts.find((a) => a.isActive && a.type === 'main_bank') ||
      this.state.accounts.find((a) => a.isActive) ||
      null;

    for (const payment of this.state.payments) {
      if (payment.status !== 'PENDING' || !payment.requiresSettlement) continue;
      if (payment.autoSettle === false) continue;
      if (!payment.expectedSettlementDate || payment.expectedSettlementDate > asOfDate) continue;

      const plannedAccount =
        (payment.targetAccountId && this.state.accounts.find((a) => a.id === payment.targetAccountId && a.isActive)) ||
        fallbackAccount;
      if (!plannedAccount) continue;

      const idempKey = `auto_stl_${payment.id}`;
      if (this.state.settlements.some((s) => s.idempotencyKey === idempKey)) continue;

      const { settlement } = this._postSettlementInternal({
        payment,
        account: plannedAccount,
        receivedDate: payment.expectedSettlementDate,
        netAmount: payment.grossAmount,
        reference: 'AUTO-CAIR',
        isAutoSettled: true,
        idempotencyKey: idempKey,
      });

      this._logAudit('AUTO_SETTLEMENT', 'settlements', settlement.id, { status: 'PENDING' }, {
        paymentId: payment.id,
        grossAmount: payment.grossAmount,
        netAmount: payment.grossAmount,
        accountId: plannedAccount.id,
        receivedDate: payment.expectedSettlementDate,
      });
      settled.push(settlement);
    }

    if (settled.length > 0) {
      this._notify();
    }
    return settled;
  }

  confirmSettlement({
    paymentId,
    receivedDate,
    netAmount,
    accountId,
    verifiedCheckbox,
    reference = '',
    idempotencyKey = null,
  }) {
    this._assertPermission('confirmSettlement', 'Anda tidak memiliki izin mengonfirmasi pencairan dana');
    if (verifiedCheckbox !== true) {
      throw new Error('Konfirmasi ditolak: wajib mencentang bahwa dana benar-benar sudah masuk ke akun tujuan');
    }
    this._assertDate(receivedDate, 'Tanggal dana diterima');
    this._assertIntegerAmount(netAmount, 'Nominal bersih diterima', { allowZero: true });

    if (idempotencyKey) {
      const existing = this.state.settlements.find((s) => s.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const payment = this.state.payments.find((p) => p.id === paymentId);
    if (!payment) throw new Error('Data pembayaran tidak ditemukan');
    if (payment.status !== 'PENDING') {
      throw new Error('Pembayaran ini bukan status PENDING (mungkin sudah dicairkan atau dibatalkan)');
    }
    if (netAmount > payment.grossAmount) {
      throw new Error('Nominal bersih tidak boleh melebihi nominal bruto pembayaran');
    }

    const account = this.state.accounts.find((a) => a.id === accountId && a.isActive);
    if (!account) throw new Error('Akun penerima pencairan tidak valid atau nonaktif');

    const { settlement, allocation } = this._postSettlementInternal({
      payment,
      account,
      receivedDate,
      netAmount,
      reference,
      isAutoSettled: false,
      idempotencyKey,
    });

    this._logAudit('CONFIRM_SETTLEMENT', 'settlements', settlement.id, { status: 'PENDING' }, {
      paymentId: payment.id,
      grossAmount: payment.grossAmount,
      netAmount,
      feeAmount: allocation.feeAmount,
      accountId: account.id,
    });
    this._notify();
    return settlement;
  }

  updateSettlement(settlementId, { receivedDate, netAmount, accountId, reference }) {
    this._assertPermission('confirmSettlement', 'Anda tidak memiliki izin mengubah data pencairan');
    const settlement = this.state.settlements.find((s) => s.id === settlementId);
    if (!settlement) throw new Error('Data pencairan tidak ditemukan');
    const alloc = this.state.settlementAllocations.find((a) => a.settlementId === settlementId);
    if (!alloc) throw new Error('Alokasi pencairan tidak ditemukan');
    const payment = this.state.payments.find((p) => p.id === alloc.paymentId);
    if (!payment) throw new Error('Pembayaran terkait tidak ditemukan');
    const sale = this.state.sales.find((s) => s.id === payment.saleId);

    const nextDate = receivedDate !== undefined ? receivedDate : settlement.receivedDate;
    const nextNet = netAmount !== undefined ? netAmount : alloc.netAmount;
    const nextAccId = accountId !== undefined ? accountId : settlement.accountId;

    this._assertDate(nextDate, 'Tanggal cair');
    this._assertIntegerAmount(nextNet, 'Nominal bersih diterima', { allowZero: true });
    if (nextNet > payment.grossAmount) {
      throw new Error('Nominal bersih tidak boleh melebihi nominal bruto');
    }
    const account = this.state.accounts.find((a) => a.id === nextAccId && a.isActive);
    if (!account) throw new Error('Akun penerima tidak valid atau nonaktif');

    const before = { receivedDate: settlement.receivedDate, netAmount: alloc.netAmount, feeAmount: alloc.feeAmount, accountId: settlement.accountId };
    const nextFee = payment.grossAmount - nextNet;

    settlement.receivedDate = nextDate;
    settlement.accountId = account.id;
    if (reference !== undefined) settlement.reference = String(reference || '').trim();
    alloc.netAmount = nextNet;
    alloc.feeAmount = nextFee;
    payment.targetAccountId = account.id;
    payment.actualSettlementDate = nextDate;

    this._removeJournalsBySource(settlement.id, 'SETTLEMENT');
    const cashCoa = this._ensureCashCoa(account);
    const lines = [];
    if (nextNet > 0) lines.push({ coaCode: cashCoa, debit: nextNet, credit: 0, storeId: sale?.storeId || null });
    if (nextFee > 0) lines.push({ coaCode: COA_CODES.PLATFORM_FEE, debit: nextFee, credit: 0, storeId: sale?.storeId || null });
    lines.push({ coaCode: COA_CODES.PENDING_PLATFORM, debit: 0, credit: payment.grossAmount, storeId: sale?.storeId || null });

    this._postJournal({
      entryDate: nextDate,
      sourceType: 'SETTLEMENT',
      sourceId: settlement.id,
      description: `Pencairan dana ${sale?.saleNumber || payment.id} ke ${account.name}`,
      lines,
    });

    this._logAudit('UPDATE_SETTLEMENT', 'settlements', settlement.id, before, { receivedDate: nextDate, netAmount: nextNet, feeAmount: nextFee, accountId: account.id });
    this._notify();
    return settlement;
  }

  revertSettlement(settlementId) {
    this._assertPermission('confirmSettlement', 'Anda tidak memiliki izin membatalkan pencairan');
    const settlement = this.state.settlements.find((s) => s.id === settlementId);
    if (!settlement) throw new Error('Data pencairan tidak ditemukan');
    const alloc = this.state.settlementAllocations.find((a) => a.settlementId === settlementId);
    const payment = alloc ? this.state.payments.find((p) => p.id === alloc.paymentId) : null;

    this._removeJournalsBySource(settlement.id, 'SETTLEMENT');
    this.state.settlementAllocations = this.state.settlementAllocations.filter((a) => a.settlementId !== settlementId);
    this.state.settlements = this.state.settlements.filter((s) => s.id !== settlementId);

    if (payment && payment.status === 'CLEARED') {
      payment.status = 'PENDING';
      payment.autoSettle = false; // prevent immediate re-auto-settle until user confirms or edits date
      delete payment.actualSettlementDate;
    }

    this._logAudit('REVERT_SETTLEMENT', 'settlements', settlementId, settlement, null);
    this._notify();
  }

  // --------------------------------------------------------------------------
  // 4. SALE REVERSAL / RETURN (Non-Destructive Reversing Journal)
  // --------------------------------------------------------------------------
  reverseSale({
    saleId,
    reversalDate = todayWIB(),
    reason,
    returnToStock = true,
    refundAccountId = null,
    refundFeeFromPlatform = false,
  }) {
    this._assertDate(reversalDate, 'Tanggal pembatalan/retur');
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new Error('Alasan pembatalan/retur wajib diisi');

    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Transaksi penjualan tidak ditemukan');
    this._assertStoreAccess(sale.storeId);
    if (sale.status !== 'ACTIVE') throw new Error('Transaksi ini sudah dibatalkan sebelumnya');

    const unit = this.state.inventoryUnits.find((u) => u.id === sale.unitId);
    const activePayments = this.state.payments.filter((p) => p.saleId === sale.id && p.status !== 'REVERSED');

    // If barter, verify trade-in unit hasn't been sold
    let tradeInUnit = null;
    if (sale.isBarter && sale.tradeInUnitId) {
      tradeInUnit = this.state.inventoryUnits.find((u) => u.id === sale.tradeInUnitId);
      if (tradeInUnit && (tradeInUnit.status === 'SOLD' || this.state.sales.some((s) => s.unitId === tradeInUnit.id && s.status === 'ACTIVE'))) {
        throw new Error('Unit barter masuk sudah terjual - batalkan penjualan unit tersebut terlebih dahulu');
      }
    }

    // Calculate total cleared net cash that needs refunding
    let totalClearedNet = 0;
    let totalClearedFee = 0;
    let totalPendingGross = 0;

    for (const p of activePayments) {
      if (p.status === 'PENDING') {
        totalPendingGross += p.grossAmount;
      } else if (p.status === 'CLEARED') {
        if (p.requiresSettlement) {
          const allocs = this.state.settlementAllocations.filter((a) => a.paymentId === p.id);
          for (const a of allocs) {
            totalClearedNet += a.netAmount;
            totalClearedFee += a.feeAmount;
          }
        } else {
          totalClearedNet += p.grossAmount;
        }
      }
    }

    let refundAccount = null;
    if (totalClearedNet > 0 || (sale.isBarter && (sale.storeTopUpAmount || 0) > 0)) {
      refundAccount = this.state.accounts.find((a) => a.id === (refundAccountId || sale.storeTopUpAccountId) && a.isActive);
      if (!refundAccount) {
        throw new Error('Pilih akun kas/rekening pengembalian dana');
      }
      if (totalClearedNet > 0) {
        const bal = this.getAccountBalance(refundAccount.id);
        if (!this.state.business.allowNegativeCash && bal < totalClearedNet) {
          throw new Error(`Saldo ${refundAccount.name} tidak mencukupi untuk pengembalian dana`);
        }
      }
    }

    // Build balanced reversal journal lines
    const lines = [
      // Reverse Revenue
      { coaCode: COA_CODES.REVENUE, debit: sale.salePrice, credit: 0, storeId: sale.storeId },
    ];

    if (sale.isBarter) {
      const effectiveDue = Math.max(0, sale.salePrice - (sale.tradeInValue || 0));
      if (effectiveDue > 0) {
        lines.push({ coaCode: COA_CODES.RECEIVABLE, debit: 0, credit: effectiveDue, storeId: sale.storeId });
      }
      if ((sale.tradeInValue || 0) > 0) {
        lines.push({ coaCode: COA_CODES.INVENTORY, debit: 0, credit: sale.tradeInValue, storeId: sale.storeId });
      }
      if ((sale.storeTopUpAmount || 0) > 0 && refundAccount) {
        const cashCoa = this._ensureCashCoa(refundAccount);
        lines.push({ coaCode: cashCoa, debit: sale.storeTopUpAmount, credit: 0, storeId: sale.storeId });
      }
      if (tradeInUnit) {
        tradeInUnit.status = 'RETURNED_DAMAGED';
      }
    } else {
      lines.push({ coaCode: COA_CODES.RECEIVABLE, debit: 0, credit: sale.salePrice, storeId: sale.storeId });
    }

    // If unit is physically returned and inspected, restore Inventory & reverse COGS
    if (returnToStock) {
      lines.push({ coaCode: COA_CODES.INVENTORY, debit: sale.cogs, credit: 0, storeId: sale.storeId });
      lines.push({ coaCode: COA_CODES.COGS, debit: 0, credit: sale.cogs, storeId: sale.storeId });
      if (unit) unit.status = 'AVAILABLE';
    } else if (unit) {
      unit.status = 'RETURNED_DAMAGED';
    }

    // Reverse pending platform payments
    if (totalPendingGross > 0) {
      lines.push({ coaCode: COA_CODES.RECEIVABLE, debit: totalPendingGross, credit: 0, storeId: sale.storeId });
      lines.push({ coaCode: COA_CODES.PENDING_PLATFORM, debit: 0, credit: totalPendingGross, storeId: sale.storeId });
    }

    // Refund cleared cash payments
    if (totalClearedNet > 0) {
      const cashCoa = this._ensureCashCoa(refundAccount);
      const totalSettledGross = totalClearedNet + totalClearedFee;
      lines.push({ coaCode: COA_CODES.RECEIVABLE, debit: totalSettledGross, credit: 0, storeId: sale.storeId });
      lines.push({ coaCode: cashCoa, debit: 0, credit: totalClearedNet, storeId: sale.storeId });
      if (totalClearedFee > 0) {
        if (refundFeeFromPlatform) {
          lines.push({ coaCode: COA_CODES.PLATFORM_FEE, debit: 0, credit: totalClearedFee, storeId: sale.storeId });
        } else {
          // Business absorbs unrefunded fee while refunding full gross to customer -> credit cash extra or leave fee as expense
          // Keep accounting clean: customer refunded net + unrefunded fee if paid out, OR if customer only refunded net, credit platform fee offset
          lines.push({ coaCode: COA_CODES.PLATFORM_FEE, debit: 0, credit: totalClearedFee, storeId: sale.storeId });
        }
      }
    }

    for (const p of activePayments) {
      p.status = 'REVERSED';
    }

    sale.status = 'REVERSED';
    sale.reversalDate = reversalDate;
    sale.reversalReason = cleanReason;
    sale.reversedBy = this.getCurrentUser()?.id || null;
    sale.reversedByName = this.getCurrentUser()?.displayName || 'System';

    this._postJournal({
      entryDate: reversalDate,
      sourceType: 'SALE_REVERSAL',
      sourceId: sale.id,
      description: `Pembatalan/Retur ${sale.saleNumber}: ${cleanReason}`,
      lines,
    });

    this._logAudit('REVERSE_SALE', 'sales', sale.id, { status: 'ACTIVE' }, {
      status: 'REVERSED',
      returnToStock,
      reason: cleanReason,
      refundedCash: totalClearedNet,
    });
    this._notify();
    return sale;
  }

  // --------------------------------------------------------------------------
  // 5. OPERATIONAL EXPENSES
  // --------------------------------------------------------------------------
  recordExpense({ storeId = null, categoryId, accountId, expenseDate, amount, notes = '', attachmentName = '', idempotencyKey = null }) {
    this._assertPermission('manageExpenses', 'Anda tidak memiliki izin mencatat pengeluaran');
    if (storeId) this._assertStoreAccess(storeId);
    this._assertDate(expenseDate, 'Tanggal pengeluaran');
    this._assertIntegerAmount(amount, 'Nominal pengeluaran');

    if (idempotencyKey) {
      const existing = this.state.expenses.find((e) => e.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const category = this.state.expenseCategories.find((c) => c.id === categoryId && c.isActive);
    if (!category) throw new Error('Kategori pengeluaran tidak valid atau nonaktif');

    const account = this.state.accounts.find((a) => a.id === accountId && a.isActive);
    if (!account) throw new Error('Akun pembayaran tidak valid atau nonaktif');

    const bal = this.getAccountBalance(account.id);
    if (!this.state.business.allowNegativeCash && bal < amount) {
      throw new Error(`Saldo ${account.name} tidak mencukupi (Tersedia: Rp${bal.toLocaleString('id-ID')})`);
    }

    const expense = {
      id: generateId('exp'),
      storeId: storeId || null,
      categoryId: category.id,
      accountId: account.id,
      expenseDate,
      amount,
      notes: String(notes || '').trim(),
      attachmentName: String(attachmentName || '').trim(),
      status: 'ACTIVE',
      idempotencyKey,
      createdBy: this.getCurrentUser()?.id || null,
      createdByName: this.getCurrentUser()?.displayName || 'System',
      createdAt: new Date().toISOString(),
    };

    const cashCoa = this._ensureCashCoa(account);
    this._postJournal({
      entryDate: expenseDate,
      sourceType: 'EXPENSE',
      sourceId: expense.id,
      description: `Pengeluaran ${category.name}${expense.notes ? ': ' + expense.notes : ''}`,
      idempotencyKey: idempotencyKey ? `jrn_${idempotencyKey}` : null,
      lines: [
        { coaCode: COA_CODES.OPERATING_EXPENSE, debit: amount, credit: 0, storeId: expense.storeId, categoryId: category.id },
        { coaCode: cashCoa, debit: 0, credit: amount, storeId: expense.storeId },
      ],
    });

    this.state.expenses.push(expense);
    this._logAudit('RECORD_EXPENSE', 'expenses', expense.id, null, { category: category.name, amount, accountId: account.id });
    this._notify();
    return expense;
  }

  updateExpense(expenseId, patch) {
    this._assertPermission('manageExpenses', 'Anda tidak memiliki izin mengubah pengeluaran');
    const expense = this.state.expenses.find((e) => e.id === expenseId && e.status === 'ACTIVE');
    if (!expense) throw new Error('Data pengeluaran tidak ditemukan');
    if (expense.storeId) this._assertStoreAccess(expense.storeId);

    const nextDate = patch.expenseDate !== undefined ? patch.expenseDate : expense.expenseDate;
    const nextStoreId = patch.storeId !== undefined ? patch.storeId || null : expense.storeId;
    const nextCatId = patch.categoryId !== undefined ? patch.categoryId : expense.categoryId;
    const nextAccId = patch.accountId !== undefined ? patch.accountId : expense.accountId;
    const nextAmt = patch.amount !== undefined ? patch.amount : expense.amount;
    const nextNotes = patch.notes !== undefined ? String(patch.notes || '').trim() : expense.notes;
    const nextRef = patch.attachmentName !== undefined ? String(patch.attachmentName || '').trim() : expense.attachmentName;

    if (nextStoreId) this._assertStoreAccess(nextStoreId);
    this._assertDate(nextDate, 'Tanggal pengeluaran');
    this._assertIntegerAmount(nextAmt, 'Nominal pengeluaran');

    const category = this.state.expenseCategories.find((c) => c.id === nextCatId && c.isActive);
    if (!category) throw new Error('Kategori pengeluaran tidak valid atau nonaktif');
    const account = this.state.accounts.find((a) => a.id === nextAccId && a.isActive);
    if (!account) throw new Error('Akun pembayaran tidak valid atau nonaktif');

    const before = { ...expense };
    const oldJournals = this.state.journalEntries.filter((j) => j.sourceId === expense.id && j.sourceType === 'EXPENSE');
    this._removeJournalsBySource(expense.id, 'EXPENSE');

    const bal = this.getAccountBalance(account.id);
    if (!this.state.business.allowNegativeCash && bal < nextAmt) {
      this.state.journalEntries.push(...oldJournals);
      throw new Error(`Saldo ${account.name} tidak mencukupi (Tersedia: Rp${bal.toLocaleString('id-ID')})`);
    }

    expense.expenseDate = nextDate;
    expense.storeId = nextStoreId;
    expense.categoryId = category.id;
    expense.accountId = account.id;
    expense.amount = nextAmt;
    expense.notes = nextNotes;
    expense.attachmentName = nextRef;

    const cashCoa = this._ensureCashCoa(account);
    this._postJournal({
      entryDate: nextDate,
      sourceType: 'EXPENSE',
      sourceId: expense.id,
      description: `Pengeluaran ${category.name}${nextNotes ? ': ' + nextNotes : ''}`,
      lines: [
        { coaCode: COA_CODES.OPERATING_EXPENSE, debit: nextAmt, credit: 0, storeId: nextStoreId, categoryId: category.id },
        { coaCode: cashCoa, debit: 0, credit: nextAmt, storeId: nextStoreId },
      ],
    });

    this._logAudit('UPDATE_EXPENSE', 'expenses', expense.id, before, { ...expense });
    this._notify();
    return expense;
  }

  deleteExpense(expenseId) {
    this._assertPermission('manageExpenses', 'Anda tidak memiliki izin menghapus pengeluaran');
    const expense = this.state.expenses.find((e) => e.id === expenseId);
    if (!expense) throw new Error('Data pengeluaran tidak ditemukan');
    if (expense.storeId) this._assertStoreAccess(expense.storeId);

    this._removeJournalsBySource(expense.id, 'EXPENSE');
    this.state.expenses = this.state.expenses.filter((e) => e.id !== expenseId);
    this._logAudit('DELETE_EXPENSE', 'expenses', expenseId, expense, null);
    this._notify();
  }

  // --------------------------------------------------------------------------
  // 6. INTERNAL BALANCE TRANSFER (Zero Revenue / Consolidated Cash Impact)
  // --------------------------------------------------------------------------
  transferBalance({
    sourceAccountId,
    destinationAccountId,
    transferDate,
    amount,
    fee = 0,
    reference = '',
    notes = '',
    idempotencyKey = null,
  }) {
    this._assertPermission('transferBalance', 'Anda tidak memiliki izin melakukan mutasi saldo antar akun');
    this._assertDate(transferDate, 'Tanggal transfer');
    this._assertIntegerAmount(amount, 'Nominal transfer');
    this._assertIntegerAmount(fee, 'Biaya transfer', { allowZero: true });

    if (sourceAccountId === destinationAccountId) {
      throw new Error('Akun asal dan akun tujuan wajib berbeda');
    }

    if (idempotencyKey) {
      const existing = this.state.transfers.find((t) => t.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const src = this.state.accounts.find((a) => a.id === sourceAccountId && a.isActive);
    const dst = this.state.accounts.find((a) => a.id === destinationAccountId && a.isActive);
    if (!src || !dst) throw new Error('Akun asal atau tujuan tidak valid atau nonaktif');

    const totalDeduct = amount + fee;
    const srcBal = this.getAccountBalance(src.id);
    if (!this.state.business.allowNegativeCash && srcBal < totalDeduct) {
      throw new Error(
        `Saldo tersedia ${src.name} tidak mencukupi (Tersedia: Rp${srcBal.toLocaleString('id-ID')}, Dibutuhkan: Rp${totalDeduct.toLocaleString('id-ID')}). Dana pending tidak dapat ditransfer.`
      );
    }

    const transfer = {
      id: generateId('trf'),
      sourceAccountId: src.id,
      destinationAccountId: dst.id,
      transferDate,
      amount,
      fee,
      reference: String(reference || '').trim(),
      notes: String(notes || '').trim(),
      status: 'ACTIVE',
      idempotencyKey,
      createdBy: this.getCurrentUser()?.id || null,
      createdByName: this.getCurrentUser()?.displayName || 'System',
      createdAt: new Date().toISOString(),
    };

    const srcCoa = this._ensureCashCoa(src);
    const dstCoa = this._ensureCashCoa(dst);
    const lines = [
      { coaCode: dstCoa, debit: amount, credit: 0, storeId: dst.storeId },
      { coaCode: srcCoa, debit: 0, credit: totalDeduct, storeId: src.storeId },
    ];
    if (fee > 0) {
      lines.push({ coaCode: COA_CODES.TRANSFER_FEE, debit: fee, credit: 0, storeId: src.storeId });
    }

    this._postJournal({
      entryDate: transferDate,
      sourceType: 'TRANSFER',
      sourceId: transfer.id,
      description: `Transfer ${src.name} -> ${dst.name}${transfer.notes ? ': ' + transfer.notes : ''}`,
      idempotencyKey: idempotencyKey ? `jrn_${idempotencyKey}` : null,
      lines,
    });

    this.state.transfers.push(transfer);
    this._logAudit('TRANSFER_BALANCE', 'transfers', transfer.id, null, {
      from: src.name,
      to: dst.name,
      amount,
      fee,
    });
    this._notify();
    return transfer;
  }

  updateTransfer(transferId, patch) {
    this._assertPermission('transferBalance', 'Anda tidak memiliki izin mengubah mutasi saldo');
    const transfer = this.state.transfers.find((t) => t.id === transferId);
    if (!transfer) throw new Error('Data transfer tidak ditemukan');

    const nextSrcId = patch.sourceAccountId !== undefined ? patch.sourceAccountId : transfer.sourceAccountId;
    const nextDstId = patch.destinationAccountId !== undefined ? patch.destinationAccountId : transfer.destinationAccountId;
    const nextDate = patch.transferDate !== undefined ? patch.transferDate : transfer.transferDate;
    const nextAmt = patch.amount !== undefined ? patch.amount : transfer.amount;
    const nextFee = patch.fee !== undefined ? patch.fee : transfer.fee;
    const nextRef = patch.reference !== undefined ? String(patch.reference || '').trim() : transfer.reference;
    const nextNotes = patch.notes !== undefined ? String(patch.notes || '').trim() : transfer.notes;

    this._assertDate(nextDate, 'Tanggal transfer');
    this._assertIntegerAmount(nextAmt, 'Nominal transfer');
    this._assertIntegerAmount(nextFee, 'Biaya transfer', { allowZero: true });
    if (nextSrcId === nextDstId) throw new Error('Akun asal dan akun tujuan wajib berbeda');

    const src = this.state.accounts.find((a) => a.id === nextSrcId && a.isActive);
    const dst = this.state.accounts.find((a) => a.id === nextDstId && a.isActive);
    if (!src || !dst) throw new Error('Akun asal atau tujuan tidak valid atau nonaktif');

    const before = { ...transfer };
    const oldJournals = this.state.journalEntries.filter((j) => j.sourceId === transfer.id && j.sourceType === 'TRANSFER');
    this._removeJournalsBySource(transfer.id, 'TRANSFER');

    const totalDeduct = nextAmt + nextFee;
    const srcBal = this.getAccountBalance(src.id);
    if (!this.state.business.allowNegativeCash && srcBal < totalDeduct) {
      this.state.journalEntries.push(...oldJournals);
      throw new Error(`Saldo ${src.name} tidak mencukupi (Tersedia: Rp${srcBal.toLocaleString('id-ID')})`);
    }

    transfer.sourceAccountId = src.id;
    transfer.destinationAccountId = dst.id;
    transfer.transferDate = nextDate;
    transfer.amount = nextAmt;
    transfer.fee = nextFee;
    transfer.reference = nextRef;
    transfer.notes = nextNotes;

    const srcCoa = this._ensureCashCoa(src);
    const dstCoa = this._ensureCashCoa(dst);
    const lines = [
      { coaCode: dstCoa, debit: nextAmt, credit: 0, storeId: dst.storeId },
      { coaCode: srcCoa, debit: 0, credit: totalDeduct, storeId: src.storeId },
    ];
    if (nextFee > 0) {
      lines.push({ coaCode: COA_CODES.TRANSFER_FEE, debit: nextFee, credit: 0, storeId: src.storeId });
    }

    this._postJournal({
      entryDate: nextDate,
      sourceType: 'TRANSFER',
      sourceId: transfer.id,
      description: `Transfer ${src.name} -> ${dst.name}${nextNotes ? ': ' + nextNotes : ''}`,
      lines,
    });

    this._logAudit('UPDATE_TRANSFER', 'transfers', transfer.id, before, { ...transfer });
    this._notify();
    return transfer;
  }

  deleteTransfer(transferId) {
    this._assertPermission('transferBalance', 'Anda tidak memiliki izin menghapus mutasi saldo');
    const transfer = this.state.transfers.find((t) => t.id === transferId);
    if (!transfer) throw new Error('Data transfer tidak ditemukan');
    this._removeJournalsBySource(transfer.id, 'TRANSFER');
    this.state.transfers = this.state.transfers.filter((t) => t.id !== transferId);
    this._logAudit('DELETE_TRANSFER', 'transfers', transferId, transfer, null);
    this._notify();
  }

  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // 7. CAPITAL INJECTION, DRAWING (PRIVE), STORE LOANS & BALANCE ADJUSTMENTS
  // --------------------------------------------------------------------------
  getLoanSummary(asOfDate = null) {
    const txs = (this.state.capitalTransactions || []).filter(
      (c) => !asOfDate || (c.txDate && c.txDate <= asOfDate)
    );
    let totalBorrowed = 0;
    let totalRepaidRaw = 0;
    let loanCount = 0;
    let repaymentCount = 0;

    for (const c of txs) {
      if (c.txType === 'DRAWING' && c.isLoan) {
        totalBorrowed += c.amount || 0;
        loanCount += 1;
      } else if (c.txType === 'INJECTION' && c.isLoanRepayment) {
        const applied =
          typeof c.loanRepaymentAmount === 'number' && c.loanRepaymentAmount >= 0
            ? c.loanRepaymentAmount
            : c.amount || 0;
        totalRepaidRaw += applied;
        repaymentCount += 1;
      }
    }

    const totalRepaid = Math.min(totalBorrowed, totalRepaidRaw);
    const remainingLoan = Math.max(0, totalBorrowed - totalRepaidRaw);
    const progressPct = totalBorrowed > 0 ? Math.min(100, Math.round((totalRepaid / totalBorrowed) * 100)) : 0;

    return {
      totalBorrowed,
      totalRepaid,
      remainingLoan,
      loanCount,
      repaymentCount,
      progressPct,
    };
  }

  recordCapitalTransaction({
    accountId,
    txType,
    txDate,
    amount,
    notes = '',
    isLoan = false,
    borrowerName = '',
    isLoanRepayment = false,
  }) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat mencatat transaksi modal/penyesuaian');
    this._assertDate(txDate, 'Tanggal transaksi');
    this._assertIntegerAmount(amount, 'Nominal');

    const account = this.state.accounts.find((a) => a.id === accountId && a.isActive);
    if (!account) throw new Error('Akun kas/rekening tidak valid');

    const cleanNotes = String(notes || '').trim();
    const cleanBorrower = String(borrowerName || '').trim();
    if (txType === 'ADJUSTMENT_IN' || txType === 'ADJUSTMENT_OUT') {
      if (!cleanNotes) throw new Error('Alasan penyesuaian saldo wajib diisi');
    }

    const loanSummaryBefore = this.getLoanSummary();
    const effectiveIsLoan = txType === 'DRAWING' && Boolean(isLoan);
    let effectiveIsLoanRepayment = txType === 'INJECTION' && Boolean(isLoanRepayment);

    if (txType === 'INJECTION' && loanSummaryBefore.remainingLoan > 0 && !effectiveIsLoanRepayment) {
      throw new Error(
        `Masih ada sisa pinjaman ke saldo toko sebesar Rp${loanSummaryBefore.remainingLoan.toLocaleString('id-ID')}. Wajib ceklis "Balikin Pinjaman" saat menyetor modal.`
      );
    }

    const isOut = txType === 'DRAWING' || txType === 'ADJUSTMENT_OUT';
    if (isOut) {
      const bal = this.getAccountBalance(account.id);
      if (!this.state.business.allowNegativeCash && bal < amount) {
        throw new Error(`Saldo ${account.name} tidak mencukupi`);
      }
    }

    let loanRepaymentAmount = 0;
    let extraCapitalAmount = 0;
    if (txType === 'INJECTION') {
      if (effectiveIsLoanRepayment && loanSummaryBefore.remainingLoan > 0) {
        loanRepaymentAmount = Math.min(amount, loanSummaryBefore.remainingLoan);
        extraCapitalAmount = amount - loanRepaymentAmount;
      } else {
        effectiveIsLoanRepayment = false;
        extraCapitalAmount = amount;
      }
    }

    const tx = {
      id: generateId('cap'),
      accountId: account.id,
      txType, // 'INJECTION' | 'DRAWING' | 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT'
      txDate,
      amount,
      direction: isOut ? 'OUT' : 'IN',
      isLoan: effectiveIsLoan,
      borrowerName: effectiveIsLoan || effectiveIsLoanRepayment ? cleanBorrower : '',
      isLoanRepayment: effectiveIsLoanRepayment,
      loanRepaymentAmount,
      notes: cleanNotes,
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };

    const cashCoa = this._ensureCashCoa(account);
    let lines;
    let desc;
    if (txType === 'INJECTION') {
      if (effectiveIsLoanRepayment && loanRepaymentAmount > 0) {
        desc =
          extraCapitalAmount > 0
            ? `Pengembalian pinjaman (Rp${loanRepaymentAmount.toLocaleString('id-ID')}) + setoran modal ke ${account.name}${cleanNotes ? ': ' + cleanNotes : ''}`
            : `Pengembalian pinjaman ke saldo ${account.name}${cleanBorrower ? ' (' + cleanBorrower + ')' : ''}${cleanNotes ? ': ' + cleanNotes : ''}`;
        lines = [{ coaCode: cashCoa, debit: amount, credit: 0, storeId: account.storeId }];
        lines.push({ coaCode: COA_CODES.DRAWING, debit: 0, credit: loanRepaymentAmount, storeId: account.storeId });
        if (extraCapitalAmount > 0) {
          lines.push({ coaCode: COA_CODES.CAPITAL, debit: 0, credit: extraCapitalAmount, storeId: account.storeId });
        }
      } else {
        desc = `Setoran modal ke ${account.name}${cleanNotes ? ': ' + cleanNotes : ''}`;
        lines = [
          { coaCode: cashCoa, debit: amount, credit: 0, storeId: account.storeId },
          { coaCode: COA_CODES.CAPITAL, debit: 0, credit: amount, storeId: account.storeId },
        ];
      }
    } else if (txType === 'DRAWING') {
      desc = effectiveIsLoan
        ? `Pinjaman dari saldo ${account.name}${cleanBorrower ? ' (' + cleanBorrower + ')' : ''}${cleanNotes ? ': ' + cleanNotes : ''}`
        : `Penarikan modal (Prive) dari ${account.name}${cleanNotes ? ': ' + cleanNotes : ''}`;
      lines = [
        { coaCode: COA_CODES.DRAWING, debit: amount, credit: 0, storeId: account.storeId },
        { coaCode: cashCoa, debit: 0, credit: amount, storeId: account.storeId },
      ];
    } else if (txType === 'ADJUSTMENT_IN') {
      desc = `Penyesuaian saldo (+) ${account.name}: ${cleanNotes}`;
      lines = [
        { coaCode: cashCoa, debit: amount, credit: 0, storeId: account.storeId },
        { coaCode: COA_CODES.CAPITAL, debit: 0, credit: amount, storeId: account.storeId },
      ];
    } else {
      desc = `Penyesuaian saldo (-) ${account.name}: ${cleanNotes}`;
      lines = [
        { coaCode: COA_CODES.DRAWING, debit: amount, credit: 0, storeId: account.storeId },
        { coaCode: cashCoa, debit: 0, credit: amount, storeId: account.storeId },
      ];
    }

    this._postJournal({
      entryDate: txDate,
      sourceType: txType,
      sourceId: tx.id,
      description: desc,
      lines,
    });

    this.state.capitalTransactions.push(tx);
    this._logAudit('CAPITAL_TX', 'capitalTransactions', tx.id, null, tx);
    this._notify();
    return tx;
  }

  updateCapitalTransaction(txId, patch) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat mengubah transaksi modal/penyesuaian');
    const tx = this.state.capitalTransactions.find((c) => c.id === txId);
    if (!tx) throw new Error('Transaksi modal tidak ditemukan');

    const nextAccId = patch.accountId !== undefined ? patch.accountId : tx.accountId;
    const nextType = patch.txType !== undefined ? patch.txType : tx.txType;
    const nextDate = patch.txDate !== undefined ? patch.txDate : tx.txDate;
    const nextAmt = patch.amount !== undefined ? patch.amount : tx.amount;
    const nextNotes = patch.notes !== undefined ? String(patch.notes || '').trim() : tx.notes;
    const nextIsLoan =
      nextType === 'DRAWING'
        ? patch.isLoan !== undefined
          ? Boolean(patch.isLoan)
          : Boolean(tx.isLoan)
        : false;
    const nextIsLoanRepayment =
      nextType === 'INJECTION'
        ? patch.isLoanRepayment !== undefined
          ? Boolean(patch.isLoanRepayment)
          : Boolean(tx.isLoanRepayment)
        : false;
    const nextBorrower =
      nextIsLoan || nextIsLoanRepayment
        ? patch.borrowerName !== undefined
          ? String(patch.borrowerName || '').trim()
          : tx.borrowerName || ''
        : '';

    this._assertDate(nextDate, 'Tanggal transaksi');
    this._assertIntegerAmount(nextAmt, 'Nominal');
    const account = this.state.accounts.find((a) => a.id === nextAccId && a.isActive);
    if (!account) throw new Error('Akun kas/rekening tidak valid');

    const before = { ...tx };
    const oldSourceType = tx.txType === 'OPENING' ? 'OPENING_BALANCE' : tx.txType;
    const oldJournals = this.state.journalEntries.filter((j) => j.sourceId === tx.id && j.sourceType === oldSourceType);
    this._removeJournalsBySource(tx.id, [oldSourceType, 'OPENING_BALANCE', 'INJECTION', 'DRAWING', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT']);

    const isOut = nextType === 'DRAWING' || nextType === 'ADJUSTMENT_OUT';
    if (isOut) {
      const bal = this.getAccountBalance(account.id);
      if (!this.state.business.allowNegativeCash && bal < nextAmt) {
        this.state.journalEntries.push(...oldJournals);
        throw new Error(`Saldo ${account.name} tidak mencukupi`);
      }
    }

    // Calculate remaining loan excluding this transaction
    let otherBorrowed = 0;
    let otherRepaid = 0;
    for (const c of this.state.capitalTransactions) {
      if (c.id === tx.id) continue;
      if (c.txType === 'DRAWING' && c.isLoan) otherBorrowed += c.amount || 0;
      else if (c.txType === 'INJECTION' && c.isLoanRepayment) {
        otherRepaid += typeof c.loanRepaymentAmount === 'number' ? c.loanRepaymentAmount : c.amount || 0;
      }
    }
    const otherRemainingLoan = Math.max(0, otherBorrowed - otherRepaid);

    let nextLoanRepaymentAmount = 0;
    let nextExtraCapital = nextAmt;
    if (nextType === 'INJECTION' && nextIsLoanRepayment && otherRemainingLoan > 0) {
      nextLoanRepaymentAmount = Math.min(nextAmt, otherRemainingLoan);
      nextExtraCapital = nextAmt - nextLoanRepaymentAmount;
    }

    tx.accountId = account.id;
    tx.txType = nextType;
    tx.txDate = nextDate;
    tx.amount = nextAmt;
    tx.direction = isOut ? 'OUT' : 'IN';
    tx.isLoan = nextIsLoan;
    tx.borrowerName = nextBorrower;
    tx.isLoanRepayment = nextType === 'INJECTION' && nextIsLoanRepayment && nextLoanRepaymentAmount > 0;
    tx.loanRepaymentAmount = nextLoanRepaymentAmount;
    tx.notes = nextNotes;

    const cashCoa = this._ensureCashCoa(account);
    const sourceType = nextType === 'OPENING' ? 'OPENING_BALANCE' : nextType;
    let lines;
    let desc;
    if (nextType === 'OPENING' || nextType === 'INJECTION' || nextType === 'ADJUSTMENT_IN') {
      if (nextType === 'INJECTION' && tx.isLoanRepayment && nextLoanRepaymentAmount > 0) {
        desc =
          nextExtraCapital > 0
            ? `Pengembalian pinjaman (Rp${nextLoanRepaymentAmount.toLocaleString('id-ID')}) + setoran modal ke ${account.name}${nextNotes ? ': ' + nextNotes : ''}`
            : `Pengembalian pinjaman ke saldo ${account.name}${nextBorrower ? ' (' + nextBorrower + ')' : ''}${nextNotes ? ': ' + nextNotes : ''}`;
        lines = [{ coaCode: cashCoa, debit: nextAmt, credit: 0, storeId: account.storeId }];
        lines.push({ coaCode: COA_CODES.DRAWING, debit: 0, credit: nextLoanRepaymentAmount, storeId: account.storeId });
        if (nextExtraCapital > 0) {
          lines.push({ coaCode: COA_CODES.CAPITAL, debit: 0, credit: nextExtraCapital, storeId: account.storeId });
        }
      } else {
        desc =
          nextType === 'OPENING'
            ? `Saldo awal akun ${account.name}`
            : nextType === 'INJECTION'
              ? `Setoran modal ke ${account.name}${nextNotes ? ': ' + nextNotes : ''}`
              : `Penyesuaian saldo (+) ${account.name}: ${nextNotes}`;
        lines = [
          { coaCode: cashCoa, debit: nextAmt, credit: 0, storeId: account.storeId },
          { coaCode: COA_CODES.CAPITAL, debit: 0, credit: nextAmt, storeId: account.storeId },
        ];
      }
    } else {
      desc =
        nextType === 'DRAWING'
          ? nextIsLoan
            ? `Pinjaman dari saldo ${account.name}${nextBorrower ? ' (' + nextBorrower + ')' : ''}${nextNotes ? ': ' + nextNotes : ''}`
            : `Penarikan modal (Prive) dari ${account.name}${nextNotes ? ': ' + nextNotes : ''}`
          : `Penyesuaian saldo (-) ${account.name}: ${nextNotes}`;
      lines = [
        { coaCode: COA_CODES.DRAWING, debit: nextAmt, credit: 0, storeId: account.storeId },
        { coaCode: cashCoa, debit: 0, credit: nextAmt, storeId: account.storeId },
      ];
    }

    this._postJournal({ entryDate: nextDate, sourceType, sourceId: tx.id, description: desc, lines });
    this._logAudit('UPDATE_CAPITAL_TX', 'capitalTransactions', tx.id, before, { ...tx });
    this._notify();
    return tx;
  }

  deleteCapitalTransaction(txId) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat menghapus transaksi modal/penyesuaian');
    const tx = this.state.capitalTransactions.find((c) => c.id === txId);
    if (!tx) throw new Error('Transaksi modal tidak ditemukan');
    this._removeJournalsBySource(tx.id, ['OPENING_BALANCE', 'INJECTION', 'DRAWING', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT']);
    this.state.capitalTransactions = this.state.capitalTransactions.filter((c) => c.id !== txId);
    this._logAudit('DELETE_CAPITAL_TX', 'capitalTransactions', txId, tx, null);
    this._notify();
  }

  // --------------------------------------------------------------------------
  // 7B. STOCK OPNAME (SO) - Physical IMEI Inventory Audit
  // --------------------------------------------------------------------------
  createStockOpname({ storeId = '', opnameDate = todayWIB(), auditorName = '', notes = '' }) {
    if (!this.hasPermission('manageInventory') && !this.hasPermission('performOpname')) {
      throw new Error('Anda tidak memiliki izin membuat Stock Opname');
    }
    this._assertDate(opnameDate, 'Tanggal Stock Opname');
    if (storeId) this._assertStoreAccess(storeId);

    const user = this.getCurrentUser();
    const units = this.state.inventoryUnits.filter((u) => {
      if (!UNSOLD_UNIT_STATUSES.includes(u.status)) return false;
      if (!this.canAccessStore(u.currentStoreId, user)) return false;
      if (storeId && u.currentStoreId !== storeId) return false;
      return true;
    });

    this.state.sequences.stockOpname = (this.state.sequences.stockOpname || 0) + 1;
    const seqStr = String(this.state.sequences.stockOpname).padStart(4, '0');
    const soNumber = `SO-${opnameDate.replace(/-/g, '')}-${seqStr}`;

    const opname = {
      id: generateId('so'),
      soNumber,
      storeId: storeId || null,
      opnameDate,
      auditorName: String(auditorName || user?.displayName || 'Petugas SO').trim(),
      notes: String(notes || '').trim(),
      status: 'DRAFT', // 'DRAFT' | 'COMPLETED'
      items: units.map((u) => ({
        unitId: u.id,
        storeId: u.currentStoreId,
        imei1: u.imei1,
        imei2: u.imei2 || '',
        modelName: u.modelName,
        storage: u.storage,
        color: u.color,
        purchasePrice: u.purchasePrice,
        systemStatus: u.status,
        physicalStatus: u.status,
        checkStatus: 'UNCHECKED', // 'UNCHECKED' | 'FOUND' | 'MISSING'
        notes: '',
        checkedAt: null,
      })),
      extraItems: [],
      createdBy: user?.id || null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };

    this.state.stockOpnames.unshift(opname);
    this._logAudit('CREATE_SO', 'stockOpnames', opname.id, null, {
      soNumber,
      storeId: opname.storeId,
      totalUnits: opname.items.length,
    });
    this._notify();
    return opname;
  }

  checkOpnameItem(opnameId, unitId, { checkStatus, physicalStatus, notes }) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');
    if (opname.status === 'COMPLETED') throw new Error('Stock Opname sudah selesai - buka kembali (Reopen) untuk mengedit');

    const item = opname.items.find((i) => i.unitId === unitId);
    if (!item) throw new Error('Unit tidak ditemukan dalam sesi SO ini');

    if (checkStatus !== undefined && ['UNCHECKED', 'FOUND', 'MISSING'].includes(checkStatus)) {
      item.checkStatus = checkStatus;
      item.checkedAt = checkStatus === 'UNCHECKED' ? null : new Date().toISOString();
    }
    if (physicalStatus !== undefined && UNSOLD_UNIT_STATUSES.includes(physicalStatus)) {
      item.physicalStatus = physicalStatus;
    }
    if (notes !== undefined) item.notes = String(notes || '').trim();

    this._notify();
    return item;
  }

  scanOpnameImei(opnameId, imeiRaw) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');
    if (opname.status === 'COMPLETED') throw new Error('Stock Opname sudah selesai');

    const code = String(imeiRaw || '').trim();
    if (!code) throw new Error('Masukkan 4 digit IMEI untuk dicek');

    const matched =
      opname.items.find((i) => (i.imei1 === code || (i.imei2 && i.imei2 === code)) && i.checkStatus !== 'FOUND') ||
      opname.items.find((i) => i.imei1 === code || (i.imei2 && i.imei2 === code));
    if (matched) {
      const alreadyFound = matched.checkStatus === 'FOUND';
      matched.checkStatus = 'FOUND';
      matched.checkedAt = new Date().toISOString();
      this._notify();
      return { result: alreadyFound ? 'ALREADY_FOUND' : 'FOUND', item: matched };
    }

    // Check if IMEI exists elsewhere in system
    const globalUnit = this.state.inventoryUnits.find((u) => u.imei1 === code || u.imei2 === code);
    let remark = 'IMEI tidak terdaftar di sistem';
    if (globalUnit) {
      const stName = this.state.stores.find((s) => s.id === globalUnit.currentStoreId)?.name || '-';
      remark =
        globalUnit.status === 'SOLD'
          ? `Terdaftar sebagai TERJUAL (${globalUnit.modelName} ${globalUnit.storage})`
          : `Terdaftar di cabang lain: ${stName} (${globalUnit.modelName} ${globalUnit.storage})`;
    }

    const existingExtra = opname.extraItems.find((e) => e.imei === code);
    if (!existingExtra) {
      opname.extraItems.push({
        id: generateId('sox'),
        imei: code,
        remark,
        foundAt: new Date().toISOString(),
      });
    }
    this._notify();
    return { result: 'EXTRA', remark };
  }

  removeOpnameExtraItem(opnameId, extraId) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');
    opname.extraItems = opname.extraItems.filter((e) => e.id !== extraId);
    this._notify();
  }

  updateStockOpname(opnameId, { opnameDate, auditorName, notes }) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');
    if (opnameDate !== undefined) {
      this._assertDate(opnameDate, 'Tanggal SO');
      opname.opnameDate = opnameDate;
    }
    if (auditorName !== undefined) opname.auditorName = String(auditorName || '').trim() || opname.auditorName;
    if (notes !== undefined) opname.notes = String(notes || '').trim();
    this._logAudit('UPDATE_SO', 'stockOpnames', opname.id, null, { soNumber: opname.soNumber });
    this._notify();
    return opname;
  }

  finalizeStockOpname(opnameId, { markUncheckedAsMissing = true, syncPhysicalStatus = true } = {}) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');

    for (const item of opname.items) {
      if (markUncheckedAsMissing && item.checkStatus === 'UNCHECKED') {
        item.checkStatus = 'MISSING';
      }
      if (syncPhysicalStatus && item.checkStatus === 'FOUND' && item.physicalStatus !== item.systemStatus) {
        const unit = this.state.inventoryUnits.find((u) => u.id === item.unitId);
        if (unit && UNSOLD_UNIT_STATUSES.includes(unit.status)) {
          unit.status = item.physicalStatus;
        }
      }
    }

    opname.status = 'COMPLETED';
    opname.completedAt = new Date().toISOString();
    this._logAudit('FINALIZE_SO', 'stockOpnames', opname.id, null, {
      soNumber: opname.soNumber,
      found: opname.items.filter((i) => i.checkStatus === 'FOUND').length,
      missing: opname.items.filter((i) => i.checkStatus === 'MISSING').length,
      extra: opname.extraItems.length,
    });
    this._notify();
    return opname;
  }

  reopenStockOpname(opnameId) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');
    opname.status = 'DRAFT';
    opname.completedAt = null;
    this._notify();
    return opname;
  }

  deleteStockOpname(opnameId) {
    const opname = this.state.stockOpnames.find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname tidak ditemukan');
    this.state.stockOpnames = this.state.stockOpnames.filter((o) => o.id !== opnameId);
    this._logAudit('DELETE_SO', 'stockOpnames', opnameId, { soNumber: opname.soNumber }, null);
    this._notify();
  }

  // --------------------------------------------------------------------------
  // 8. LEDGER QUERIES, ACCOUNT STATEMENTS & FINANCIAL REPORTS
  // --------------------------------------------------------------------------
  _isCashCoa(coaCode) {
    return typeof coaCode === 'string' && coaCode.startsWith('1100:');
  }

  getAccountBalance(accountId, asOfDate = null) {
    const targetCode = this._cashCoaCode(accountId);
    let balance = 0;
    for (const je of this.state.journalEntries) {
      if (asOfDate && je.entryDate > asOfDate) continue;
      for (const line of je.lines) {
        if (line.coaCode === targetCode) {
          balance += line.debit - line.credit;
        }
      }
    }
    return balance;
  }

  getTotalCashBalance(asOfDate = null, storeId = null) {
    const allowedAccountIds = storeId
      ? new Set(this.state.accounts.filter((a) => a.storeId === storeId).map((a) => a.id))
      : null;

    let total = 0;
    for (const je of this.state.journalEntries) {
      if (asOfDate && je.entryDate > asOfDate) continue;
      for (const line of je.lines) {
        if (!this._isCashCoa(line.coaCode)) continue;
        if (allowedAccountIds) {
          const accId = line.coaCode.slice(5);
          if (!allowedAccountIds.has(accId)) continue;
        }
        total += line.debit - line.credit;
      }
    }
    return total;
  }

  getAccountStatement(accountId, startDate = null, endDate = null) {
    const targetCode = this._cashCoaCode(accountId);
    let openingBalance = 0;
    const rows = [];

    const sorted = [...this.state.journalEntries].sort((a, b) =>
      a.entryDate === b.entryDate ? a.createdAt.localeCompare(b.createdAt) : a.entryDate.localeCompare(b.entryDate)
    );

    const accountObj = this.state.accounts.find((a) => a.id === accountId);
    const TYPE_LABELS = { cash: 'Kas Tunai', bank: 'Bank', main_bank: 'Rekening Utama', ewallet: 'E-Wallet', other: 'Lainnya' };
    const resolveFlowMeta = (je) => {
      let channelLabel = `${accountObj?.name || '-'} (${TYPE_LABELS[accountObj?.type] || accountObj?.type || 'Akun'})`;
      let counterpart = '';
      if (je.sourceType === 'TRANSFER') {
        const trf = this.state.transfers.find((t) => t.id === je.sourceId);
        if (trf) {
          const fromAcc = this.state.accounts.find((a) => a.id === trf.fromAccountId);
          const toAcc = this.state.accounts.find((a) => a.id === trf.toAccountId);
          if (trf.fromAccountId === accountId && toAcc) {
            counterpart = `Keluar ke ${toAcc.name} (${TYPE_LABELS[toAcc.type] || toAcc.type})`;
          } else if (trf.toAccountId === accountId && fromAcc) {
            counterpart = `Masuk dari ${fromAcc.name} (${TYPE_LABELS[fromAcc.type] || fromAcc.type})`;
          }
        }
      } else if (je.sourceType === 'PAYMENT' || je.sourceType === 'PAYMENT_REVERSAL') {
        const pay = this.state.payments.find((p) => p.id === je.sourceId);
        const pm = pay ? this.state.paymentMethods.find((m) => m.id === pay.methodId) : null;
        if (pm) counterpart = `Via ${pm.name}`;
      } else if (je.sourceType === 'SETTLEMENT') {
        const stl = this.state.settlements.find((s) => s.id === je.sourceId);
        const plt = stl ? this.state.platforms.find((p) => p.id === stl.platformId) : null;
        if (plt) counterpart = `Cair dari ${plt.name}`;
      } else if (je.sourceType === 'EXPENSE') {
        const exp = this.state.expenses.find((e) => e.id === je.sourceId);
        const cat = exp ? this.state.expenseCategories.find((c) => c.id === exp.categoryId) : null;
        if (cat) counterpart = `Kategori ${cat.name}`;
      }
      return { channelLabel, counterpart };
    };

    let running = 0;
    for (const je of sorted) {
      for (const line of je.lines) {
        if (line.coaCode !== targetCode) continue;
        const delta = line.debit - line.credit;
        if (startDate && je.entryDate < startDate) {
          openingBalance += delta;
          running += delta;
          continue;
        }
        if (endDate && je.entryDate > endDate) continue;
        running += delta;
        const meta = resolveFlowMeta(je);
        rows.push({
          journalId: je.id,
          date: je.entryDate,
          sourceType: je.sourceType,
          description: je.description,
          channelLabel: meta.channelLabel,
          counterpart: meta.counterpart,
          flowDirection: line.debit > 0 ? 'MASUK' : 'KELUAR',
          debit: line.debit,
          credit: line.credit,
          delta,
          runningBalance: running,
        });
      }
    }

    return {
      accountId,
      openingBalance,
      closingBalance: running,
      totalIn: rows.reduce((s, r) => s + r.debit, 0),
      totalOut: rows.reduce((s, r) => s + r.credit, 0),
      rows,
    };
  }

  _sumCoa(coaCode, { startDate = null, endDate = null, storeId = null, normalSide = 'DEBIT' } = {}) {
    let total = 0;
    for (const je of this.state.journalEntries) {
      if (startDate && je.entryDate < startDate) continue;
      if (endDate && je.entryDate > endDate) continue;
      for (const line of je.lines) {
        if (line.coaCode !== coaCode) continue;
        if (storeId && line.storeId !== storeId) continue;
        total += normalSide === 'DEBIT' ? line.debit - line.credit : line.credit - line.debit;
      }
    }
    return total;
  }

  /**
   * Laba Rugi (Profit & Loss) for period [startDate, endDate]
   */
  getProfitLossReport({ startDate, endDate, storeId = null }) {
    const filter = { startDate, endDate, storeId };
    const omzet = this._sumCoa(COA_CODES.REVENUE, { ...filter, normalSide: 'CREDIT' });
    const hpp = this._sumCoa(COA_CODES.COGS, { ...filter, normalSide: 'DEBIT' });
    const labaKotor = omzet - hpp;
    const biayaPlatform = this._sumCoa(COA_CODES.PLATFORM_FEE, { ...filter, normalSide: 'DEBIT' });
    const biayaOperasional = this._sumCoa(COA_CODES.OPERATING_EXPENSE, { ...filter, normalSide: 'DEBIT' });
    const biayaTransfer = this._sumCoa(COA_CODES.TRANSFER_FEE, { ...filter, normalSide: 'DEBIT' });
    const totalBiaya = biayaPlatform + biayaOperasional + biayaTransfer;
    const labaBersih = labaKotor - totalBiaya;

    // Operational expense breakdown by category
    const expenseByCategory = {};
    for (const exp of this.state.expenses) {
      if (exp.status !== 'ACTIVE') continue;
      if (startDate && exp.expenseDate < startDate) continue;
      if (endDate && exp.expenseDate > endDate) continue;
      if (storeId && exp.storeId !== storeId) continue;
      const cat = this.state.expenseCategories.find((c) => c.id === exp.categoryId);
      const name = cat?.name || 'Lainnya';
      expenseByCategory[name] = (expenseByCategory[name] || 0) + exp.amount;
    }

    return {
      startDate,
      endDate,
      storeId,
      omzet,
      hpp,
      labaKotor,
      biayaPlatform,
      biayaOperasional,
      biayaTransfer,
      totalBiaya,
      labaBersih,
      expenseByCategory,
    };
  }

  /**
   * Arus Kas (Cash Flow Statement) for period [startDate, endDate]
   * Consolidated internal transfers net to 0 and are excluded from consolidated cash flow.
   */
  getCashFlowReport({ startDate, endDate, accountId = null }) {
    let openingCash = 0;
    let salesInflowDirect = 0;
    let salesInflowSettlement = 0;
    let inventoryPurchaseOutflow = 0;
    let operatingExpenseOutflow = 0;
    let transferFeeOutflow = 0;
    let refundOutflow = 0;
    let capitalInjectionInflow = 0;
    let capitalDrawingOutflow = 0;
    let internalTransferNet = 0;

    const targetCode = accountId ? this._cashCoaCode(accountId) : null;

    for (const je of this.state.journalEntries) {
      // Sum cash impact of this journal entry
      let cashDelta = 0;
      for (const line of je.lines) {
        if (targetCode) {
          if (line.coaCode !== targetCode) continue;
        } else if (!this._isCashCoa(line.coaCode)) {
          continue;
        }
        cashDelta += line.debit - line.credit;
      }
      if (cashDelta === 0) continue;

      if (startDate && je.entryDate < startDate) {
        openingCash += cashDelta;
        continue;
      }
      if (endDate && je.entryDate > endDate) continue;

      switch (je.sourceType) {
        case 'PAYMENT_DIRECT':
          salesInflowDirect += cashDelta;
          break;
        case 'SETTLEMENT':
          salesInflowSettlement += cashDelta;
          break;
        case 'SALE':
          // Barter store top-up paid out of cash reduces cash (like inventory acquisition)
          if (cashDelta < 0) inventoryPurchaseOutflow += -cashDelta;
          else salesInflowDirect += cashDelta;
          break;
        case 'PURCHASE':
          inventoryPurchaseOutflow += -cashDelta;
          break;
        case 'EXPENSE':
          operatingExpenseOutflow += -cashDelta;
          break;
        case 'TRANSFER':
          if (targetCode) {
            // Single account view shows transfer in/out directly
            internalTransferNet += cashDelta;
          } else {
            // Consolidated view: principal cancels out; only transfer fee reduces total cash!
            transferFeeOutflow += -cashDelta;
          }
          break;
        case 'SALE_REVERSAL':
          refundOutflow += -cashDelta;
          break;
        case 'OPENING_BALANCE':
        case 'INJECTION':
        case 'ADJUSTMENT_IN':
          capitalInjectionInflow += cashDelta;
          break;
        case 'DRAWING':
        case 'ADJUSTMENT_OUT':
          capitalDrawingOutflow += -cashDelta;
          break;
        default:
          break;
      }
    }

    const totalPenerimaanPenjualan = salesInflowDirect + salesInflowSettlement;
    const netOperating =
      totalPenerimaanPenjualan - inventoryPurchaseOutflow - operatingExpenseOutflow - transferFeeOutflow - refundOutflow;
    const netFinancing = capitalInjectionInflow - capitalDrawingOutflow;
    const netChange = netOperating + netFinancing + internalTransferNet;
    const closingCash = openingCash + netChange;

    return {
      startDate,
      endDate,
      accountId,
      openingCash,
      salesInflowDirect,
      salesInflowSettlement,
      totalPenerimaanPenjualan,
      inventoryPurchaseOutflow,
      operatingExpenseOutflow,
      transferFeeOutflow,
      refundOutflow,
      capitalInjectionInflow,
      capitalDrawingOutflow,
      internalTransferNet,
      netOperating,
      netFinancing,
      netChange,
      closingCash,
    };
  }

  /**
   * Neraca Sederhana (Balance Sheet) as of `asOfDate` (cumulative position).
   * Guaranteed Selisih Neraca = 0 because every journal entry is balanced.
   */
  getBalanceSheet(asOfDate = todayWIB()) {
    const kasDanRekening = this.getTotalCashBalance(asOfDate);
    const persediaan = this._sumCoa(COA_CODES.INVENTORY, { endDate: asOfDate, normalSide: 'DEBIT' });
    const piutangPelanggan = this._sumCoa(COA_CODES.RECEIVABLE, { endDate: asOfDate, normalSide: 'DEBIT' });
    const danaTertahan = this._sumCoa(COA_CODES.PENDING_PLATFORM, { endDate: asOfDate, normalSide: 'DEBIT' });
    const totalAset = kasDanRekening + persediaan + piutangPelanggan + danaTertahan;

    const utang = this._sumCoa(COA_CODES.PAYABLE, { endDate: asOfDate, normalSide: 'CREDIT' });
    const modalDisetor = this._sumCoa(COA_CODES.CAPITAL, { endDate: asOfDate, normalSide: 'CREDIT' });
    const prive = this._sumCoa(COA_CODES.DRAWING, { endDate: asOfDate, normalSide: 'DEBIT' });

    const pnlCumulative = this.getProfitLossReport({ startDate: null, endDate: asOfDate });
    const akumulasiLabaRugi = pnlCumulative.labaBersih;

    const totalLiabilitas = utang;
    const totalEkuitas = modalDisetor - prive + akumulasiLabaRugi;
    const totalLiabilitasDanEkuitas = totalLiabilitas + totalEkuitas;
    const selisihNeraca = totalAset - totalLiabilitasDanEkuitas;

    return {
      asOfDate,
      aset: {
        kasDanRekening,
        persediaan,
        piutangPelanggan,
        danaTertahan,
        totalAset,
      },
      liabilitas: {
        utang,
        totalLiabilitas,
      },
      ekuitas: {
        modalDisetor,
        prive,
        akumulasiLabaRugi,
        totalEkuitas,
      },
      totalLiabilitasDanEkuitas,
      selisihNeraca,
    };
  }

  /**
   * Simple easy-to-read Neraca summary for Store owners (persis seperti Neraca Reseller):
   * - Profit & Withdrawals strictly follow the selected date range (resets to Rp0 on next month)
   * - Pure Prive ONLY (txType === 'DRAWING' && !isLoan) so ADJUSTMENT_OUT and store loans never leak in
   * - Running Cash, Stock (with unit breakdown), Receivables & Debts carry forward continuously up to endDate
   */
  getTokoSimpleSummary({ startDate = null, endDate = null, storeId = '' } = {}) {
    const cleanStart = startDate || '';
    const cleanEnd = endDate || '';
    const asOfDate = cleanEnd || todayWIB();
    const periodPnl = this.getProfitLossReport({
      startDate: cleanStart || null,
      endDate: cleanEnd || null,
      storeId: storeId || null,
    });

    const soldCount = (this.state.sales || []).filter((s) => {
      if (s.status !== 'ACTIVE') return false;
      if (storeId && s.storeId !== storeId) return false;
      if (cleanStart && s.saleDate < cleanStart) return false;
      if (cleanEnd && s.saleDate > cleanEnd) return false;
      return true;
    }).length;

    const expenseCount = (this.state.expenses || []).filter((e) => {
      if (e.status !== 'ACTIVE') return false;
      if (storeId && e.storeId !== storeId) return false;
      if (cleanStart && e.expenseDate < cleanStart) return false;
      if (cleanEnd && e.expenseDate > cleanEnd) return false;
      return true;
    }).length;

    const priveRows = (this.state.capitalTransactions || [])
      .filter((c) => c.txType === 'DRAWING' && !c.isLoan)
      .filter((c) => (!cleanStart || (c.txDate || '') >= cleanStart) && (!cleanEnd || (c.txDate || '') <= cleanEnd))
      .sort((a, b) => `${b.txDate || ''}_${b.createdAt || ''}`.localeCompare(`${a.txDate || ''}_${a.createdAt || ''}`));
    const privePeriode = priveRows.reduce((s, c) => s + Number(c.amount || 0), 0);
    const sisaKeuntunganPeriode = periodPnl.labaBersih - privePeriode;

    const bs = this.getBalanceSheet(asOfDate);
    const loanSum = this.getLoanSummary(asOfDate);

    // Unsold inventory breakdown up to asOfDate (matching Reseller's stock breakdown)
    const soldUnitDates = new Map();
    for (const s of this.state.sales || []) {
      if (s.status === 'ACTIVE' && s.unitId && (!soldUnitDates.has(s.unitId) || s.saleDate < soldUnitDates.get(s.unitId))) {
        soldUnitDates.set(s.unitId, s.saleDate);
      }
    }
    let readyCount = 0;
    let persediaanReady = 0;
    let otherStockCount = 0;
    let persediaanOther = 0;
    for (const u of this.state.inventoryUnits || []) {
      if (storeId && u.currentStoreId !== storeId) continue;
      if (u.receivedDate && u.receivedDate > asOfDate) continue;
      const soldDate = soldUnitDates.get(u.id);
      if (soldDate && soldDate <= asOfDate) continue;
      if (u.status === 'SOLD' && !soldDate) continue;
      const price = Number(u.purchasePrice || 0);
      if (u.status === 'MAINTENANCE' || u.status === 'NOT_READY') {
        otherStockCount += 1;
        persediaanOther += price;
      } else {
        readyCount += 1;
        persediaanReady += price;
      }
    }
    const totalStockCount = readyCount + otherStockCount;
    const unitStockValue = persediaanReady + persediaanOther;
    const openingInvDiff = Math.max(0, bs.aset.persediaan - unitStockValue);

    const cadanganKasToko = Math.max(0, Math.trunc(Number(this.state.business?.safeCashReserve ?? 5_000_000)));
    const kasReal = Math.max(0, bs.aset.kasDanRekening);
    const kasBebas = Math.max(0, kasReal - cadanganKasToko - Math.max(0, bs.liabilitas.utang));
    const batasAmanAmbil = Math.max(0, Math.min(sisaKeuntunganPeriode, kasBebas));
    const untungNyangkutDiStok = Math.max(0, sisaKeuntunganPeriode - kasReal);
    const untungDitahanUntukPegangan = Math.max(0, sisaKeuntunganPeriode - batasAmanAmbil - untungNyangkutDiStok);
    const sisaKasSetelahTarikAman = bs.aset.kasDanRekening - batasAmanAmbil;

    return {
      startDate: cleanStart,
      endDate: cleanEnd,
      asOfDate,
      unitCount: soldCount,
      expenseCount,
      periodPnl,
      priveRows,
      privePeriode,
      sisaKeuntunganPeriode,
      safeWithdraw: {
        cadanganKasToko,
        kasBebas,
        batasAmanAmbil,
        untungNyangkutDiStok,
        untungDitahanUntukPegangan,
        sisaKasSetelahTarikAman,
      },
      running: {
        asOfDate,
        kasDanRekening: bs.aset.kasDanRekening,
        persediaan: bs.aset.persediaan,
        readyCount,
        persediaanReady,
        otherStockCount,
        persediaanOther,
        totalStockCount,
        openingInvDiff,
        danaTertahan: bs.aset.danaTertahan,
        piutangPelanggan: bs.aset.piutangPelanggan,
        totalHarta: bs.aset.totalAset,
        remainingLoan: loanSum.remainingLoan,
        utangUsaha: bs.liabilitas.utang,
        modalDisetor: bs.ekuitas.modalDisetor,
      },
    };
  }

  /**
   * Sales Report with full enrichment & totals
   */
  getSalesReport({ startDate = null, endDate = null, storeId = null, platformId = null } = {}) {
    const user = this.getCurrentUser();
    const rows = [];

    for (const sale of this.state.sales) {
      if (!this.canAccessStore(sale.storeId, user)) continue;
      if (startDate && sale.saleDate < startDate) continue;
      if (endDate && sale.saleDate > endDate) continue;
      if (storeId && sale.storeId !== storeId) continue;
      if (platformId && sale.platformId !== platformId) continue;

      const unit = this.state.inventoryUnits.find((u) => u.id === sale.unitId);
      const store = this.state.stores.find((s) => s.id === sale.storeId);
      const platform = this.state.platforms.find((p) => p.id === sale.platformId);
      const summary = this.getSaleSummary(sale.id);

      rows.push({
        sale,
        unit,
        storeName: store?.name || '-',
        platformName: platform?.name || '-',
        ...summary,
      });
    }

    rows.sort((a, b) => b.sale.saleDate.localeCompare(a.sale.saleDate) || b.sale.createdAt.localeCompare(a.sale.createdAt));

    const activeRows = rows.filter((r) => r.sale.status === 'ACTIVE');
    const totals = activeRows.reduce(
      (acc, r) => {
        acc.unitCount += 1;
        acc.omzet += r.sale.salePrice;
        acc.hpp += r.sale.cogs;
        acc.platformFee += r.platformFee;
        acc.grossProfit += r.grossProfit;
        acc.netProfit += r.netProfitAfterFee;
        acc.grossPaid += r.grossPaid;
        acc.clearedNet += r.clearedNet;
        acc.receivable += r.receivable;
        acc.pendingAmount += r.pendingAmount;
        return acc;
      },
      {
        unitCount: 0,
        omzet: 0,
        hpp: 0,
        platformFee: 0,
        grossProfit: 0,
        netProfit: 0,
        grossPaid: 0,
        clearedNet: 0,
        receivable: 0,
        pendingAmount: 0,
      }
    );

    return { rows, totals };
  }

  /**
   * Dashboard Analytics & 10 KPIs (Position metrics as of endDate, Activity metrics over [startDate, endDate])
   */
  getDashboard({ startDate, endDate, storeId = null }) {
    const user = this.getCurrentUser();
    const effectiveStoreId = storeId || null;

    // Position metrics as of endDate
    const availableUnits = this.state.inventoryUnits.filter((u) => {
      if (!this.canAccessStore(u.currentStoreId, user)) return false;
      if (effectiveStoreId && u.currentStoreId !== effectiveStoreId) return false;
      if (u.receivedDate > endDate) return false;
      // Check if sold on or before endDate
      const activeSale = this.state.sales.find((s) => s.unitId === u.id && s.status === 'ACTIVE');
      if (activeSale && activeSale.saleDate <= endDate) return false;
      return u.status !== 'RETURNED_DAMAGED';
    });

    const totalUnitTersedia = availableUnits.length;
    const readyUnitsCount = availableUnits.filter((u) => u.status === 'AVAILABLE').length;
    const maintenanceUnitsCount = availableUnits.filter((u) => u.status === 'MAINTENANCE').length;
    const notReadyUnitsCount = availableUnits.filter((u) => u.status === 'NOT_READY').length;
    const nilaiPersediaan = availableUnits.reduce((s, u) => s + u.purchasePrice, 0);

    // Activity metrics over [startDate, endDate]
    const pnl = this.getProfitLossReport({ startDate, endDate, storeId: effectiveStoreId });
    const salesReport = this.getSalesReport({ startDate, endDate, storeId: effectiveStoreId });
    const unitTerjual = salesReport.totals.unitCount;

    // Cash, Pending Funds, Receivables as of endDate
    const saldoKasBank = this.getTotalCashBalance(endDate, effectiveStoreId);
    const danaTertahan = this._sumCoa(COA_CODES.PENDING_PLATFORM, {
      endDate,
      storeId: effectiveStoreId,
      normalSide: 'DEBIT',
    });
    const piutangPelanggan = this._sumCoa(COA_CODES.RECEIVABLE, {
      endDate,
      storeId: effectiveStoreId,
      normalSide: 'DEBIT',
    });

    // Pending / Overdue Settlements
    const today = todayWIB();
    const pendingSettlements = this.state.payments
      .filter((p) => p.status === 'PENDING')
      .map((p) => {
        const sale = this.state.sales.find((s) => s.id === p.saleId);
        if (!sale || !this.canAccessStore(sale.storeId, user)) return null;
        if (effectiveStoreId && sale.storeId !== effectiveStoreId) return null;
        const unit = this.state.inventoryUnits.find((u) => u.id === sale.unitId);
        const platform = this.state.platforms.find((pl) => pl.id === p.platformId);
        const isOverdue = Boolean(p.expectedSettlementDate && p.expectedSettlementDate < today);
        return {
          payment: p,
          sale,
          unit,
          platformName: platform?.name || '-',
          isOverdue,
        };
      })
      .filter(Boolean)
      .sort((a, b) => (a.payment.expectedSettlementDate || '').localeCompare(b.payment.expectedSettlementDate || ''));

    // Revenue & Gross Profit by Date (for Trend Chart)
    const trendMap = new Map();
    for (const r of salesReport.rows) {
      if (r.sale.status !== 'ACTIVE') continue;
      const d = r.sale.saleDate;
      if (!trendMap.has(d)) trendMap.set(d, { date: d, omzet: 0, labaKotor: 0, count: 0 });
      const item = trendMap.get(d);
      item.omzet += r.sale.salePrice;
      item.labaKotor += r.grossProfit;
      item.count += 1;
    }
    const revenueTrend = [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date));

    // Sales by Model
    const modelMap = new Map();
    for (const r of salesReport.rows) {
      if (r.sale.status !== 'ACTIVE') continue;
      const name = r.unit?.modelName || 'Lainnya';
      if (!modelMap.has(name)) modelMap.set(name, { model: name, count: 0, omzet: 0 });
      const item = modelMap.get(name);
      item.count += 1;
      item.omzet += r.sale.salePrice;
    }
    const salesByModel = [...modelMap.values()].sort((a, b) => b.count - a.count || b.omzet - a.omzet);

    // Stock composition by branch
    const stockByBranch = this.getAccessibleStores(user).map((st) => {
      const units = availableUnits.filter((u) => u.currentStoreId === st.id);
      return {
        storeId: st.id,
        storeName: st.name,
        count: units.length,
        value: units.reduce((s, u) => s + u.purchasePrice, 0),
      };
    });

    // Account balances & low-balance alerts
    const accountBalances = this.state.accounts
      .filter((a) => a.isActive)
      .filter((a) => !a.storeId || this.canAccessStore(a.storeId, user))
      .map((a) => {
        const balance = this.getAccountBalance(a.id, endDate);
        return {
          ...a,
          balance,
          isLow: balance < (this.state.business.lowBalanceThreshold || 0),
        };
      });

    const lowBalanceAlerts = accountBalances.filter((a) => a.isLow);

    return {
      kpis: {
        totalUnitTersedia,
        readyUnitsCount,
        maintenanceUnitsCount,
        notReadyUnitsCount,
        nilaiPersediaan,
        unitTerjual,
        omzet: pnl.omzet,
        hpp: pnl.hpp,
        labaKotor: pnl.labaKotor,
        labaBersih: pnl.labaBersih,
        saldoKasBank,
        danaTertahan,
        piutangPelanggan,
      },
      revenueTrend,
      salesByModel,
      stockByBranch,
      pendingSettlements,
      recentSales: salesReport.rows.slice(0, 6),
      accountBalances,
      lowBalanceAlerts,
    };
  }

  // Master Warna iPhone CRUD
  addIphoneColor({ name, hex = '#64748B' }) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat menambah warna iPhone');
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama warna iPhone wajib diisi');
    if (this.state.iphoneColors.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Warna "${clean}" sudah ada`);
    }
    const item = { id: generateId('clr'), name: clean, hex: String(hex || '#64748B').trim(), isActive: true };
    this.state.iphoneColors.push(item);
    this._logAudit('CREATE', 'iphone_color', item.id, null, item);
    this._notify();
    return item;
  }

  updateIphoneColor(id, patch) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengubah warna iPhone');
    const item = this.state.iphoneColors.find((c) => c.id === id);
    if (!item) throw new Error('Warna tidak ditemukan');
    const before = { ...item };
    if (patch.name !== undefined) {
      const clean = String(patch.name || '').trim();
      if (!clean) throw new Error('Nama warna tidak boleh kosong');
      item.name = clean;
    }
    if (patch.hex !== undefined) item.hex = String(patch.hex || '#64748B').trim();
    if (patch.isActive !== undefined) item.isActive = Boolean(patch.isActive);
    this._logAudit('UPDATE', 'iphone_color', item.id, before, item);
    this._notify();
    return item;
  }

  deleteIphoneColor(id) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat menghapus warna iPhone');
    const idx = this.state.iphoneColors.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error('Warna tidak ditemukan');
    const [removed] = this.state.iphoneColors.splice(idx, 1);
    this._logAudit('DELETE', 'iphone_color', id, removed, null);
    this._notify();
    return true;
  }

  // Opening Financial Balances Setup (Keuangan Awal Sebelum Menggunakan Sistem)
  saveOpeningFinances({
    cutoffDate,
    accountBalances = [],
    openingInventoryValue = 0,
    openingReceivable = 0,
    openingPayable = 0,
    notes = '',
  }) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengatur keuangan awal');
    const date = cutoffDate || todayWIB();
    const invVal = Number(openingInventoryValue || 0);
    const recVal = Number(openingReceivable || 0);
    const payVal = Number(openingPayable || 0);
    this._assertIntegerAmount(invVal, 'Nilai Persediaan Awal', { allowZero: true });
    this._assertIntegerAmount(recVal, 'Piutang Awal', { allowZero: true });
    this._assertIntegerAmount(payVal, 'Utang Awal', { allowZero: true });

    // Remove previous non-account opening finance journal entries so re-saving never duplicates
    this._removeJournalsBySource('opening_finance_master', ['OPENING_FINANCE']);

    // Update each account's opening balance journal cleanly
    for (const entry of accountBalances) {
      const acc = this.state.accounts.find((a) => a.id === entry.accountId);
      if (!acc) continue;
      const amt = Number(entry.amount ?? entry.balance ?? 0);
      this._assertIntegerAmount(amt, `Saldo Awal ${acc.name}`, { allowZero: true });
      acc.openingBalance = amt;
      acc.openingDate = date;
      // Remove any existing opening balance journals (both by acc.id and by prior capTx.id)
      this._removeJournalsBySource(acc.id, ['OPENING_BALANCE']);
      const oldOpeningCaps = this.state.capitalTransactions.filter(
        (c) => c.accountId === acc.id && (c.txType === 'OPENING' || c.type === 'OPENING')
      );
      for (const oldCap of oldOpeningCaps) {
        this._removeJournalsBySource(oldCap.id, ['OPENING_BALANCE', 'CAPITAL']);
      }
      this.state.capitalTransactions = this.state.capitalTransactions.filter(
        (c) => !(c.accountId === acc.id && (c.txType === 'OPENING' || c.type === 'OPENING'))
      );
      if (amt > 0) {
        const cashCoa = this._ensureCashCoa(acc);
        const capTx = {
          id: generateId('cap'),
          accountId: acc.id,
          txType: 'OPENING',
          txDate: date,
          amount: amt,
          direction: 'IN',
          notes: `Saldo awal ${acc.name}`,
          createdAt: new Date().toISOString(),
        };
        this.state.capitalTransactions.push(capTx);
        this._postJournal({
          entryDate: date,
          sourceType: 'OPENING_BALANCE',
          sourceId: capTx.id,
          description: `Saldo awal ${acc.name}`,
          lines: [
            { coaCode: cashCoa, debit: amt, credit: 0, storeId: acc.storeId || null },
            { coaCode: COA_CODES.CAPITAL, debit: 0, credit: amt, storeId: acc.storeId || null },
          ],
        });
      }
    }

    if (invVal > 0 || recVal > 0 || payVal > 0) {
      const lines = [];
      let netEquity = 0;
      if (invVal > 0) {
        lines.push({ coaCode: COA_CODES.INVENTORY, debit: invVal, credit: 0 });
        netEquity += invVal;
      }
      if (recVal > 0) {
        lines.push({ coaCode: COA_CODES.RECEIVABLE, debit: recVal, credit: 0 });
        netEquity += recVal;
      }
      if (payVal > 0) {
        lines.push({ coaCode: COA_CODES.PAYABLE, debit: 0, credit: payVal });
        netEquity -= payVal;
      }
      if (netEquity > 0) {
        lines.push({ coaCode: COA_CODES.CAPITAL, debit: 0, credit: netEquity });
      } else if (netEquity < 0) {
        lines.push({ coaCode: COA_CODES.CAPITAL, debit: Math.abs(netEquity), credit: 0 });
      }
      if (lines.length >= 2) {
        this._postJournal({
          entryDate: date,
          sourceType: 'OPENING_FINANCE',
          sourceId: 'opening_finance_master',
          storeId: null,
          description: `Keuangan awal sebelum sistem (${notes || date})`,
          lines,
        });
      }
    }

    this.state.openingFinance = {
      cutoffDate: date,
      openingInventoryValue: invVal,
      openingReceivable: recVal,
      openingPayable: payVal,
      notes: String(notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };

    this._logAudit('UPDATE', 'opening_finance', 'opening_finance_master', null, this.state.openingFinance);
    this._notify();
    return this.state.openingFinance;
  }

  // Dedicated Barter / Tukar Tambah Schema + Draft Support (also supports Draft Sales)
  createDraftTransaction({
    mode = 'SALE', // 'SALE' | 'BARTER'
    saleDate,
    unitId,
    customerName = '',
    customerPhone = '',
    salePrice = 0,
    platformId = null,
    notes = '',
    tradeIn = null,
    paymentDraft = null,
    initialPaymentAmount = 0,
    paymentMethodId = null,
    paymentDate = null,
    targetAccountId = null,
    requiresSettlement = false,
    expectedSettlementDate = null,
  }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menyimpan draft transaksi');
    const isBarter = mode === 'BARTER';
    const cleanDate = saleDate || todayWIB();
    const seqKey = isBarter ? 'barter' : 'sale';
    this.state.sequences[seqKey] = (this.state.sequences[seqKey] || 0) + 1;
    const prefix = isBarter ? 'BT' : 'SL';
    const number = `${prefix}-${cleanDate.replace(/-/g, '')}-${String(this.state.sequences[seqKey]).padStart(4, '0')}`;

    const unit = this.state.inventoryUnits.find((u) => u.id === unitId);
    const outPrice = Number(salePrice || 0);
    const tiVal = isBarter ? Number(tradeIn?.tradeInValue || 0) : 0;
    const barterDirection = !isBarter
      ? 'NONE'
      : outPrice > tiVal
        ? 'CUSTOMER_TOPS_UP'
        : tiVal > outPrice
          ? 'STORE_TOPS_UP'
          : 'EVEN';

    const pdIn = paymentDraft || {};
    const draft = {
      id: generateId(isBarter ? 'btr' : 'drf'),
      mode,
      number,
      status: 'DRAFT',
      saleDate: cleanDate,
      storeId: unit?.currentStoreId || this.state.stores[0]?.id || null,
      unitId: unitId || '',
      customerName: String(customerName || '').trim() || 'Draft Pelanggan',
      customerPhone: String(customerPhone || '').trim(),
      salePrice: outPrice,
      platformId: platformId || this.state.platforms[0]?.id || null,
      notes: String(notes || '').trim(),
      isBarter,
      barterDirection,
      tradeInValue: tiVal,
      netDifference: isBarter ? Math.abs(outPrice - tiVal) : outPrice,
      tradeIn: isBarter ? { ...(tradeIn || {}) } : null,
      paymentDraft: {
        initialPaymentAmount: Number(pdIn.initialPaymentAmount ?? initialPaymentAmount ?? 0),
        paymentMethodId: pdIn.paymentMethodId ?? paymentMethodId ?? null,
        paymentDate: pdIn.paymentDate ?? paymentDate ?? cleanDate,
        targetAccountId: pdIn.targetAccountId ?? targetAccountId ?? null,
        requiresSettlement: Boolean(pdIn.requiresSettlement ?? requiresSettlement),
        expectedSettlementDate: pdIn.expectedSettlementDate ?? expectedSettlementDate ?? null,
      },
      linkedSaleId: null,
      createdBy: this.getCurrentUser().id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.state.barters.push(draft);
    this._logAudit('CREATE_DRAFT', isBarter ? 'barter' : 'sale_draft', draft.id, null, { number, mode });
    this._notify();
    return draft;
  }

  updateDraftTransaction(draftId, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah draft transaksi');
    const draft = this.state.barters.find((b) => b.id === draftId && b.status === 'DRAFT');
    if (!draft) throw new Error('Draft transaksi tidak ditemukan');
    const before = structuredClone(draft);
    if (patch.saleDate !== undefined) draft.saleDate = patch.saleDate;
    if (patch.unitId !== undefined) {
      draft.unitId = patch.unitId;
      const u = this.state.inventoryUnits.find((x) => x.id === patch.unitId);
      if (u) draft.storeId = u.currentStoreId;
    }
    if (patch.customerName !== undefined) draft.customerName = String(patch.customerName || '').trim() || 'Draft Pelanggan';
    if (patch.customerPhone !== undefined) draft.customerPhone = String(patch.customerPhone || '').trim();
    if (patch.salePrice !== undefined) draft.salePrice = Number(patch.salePrice || 0);
    if (patch.platformId !== undefined) draft.platformId = patch.platformId;
    if (patch.notes !== undefined) draft.notes = String(patch.notes || '').trim();
    if (patch.tradeIn !== undefined && draft.isBarter) {
      draft.tradeIn = { ...(draft.tradeIn || {}), ...patch.tradeIn };
      draft.tradeInValue = Number(draft.tradeIn.tradeInValue || 0);
      draft.barterDirection =
        draft.salePrice > draft.tradeInValue
          ? 'CUSTOMER_TOPS_UP'
          : draft.tradeInValue > draft.salePrice
            ? 'STORE_TOPS_UP'
            : 'EVEN';
      draft.netDifference = Math.abs(draft.salePrice - draft.tradeInValue);
    }
    if (patch.paymentDraft !== undefined) {
      draft.paymentDraft = { ...(draft.paymentDraft || {}), ...patch.paymentDraft };
    }
    draft.updatedAt = new Date().toISOString();
    this._logAudit('UPDATE_DRAFT', draft.isBarter ? 'barter' : 'sale_draft', draft.id, before, draft);
    this._notify();
    return draft;
  }

  deleteDraftTransaction(draftId) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus draft transaksi');
    const idx = this.state.barters.findIndex((b) => b.id === draftId);
    if (idx < 0) throw new Error('Draft tidak ditemukan');
    const [removed] = this.state.barters.splice(idx, 1);
    this._logAudit('DELETE_DRAFT', 'barter_draft', draftId, removed, null);
    this._notify();
    return true;
  }

  finalizeDraftTransaction(draftId, overrides = {}) {
    const draft = this.state.barters.find((b) => b.id === draftId && b.status === 'DRAFT');
    if (!draft) throw new Error('Draft transaksi tidak ditemukan');
    const merged = {
      ...draft,
      ...overrides,
      tradeIn: draft.isBarter ? { ...(draft.tradeIn || {}), ...(overrides.tradeIn || {}) } : null,
      paymentDraft: { ...(draft.paymentDraft || {}), ...(overrides.paymentDraft || {}) },
    };
    const pd = merged.paymentDraft || {};
    const sale = this.createSale({
      unitId: merged.unitId,
      saleDate: merged.saleDate,
      customerName: merged.customerName,
      customerPhone: merged.customerPhone,
      salePrice: Number(merged.salePrice || 0),
      transactionType: merged.isBarter ? 'Barter' : 'Penjualan',
      platformId: merged.platformId,
      notes: merged.notes,
      isBarter: merged.isBarter,
      tradeIn: merged.isBarter ? merged.tradeIn : null,
      initialPaymentAmount: Number(pd.initialPaymentAmount || 0),
      paymentMethodId: pd.initialPaymentAmount > 0 ? pd.paymentMethodId : null,
      paymentDate: pd.initialPaymentAmount > 0 ? pd.paymentDate || merged.saleDate : null,
      targetAccountId: pd.initialPaymentAmount > 0 ? pd.targetAccountId : null,
      requiresSettlement: Boolean(pd.requiresSettlement),
      expectedSettlementDate: pd.requiresSettlement ? pd.expectedSettlementDate : null,
    });
    // Record dedicated barter metadata and mark draft finalized
    draft.status = 'FINALIZED';
    draft.linkedSaleId = sale.id;
    draft.updatedAt = new Date().toISOString();
    sale.barterRecordId = draft.id;
    sale.barterCode = draft.isBarter ? draft.number : null;
    this._notify();
    return sale;
  }

  // Dedicated Reseller Workspace: List Barang -> Ceklis Sampai Toko (BC + IMEI) -> Inventory -> Penjualan & Utang PJ/Supplier
  createResellerBatch({ entryMode = 'PO', batchMeta = {}, items = [] }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat data Reseller');
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Minimal 1 unit HP wajib diisi');
    }
    const today = todayWIB();
    const batchCode = `RSB-${today.replace(/-/g, '')}-${String(Math.floor(Math.random() * 900) + 100)}`;
    const hasBatchShipping =
      batchMeta.biayaPengirimanTotal !== undefined &&
      batchMeta.biayaPengirimanTotal !== null &&
      batchMeta.biayaPengirimanTotal !== '';
    const rawBatchShipping = hasBatchShipping ? Number(batchMeta.biayaPengirimanTotal) : 0;
    this._assertIntegerAmount(rawBatchShipping, 'Biaya Pengiriman', { allowZero: true });
    const shippingShares = hasBatchShipping ? splitShippingEvenly(rawBatchShipping, items.length) : [];
    const computedBatchShippingTotal = hasBatchShipping
      ? rawBatchShipping
      : items.reduce((s, raw) => s + Math.max(0, Math.trunc(Number(raw.biayaPengiriman ?? raw.fee ?? 0))), 0);

    const created = [];

    for (let idx = 0; idx < items.length; idx++) {
      const raw = items[idx];
      const tipeHp = String(raw.tipeHp || '').trim();
      if (!tipeHp) throw new Error('Tipe HP wajib diisi pada setiap baris unit');

      const hargaBeli = Number(raw.hargaBeli ?? raw.hargaTake ?? 0);
      const pajak = Number(raw.pajak || 0);
      const biayaPengiriman =
        raw.biayaPengiriman !== undefined
          ? Number(raw.biayaPengiriman)
          : hasBatchShipping
            ? shippingShares[idx]
            : Number(raw.fee || 0);
      const hargaJual = Number(raw.hargaJual || 0);
      this._assertIntegerAmount(hargaBeli, 'Harga Take', { allowZero: true });
      this._assertIntegerAmount(pajak, 'Pajak', { allowZero: true });
      this._assertIntegerAmount(biayaPengiriman, 'Biaya Pengiriman', { allowZero: true });
      this._assertIntegerAmount(hargaJual, 'Harga Jual', { allowZero: true });

      const pjVal = String(raw.pj ?? batchMeta.pj ?? '').trim();
      const tipperVal = String(raw.namaTipper ?? batchMeta.namaTipper ?? '').trim();
      const supplierVal = String(raw.namaSeller ?? batchMeta.namaSeller ?? '').trim();

      const isSupplierDebt = Boolean(supplierVal && hargaBeli > 0);
      const isPjDebt = Boolean(pjVal && pajak > 0);

      const sold = Boolean(raw.sold);
      const arrivedAtStore = sold
        ? true
        : raw.arrivedAtStore !== undefined
          ? Boolean(raw.arrivedAtStore)
          : batchMeta.arrivedAtStore !== undefined
            ? Boolean(batchMeta.arrivedAtStore)
            : entryMode === 'LANDING';

      const imei1 = arrivedAtStore ? String(raw.imei1 || '').trim() : '';
      const imei2 = arrivedAtStore ? String(raw.imei2 || '').trim() : '';
      const isBc = arrivedAtStore ? Boolean(raw.isBc) : false;
      const tanggalSampai = arrivedAtStore
        ? String(raw.tanggalSampai || batchMeta.tanggalSampai || raw.tanggalLanding || batchMeta.tanggalLanding || today).trim()
        : '';

      const readinessStatus = sold
        ? 'SOLD'
        : !arrivedAtStore
          ? 'OTW'
          : RESELLER_ARRIVED_UNSOLD_STATUSES.includes(raw.readinessStatus)
            ? raw.readinessStatus
            : 'AVAILABLE';

      const statusLanding =
        raw.statusLanding !== undefined
          ? String(raw.statusLanding ?? '').trim()
          : sold
            ? 'SOLD'
            : arrivedAtStore
              ? entryMode === 'LANDING'
                ? 'LANDING'
                : readinessStatus
              : 'PO';

      if (pjVal && !this.state.resellerPjs.includes(pjVal)) {
        this.state.resellerPjs.push(pjVal);
      }
      if (tipperVal && !this.state.resellerTippers.includes(tipperVal)) {
        this.state.resellerTippers.push(tipperVal);
      }
      if (supplierVal && !this.state.resellerSuppliers.includes(supplierVal)) {
        this.state.resellerSuppliers.push(supplierVal);
      }

      this.state.sequences.reseller = (this.state.sequences.reseller || 0) + 1;
      const orderCode = `RS-${today.replace(/-/g, '')}-${String(this.state.sequences.reseller).padStart(4, '0')}`;
      const hargaModal = hargaBeli + pajak + biayaPengiriman;
      const tanggalJual = String(raw.tanggalJual || batchMeta.tanggalJual || (sold ? today : '')).trim();
      const salePaidAmount = sold
        ? Math.max(0, Math.trunc(Number(raw.salePaidAmount ?? hargaJual)))
        : 0;
      const salePaymentMethod = String(raw.salePaymentMethod || batchMeta.salePaymentMethod || '').trim();

      const row = {
        id: generateId('rsl'),
        orderCode,
        batchCode,
        entryMode: arrivedAtStore ? 'LANDING' : 'PO',
        tanggalKirim: String(raw.tanggalKirim || batchMeta.tanggalKirim || today).trim(),
        tanggalSampai,
        tanggalLanding: tanggalSampai,
        arrivedAtStore,
        isBc,
        readinessStatus,
        statusLanding,
        tanggalJual,
        namaSeller: supplierVal,
        customerName: String(raw.customerName || batchMeta.customerName || '').trim(),
        customerPhone: String(raw.customerPhone || batchMeta.customerPhone || '').trim(),
        customerAddress: String(raw.customerAddress || batchMeta.customerAddress || '').trim(),
        tipeHp,
        kapasitas: String(raw.kapasitas || '').trim(),
        warna: String(raw.warna || '').trim(),
        imei1,
        imei2,
        hargaBeli,
        pajak,
        biayaPengiriman,
        biayaPengirimanTotal: computedBatchShippingTotal,
        fee: biayaPengiriman,
        hargaModal,
        hargaTotal: hargaModal,
        isSupplierDebt,
        isPjDebt,
        pj: pjVal,
        namaTipper: tipperVal,
        noResi: String(raw.noResi || batchMeta.noResi || '').trim(),
        resiLalamove: String(raw.resiLalamove || batchMeta.resiLalamove || '').trim(),
        hargaJual,
        salePaymentMethod,
        salePaidAmount,
        saleNotes: String(raw.saleNotes || '').trim(),
        salePayments:
          sold && salePaidAmount > 0
            ? [{ id: generateId('rsp'), date: tanggalJual || today, amount: salePaidAmount, method: salePaymentMethod, notes: 'Pembayaran awal' }]
            : [],
        sold,
        keterangan: String(raw.keterangan || batchMeta.keterangan || '').trim(),
        createdBy: this.getCurrentUser().id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.state.resellerOrders.push(row);
      created.push(row);
    }

    this._logAudit('CREATE_RESELLER_BATCH', 'reseller', batchCode, null, {
      count: created.length,
      biayaPengirimanTotal: computedBatchShippingTotal,
    });
    this._notify();
    return created;
  }

  /**
   * Create 1 or more Shipment Cards in a single submission.
   * Each card can either join an existing No. Resi (from DB or an earlier card) or create a new No. Resi.
   * Biaya Pengiriman for each No. Resi is split evenly across ALL units belonging to that No. Resi.
   */
  createResellerShipments(cards = []) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat data Reseller');
    if (!Array.isArray(cards) || cards.length === 0) {
      throw new Error('Minimal 1 card pengiriman wajib diisi');
    }

    const today = todayWIB();

    // Upfront validation for immediate shipping account deductions (keep state atomic if balance insufficient)
    const plannedShipByAcc = new Map();
    const seenResiPre = new Map();
    for (let cIdx = 0; cIdx < cards.length; cIdx++) {
      const card = cards[cIdx];
      const rawResi = String(card.noResi || '').trim() || `__auto_${cIdx}`;
      const rNorm = rawResi.toLowerCase();
      const cShip = Number(card.biayaPengirimanTotal || 0);
      this._assertIntegerAmount(cShip, 'Biaya Pengiriman', { allowZero: true });
      const accId = String(card.shippingAccountId || '').trim();
      if (!seenResiPre.has(rNorm)) {
        seenResiPre.set(rNorm, { shippingTotal: cShip, shippingAccountId: accId });
      } else if (card.addToShipping && cShip > 0) {
        const prev = seenResiPre.get(rNorm);
        prev.shippingTotal += cShip;
        if (!prev.shippingAccountId && accId) prev.shippingAccountId = accId;
      }
    }
    for (const [rNorm, info] of seenResiPre.entries()) {
      if (!info.shippingAccountId || info.shippingTotal <= 0) continue;
      const acc = (this.state.resellerAccounts || []).find((a) => a.id === info.shippingAccountId && a.isActive);
      if (!acc) throw new Error('Rekening Reseller untuk bayar ongkir tidak valid');
      const alreadyPaid = (this.state.resellerShippingPayments || [])
        .filter((p) => String(p.noResi || '').trim().toLowerCase() === rNorm)
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      const toPay = Math.max(0, info.shippingTotal - alreadyPaid);
      if (toPay > 0) {
        plannedShipByAcc.set(acc.id, (plannedShipByAcc.get(acc.id) || 0) + toPay);
      }
    }
    if (!this.state.business.allowNegativeCash) {
      for (const [accId, needed] of plannedShipByAcc.entries()) {
        const acc = (this.state.resellerAccounts || []).find((a) => a.id === accId);
        const bal = this.getResellerAccountBalance(accId);
        if (bal < needed) {
          throw new Error(
            `Saldo ${acc?.name || 'Rekening Reseller'} tidak mencukupi untuk bayar ongkir Rp${needed.toLocaleString('id-ID')} (Saldo: Rp${bal.toLocaleString('id-ID')})`
          );
        }
      }
    }

    const createdAll = [];
    const touchedResiTotals = new Map(); // normalizedResi -> { resiDisplay, batchCode, shippingTotal }

    for (let cIdx = 0; cIdx < cards.length; cIdx++) {
      const card = cards[cIdx];
      const items = Array.isArray(card.items) ? card.items : [];
      if (items.length === 0) {
        throw new Error(`Card Pengiriman #${cIdx + 1} wajib memiliki minimal 1 unit HP`);
      }

      const rawResi = String(card.noResi || '').trim();
      const generatedCode = `RSB-${today.replace(/-/g, '')}-${String(Math.floor(Math.random() * 900) + 100)}`;
      const resiDisplay = rawResi || generatedCode;
      const resiNorm = resiDisplay.toLowerCase();

      // Check whether this No. Resi already exists in DB or in an earlier card of this submission
      const existingInDb = (this.state.resellerOrders || []).filter(
        (r) => String(r.noResi || r.batchCode || '').trim().toLowerCase() === resiNorm
      );
      const existingTouched = touchedResiTotals.get(resiNorm);

      let resolvedBatchCode;
      if (existingTouched) {
        resolvedBatchCode = existingTouched.batchCode;
      } else if (existingInDb.length > 0) {
        resolvedBatchCode = existingInDb[0].batchCode || generatedCode;
      } else {
        resolvedBatchCode = generatedCode;
      }

      const cardShip = Number(card.biayaPengirimanTotal || 0);
      this._assertIntegerAmount(cardShip, 'Biaya Pengiriman', { allowZero: true });

      if (!existingTouched) {
        const dbShipTotal =
          existingInDb.length > 0
            ? existingInDb[0].biayaPengirimanTotal ||
              existingInDb.reduce((s, r) => s + Number(r.biayaPengiriman ?? r.fee ?? 0), 0)
            : 0;
        const resolvedShipTotal =
          card.biayaPengirimanTotal !== undefined && card.biayaPengirimanTotal !== null && card.biayaPengirimanTotal !== ''
            ? cardShip
            : dbShipTotal;
        touchedResiTotals.set(resiNorm, {
          resiDisplay: existingInDb[0]?.noResi || resiDisplay,
          batchCode: resolvedBatchCode,
          shippingTotal: resolvedShipTotal,
          shippingAccountId: String(card.shippingAccountId || '').trim(),
          shippingDate: String(card.tanggalKirim || today).trim(),
        });
      } else if (card.addToShipping && cardShip > 0) {
        existingTouched.shippingTotal += cardShip;
        if (!existingTouched.shippingAccountId && card.shippingAccountId) {
          existingTouched.shippingAccountId = String(card.shippingAccountId).trim();
        }
      }

      const pjVal = String(card.pj || '').trim();
      const tipperVal = String(card.namaTipper || '').trim();
      const supplierVal = String(card.namaSeller || '').trim();
      const tanggalKirim = String(card.tanggalKirim || today).trim();
      const keterangan = String(card.keterangan || '').trim();

      if (pjVal && !this.state.resellerPjs.includes(pjVal)) this.state.resellerPjs.push(pjVal);
      if (tipperVal && !this.state.resellerTippers.includes(tipperVal)) this.state.resellerTippers.push(tipperVal);
      if (supplierVal && !this.state.resellerSuppliers.includes(supplierVal)) this.state.resellerSuppliers.push(supplierVal);

      for (const raw of items) {
        const tipeHp = String(raw.tipeHp || '').trim();
        if (!tipeHp) throw new Error('Tipe HP wajib diisi pada setiap unit');
        const hargaBeli = Number(raw.hargaBeli ?? raw.hargaTake ?? 0);
        const pajak = Number(raw.pajak || 0);
        this._assertIntegerAmount(hargaBeli, 'Harga Take', { allowZero: true });
        this._assertIntegerAmount(pajak, 'Pajak', { allowZero: true });

        this.state.sequences.reseller = (this.state.sequences.reseller || 0) + 1;
        const orderCode = `RS-${today.replace(/-/g, '')}-${String(this.state.sequences.reseller).padStart(4, '0')}`;
        const finalResi = touchedResiTotals.get(resiNorm).resiDisplay;

        const row = {
          id: generateId('rsl'),
          orderCode,
          batchCode: resolvedBatchCode,
          entryMode: 'PO',
          tanggalKirim,
          tanggalSampai: '',
          tanggalLanding: '',
          arrivedAtStore: false,
          isBc: false,
          readinessStatus: 'OTW',
          statusLanding: 'OTW',
          tanggalJual: '',
          namaSeller: supplierVal,
          customerName: '',
          customerPhone: '',
          customerAddress: '',
          tipeHp,
          kapasitas: String(raw.kapasitas || '').trim(),
          warna: String(raw.warna || '').trim(),
          imei1: '',
          imei2: '',
          hargaBeli,
          pajak,
          biayaPengiriman: 0,
          biayaPengirimanTotal: 0,
          fee: 0,
          hargaModal: hargaBeli + pajak,
          hargaTotal: hargaBeli + pajak,
          isSupplierDebt: Boolean(supplierVal && hargaBeli > 0),
          isPjDebt: Boolean(pjVal && pajak > 0),
          pj: pjVal,
          namaTipper: tipperVal,
          noResi: finalResi,
          resiLalamove: '',
          hargaJual: 0,
          salePaymentMethod: '',
          salePaidAmount: 0,
          saleNotes: '',
          salePayments: [],
          sold: false,
          keterangan,
          createdBy: this.getCurrentUser()?.id || null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        this.state.resellerOrders.push(row);
        createdAll.push(row);
      }
    }

    // Evenly distribute Biaya Pengiriman across ALL units in each touched No. Resi
    const nowIso = new Date().toISOString();
    for (const [resiNorm, info] of touchedResiTotals.entries()) {
      const groupRows = this.state.resellerOrders.filter(
        (r) => String(r.noResi || r.batchCode || '').trim().toLowerCase() === resiNorm
      );
      if (groupRows.length === 0) continue;
      const shares = splitShippingEvenly(info.shippingTotal, groupRows.length);
      groupRows.forEach((r, idx) => {
        r.biayaPengirimanTotal = info.shippingTotal;
        r.biayaPengiriman = shares[idx];
        r.fee = shares[idx];
        r.hargaModal = r.hargaBeli + r.pajak + r.biayaPengiriman;
        r.hargaTotal = r.hargaModal;
        r.updatedAt = nowIso;
      });

      if (info.shippingAccountId && info.shippingTotal > 0) {
        const acc = (this.state.resellerAccounts || []).find((a) => a.id === info.shippingAccountId && a.isActive);
        if (acc) {
          if (!Array.isArray(this.state.resellerShippingPayments)) this.state.resellerShippingPayments = [];
          const alreadyPaid = this.state.resellerShippingPayments
            .filter((p) => String(p.noResi || '').trim().toLowerCase() === resiNorm)
            .reduce((s, p) => s + Number(p.amount || 0), 0);
          const toPay = Math.max(0, info.shippingTotal - alreadyPaid);
          if (toPay > 0) {
            this.state.resellerShippingPayments.push({
              id: generateId('rshp'),
              noResi: info.resiDisplay,
              paymentDate: info.shippingDate || today,
              amount: toPay,
              accountId: acc.id,
              paymentMethod: acc.name,
              notes: `Bayar ongkir langsung saat input Resi ${info.resiDisplay}`,
              createdBy: this.getCurrentUser()?.id || null,
              createdAt: nowIso,
            });
          }
        }
      }
    }

    this._logAudit('CREATE_RESELLER_SHIPMENTS', 'reseller', `${cards.length}_cards`, null, {
      cardCount: cards.length,
      unitCount: createdAll.length,
      resis: [...touchedResiTotals.values()].map((x) => x.resiDisplay),
    });
    this._notify();
    return createdAll;
  }

  /**
   * Mark arrival & fill BC + IMEI 1/2 for all units inside a No. Resi (per-resi checklist + arrival date).
   */
  markResellerResiArrived({ resiKey, tanggalSampai = todayWIB(), units = [] }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah status barang Reseller');
    const cleanResi = String(resiKey || '').trim();
    if (!cleanResi) throw new Error('No. Resi wajib diisi');
    if (tanggalSampai) this._assertDate(tanggalSampai, 'Tanggal sampai toko');

    const nowIso = new Date().toISOString();
    const updated = [];

    for (const spec of units) {
      const row = (this.state.resellerOrders || []).find((r) => r.id === spec.id);
      if (!row || row.sold) continue;
      const arrived = Boolean(spec.arrivedAtStore);
      if (arrived) {
        row.arrivedAtStore = true;
        row.tanggalSampai = String(tanggalSampai || row.tanggalSampai || todayWIB()).trim();
        row.tanggalLanding = row.tanggalSampai;
        row.isBc = Boolean(spec.isBc);
        row.imei1 = String(spec.imei1 || '').trim();
        row.imei2 = String(spec.imei2 || '').trim();
        row.readinessStatus = RESELLER_ARRIVED_UNSOLD_STATUSES.includes(spec.readinessStatus)
          ? spec.readinessStatus
          : RESELLER_ARRIVED_UNSOLD_STATUSES.includes(row.readinessStatus)
            ? row.readinessStatus
            : 'AVAILABLE';
        row.statusLanding = row.readinessStatus;
        row.entryMode = 'LANDING';
      } else {
        row.arrivedAtStore = false;
        row.tanggalSampai = '';
        row.tanggalLanding = '';
        row.isBc = false;
        row.imei1 = '';
        row.imei2 = '';
        row.readinessStatus = 'OTW';
        row.statusLanding = 'OTW';
        row.entryMode = 'PO';
      }
      row.updatedAt = nowIso;
      updated.push(row);
    }

    this._logAudit('MARK_RESELLER_RESI_ARRIVED', 'reseller', cleanResi, null, {
      resiKey: cleanResi,
      tanggalSampai,
      count: updated.length,
    });
    this._notify();
    return updated;
  }

  markResellerUnitArrived(
    id,
    { arrivedAtStore = true, tanggalSampai = todayWIB(), isBc = false, imei1 = '', imei2 = '', readinessStatus = 'AVAILABLE' } = {}
  ) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah status barang Reseller');
    const row = this.state.resellerOrders.find((r) => r.id === id);
    if (!row) throw new Error('Data reseller tidak ditemukan');
    if (row.sold && !arrivedAtStore) {
      throw new Error('Unit yang sudah terjual tidak dapat dibatalkan status sampai tokonya');
    }
    const before = { ...row };
    if (arrivedAtStore) {
      row.arrivedAtStore = true;
      row.tanggalSampai = String(tanggalSampai || row.tanggalSampai || todayWIB()).trim();
      row.tanggalLanding = row.tanggalSampai;
      row.isBc = Boolean(isBc);
      row.imei1 = String(imei1 !== undefined ? imei1 : row.imei1 || '').trim();
      row.imei2 = String(imei2 !== undefined ? imei2 : row.imei2 || '').trim();
      if (!row.sold) {
        row.readinessStatus = RESELLER_ARRIVED_UNSOLD_STATUSES.includes(readinessStatus)
          ? readinessStatus
          : RESELLER_ARRIVED_UNSOLD_STATUSES.includes(row.readinessStatus)
            ? row.readinessStatus
            : 'AVAILABLE';
        row.statusLanding = row.readinessStatus;
      }
      row.entryMode = 'LANDING';
    } else {
      row.arrivedAtStore = false;
      row.tanggalSampai = '';
      row.tanggalLanding = '';
      row.isBc = false;
      row.imei1 = '';
      row.imei2 = '';
      row.readinessStatus = 'OTW';
      row.statusLanding = 'OTW';
      row.entryMode = 'PO';
    }
    row.updatedAt = new Date().toISOString();
    this._logAudit('MARK_RESELLER_ARRIVED', 'reseller', id, before, row);
    this._notify();
    return row;
  }

  updateResellerReadiness(id, readinessStatus) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah status kesiapan unit Reseller');
    const row = this.state.resellerOrders.find((r) => r.id === id);
    if (!row) throw new Error('Data reseller tidak ditemukan');
    if (row.sold) throw new Error('Status unit yang sudah terjual tidak dapat diubah langsung');
    if (!row.arrivedAtStore) {
      throw new Error('Ceklis barang Sampai Toko terlebih dahulu sebelum mengatur status kesiapan');
    }
    if (!RESELLER_ARRIVED_UNSOLD_STATUSES.includes(readinessStatus)) {
      throw new Error('Status kesiapan harus Siap Jual, Maintenance, atau Belum Siap Jual');
    }
    const before = { readinessStatus: row.readinessStatus };
    row.readinessStatus = readinessStatus;
    row.statusLanding = readinessStatus;
    row.updatedAt = new Date().toISOString();
    this._logAudit('UPDATE_RESELLER_READINESS', 'reseller', id, before, { readinessStatus });
    this._notify();
    return row;
  }

  updateResellerBatchShipping(batchOrResiKey, biayaPengirimanTotal) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah biaya pengiriman');
    const total = Number(biayaPengirimanTotal || 0);
    this._assertIntegerAmount(total, 'Biaya Pengiriman', { allowZero: true });
    const keyLower = String(batchOrResiKey || '').trim().toLowerCase();
    const rows = this.state.resellerOrders.filter(
      (r) =>
        String(r.noResi || '').trim().toLowerCase() === keyLower ||
        String(r.batchCode || '').trim().toLowerCase() === keyLower
    );
    if (rows.length === 0) throw new Error('Pengiriman / No. Resi tidak ditemukan');
    const shares = splitShippingEvenly(total, rows.length);
    const nowIso = new Date().toISOString();
    rows.forEach((r, idx) => {
      r.biayaPengirimanTotal = total;
      r.biayaPengiriman = shares[idx];
      r.fee = shares[idx];
      r.hargaModal = r.hargaBeli + r.pajak + r.biayaPengiriman;
      r.hargaTotal = r.hargaModal;
      r.updatedAt = nowIso;
    });
    this._logAudit('UPDATE_RESELLER_SHIPPING', 'reseller', batchOrResiKey, null, {
      biayaPengirimanTotal: total,
      unitCount: rows.length,
    });
    this._notify();
    return rows;
  }

  sellResellerUnit(
    id,
    {
      customerName,
      customerPhone = '',
      customerAddress = '',
      tanggalJual = todayWIB(),
      hargaJual,
      salePaymentMethod = '',
      salePaidAmount = null,
      saleAccountId = '',
      saleNotes = '',
      noResi = undefined,
    }
  ) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat penjualan Reseller');
    const row = this.state.resellerOrders.find((r) => r.id === id);
    if (!row) throw new Error('Unit reseller tidak ditemukan');
    if (row.sold) throw new Error('Unit ini sudah terjual');
    if (!row.arrivedAtStore) {
      throw new Error('Unit masih OTW - ceklis Sampai Toko dan isi IMEI terlebih dahulu sebelum dijual');
    }
    if (row.readinessStatus !== 'AVAILABLE') {
      throw new Error('Hanya unit berstatus Siap Jual yang bisa dijual. Ubah status di Inventory Reseller terlebih dahulu.');
    }
    const cleanCustomer = String(customerName || '').trim();
    if (!cleanCustomer) throw new Error('Nama customer wajib diisi');
    this._assertDate(tanggalJual, 'Tanggal jual');
    const price = Number(hargaJual || 0);
    this._assertIntegerAmount(price, 'Harga Jual');
    const paid = salePaidAmount === null || salePaidAmount === undefined || salePaidAmount === '' ? price : Number(salePaidAmount);
    this._assertIntegerAmount(paid, 'Nominal pembayaran', { allowZero: true });
    if (paid > price) throw new Error('Nominal pembayaran tidak boleh melebihi Harga Jual');

    const before = { ...row };
    row.customerName = cleanCustomer;
    row.customerPhone = String(customerPhone || '').trim();
    row.customerAddress = String(customerAddress || '').trim();
    row.tanggalJual = tanggalJual;
    row.hargaJual = price;
    row.salePaymentMethod = String(salePaymentMethod || '').trim();
    row.saleAccountId = String(saleAccountId || '').trim();
    row.saleNotes = String(saleNotes || '').trim();
    row.salePaidAmount = paid;
    row.salePayments =
      paid > 0
        ? [
            {
              id: generateId('rsp'),
              date: tanggalJual,
              amount: paid,
              method: row.salePaymentMethod,
              accountId: row.saleAccountId,
              notes: row.saleNotes || 'Pembayaran awal',
            },
          ]
        : [];
    if (noResi !== undefined) row.noResi = String(noResi || '').trim();
    row.sold = true;
    row.readinessStatus = 'SOLD';
    row.statusLanding = 'SOLD';
    row.updatedAt = new Date().toISOString();

    this._logAudit('SELL_RESELLER_UNIT', 'reseller', id, before, row);
    this._notify();
    return row;
  }

  addResellerSalePayment(id, { paymentDate = todayWIB(), amount, method = '', accountId = '', notes = '' }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat pembayaran penjualan Reseller');
    const row = this.state.resellerOrders.find((r) => r.id === id);
    if (!row || !row.sold) throw new Error('Transaksi penjualan reseller tidak ditemukan');
    this._assertDate(paymentDate, 'Tanggal pembayaran');
    const amt = Number(amount || 0);
    this._assertIntegerAmount(amt, 'Nominal pembayaran');
    const remaining = Math.max(0, (row.hargaJual || 0) - (row.salePaidAmount || 0));
    if (remaining <= 0) throw new Error('Penjualan ini sudah lunas');
    if (amt > remaining) {
      throw new Error(`Nominal pembayaran melebihi sisa piutang (Sisa: Rp${remaining.toLocaleString('id-ID')})`);
    }
    if (!Array.isArray(row.salePayments)) row.salePayments = [];
    row.salePayments.push({
      id: generateId('rsp'),
      date: paymentDate,
      amount: amt,
      method: String(method || row.salePaymentMethod || '').trim(),
      accountId: String(accountId || row.saleAccountId || '').trim(),
      notes: String(notes || '').trim(),
    });
    row.salePaidAmount = (row.salePaidAmount || 0) + amt;
    row.updatedAt = new Date().toISOString();
    this._logAudit('ADD_RESELLER_SALE_PAYMENT', 'reseller', id, null, { paymentDate, amount: amt });
    this._notify();
    return row;
  }

  cancelResellerSale(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin membatalkan penjualan Reseller');
    const row = this.state.resellerOrders.find((r) => r.id === id);
    if (!row) throw new Error('Data reseller tidak ditemukan');
    const before = { ...row };
    row.sold = false;
    row.readinessStatus = row.arrivedAtStore ? 'AVAILABLE' : 'OTW';
    row.statusLanding = row.readinessStatus;
    row.tanggalJual = '';
    row.hargaJual = 0;
    row.salePaidAmount = 0;
    row.salePayments = [];
    row.customerName = '';
    row.customerPhone = '';
    row.customerAddress = '';
    row.salePaymentMethod = '';
    row.saleNotes = '';
    row.updatedAt = new Date().toISOString();
    this._logAudit('CANCEL_RESELLER_SALE', 'reseller', id, before, row);
    this._notify();
    return row;
  }

  updateResellerOrder(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah data Reseller');
    const row = this.state.resellerOrders.find((r) => r.id === id);
    if (!row) throw new Error('Data reseller tidak ditemukan');
    const before = { ...row };

    const nextSold = patch.sold !== undefined ? Boolean(patch.sold) : Boolean(row.sold);
    const nextArrived = nextSold
      ? true
      : patch.arrivedAtStore !== undefined
        ? Boolean(patch.arrivedAtStore)
        : Boolean(row.arrivedAtStore);

    if (!nextArrived) {
      const tryingSetImei =
        (patch.imei1 !== undefined && String(patch.imei1 || '').trim() !== '') ||
        (patch.imei2 !== undefined && String(patch.imei2 || '').trim() !== '');
      if (tryingSetImei) {
        throw new Error('Ceklis barang Sampai Toko terlebih dahulu sebelum mengisi IMEI 1 / IMEI 2');
      }
      if (patch.isBc === true) {
        throw new Error('Ceklis barang Sampai Toko terlebih dahulu sebelum mengatur status BC');
      }
    }

    const textFields = [
      'entryMode', 'tanggalKirim', 'tanggalSampai', 'tanggalJual', 'namaSeller', 'customerName',
      'customerPhone', 'customerAddress', 'tipeHp', 'kapasitas', 'warna', 'imei1', 'imei2',
      'tanggalLanding', 'statusLanding', 'pj', 'namaTipper', 'noResi', 'resiLalamove',
      'salePaymentMethod', 'saleNotes', 'keterangan',
    ];
    for (const f of textFields) {
      if (patch[f] !== undefined) row[f] = String(patch[f] ?? '').trim();
    }
    if (patch.arrivedAtStore !== undefined || nextSold) {
      row.arrivedAtStore = nextArrived;
    }
    if (patch.isBc !== undefined) row.isBc = nextArrived ? Boolean(patch.isBc) : false;
    if (patch.isSupplierDebt !== undefined) row.isSupplierDebt = Boolean(patch.isSupplierDebt);
    if (patch.isPjDebt !== undefined) row.isPjDebt = Boolean(patch.isPjDebt);

    if (row.pj && !this.state.resellerPjs.includes(row.pj)) {
      this.state.resellerPjs.push(row.pj);
    }
    if (row.namaTipper && !this.state.resellerTippers.includes(row.namaTipper)) {
      this.state.resellerTippers.push(row.namaTipper);
    }
    if (row.namaSeller && !this.state.resellerSuppliers.includes(row.namaSeller)) {
      this.state.resellerSuppliers.push(row.namaSeller);
    }
    if (patch.hargaBeli !== undefined || patch.hargaTake !== undefined) {
      const v = Number(patch.hargaBeli ?? patch.hargaTake ?? 0);
      this._assertIntegerAmount(v, 'Harga Take', { allowZero: true });
      row.hargaBeli = v;
    }
    if (patch.pajak !== undefined) {
      const v = Number(patch.pajak || 0);
      this._assertIntegerAmount(v, 'Pajak', { allowZero: true });
      row.pajak = v;
    }
    if (patch.biayaPengiriman !== undefined || patch.fee !== undefined) {
      const v = Number(patch.biayaPengiriman ?? patch.fee ?? 0);
      this._assertIntegerAmount(v, 'Biaya Pengiriman', { allowZero: true });
      row.biayaPengiriman = v;
      row.fee = v;
    }
    if (patch.biayaPengirimanTotal !== undefined) {
      const v = Number(patch.biayaPengirimanTotal || 0);
      this._assertIntegerAmount(v, 'Total Biaya Pengiriman', { allowZero: true });
      row.biayaPengirimanTotal = v;
    }
    if (patch.hargaJual !== undefined) {
      const v = Number(patch.hargaJual || 0);
      this._assertIntegerAmount(v, 'Harga Jual', { allowZero: true });
      row.hargaJual = v;
    }
    if (patch.salePaidAmount !== undefined) {
      const v = Number(patch.salePaidAmount || 0);
      this._assertIntegerAmount(v, 'Nominal Pembayaran', { allowZero: true });
      if (row.hargaJual > 0 && v > row.hargaJual) {
        throw new Error('Nominal pembayaran tidak boleh melebihi Harga Jual');
      }
      row.salePaidAmount = v;
    }

    row.isSupplierDebt = Boolean(String(row.namaSeller || '').trim() && (row.hargaBeli || 0) > 0);
    row.isPjDebt = Boolean(String(row.pj || '').trim() && (row.pajak || 0) > 0);

    if (!row.arrivedAtStore) {
      row.imei1 = '';
      row.imei2 = '';
      row.isBc = false;
      row.tanggalSampai = '';
      row.tanggalLanding = '';
      row.readinessStatus = 'OTW';
      row.statusLanding = 'OTW';
      row.entryMode = 'PO';
    } else {
      if (!row.tanggalSampai) row.tanggalSampai = row.tanggalLanding || todayWIB();
      row.tanggalLanding = row.tanggalSampai;
      row.entryMode = 'LANDING';
      if (nextSold) {
        row.sold = true;
        row.readinessStatus = 'SOLD';
        row.statusLanding = 'SOLD';
        if (!row.tanggalJual) row.tanggalJual = row.tanggalKirim || todayWIB();
        if (patch.sold === true && patch.salePaidAmount === undefined && row.salePaidAmount === 0 && row.hargaJual > 0) {
          row.salePaidAmount = row.hargaJual;
        }
      } else {
        row.sold = false;
        if (patch.readinessStatus && RESELLER_ARRIVED_UNSOLD_STATUSES.includes(patch.readinessStatus)) {
          row.readinessStatus = patch.readinessStatus;
        } else if (!RESELLER_ARRIVED_UNSOLD_STATUSES.includes(row.readinessStatus)) {
          row.readinessStatus = 'AVAILABLE';
        }
        row.statusLanding = row.readinessStatus;
      }
    }

    row.fee = row.biayaPengiriman;
    row.hargaModal = row.hargaBeli + row.pajak + row.biayaPengiriman;
    row.hargaTotal = row.hargaModal;
    row.updatedAt = new Date().toISOString();

    this._logAudit('UPDATE', 'reseller', id, before, row);
    this._notify();
    return row;
  }

  deleteResellerOrder(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus data Reseller');
    const idx = this.state.resellerOrders.findIndex((r) => r.id === id);
    if (idx < 0) throw new Error('Data reseller tidak ditemukan');
    const [removed] = this.state.resellerOrders.splice(idx, 1);
    this._logAudit('DELETE', 'reseller', id, removed, null);
    this._notify();
    return true;
  }

  // Reseller Accumulated Debt (Utang Supplier dari Harga Take, Utang PJ dari Pajak) & Debt Payments
  getResellerDebtSummary(asOfDate = null) {
    const orders = (this.state.resellerOrders || []).filter((r) => {
      if (!asOfDate) return true;
      const d = r.tanggalKirim || (r.createdAt || '').slice(0, 10) || '1970-01-01';
      return d <= asOfDate;
    });
    const payments = (this.state.resellerDebtPayments || []).filter(
      (p) => !asOfDate || !p.paymentDate || p.paymentDate <= asOfDate
    );

    const buildPartyList = (partyType) => {
      const map = new Map();
      const getOrCreate = (rawName) => {
        const displayName = String(rawName || '').trim() || (partyType === 'SUPPLIER' ? 'Supplier Tanpa Nama' : 'PJ Tanpa Nama');
        const key = displayName.toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            partyType,
            partyName: displayName,
            unitCount: 0,
            totalUtang: 0,
            totalDibayar: 0,
            sisaUtang: 0,
            progressPct: 0,
            status: 'LUNAS',
            units: [],
            payments: [],
          });
        }
        return map.get(key);
      };

      for (const r of orders) {
        const supName = String(r.namaSeller || '').trim();
        const pjName = String(r.pj || '').trim();
        if (partyType === 'SUPPLIER' && supName && (r.hargaBeli || 0) > 0) {
          const item = getOrCreate(supName);
          item.unitCount += 1;
          item.totalUtang += r.hargaBeli || 0;
          item.units.push(r);
        } else if (partyType === 'PJ' && pjName && (r.pajak || 0) > 0) {
          const item = getOrCreate(pjName);
          item.unitCount += 1;
          item.totalUtang += r.pajak || 0;
          item.units.push(r);
        }
      }

      for (const p of payments) {
        if (p.partyType !== partyType) continue;
        const item = getOrCreate(p.partyName);
        item.totalDibayar += p.amount || 0;
        item.payments.push(p);
      }

      return [...map.values()]
        .map((item) => {
          item.sisaUtang = Math.max(0, item.totalUtang - item.totalDibayar);
          item.progressPct =
            item.totalUtang > 0 ? Math.min(100, Math.round((item.totalDibayar / item.totalUtang) * 100)) : 100;
          item.status =
            item.sisaUtang === 0 && item.totalUtang > 0
              ? 'LUNAS'
              : item.totalDibayar > 0
                ? 'SEBAGIAN'
                : item.totalUtang > 0
                  ? 'BELUM_BAYAR'
                  : 'LUNAS';
          return item;
        })
        .sort((a, b) => b.sisaUtang - a.sisaUtang || b.totalUtang - a.totalUtang || a.partyName.localeCompare(b.partyName));
    };

    const suppliers = buildPartyList('SUPPLIER');
    const pjs = buildPartyList('PJ');

    const totalUtangSupplier = suppliers.reduce((s, x) => s + x.totalUtang, 0);
    const totalBayarSupplier = suppliers.reduce((s, x) => s + x.totalDibayar, 0);
    const sisaUtangSupplier = suppliers.reduce((s, x) => s + x.sisaUtang, 0);

    const totalUtangPj = pjs.reduce((s, x) => s + x.totalUtang, 0);
    const totalBayarPj = pjs.reduce((s, x) => s + x.totalDibayar, 0);
    const sisaUtangPj = pjs.reduce((s, x) => s + x.sisaUtang, 0);

    const unpaidPartyCount =
      suppliers.filter((x) => x.sisaUtang > 0).length + pjs.filter((x) => x.sisaUtang > 0).length;

    return {
      suppliers,
      pjs,
      payments: [...payments].sort((a, b) => `${b.paymentDate}_${b.createdAt || ''}`.localeCompare(`${a.paymentDate}_${a.createdAt || ''}`)),
      totals: {
        totalUtangSupplier,
        totalBayarSupplier,
        sisaUtangSupplier,
        totalUtangPj,
        totalBayarPj,
        sisaUtangPj,
        totalUtangAll: totalUtangSupplier + totalUtangPj,
        totalBayarAll: totalBayarSupplier + totalBayarPj,
        sisaUtangAll: sisaUtangSupplier + sisaUtangPj,
        unpaidPartyCount,
      },
    };
  }

  recordResellerDebtPayment({
    partyType,
    partyName,
    paymentDate = todayWIB(),
    amount,
    paymentMethod = '',
    accountId = '',
    notes = '',
  }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat pembayaran utang Reseller');
    if (partyType !== 'SUPPLIER' && partyType !== 'PJ') {
      throw new Error('Jenis pihak utang harus SUPPLIER atau PJ');
    }
    const cleanName = String(partyName || '').trim();
    if (!cleanName) throw new Error('Nama PJ / Supplier wajib diisi');
    this._assertDate(paymentDate, 'Tanggal pembayaran');
    const amt = Number(amount || 0);
    this._assertIntegerAmount(amt, 'Nominal pembayaran utang');

    const summary = this.getResellerDebtSummary();
    const list = partyType === 'SUPPLIER' ? summary.suppliers : summary.pjs;
    const target = list.find((x) => x.partyName.toLowerCase() === cleanName.toLowerCase());
    if (!target || target.sisaUtang <= 0) {
      throw new Error(`Tidak ada sisa utang aktif untuk ${partyType === 'SUPPLIER' ? 'Supplier' : 'PJ'} "${cleanName}"`);
    }
    if (amt > target.sisaUtang) {
      throw new Error(
        `Nominal bayar melebihi sisa utang ${cleanName} (Sisa: Rp${target.sisaUtang.toLocaleString('id-ID')})`
      );
    }

    const payment = {
      id: generateId('rdp'),
      partyType,
      partyName: target.partyName,
      paymentDate,
      amount: amt,
      paymentMethod: String(paymentMethod || '').trim(),
      accountId: String(accountId || '').trim(),
      notes: String(notes || '').trim(),
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };
    this.state.resellerDebtPayments.push(payment);
    this._logAudit('PAY_RESELLER_DEBT', 'resellerDebtPayments', payment.id, null, payment);
    this._notify();
    return payment;
  }

  updateResellerDebtPayment(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah pembayaran utang Reseller');
    const payment = (this.state.resellerDebtPayments || []).find((p) => p.id === id);
    if (!payment) throw new Error('Data pembayaran utang tidak ditemukan');
    const before = { ...payment };

    const nextDate = patch.paymentDate !== undefined ? String(patch.paymentDate).trim() : payment.paymentDate;
    this._assertDate(nextDate, 'Tanggal pembayaran');
    const nextAmount = patch.amount !== undefined ? Number(patch.amount) : payment.amount;
    this._assertIntegerAmount(nextAmount, 'Nominal pembayaran utang');

    // Check remaining debt excluding current payment amount
    const summary = this.getResellerDebtSummary();
    const list = payment.partyType === 'SUPPLIER' ? summary.suppliers : summary.pjs;
    const target = list.find((x) => x.partyName.toLowerCase() === payment.partyName.toLowerCase());
    const maxAllowed = (target?.sisaUtang || 0) + payment.amount;
    if (nextAmount > maxAllowed) {
      throw new Error(`Nominal melebihi batas sisa utang (Maksimal: Rp${maxAllowed.toLocaleString('id-ID')})`);
    }

    payment.paymentDate = nextDate;
    payment.amount = nextAmount;
    if (patch.paymentMethod !== undefined) payment.paymentMethod = String(patch.paymentMethod || '').trim();
    if (patch.accountId !== undefined) payment.accountId = String(patch.accountId || '').trim();
    if (patch.notes !== undefined) payment.notes = String(patch.notes || '').trim();
    payment.updatedAt = new Date().toISOString();

    this._logAudit('UPDATE_RESELLER_DEBT_PAYMENT', 'resellerDebtPayments', id, before, payment);
    this._notify();
    return payment;
  }

  deleteResellerDebtPayment(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus pembayaran utang Reseller');
    const idx = (this.state.resellerDebtPayments || []).findIndex((p) => p.id === id);
    if (idx < 0) throw new Error('Data pembayaran utang tidak ditemukan');
    const [removed] = this.state.resellerDebtPayments.splice(idx, 1);
    this._logAudit('DELETE_RESELLER_DEBT_PAYMENT', 'resellerDebtPayments', id, removed, null);
    this._notify();
    return true;
  }

  // Reseller Shipping Fee Payments (Bayar Ongkir per No. Resi dari Kas & Rekening Reseller)
  getResellerShippingSummary() {
    const orders = this.state.resellerOrders || [];
    const payments = this.state.resellerShippingPayments || [];
    const map = new Map();

    const getOrCreate = (rawResi) => {
      const display = String(rawResi || '').trim() || '-';
      const key = display.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          noResi: display,
          tanggalKirim: '',
          namaTipper: '',
          unitCount: 0,
          totalOngkir: 0,
          totalDibayar: 0,
          sisaBelumBayar: 0,
          progressPct: 0,
          status: 'LUNAS',
          units: [],
          payments: [],
        });
      }
      return map.get(key);
    };

    for (const r of orders) {
      const ship = Number(r.biayaPengiriman ?? r.fee ?? 0);
      const resiKey = String(r.noResi || r.batchCode || '').trim();
      if (!resiKey) continue;
      const item = getOrCreate(resiKey);
      item.unitCount += 1;
      item.totalOngkir += ship;
      if (r.tanggalKirim && (!item.tanggalKirim || r.tanggalKirim > item.tanggalKirim)) item.tanggalKirim = r.tanggalKirim;
      if (!item.namaTipper && r.namaTipper) item.namaTipper = r.namaTipper;
      item.units.push(r);
    }

    for (const p of payments) {
      const resiKey = String(p.noResi || '').trim();
      if (!resiKey) continue;
      const item = getOrCreate(resiKey);
      item.totalDibayar += Number(p.amount || 0);
      item.payments.push(p);
    }

    const resiList = [...map.values()]
      .filter((x) => x.totalOngkir > 0 || x.totalDibayar > 0)
      .map((item) => {
        item.sisaBelumBayar = Math.max(0, item.totalOngkir - item.totalDibayar);
        item.progressPct =
          item.totalOngkir > 0 ? Math.min(100, Math.round((item.totalDibayar / item.totalOngkir) * 100)) : 100;
        item.status =
          item.sisaBelumBayar === 0 && item.totalOngkir > 0
            ? 'LUNAS'
            : item.totalDibayar > 0
              ? 'SEBAGIAN'
              : item.totalOngkir > 0
                ? 'BELUM_BAYAR'
                : 'LUNAS';
        return item;
      })
      .sort((a, b) => (b.sisaBelumBayar > 0 ? 1 : 0) - (a.sisaBelumBayar > 0 ? 1 : 0) || (b.tanggalKirim || '').localeCompare(a.tanggalKirim || ''));

    const totalOngkirAll = resiList.reduce((s, x) => s + x.totalOngkir, 0);
    const totalDibayarAll = resiList.reduce((s, x) => s + x.totalDibayar, 0);
    const sisaBelumBayarAll = resiList.reduce((s, x) => s + x.sisaBelumBayar, 0);
    const unpaidResiCount = resiList.filter((x) => x.sisaBelumBayar > 0).length;

    return {
      resiList,
      payments: [...payments].sort((a, b) => `${b.paymentDate || ''}_${b.createdAt || ''}`.localeCompare(`${a.paymentDate || ''}_${a.createdAt || ''}`)),
      totals: { totalOngkirAll, totalDibayarAll, sisaBelumBayarAll, unpaidResiCount },
    };
  }

  recordResellerShippingPayment({
    noResi,
    paymentDate = todayWIB(),
    amount,
    accountId = '',
    paymentMethod = '',
    notes = '',
  }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat pembayaran ongkir Reseller');
    const cleanResi = String(noResi || '').trim();
    if (!cleanResi) throw new Error('No. Resi wajib diisi');
    this._assertDate(paymentDate, 'Tanggal bayar ongkir');
    const amt = Number(amount || 0);
    this._assertIntegerAmount(amt, 'Nominal bayar ongkir');

    const summary = this.getResellerShippingSummary();
    const target = summary.resiList.find((x) => x.noResi.toLowerCase() === cleanResi.toLowerCase());
    if (!target || target.sisaBelumBayar <= 0) {
      throw new Error(`Tidak ada sisa ongkir belum dibayar untuk No. Resi "${cleanResi}"`);
    }
    if (amt > target.sisaBelumBayar) {
      throw new Error(`Nominal bayar melebihi sisa ongkir Resi ${target.noResi} (Sisa: Rp${target.sisaBelumBayar.toLocaleString('id-ID')})`);
    }

    const cleanAccId = String(accountId || '').trim();
    if (cleanAccId) {
      const acc = (this.state.resellerAccounts || []).find((a) => a.id === cleanAccId && a.isActive);
      if (!acc) throw new Error('Rekening Reseller tidak valid');
      const bal = this.getResellerAccountBalance(acc.id);
      if (!this.state.business.allowNegativeCash && bal < amt) {
        throw new Error(`Saldo ${acc.name} tidak mencukupi (Saldo: Rp${bal.toLocaleString('id-ID')})`);
      }
    }

    if (!Array.isArray(this.state.resellerShippingPayments)) this.state.resellerShippingPayments = [];
    const payment = {
      id: generateId('rshp'),
      noResi: target.noResi,
      paymentDate,
      amount: amt,
      accountId: cleanAccId,
      paymentMethod: String(paymentMethod || '').trim(),
      notes: String(notes || '').trim(),
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };
    this.state.resellerShippingPayments.push(payment);
    this._logAudit('PAY_RESELLER_SHIPPING', 'resellerShippingPayments', payment.id, null, payment);
    this._notify();
    return payment;
  }

  updateResellerShippingPayment(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah pembayaran ongkir Reseller');
    const payment = (this.state.resellerShippingPayments || []).find((p) => p.id === id);
    if (!payment) throw new Error('Data pembayaran ongkir tidak ditemukan');
    const before = { ...payment };

    const nextDate = patch.paymentDate !== undefined ? String(patch.paymentDate).trim() : payment.paymentDate;
    this._assertDate(nextDate, 'Tanggal bayar ongkir');
    const nextAmt = patch.amount !== undefined ? Number(patch.amount) : payment.amount;
    this._assertIntegerAmount(nextAmt, 'Nominal bayar ongkir');

    const summary = this.getResellerShippingSummary();
    const target = summary.resiList.find((x) => x.noResi.toLowerCase() === payment.noResi.toLowerCase());
    const maxAllowed = (target?.sisaBelumBayar || 0) + payment.amount;
    if (nextAmt > maxAllowed) {
      throw new Error(`Nominal melebihi batas sisa ongkir (Maksimal: Rp${maxAllowed.toLocaleString('id-ID')})`);
    }

    const nextAccId = patch.accountId !== undefined ? String(patch.accountId || '').trim() : payment.accountId || '';
    if (nextAccId) {
      const acc = (this.state.resellerAccounts || []).find((a) => a.id === nextAccId && a.isActive);
      if (!acc) throw new Error('Rekening Reseller tidak valid');
      const currentBal = this.getResellerAccountBalance(acc.id);
      const effectiveBal = currentBal + (payment.accountId === nextAccId ? payment.amount : 0);
      if (!this.state.business.allowNegativeCash && effectiveBal < nextAmt) {
        throw new Error(`Saldo ${acc.name} tidak mencukupi (Saldo tersedia: Rp${effectiveBal.toLocaleString('id-ID')})`);
      }
    }

    payment.paymentDate = nextDate;
    payment.amount = nextAmt;
    payment.accountId = nextAccId;
    if (patch.paymentMethod !== undefined) payment.paymentMethod = String(patch.paymentMethod || '').trim();
    if (patch.notes !== undefined) payment.notes = String(patch.notes || '').trim();
    payment.updatedAt = new Date().toISOString();

    this._logAudit('UPDATE_RESELLER_SHIPPING_PAYMENT', 'resellerShippingPayments', id, before, payment);
    this._notify();
    return payment;
  }

  deleteResellerShippingPayment(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus pembayaran ongkir Reseller');
    const idx = (this.state.resellerShippingPayments || []).findIndex((p) => p.id === id);
    if (idx < 0) throw new Error('Data pembayaran ongkir tidak ditemukan');
    const [removed] = this.state.resellerShippingPayments.splice(idx, 1);
    this._logAudit('DELETE_RESELLER_SHIPPING_PAYMENT', 'resellerShippingPayments', id, removed, null);
    this._notify();
    return true;
  }

  // Reseller Profit Withdrawals (Tarik Keuntungan Bersih Reseller)
  recordResellerWithdrawal({ withdrawalDate = todayWIB(), amount, paymentMethod = '', accountId = '', notes = '' }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat penarikan keuntungan Reseller');
    this._assertDate(withdrawalDate, 'Tanggal penarikan');
    const amt = Number(amount || 0);
    this._assertIntegerAmount(amt, 'Nominal penarikan keuntungan');
    if (!Array.isArray(this.state.resellerWithdrawals)) this.state.resellerWithdrawals = [];
    const tx = {
      id: generateId('rwd'),
      withdrawalDate,
      amount: amt,
      paymentMethod: String(paymentMethod || '').trim(),
      accountId: String(accountId || '').trim(),
      notes: String(notes || '').trim(),
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };
    this.state.resellerWithdrawals.push(tx);
    this._logAudit('RECORD_RESELLER_WITHDRAWAL', 'resellerWithdrawals', tx.id, null, tx);
    this._notify();
    return tx;
  }

  updateResellerWithdrawal(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah penarikan keuntungan Reseller');
    const tx = (this.state.resellerWithdrawals || []).find((w) => w.id === id);
    if (!tx) throw new Error('Data penarikan keuntungan tidak ditemukan');
    const before = { ...tx };
    const nextDate = patch.withdrawalDate !== undefined ? String(patch.withdrawalDate).trim() : tx.withdrawalDate;
    this._assertDate(nextDate, 'Tanggal penarikan');
    const nextAmt = patch.amount !== undefined ? Number(patch.amount) : tx.amount;
    this._assertIntegerAmount(nextAmt, 'Nominal penarikan keuntungan');
    tx.withdrawalDate = nextDate;
    tx.amount = nextAmt;
    if (patch.paymentMethod !== undefined) tx.paymentMethod = String(patch.paymentMethod || '').trim();
    if (patch.accountId !== undefined) tx.accountId = String(patch.accountId || '').trim();
    if (patch.notes !== undefined) tx.notes = String(patch.notes || '').trim();
    tx.updatedAt = new Date().toISOString();
    this._logAudit('UPDATE_RESELLER_WITHDRAWAL', 'resellerWithdrawals', id, before, tx);
    this._notify();
    return tx;
  }

  deleteResellerWithdrawal(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus penarikan keuntungan Reseller');
    const idx = (this.state.resellerWithdrawals || []).findIndex((w) => w.id === id);
    if (idx < 0) throw new Error('Data penarikan keuntungan tidak ditemukan');
    const [removed] = this.state.resellerWithdrawals.splice(idx, 1);
    this._logAudit('DELETE_RESELLER_WITHDRAWAL', 'resellerWithdrawals', id, removed, null);
    this._notify();
    return true;
  }

  // Reseller Operational Expenses (List Pengeluaran Toko / Reseller -> mengurangi Laba Rugi & Neraca Reseller)
  recordResellerExpense({
    expenseDate = todayWIB(),
    category = 'Operasional Toko',
    amount,
    paymentMethod = '',
    accountId = '',
    notes = '',
  }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat pengeluaran Reseller');
    this._assertDate(expenseDate, 'Tanggal pengeluaran');
    const amt = Number(amount || 0);
    this._assertIntegerAmount(amt, 'Nominal pengeluaran');
    const cleanCat = String(category || 'Operasional Toko').trim() || 'Operasional Toko';
    if (!Array.isArray(this.state.resellerExpenses)) this.state.resellerExpenses = [];
    const user = this.getCurrentUser();
    const exp = {
      id: generateId('rex'),
      expenseDate,
      category: cleanCat,
      amount: amt,
      paymentMethod: String(paymentMethod || '').trim(),
      accountId: String(accountId || '').trim(),
      notes: String(notes || '').trim(),
      createdBy: user?.id || null,
      createdByName: user?.displayName || 'System',
      createdAt: new Date().toISOString(),
    };
    this.state.resellerExpenses.push(exp);
    this._logAudit('RECORD_RESELLER_EXPENSE', 'resellerExpenses', exp.id, null, exp);
    this._notify();
    return exp;
  }

  updateResellerExpense(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah pengeluaran Reseller');
    const exp = (this.state.resellerExpenses || []).find((e) => e.id === id);
    if (!exp) throw new Error('Data pengeluaran reseller tidak ditemukan');
    const before = { ...exp };
    const nextDate = patch.expenseDate !== undefined ? String(patch.expenseDate).trim() : exp.expenseDate;
    this._assertDate(nextDate, 'Tanggal pengeluaran');
    const nextAmt = patch.amount !== undefined ? Number(patch.amount) : exp.amount;
    this._assertIntegerAmount(nextAmt, 'Nominal pengeluaran');
    exp.expenseDate = nextDate;
    exp.amount = nextAmt;
    if (patch.category !== undefined) {
      exp.category = String(patch.category || 'Operasional Toko').trim() || 'Operasional Toko';
    }
    if (patch.paymentMethod !== undefined) exp.paymentMethod = String(patch.paymentMethod || '').trim();
    if (patch.accountId !== undefined) exp.accountId = String(patch.accountId || '').trim();
    if (patch.notes !== undefined) exp.notes = String(patch.notes || '').trim();
    exp.updatedAt = new Date().toISOString();
    this._logAudit('UPDATE_RESELLER_EXPENSE', 'resellerExpenses', id, before, exp);
    this._notify();
    return exp;
  }

  deleteResellerExpense(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus pengeluaran Reseller');
    const idx = (this.state.resellerExpenses || []).findIndex((e) => e.id === id);
    if (idx < 0) throw new Error('Data pengeluaran reseller tidak ditemukan');
    const [removed] = this.state.resellerExpenses.splice(idx, 1);
    this._logAudit('DELETE_RESELLER_EXPENSE', 'resellerExpenses', id, removed, null);
    this._notify();
    return true;
  }

  // Reseller Stock Opname (SO) - Physical Audit for Arrived Unsold Reseller Units
  createResellerStockOpname({ noResi = '', opnameDate = todayWIB(), auditorName = '', notes = '' } = {}) {
    if (!this.hasPermission('manageSales') && !this.hasPermission('performOpname') && !this.hasPermission('manageInventory')) {
      throw new Error('Anda tidak memiliki izin membuat Stock Opname Reseller');
    }
    this._assertDate(opnameDate, 'Tanggal Stock Opname');
    if (!Array.isArray(this.state.resellerStockOpnames)) this.state.resellerStockOpnames = [];

    const cleanResi = String(noResi || '').trim();
    const resiLower = cleanResi.toLowerCase();
    const user = this.getCurrentUser();

    const units = (this.state.resellerOrders || []).filter((r) => {
      if (r.sold || !r.arrivedAtStore) return false;
      if (resiLower) {
        const key = String(r.noResi || r.batchCode || '').trim().toLowerCase();
        if (key !== resiLower) return false;
      }
      return true;
    });

    this.state.sequences.resellerStockOpname = (this.state.sequences.resellerStockOpname || 0) + 1;
    const seqStr = String(this.state.sequences.resellerStockOpname).padStart(4, '0');
    const soNumber = `SOR-${opnameDate.replace(/-/g, '')}-${seqStr}`;

    const opname = {
      id: generateId('rso'),
      soNumber,
      noResi: cleanResi,
      opnameDate,
      auditorName: String(auditorName || user?.displayName || 'Petugas SO').trim(),
      notes: String(notes || '').trim(),
      status: 'DRAFT', // 'DRAFT' | 'COMPLETED'
      items: units.map((r) => {
        const st = RESELLER_ARRIVED_UNSOLD_STATUSES.includes(r.readinessStatus) ? r.readinessStatus : 'AVAILABLE';
        return {
          unitId: r.id,
          orderCode: r.orderCode || '',
          noResi: String(r.noResi || r.batchCode || '').trim(),
          imei1: r.imei1 || '',
          imei2: r.imei2 || '',
          isBc: Boolean(r.isBc),
          tipeHp: r.tipeHp || '',
          kapasitas: r.kapasitas || '',
          warna: r.warna || '',
          namaSeller: r.namaSeller || '',
          pj: r.pj || '',
          hargaModal: Number(r.hargaModal ?? r.hargaTotal ?? 0),
          systemStatus: st,
          physicalStatus: st,
          checkStatus: 'UNCHECKED', // 'UNCHECKED' | 'FOUND' | 'MISSING'
          notes: '',
          checkedAt: null,
        };
      }),
      extraItems: [],
      createdBy: user?.id || null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };

    this.state.resellerStockOpnames.unshift(opname);
    this._logAudit('CREATE_RESELLER_SO', 'resellerStockOpnames', opname.id, null, {
      soNumber,
      noResi: cleanResi,
      totalUnits: opname.items.length,
    });
    this._notify();
    return opname;
  }

  checkResellerOpnameItem(opnameId, unitId, { checkStatus, physicalStatus, notes }) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');
    if (opname.status === 'COMPLETED') throw new Error('Stock Opname sudah selesai - buka kembali (Reopen) untuk mengedit');

    const item = opname.items.find((i) => i.unitId === unitId);
    if (!item) throw new Error('Unit tidak ditemukan dalam sesi SO ini');

    if (checkStatus !== undefined && ['UNCHECKED', 'FOUND', 'MISSING'].includes(checkStatus)) {
      item.checkStatus = checkStatus;
      item.checkedAt = checkStatus === 'UNCHECKED' ? null : new Date().toISOString();
    }
    if (physicalStatus !== undefined && RESELLER_ARRIVED_UNSOLD_STATUSES.includes(physicalStatus)) {
      item.physicalStatus = physicalStatus;
    }
    if (notes !== undefined) item.notes = String(notes || '').trim();

    this._notify();
    return item;
  }

  scanResellerOpnameImei(opnameId, imeiRaw) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');
    if (opname.status === 'COMPLETED') throw new Error('Stock Opname sudah selesai');

    const code = String(imeiRaw || '').trim();
    if (!code) throw new Error('Masukkan IMEI atau kode unit untuk dicek');
    const codeLower = code.toLowerCase();

    const matchesCode = (item) => {
      const i1 = String(item.imei1 || '').trim().toLowerCase();
      const i2 = String(item.imei2 || '').trim().toLowerCase();
      const oc = String(item.orderCode || '').trim().toLowerCase();
      if (i1 && (i1 === codeLower || (codeLower.length >= 4 && i1.endsWith(codeLower)))) return true;
      if (i2 && (i2 === codeLower || (codeLower.length >= 4 && i2.endsWith(codeLower)))) return true;
      if (oc && oc === codeLower) return true;
      return false;
    };

    const matched =
      opname.items.find((i) => matchesCode(i) && i.checkStatus !== 'FOUND') ||
      opname.items.find((i) => matchesCode(i));

    if (matched) {
      const alreadyFound = matched.checkStatus === 'FOUND';
      matched.checkStatus = 'FOUND';
      matched.checkedAt = new Date().toISOString();
      this._notify();
      return { result: alreadyFound ? 'ALREADY_FOUND' : 'FOUND', item: matched };
    }

    // Check if IMEI exists elsewhere in Reseller orders
    const globalOrder = (this.state.resellerOrders || []).find((r) => matchesCode(r));
    let remark = 'IMEI tidak terdaftar di stok Reseller';
    if (globalOrder) {
      if (globalOrder.sold) {
        remark = `Terdaftar sebagai TERJUAL (${globalOrder.tipeHp} ${globalOrder.kapasitas || ''} - ${globalOrder.customerName || '-'})`;
      } else if (!globalOrder.arrivedAtStore) {
        remark = `Masih berstatus OTW di Resi ${globalOrder.noResi || '-'} (${globalOrder.tipeHp} ${globalOrder.kapasitas || ''})`;
      } else {
        remark = `Terdaftar di No. Resi lain: ${globalOrder.noResi || '-'} (${globalOrder.tipeHp} ${globalOrder.kapasitas || ''})`;
      }
    }

    const existingExtra = (opname.extraItems || []).find((e) => String(e.imei || '').toLowerCase() === codeLower);
    if (!existingExtra) {
      opname.extraItems.push({
        id: generateId('rsox'),
        imei: code,
        remark,
        foundAt: new Date().toISOString(),
      });
    }
    this._notify();
    return { result: 'EXTRA', remark };
  }

  removeResellerOpnameExtraItem(opnameId, extraId) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');
    opname.extraItems = (opname.extraItems || []).filter((e) => e.id !== extraId);
    this._notify();
  }

  updateResellerStockOpname(opnameId, { opnameDate, auditorName, notes }) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');
    if (opnameDate !== undefined) {
      this._assertDate(opnameDate, 'Tanggal SO');
      opname.opnameDate = opnameDate;
    }
    if (auditorName !== undefined) opname.auditorName = String(auditorName || '').trim() || opname.auditorName;
    if (notes !== undefined) opname.notes = String(notes || '').trim();
    this._logAudit('UPDATE_RESELLER_SO', 'resellerStockOpnames', opname.id, null, { soNumber: opname.soNumber });
    this._notify();
    return opname;
  }

  finalizeResellerStockOpname(opnameId, { markUncheckedAsMissing = true, syncPhysicalStatus = true } = {}) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');

    for (const item of opname.items) {
      if (markUncheckedAsMissing && item.checkStatus === 'UNCHECKED') {
        item.checkStatus = 'MISSING';
      }
      if (syncPhysicalStatus && item.checkStatus === 'FOUND' && item.physicalStatus !== item.systemStatus) {
        const order = (this.state.resellerOrders || []).find((r) => r.id === item.unitId);
        if (order && !order.sold && order.arrivedAtStore && RESELLER_ARRIVED_UNSOLD_STATUSES.includes(item.physicalStatus)) {
          order.readinessStatus = item.physicalStatus;
          order.statusLanding = item.physicalStatus;
          order.updatedAt = new Date().toISOString();
        }
      }
    }

    opname.status = 'COMPLETED';
    opname.completedAt = new Date().toISOString();
    this._logAudit('FINALIZE_RESELLER_SO', 'resellerStockOpnames', opname.id, null, {
      soNumber: opname.soNumber,
      found: opname.items.filter((i) => i.checkStatus === 'FOUND').length,
      missing: opname.items.filter((i) => i.checkStatus === 'MISSING').length,
      extra: (opname.extraItems || []).length,
    });
    this._notify();
    return opname;
  }

  reopenResellerStockOpname(opnameId) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');
    opname.status = 'DRAFT';
    opname.completedAt = null;
    this._notify();
    return opname;
  }

  deleteResellerStockOpname(opnameId) {
    const opname = (this.state.resellerStockOpnames || []).find((o) => o.id === opnameId);
    if (!opname) throw new Error('Sesi Stock Opname Reseller tidak ditemukan');
    this.state.resellerStockOpnames = (this.state.resellerStockOpnames || []).filter((o) => o.id !== opnameId);
    this._logAudit('DELETE_RESELLER_SO', 'resellerStockOpnames', opnameId, { soNumber: opname.soNumber }, null);
    this._notify();
  }

  // Reseller Financial Reports: Laba Rugi (Profit & Loss) & Balanced Neraca (Balance Sheet)
  getResellerProfitLoss({ startDate = '', endDate = '' } = {}) {
    const soldRows = (this.state.resellerOrders || []).filter((r) => {
      if (!r.sold) return false;
      const d = r.tanggalJual || (r.updatedAt || '').slice(0, 10);
      if (startDate && d && d < startDate) return false;
      if (endDate && d && d > endDate) return false;
      return true;
    });

    const expenseRows = (this.state.resellerExpenses || [])
      .filter((e) => {
        const d = e.expenseDate || (e.createdAt || '').slice(0, 10);
        if (startDate && d && d < startDate) return false;
        if (endDate && d && d > endDate) return false;
        return true;
      })
      .sort((a, b) => `${b.expenseDate || ''}_${b.createdAt || ''}`.localeCompare(`${a.expenseDate || ''}_${a.createdAt || ''}`));

    let omzet = 0;
    let hppTake = 0;
    let hppPajak = 0;
    let hppOngkir = 0;
    let hppTotal = 0;
    let totalDibayarCustomer = 0;

    const rows = soldRows.map((r) => {
      const ship = Number(r.biayaPengiriman ?? r.fee ?? 0);
      const modal = Number(r.hargaModal ?? r.hargaTotal ?? (r.hargaBeli || 0) + (r.pajak || 0) + ship);
      const jual = Number(r.hargaJual || 0);
      const profit = jual - modal;
      omzet += jual;
      hppTake += Number(r.hargaBeli || 0);
      hppPajak += Number(r.pajak || 0);
      hppOngkir += ship;
      hppTotal += modal;
      totalDibayarCustomer += Number(r.salePaidAmount || 0);
      return { order: r, modal, shipping: ship, jual, profit };
    });

    const expenseByCategory = {};
    let totalPengeluaran = 0;
    for (const e of expenseRows) {
      const amt = Number(e.amount || 0);
      totalPengeluaran += amt;
      const cat = String(e.category || 'Operasional Toko').trim() || 'Operasional Toko';
      expenseByCategory[cat] = (expenseByCategory[cat] || 0) + amt;
    }

    const labaKotor = omzet - hppTotal;
    const labaBersih = labaKotor - totalPengeluaran;
    const avgProfitPerUnit = rows.length > 0 ? Math.round(labaKotor / rows.length) : 0;

    return {
      startDate,
      endDate,
      unitCount: rows.length,
      omzet,
      hppTake,
      hppPajak,
      hppOngkir,
      hppTotal,
      labaKotor,
      totalPengeluaran,
      expenseCount: expenseRows.length,
      expenseByCategory,
      expenseRows,
      labaBersih,
      totalDibayarCustomer,
      avgProfitPerUnit,
      rows: rows.sort((a, b) => `${b.order.tanggalJual || ''}`.localeCompare(`${a.order.tanggalJual || ''}`)),
    };
  }

  getResellerBalanceSheet(asOfDate = '9999-12-31') {
    const cutoff = asOfDate || '9999-12-31';
    const ordersAsOf = (this.state.resellerOrders || []).filter((r) => {
      const d = r.tanggalKirim || (r.createdAt || '').slice(0, 10) || '1970-01-01';
      return d <= cutoff;
    });

    const soldAsOf = ordersAsOf.filter((r) => r.sold && (!r.tanggalJual || r.tanggalJual <= cutoff));
    const soldIdSet = new Set(soldAsOf.map((r) => r.id));
    const unsoldAsOf = ordersAsOf.filter((r) => !soldIdSet.has(r.id));

    const getModal = (r) =>
      Number(r.hargaModal ?? r.hargaTotal ?? (r.hargaBeli || 0) + (r.pajak || 0) + Number(r.biayaPengiriman ?? r.fee ?? 0));
    const getShip = (r) => Number(r.biayaPengiriman ?? r.fee ?? 0);

    let persediaanOtw = 0;
    let persediaanToko = 0;
    let otwCount = 0;
    let tokoCount = 0;
    for (const r of unsoldAsOf) {
      const m = getModal(r);
      if (r.arrivedAtStore) {
        persediaanToko += m;
        tokoCount += 1;
      } else {
        persediaanOtw += m;
        otwCount += 1;
      }
    }
    const persediaanTotal = persediaanOtw + persediaanToko;

    let omzetSold = 0;
    let hppSold = 0;
    let kasMasukJual = 0;
    for (const r of soldAsOf) {
      omzetSold += Number(r.hargaJual || 0);
      hppSold += getModal(r);
      if (Array.isArray(r.salePayments) && r.salePayments.length > 0) {
        kasMasukJual += r.salePayments
          .filter((p) => !p.date || p.date <= cutoff)
          .reduce((s, p) => s + Number(p.amount || 0), 0);
      } else {
        kasMasukJual += Number(r.salePaidAmount || 0);
      }
    }
    const piutangCustomer = Math.max(0, omzetSold - kasMasukJual);
    const expensesAsOf = (this.state.resellerExpenses || []).filter((e) => !e.expenseDate || e.expenseDate <= cutoff);
    const totalPengeluaran = expensesAsOf.reduce((s, e) => s + Number(e.amount || 0), 0);
    const keuntunganPenjualan = omzetSold - hppSold;
    const akumulasiKeuntungan = keuntunganPenjualan - totalPengeluaran;

    let totalUtangSup = 0;
    let takeTanpaSup = 0;
    let totalUtangPj = 0;
    let pajakTanpaPj = 0;
    let totalOngkir = 0;

    for (const r of ordersAsOf) {
      const supName = String(r.namaSeller || '').trim();
      const pjName = String(r.pj || '').trim();
      if (supName) totalUtangSup += Number(r.hargaBeli || 0);
      else takeTanpaSup += Number(r.hargaBeli || 0);
      if (pjName) totalUtangPj += Number(r.pajak || 0);
      else pajakTanpaPj += Number(r.pajak || 0);
      totalOngkir += getShip(r);
    }

    const debtPaysAsOf = (this.state.resellerDebtPayments || []).filter((p) => !p.paymentDate || p.paymentDate <= cutoff);
    const bayarSup = debtPaysAsOf.filter((p) => p.partyType === 'SUPPLIER').reduce((s, p) => s + Number(p.amount || 0), 0);
    const bayarPj = debtPaysAsOf.filter((p) => p.partyType === 'PJ').reduce((s, p) => s + Number(p.amount || 0), 0);

    const withdrawalsAsOf = (this.state.resellerWithdrawals || []).filter((w) => !w.withdrawalDate || w.withdrawalDate <= cutoff);
    const totalDitarik = withdrawalsAsOf.reduce((s, w) => s + Number(w.amount || 0), 0);
    const sisaKeuntunganBisaDitarik = akumulasiKeuntungan - totalDitarik;

    const sisaUtangSupplier = Math.max(0, totalUtangSup - bayarSup);
    const sisaUtangPj = Math.max(0, totalUtangPj - bayarPj);
    const overpaySup = Math.max(0, bayarSup - totalUtangSup);
    const overpayPj = Math.max(0, bayarPj - totalUtangPj);

    const netKas =
      kasMasukJual -
      bayarSup -
      bayarPj -
      takeTanpaSup -
      pajakTanpaPj -
      totalOngkir -
      totalPengeluaran -
      totalDitarik +
      overpaySup +
      overpayPj;
    const kasBersih = netKas >= 0 ? netKas : 0;
    const modalTalangan = netKas < 0 ? -netKas : 0;

    const totalAset = kasBersih + persediaanTotal + piutangCustomer;
    const totalLiabilitas = sisaUtangSupplier + sisaUtangPj;
    const totalEkuitas = modalTalangan + sisaKeuntunganBisaDitarik;
    const totalLiabilitasDanEkuitas = totalLiabilitas + totalEkuitas;
    const selisihNeraca = totalAset - totalLiabilitasDanEkuitas;

    return {
      asOfDate: cutoff,
      counts: {
        totalUnits: ordersAsOf.length,
        otwCount,
        tokoCount,
        soldCount: soldAsOf.length,
        expenseCount: expensesAsOf.length,
      },
      aset: {
        kasBersih,
        persediaanOtw,
        persediaanToko,
        persediaanTotal,
        piutangCustomer,
        totalAset,
      },
      liabilitas: {
        utangSupplier: sisaUtangSupplier,
        utangPj: sisaUtangPj,
        totalLiabilitas,
      },
      ekuitas: {
        modalTalangan,
        keuntunganPenjualan,
        totalPengeluaran,
        akumulasiKeuntungan,
        totalDitarik,
        sisaKeuntunganBisaDitarik,
        totalEkuitas,
      },
      expenses: [...expensesAsOf].sort((a, b) => `${b.expenseDate || ''}_${b.createdAt || ''}`.localeCompare(`${a.expenseDate || ''}_${a.createdAt || ''}`)),
      withdrawals: [...withdrawalsAsOf].sort((a, b) => `${b.withdrawalDate}_${b.createdAt || ''}`.localeCompare(`${a.withdrawalDate}_${a.createdAt || ''}`)),
      totalLiabilitasDanEkuitas,
      selisihNeraca,
      flowDetail: {
        omzetSold,
        hppSold,
        kasMasukJual,
        bayarSup,
        bayarPj,
        totalOngkir,
        totalPengeluaran,
        totalDitarik,
      },
    };
  }

  /**
   * Simple easy-to-read Neraca summary for Reseller:
   * - Profit, Expenses & Withdrawals strictly follow the selected date range (resets to Rp0 on next month)
   * - Running Stock (OTW & Toko), Purchase Debts & Separate Reseller Cash Accounts carry forward up to endDate
   */
  getResellerSimpleSummary({ startDate = '', endDate = '' } = {}) {
    const asOfDate = endDate || todayWIB();
    const periodPnl = this.getResellerProfitLoss({ startDate: startDate || '', endDate: endDate || '' });
    const withdrawalRows = (this.state.resellerWithdrawals || [])
      .filter((w) => (!startDate || (w.withdrawalDate || '') >= startDate) && (!endDate || (w.withdrawalDate || '') <= endDate))
      .sort((a, b) => `${b.withdrawalDate || ''}_${b.createdAt || ''}`.localeCompare(`${a.withdrawalDate || ''}_${a.createdAt || ''}`));
    const capPriveRows = (this.state.resellerCapitalTransactions || [])
      .filter((c) => c.txType === 'DRAWING' && !c.isLoan)
      .filter((c) => (!startDate || (c.txDate || '') >= startDate) && (!endDate || (c.txDate || '') <= endDate));
    const ditarikPeriode =
      withdrawalRows.reduce((s, w) => s + Number(w.amount || 0), 0) +
      capPriveRows.reduce((s, c) => s + Number(c.amount || 0), 0);
    const sisaKeuntunganPeriode = periodPnl.labaBersih - ditarikPeriode;

    const bs = this.getResellerBalanceSheet(asOfDate);
    const hasResellerAccounts = (this.state.resellerAccounts || []).some((a) => a.isActive);
    const kasDanRekeningReseller = this.getResellerTotalCashBalance(asOfDate);
    const loanSummary = this.getResellerLoanSummary(asOfDate);

    return {
      startDate: startDate || '',
      endDate: endDate || '',
      asOfDate,
      periodPnl,
      withdrawalRows,
      capPriveRows,
      ditarikPeriode,
      sisaKeuntunganPeriode,
      running: {
        asOfDate,
        otwCount: bs.counts.otwCount,
        tokoCount: bs.counts.tokoCount,
        persediaanOtw: bs.aset.persediaanOtw,
        persediaanToko: bs.aset.persediaanToko,
        persediaanTotal: bs.aset.persediaanTotal,
        utangSupplier: bs.liabilitas.utangSupplier,
        utangPj: bs.liabilitas.utangPj,
        totalUtangPembelian: bs.liabilitas.totalLiabilitas,
        kasBersih: bs.aset.kasBersih,
        hasResellerAccounts,
        kasDanRekeningReseller,
        remainingLoan: loanSummary.remainingLoan,
        akumulasiSisaKeuntunganAll: bs.ekuitas.sisaKeuntunganBisaDitarik,
      },
    };
  }

  // --------------------------------------------------------------------------
  // 8B. SEPARATE RESELLER FINANCE (Kas & Rekening, Mutasi Saldo, Modal/Pinjaman)
  // 100% isolated from Toko's accounts, transfers, capitalTransactions & journals!
  // --------------------------------------------------------------------------
  addResellerAccount({ name, type = 'bank', openingBalance = 0, openingDate = todayWIB() }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menambah rekening Reseller');
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama akun kas/rekening Reseller wajib diisi');
    const ob = Number(openingBalance || 0);
    this._assertIntegerAmount(ob, 'Saldo awal', { allowZero: true });
    if (ob > 0) this._assertDate(openingDate, 'Tanggal saldo awal');
    if (!Array.isArray(this.state.resellerAccounts)) this.state.resellerAccounts = [];
    if (!Array.isArray(this.state.resellerCapitalTransactions)) this.state.resellerCapitalTransactions = [];

    const acc = {
      id: generateId('racc'),
      name: clean,
      type: String(type || 'bank').trim(),
      openingBalance: ob,
      openingDate: openingDate || todayWIB(),
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    this.state.resellerAccounts.push(acc);

    if (ob > 0) {
      this.state.resellerCapitalTransactions.push({
        id: generateId('rcap'),
        accountId: acc.id,
        txType: 'OPENING',
        txDate: acc.openingDate,
        amount: ob,
        direction: 'IN',
        isLoan: false,
        borrowerName: '',
        isLoanRepayment: false,
        loanRepaymentAmount: 0,
        notes: `Saldo awal akun ${clean}`,
        createdBy: this.getCurrentUser()?.id || null,
        createdAt: new Date().toISOString(),
      });
    }

    this._logAudit('CREATE_RESELLER_ACCOUNT', 'resellerAccounts', acc.id, null, acc);
    this._notify();
    return acc;
  }

  updateResellerAccount(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah rekening Reseller');
    const acc = (this.state.resellerAccounts || []).find((a) => a.id === id);
    if (!acc) throw new Error('Akun kas/rekening Reseller tidak ditemukan');
    const before = { ...acc };
    if (patch.name !== undefined) {
      const clean = String(patch.name || '').trim();
      if (!clean) throw new Error('Nama akun wajib diisi');
      acc.name = clean;
    }
    if (patch.type !== undefined) acc.type = String(patch.type || 'bank').trim();
    if (patch.isActive !== undefined) acc.isActive = Boolean(patch.isActive);
    this._logAudit('UPDATE_RESELLER_ACCOUNT', 'resellerAccounts', id, before, acc);
    this._notify();
    return acc;
  }

  deleteResellerAccount(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus rekening Reseller');
    const acc = (this.state.resellerAccounts || []).find((a) => a.id === id);
    if (!acc) throw new Error('Akun kas/rekening Reseller tidak ditemukan');

    const events = this._getResellerAccountEvents(id);
    if (events.length > 0) {
      throw new Error(`Akun "${acc.name}" masih memiliki ${events.length} riwayat transaksi. Nonaktifkan saja jika tidak digunakan.`);
    }
    this.state.resellerAccounts = (this.state.resellerAccounts || []).filter((a) => a.id !== id);
    this._logAudit('DELETE_RESELLER_ACCOUNT', 'resellerAccounts', id, acc, null);
    this._notify();
    return true;
  }

  _getResellerAccountEvents(accountId) {
    const events = [];
    const accName = (id) => (this.state.resellerAccounts || []).find((a) => a.id === id)?.name || '-';
    const TYPE_LABELS = { cash: 'Kas Reseller', bank: 'Bank', main_bank: 'Rekening Utama', ewallet: 'E-Wallet', other: 'Lainnya' };
    const accObj = (this.state.resellerAccounts || []).find((a) => a.id === accountId);
    const channelLabel = `${accObj?.name || '-'} (${TYPE_LABELS[accObj?.type] || accObj?.type || 'Akun'})`;

    // 1. Capital, Opening, Loan, Prive, Adjustment
    for (const c of this.state.resellerCapitalTransactions || []) {
      if (c.accountId !== accountId) continue;
      const isIn = c.direction === 'IN' || ['OPENING', 'INJECTION', 'ADJUSTMENT_IN'].includes(c.txType);
      const sourceType =
        c.txType === 'DRAWING' && c.isLoan
          ? 'PINJAMAN'
          : c.txType === 'INJECTION' && c.isLoanRepayment
            ? 'BALIKIN_PINJAMAN'
            : c.txType;
      events.push({
        id: c.id,
        date: c.txDate || (c.createdAt || '').slice(0, 10) || '1970-01-01',
        createdAt: c.createdAt || '',
        sourceType,
        channelLabel,
        counterpart: c.borrowerName ? `Peminjam: ${c.borrowerName}` : '',
        description: c.notes || sourceType,
        debit: isIn ? Number(c.amount || 0) : 0,
        credit: isIn ? 0 : Number(c.amount || 0),
      });
    }

    // 2. Reseller Transfers
    for (const t of this.state.resellerTransfers || []) {
      if (t.sourceAccountId === accountId) {
        const totalOut = Number(t.amount || 0) + Number(t.fee || 0);
        events.push({
          id: `${t.id}_out`,
          date: t.transferDate || '1970-01-01',
          createdAt: t.createdAt || '',
          sourceType: 'MUTASI_KELUAR',
          channelLabel,
          counterpart: `Keluar ke ${accName(t.destinationAccountId)}${t.fee > 0 ? ` (+Admin Rp${t.fee.toLocaleString('id-ID')})` : ''}`,
          description: t.notes || t.reference || `Transfer ke ${accName(t.destinationAccountId)}`,
          debit: 0,
          credit: totalOut,
        });
      }
      if (t.destinationAccountId === accountId) {
        events.push({
          id: `${t.id}_in`,
          date: t.transferDate || '1970-01-01',
          createdAt: t.createdAt || '',
          sourceType: 'MUTASI_MASUK',
          channelLabel,
          counterpart: `Masuk dari ${accName(t.sourceAccountId)}`,
          description: t.notes || t.reference || `Transfer dari ${accName(t.sourceAccountId)}`,
          debit: Number(t.amount || 0),
          credit: 0,
        });
      }
    }

    // 3. Reseller Sales Payments credited to this account
    for (const r of this.state.resellerOrders || []) {
      if (!r.sold) continue;
      if (Array.isArray(r.salePayments) && r.salePayments.length > 0) {
        for (const p of r.salePayments) {
          if (p.accountId !== accountId) continue;
          events.push({
            id: p.id || `${r.id}_pay`,
            date: p.date || r.tanggalJual || '1970-01-01',
            createdAt: r.updatedAt || r.createdAt || '',
            sourceType: 'PENJUALAN',
            channelLabel,
            counterpart: p.method ? `Via ${p.method}` : '',
            description: `Penjualan ${r.orderCode} - ${r.tipeHp} (${r.customerName || '-'})`,
            debit: Number(p.amount || 0),
            credit: 0,
          });
        }
      } else if (r.saleAccountId === accountId && Number(r.salePaidAmount || 0) > 0) {
        events.push({
          id: `${r.id}_sale`,
          date: r.tanggalJual || '1970-01-01',
          createdAt: r.updatedAt || r.createdAt || '',
          sourceType: 'PENJUALAN',
          channelLabel,
          counterpart: r.salePaymentMethod ? `Via ${r.salePaymentMethod}` : '',
          description: `Penjualan ${r.orderCode} - ${r.tipeHp} (${r.customerName || '-'})`,
          debit: Number(r.salePaidAmount || 0),
          credit: 0,
        });
      }
    }

    // 4. Reseller Debt Payments (PJ & Supplier)
    for (const p of this.state.resellerDebtPayments || []) {
      if (p.accountId !== accountId) continue;
      events.push({
        id: p.id,
        date: p.paymentDate || '1970-01-01',
        createdAt: p.createdAt || '',
        sourceType: 'BAYAR_UTANG',
        channelLabel,
        counterpart: p.partyType === 'SUPPLIER' ? `Supplier: ${p.partyName}` : `PJ: ${p.partyName}`,
        description: `Bayar Utang ${p.partyType === 'SUPPLIER' ? 'Supplier' : 'PJ'} ${p.partyName}${p.notes ? ' - ' + p.notes : ''}`,
        debit: 0,
        credit: Number(p.amount || 0),
      });
    }

    // 5. Reseller Operational Expenses
    for (const e of this.state.resellerExpenses || []) {
      if (e.accountId !== accountId) continue;
      events.push({
        id: e.id,
        date: e.expenseDate || '1970-01-01',
        createdAt: e.createdAt || '',
        sourceType: 'PENGELUARAN',
        channelLabel,
        counterpart: `Kategori ${e.category || 'Operasional'}`,
        description: e.notes ? `${e.category}: ${e.notes}` : e.category || 'Pengeluaran Reseller',
        debit: 0,
        credit: Number(e.amount || 0),
      });
    }

    // 6. Reseller Profit Withdrawals
    for (const w of this.state.resellerWithdrawals || []) {
      if (w.accountId !== accountId) continue;
      events.push({
        id: w.id,
        date: w.withdrawalDate || '1970-01-01',
        createdAt: w.createdAt || '',
        sourceType: 'TARIK_UNTUNG',
        channelLabel,
        counterpart: w.paymentMethod ? `Via ${w.paymentMethod}` : '',
        description: w.notes ? `Tarik Keuntungan: ${w.notes}` : 'Tarik Keuntungan Reseller',
        debit: 0,
        credit: Number(w.amount || 0),
      });
    }

    // 7. Reseller Shipping Payments (Bayar Ongkir per No. Resi)
    for (const sp of this.state.resellerShippingPayments || []) {
      if (sp.accountId !== accountId) continue;
      events.push({
        id: sp.id,
        date: sp.paymentDate || '1970-01-01',
        createdAt: sp.createdAt || '',
        sourceType: 'BIAYA_ONGKIR',
        channelLabel,
        counterpart: `Resi ${sp.noResi || '-'}`,
        description: sp.notes ? `Ongkir Resi ${sp.noResi}: ${sp.notes}` : `Bayar Ongkir Resi ${sp.noResi}`,
        debit: 0,
        credit: Number(sp.amount || 0),
      });
    }

    return events.sort((a, b) =>
      a.date === b.date ? (a.createdAt || '').localeCompare(b.createdAt || '') : a.date.localeCompare(b.date)
    );
  }

  getResellerAccountBalance(accountId, asOfDate = null) {
    const events = this._getResellerAccountEvents(accountId);
    let bal = 0;
    for (const ev of events) {
      if (asOfDate && ev.date > asOfDate) continue;
      bal += ev.debit - ev.credit;
    }
    return bal;
  }

  getResellerTotalCashBalance(asOfDate = null) {
    let total = 0;
    for (const acc of this.state.resellerAccounts || []) {
      if (!acc.isActive) continue;
      total += this.getResellerAccountBalance(acc.id, asOfDate);
    }
    return total;
  }

  getResellerAccountStatement(accountId, startDate = null, endDate = null) {
    const events = this._getResellerAccountEvents(accountId);
    let openingBalance = 0;
    let running = 0;
    const rows = [];

    for (const ev of events) {
      const delta = ev.debit - ev.credit;
      if (startDate && ev.date < startDate) {
        openingBalance += delta;
        running += delta;
        continue;
      }
      if (endDate && ev.date > endDate) continue;
      running += delta;
      rows.push({
        ...ev,
        flowDirection: ev.debit > 0 ? 'MASUK' : 'KELUAR',
        delta,
        runningBalance: running,
      });
    }

    return {
      accountId,
      openingBalance,
      closingBalance: running,
      totalIn: rows.reduce((s, r) => s + r.debit, 0),
      totalOut: rows.reduce((s, r) => s + r.credit, 0),
      rows,
    };
  }

  transferResellerBalance({
    transferDate = todayWIB(),
    sourceAccountId,
    destinationAccountId,
    amount,
    fee = 0,
    reference = '',
    notes = '',
  }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat mutasi saldo Reseller');
    this._assertDate(transferDate, 'Tanggal transfer');
    const amt = Number(amount || 0);
    const feeAmt = Number(fee || 0);
    this._assertIntegerAmount(amt, 'Nominal transfer');
    this._assertIntegerAmount(feeAmt, 'Biaya admin transfer', { allowZero: true });
    if (!sourceAccountId || !destinationAccountId) throw new Error('Akun asal dan akun tujuan wajib dipilih');
    if (sourceAccountId === destinationAccountId) throw new Error('Akun asal dan akun tujuan tidak boleh sama');

    const src = (this.state.resellerAccounts || []).find((a) => a.id === sourceAccountId && a.isActive);
    const dst = (this.state.resellerAccounts || []).find((a) => a.id === destinationAccountId && a.isActive);
    if (!src || !dst) throw new Error('Akun asal atau tujuan Reseller tidak valid');

    const srcBal = this.getResellerAccountBalance(src.id);
    if (!this.state.business.allowNegativeCash && srcBal < amt + feeAmt) {
      throw new Error(`Saldo ${src.name} tidak mencukupi (Saldo: Rp${srcBal.toLocaleString('id-ID')})`);
    }

    if (!Array.isArray(this.state.resellerTransfers)) this.state.resellerTransfers = [];
    const user = this.getCurrentUser();
    const trf = {
      id: generateId('rtrf'),
      transferDate,
      sourceAccountId: src.id,
      destinationAccountId: dst.id,
      amount: amt,
      fee: feeAmt,
      reference: String(reference || '').trim(),
      notes: String(notes || '').trim(),
      createdBy: user?.id || null,
      createdByName: user?.displayName || 'System',
      createdAt: new Date().toISOString(),
    };
    this.state.resellerTransfers.push(trf);
    this._logAudit('CREATE_RESELLER_TRANSFER', 'resellerTransfers', trf.id, null, trf);
    this._notify();
    return trf;
  }

  updateResellerTransfer(id, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah mutasi saldo Reseller');
    const trf = (this.state.resellerTransfers || []).find((t) => t.id === id);
    if (!trf) throw new Error('Data mutasi transfer Reseller tidak ditemukan');
    const before = { ...trf };

    const nextDate = patch.transferDate !== undefined ? String(patch.transferDate).trim() : trf.transferDate;
    const nextSrcId = patch.sourceAccountId !== undefined ? patch.sourceAccountId : trf.sourceAccountId;
    const nextDstId = patch.destinationAccountId !== undefined ? patch.destinationAccountId : trf.destinationAccountId;
    const nextAmt = patch.amount !== undefined ? Number(patch.amount) : trf.amount;
    const nextFee = patch.fee !== undefined ? Number(patch.fee) : trf.fee || 0;

    this._assertDate(nextDate, 'Tanggal transfer');
    this._assertIntegerAmount(nextAmt, 'Nominal transfer');
    this._assertIntegerAmount(nextFee, 'Biaya admin transfer', { allowZero: true });
    if (nextSrcId === nextDstId) throw new Error('Akun asal dan akun tujuan tidak boleh sama');
    const src = (this.state.resellerAccounts || []).find((a) => a.id === nextSrcId && a.isActive);
    const dst = (this.state.resellerAccounts || []).find((a) => a.id === nextDstId && a.isActive);
    if (!src || !dst) throw new Error('Akun asal atau tujuan Reseller tidak valid');

    trf.transferDate = nextDate;
    trf.sourceAccountId = src.id;
    trf.destinationAccountId = dst.id;
    trf.amount = nextAmt;
    trf.fee = nextFee;
    if (patch.reference !== undefined) trf.reference = String(patch.reference || '').trim();
    if (patch.notes !== undefined) trf.notes = String(patch.notes || '').trim();
    trf.updatedAt = new Date().toISOString();

    this._logAudit('UPDATE_RESELLER_TRANSFER', 'resellerTransfers', id, before, trf);
    this._notify();
    return trf;
  }

  deleteResellerTransfer(id) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus mutasi saldo Reseller');
    const idx = (this.state.resellerTransfers || []).findIndex((t) => t.id === id);
    if (idx < 0) throw new Error('Data mutasi transfer Reseller tidak ditemukan');
    const [removed] = this.state.resellerTransfers.splice(idx, 1);
    this._logAudit('DELETE_RESELLER_TRANSFER', 'resellerTransfers', id, removed, null);
    this._notify();
    return true;
  }

  getResellerLoanSummary(asOfDate = null) {
    const txs = (this.state.resellerCapitalTransactions || []).filter(
      (c) => !asOfDate || (c.txDate && c.txDate <= asOfDate)
    );
    let totalBorrowed = 0;
    let totalRepaidRaw = 0;
    let loanCount = 0;
    let repaymentCount = 0;

    for (const c of txs) {
      if (c.txType === 'DRAWING' && c.isLoan) {
        totalBorrowed += c.amount || 0;
        loanCount += 1;
      } else if (c.txType === 'INJECTION' && c.isLoanRepayment) {
        const applied =
          typeof c.loanRepaymentAmount === 'number' && c.loanRepaymentAmount >= 0
            ? c.loanRepaymentAmount
            : c.amount || 0;
        totalRepaidRaw += applied;
        repaymentCount += 1;
      }
    }

    const totalRepaid = Math.min(totalBorrowed, totalRepaidRaw);
    const remainingLoan = Math.max(0, totalBorrowed - totalRepaidRaw);
    const progressPct = totalBorrowed > 0 ? Math.min(100, Math.round((totalRepaid / totalBorrowed) * 100)) : 0;

    return { totalBorrowed, totalRepaid, remainingLoan, loanCount, repaymentCount, progressPct };
  }

  recordResellerCapitalTransaction({
    accountId,
    txType,
    txDate = todayWIB(),
    amount,
    notes = '',
    isLoan = false,
    borrowerName = '',
    isLoanRepayment = false,
  }) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mencatat transaksi modal Reseller');
    this._assertDate(txDate, 'Tanggal transaksi');
    const amt = Number(amount || 0);
    this._assertIntegerAmount(amt, 'Nominal');

    const account = (this.state.resellerAccounts || []).find((a) => a.id === accountId && a.isActive);
    if (!account) throw new Error('Akun kas/rekening Reseller tidak valid');

    const cleanNotes = String(notes || '').trim();
    const cleanBorrower = String(borrowerName || '').trim();
    if ((txType === 'ADJUSTMENT_IN' || txType === 'ADJUSTMENT_OUT') && !cleanNotes) {
      throw new Error('Alasan penyesuaian saldo wajib diisi');
    }

    const loanSummaryBefore = this.getResellerLoanSummary();
    const effectiveIsLoan = txType === 'DRAWING' && Boolean(isLoan);
    let effectiveIsLoanRepayment = txType === 'INJECTION' && Boolean(isLoanRepayment);

    if (txType === 'INJECTION' && loanSummaryBefore.remainingLoan > 0 && !effectiveIsLoanRepayment) {
      throw new Error(
        `Masih ada sisa pinjaman ke saldo Reseller sebesar Rp${loanSummaryBefore.remainingLoan.toLocaleString('id-ID')}. Wajib ceklis "Balikin Pinjaman" saat menyetor modal.`
      );
    }

    const isOut = txType === 'DRAWING' || txType === 'ADJUSTMENT_OUT';
    if (isOut) {
      const bal = this.getResellerAccountBalance(account.id);
      if (!this.state.business.allowNegativeCash && bal < amt) {
        throw new Error(`Saldo ${account.name} tidak mencukupi`);
      }
    }

    let loanRepaymentAmount = 0;
    if (txType === 'INJECTION' && effectiveIsLoanRepayment && loanSummaryBefore.remainingLoan > 0) {
      loanRepaymentAmount = Math.min(amt, loanSummaryBefore.remainingLoan);
    } else {
      effectiveIsLoanRepayment = false;
    }

    if (!Array.isArray(this.state.resellerCapitalTransactions)) this.state.resellerCapitalTransactions = [];
    const tx = {
      id: generateId('rcap'),
      accountId: account.id,
      txType,
      txDate,
      amount: amt,
      direction: isOut ? 'OUT' : 'IN',
      isLoan: effectiveIsLoan,
      borrowerName: effectiveIsLoan || effectiveIsLoanRepayment ? cleanBorrower : '',
      isLoanRepayment: effectiveIsLoanRepayment,
      loanRepaymentAmount,
      notes: cleanNotes,
      createdBy: this.getCurrentUser()?.id || null,
      createdAt: new Date().toISOString(),
    };
    this.state.resellerCapitalTransactions.push(tx);
    this._logAudit('RESELLER_CAPITAL_TX', 'resellerCapitalTransactions', tx.id, null, tx);
    this._notify();
    return tx;
  }

  updateResellerCapitalTransaction(txId, patch) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin mengubah transaksi modal Reseller');
    const tx = (this.state.resellerCapitalTransactions || []).find((c) => c.id === txId);
    if (!tx) throw new Error('Transaksi modal Reseller tidak ditemukan');
    const before = { ...tx };

    const nextAccId = patch.accountId !== undefined ? patch.accountId : tx.accountId;
    const nextType = patch.txType !== undefined ? patch.txType : tx.txType;
    const nextDate = patch.txDate !== undefined ? patch.txDate : tx.txDate;
    const nextAmt = patch.amount !== undefined ? Number(patch.amount) : tx.amount;
    const nextNotes = patch.notes !== undefined ? String(patch.notes || '').trim() : tx.notes;
    const nextIsLoan = nextType === 'DRAWING' ? (patch.isLoan !== undefined ? Boolean(patch.isLoan) : Boolean(tx.isLoan)) : false;
    const nextIsLoanRepayment =
      nextType === 'INJECTION'
        ? patch.isLoanRepayment !== undefined
          ? Boolean(patch.isLoanRepayment)
          : Boolean(tx.isLoanRepayment)
        : false;
    const nextBorrower =
      nextIsLoan || nextIsLoanRepayment
        ? patch.borrowerName !== undefined
          ? String(patch.borrowerName || '').trim()
          : tx.borrowerName || ''
        : '';

    this._assertDate(nextDate, 'Tanggal transaksi');
    this._assertIntegerAmount(nextAmt, 'Nominal');
    const account = (this.state.resellerAccounts || []).find((a) => a.id === nextAccId && a.isActive);
    if (!account) throw new Error('Akun kas/rekening Reseller tidak valid');

    let otherBorrowed = 0;
    let otherRepaid = 0;
    for (const c of this.state.resellerCapitalTransactions || []) {
      if (c.id === tx.id) continue;
      if (c.txType === 'DRAWING' && c.isLoan) otherBorrowed += c.amount || 0;
      else if (c.txType === 'INJECTION' && c.isLoanRepayment) {
        otherRepaid += typeof c.loanRepaymentAmount === 'number' ? c.loanRepaymentAmount : c.amount || 0;
      }
    }
    const otherRemainingLoan = Math.max(0, otherBorrowed - otherRepaid);
    const nextLoanRepaymentAmount =
      nextType === 'INJECTION' && nextIsLoanRepayment && otherRemainingLoan > 0
        ? Math.min(nextAmt, otherRemainingLoan)
        : 0;

    const isOut = nextType === 'DRAWING' || nextType === 'ADJUSTMENT_OUT';
    tx.accountId = account.id;
    tx.txType = nextType;
    tx.txDate = nextDate;
    tx.amount = nextAmt;
    tx.direction = isOut ? 'OUT' : 'IN';
    tx.isLoan = nextIsLoan;
    tx.borrowerName = nextBorrower;
    tx.isLoanRepayment = nextType === 'INJECTION' && nextIsLoanRepayment && nextLoanRepaymentAmount > 0;
    tx.loanRepaymentAmount = nextLoanRepaymentAmount;
    tx.notes = nextNotes;

    this._logAudit('UPDATE_RESELLER_CAPITAL_TX', 'resellerCapitalTransactions', tx.id, before, { ...tx });
    this._notify();
    return tx;
  }

  deleteResellerCapitalTransaction(txId) {
    this._assertPermission('manageSales', 'Anda tidak memiliki izin menghapus transaksi modal Reseller');
    const tx = (this.state.resellerCapitalTransactions || []).find((c) => c.id === txId);
    if (!tx) throw new Error('Transaksi modal Reseller tidak ditemukan');
    this.state.resellerCapitalTransactions = (this.state.resellerCapitalTransactions || []).filter((c) => c.id !== txId);
    this._logAudit('DELETE_RESELLER_CAPITAL_TX', 'resellerCapitalTransactions', txId, tx, null);
    this._notify();
    return true;
  }

  addResellerPj(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama PJ wajib diisi');
    if (this.state.resellerPjs.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`PJ "${clean}" sudah ada di daftar`);
    }
    this.state.resellerPjs.push(clean);
    this._notify();
    return this.state.resellerPjs;
  }

  updateResellerPj(oldName, newName) {
    const clean = String(newName || '').trim();
    if (!clean) throw new Error('Nama PJ wajib diisi');
    if (
      clean.toLowerCase() !== String(oldName || '').toLowerCase() &&
      this.state.resellerPjs.some((x) => x.toLowerCase() === clean.toLowerCase())
    ) {
      throw new Error(`PJ "${clean}" sudah ada di daftar`);
    }
    this.state.resellerPjs = this.state.resellerPjs.map((x) => (x === oldName ? clean : x));
    this._notify();
    return this.state.resellerPjs;
  }

  deleteResellerPj(name) {
    this.state.resellerPjs = this.state.resellerPjs.filter((x) => x !== name);
    this._notify();
    return this.state.resellerPjs;
  }

  addResellerTipper(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama Tipper wajib diisi');
    if (this.state.resellerTippers.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Tipper "${clean}" sudah ada di daftar`);
    }
    this.state.resellerTippers.push(clean);
    this._notify();
    return this.state.resellerTippers;
  }

  updateResellerTipper(oldName, newName) {
    const clean = String(newName || '').trim();
    if (!clean) throw new Error('Nama Tipper wajib diisi');
    if (
      clean.toLowerCase() !== String(oldName || '').toLowerCase() &&
      this.state.resellerTippers.some((x) => x.toLowerCase() === clean.toLowerCase())
    ) {
      throw new Error(`Tipper "${clean}" sudah ada di daftar`);
    }
    this.state.resellerTippers = this.state.resellerTippers.map((x) => (x === oldName ? clean : x));
    this._notify();
    return this.state.resellerTippers;
  }

  deleteResellerTipper(name) {
    this.state.resellerTippers = this.state.resellerTippers.filter((x) => x !== name);
    this._notify();
    return this.state.resellerTippers;
  }

  addResellerSupplier(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama Supplier wajib diisi');
    if (this.state.resellerSuppliers.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Supplier "${clean}" sudah ada di daftar`);
    }
    this.state.resellerSuppliers.push(clean);
    this._notify();
    return this.state.resellerSuppliers;
  }

  updateResellerSupplier(oldName, newName) {
    const clean = String(newName || '').trim();
    if (!clean) throw new Error('Nama Supplier wajib diisi');
    if (
      clean.toLowerCase() !== String(oldName || '').toLowerCase() &&
      this.state.resellerSuppliers.some((x) => x.toLowerCase() === clean.toLowerCase())
    ) {
      throw new Error(`Supplier "${clean}" sudah ada di daftar`);
    }
    this.state.resellerSuppliers = this.state.resellerSuppliers.map((x) => (x === oldName ? clean : x));
    this._notify();
    return this.state.resellerSuppliers;
  }

  deleteResellerSupplier(name) {
    this.state.resellerSuppliers = this.state.resellerSuppliers.filter((x) => x !== name);
    this._notify();
    return this.state.resellerSuppliers;
  }

  // Master Dropdown: Asal / Jenis Unit (Inter, iBox, Cukai, dll.)
  addUnitOrigin(name) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengatur jenis/asal unit');
    if (!Array.isArray(this.state.unitOrigins)) this.state.unitOrigins = [];
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama jenis/asal unit wajib diisi');
    if (this.state.unitOrigins.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Jenis/asal unit "${clean}" sudah ada di daftar`);
    }
    this.state.unitOrigins.push(clean);
    this._logAudit('ADD_UNIT_ORIGIN', 'unitOrigins', clean, null, { name: clean });
    this._notify();
    return this.state.unitOrigins;
  }

  updateUnitOrigin(oldName, newName) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengubah jenis/asal unit');
    if (!Array.isArray(this.state.unitOrigins)) this.state.unitOrigins = [];
    const clean = String(newName || '').trim();
    if (!clean) throw new Error('Nama jenis/asal unit wajib diisi');
    if (
      clean.toLowerCase() !== String(oldName || '').toLowerCase() &&
      this.state.unitOrigins.some((x) => x.toLowerCase() === clean.toLowerCase())
    ) {
      throw new Error(`Jenis/asal unit "${clean}" sudah ada di daftar`);
    }
    const idx = this.state.unitOrigins.findIndex((x) => x === oldName);
    if (idx >= 0) this.state.unitOrigins[idx] = clean;
    else this.state.unitOrigins.push(clean);
    // Sync label on existing units
    for (const u of this.state.inventoryUnits || []) {
      if (u.originType === oldName) u.originType = clean;
    }
    this._logAudit('UPDATE_UNIT_ORIGIN', 'unitOrigins', clean, { name: oldName }, { name: clean });
    this._notify();
    return this.state.unitOrigins;
  }

  deleteUnitOrigin(name) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat menghapus jenis/asal unit');
    if (!Array.isArray(this.state.unitOrigins)) this.state.unitOrigins = [];
    this.state.unitOrigins = this.state.unitOrigins.filter((x) => x !== name);
    this._logAudit('DELETE_UNIT_ORIGIN', 'unitOrigins', name, { name }, null);
    this._notify();
    return this.state.unitOrigins;
  }

  // Master Dropdown: Kapasitas Internal (Storage)
  addStorageOption(name) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengatur kapasitas internal');
    if (!Array.isArray(this.state.storageOptions)) this.state.storageOptions = [];
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Nama kapasitas internal wajib diisi');
    if (this.state.storageOptions.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Kapasitas "${clean}" sudah ada di daftar`);
    }
    this.state.storageOptions.push(clean);
    this._logAudit('ADD_STORAGE_OPTION', 'storageOptions', clean, null, { name: clean });
    this._notify();
    return this.state.storageOptions;
  }

  updateStorageOption(oldName, newName) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat mengubah kapasitas internal');
    if (!Array.isArray(this.state.storageOptions)) this.state.storageOptions = [];
    const clean = String(newName || '').trim();
    if (!clean) throw new Error('Nama kapasitas internal wajib diisi');
    if (
      clean.toLowerCase() !== String(oldName || '').toLowerCase() &&
      this.state.storageOptions.some((x) => x.toLowerCase() === clean.toLowerCase())
    ) {
      throw new Error(`Kapasitas "${clean}" sudah ada di daftar`);
    }
    const idx = this.state.storageOptions.findIndex((x) => x === oldName);
    if (idx >= 0) this.state.storageOptions[idx] = clean;
    else this.state.storageOptions.push(clean);
    for (const u of this.state.inventoryUnits || []) {
      if (u.storage === oldName) u.storage = clean;
    }
    this._logAudit('UPDATE_STORAGE_OPTION', 'storageOptions', clean, { name: oldName }, { name: clean });
    this._notify();
    return this.state.storageOptions;
  }

  deleteStorageOption(name) {
    this._assertPermission('manageSettings', 'Hanya Master yang dapat menghapus kapasitas internal');
    if (!Array.isArray(this.state.storageOptions)) this.state.storageOptions = [];
    this.state.storageOptions = this.state.storageOptions.filter((x) => x !== name);
    this._logAudit('DELETE_STORAGE_OPTION', 'storageOptions', name, { name }, null);
    this._notify();
    return this.state.storageOptions;
  }

  // --------------------------------------------------------------------------
  // 9. CLEAR DATABASE (KEEP SETTINGS) & BACKUP / RESTORE
  // --------------------------------------------------------------------------
  clearDatabaseKeepSettings({ preserveOpeningFinance = !this.state.isDemo } = {}) {
    const prevIsDemo = Boolean(this.state.isDemo);
    const savedOpening = preserveOpeningFinance && this.state.openingFinance ? structuredClone(this.state.openingFinance) : null;

    // Clean "(Demo)" suffix from business name if clearing from demo state
    if (prevIsDemo && this.state.business?.name) {
      const cleanedName = String(this.state.business.name).replace(/\s*\(Demo\)\s*/gi, '').trim();
      this.state.business.name = cleanedName || 'iStock Store';
    }

    // Preserve all settings: business, users, stores, productModels, iphoneColors,
    // productVariants, accounts, paymentMethods, platforms, settlementRules,
    // expenseCategories, resellerPjs, resellerTippers, resellerSuppliers, savedContacts, chartOfAccounts.
    this.state.isDemo = false;
    this.state.schemaVersion = 4;

    // Empty all operational & transactional records
    this.state.inventoryUnits = [];
    this.state.stockMovements = [];
    this.state.sales = [];
    this.state.barters = [];
    this.state.resellerOrders = [];
    this.state.resellerDebtPayments = [];
    this.state.resellerShippingPayments = [];
    this.state.resellerWithdrawals = [];
    this.state.resellerExpenses = [];
    this.state.resellerStockOpnames = [];
    this.state.resellerTransfers = [];
    this.state.resellerCapitalTransactions = [];
    this.state.payments = [];
    this.state.settlements = [];
    this.state.settlementAllocations = [];
    this.state.expenses = [];
    this.state.transfers = [];
    this.state.capitalTransactions = [];
    this.state.stockOpnames = [];
    this.state.journalEntries = [];
    this.state.auditLogs = [];
    this.state.sequences = { sale: 0, barter: 0, payment: 0, stockOpname: 0, reseller: 0, resellerStockOpname: 0 };

    if (savedOpening) {
      // Keep user's saved Opening Finance settings & re-post balanced opening journals
      this.state.openingFinance = savedOpening;
      const acctBalances = (this.state.accounts || []).map((a) => ({
        accountId: a.id,
        amount: Number(a.openingBalance || 0),
      }));
      this.saveOpeningFinances({
        cutoffDate: savedOpening.cutoffDate || todayWIB(),
        accountBalances: acctBalances,
        openingInventoryValue: Number(savedOpening.openingInventoryValue || 0),
        openingReceivable: Number(savedOpening.openingReceivable || 0),
        openingPayable: Number(savedOpening.openingPayable || 0),
        notes: savedOpening.notes || '',
      });
      this.state.auditLogs = [];
      return this.state;
    }

    // Otherwise reset account opening balances to Rp0 so Balance Sheet = Rp0 cleanly
    this.state.openingFinance = null;
    for (const acc of this.state.accounts || []) {
      acc.openingBalance = 0;
    }
    for (const racc of this.state.resellerAccounts || []) {
      racc.openingBalance = 0;
    }

    this._notify();
    return this.state;
  }

  exportBackupJSON() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'iStock',
        schemaVersion: this.state.schemaVersion || 1,
        data: this.state,
      },
      null,
      2
    );
  }

  importBackupJSON(jsonString) {
    this._assertPermission('manageSettings', 'Hanya Owner yang dapat memulihkan backup');
    let parsed;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      throw new Error('Format JSON backup tidak valid');
    }
    const candidate = parsed?.data || parsed;
    if (!candidate || !candidate.business || !Array.isArray(candidate.journalEntries)) {
      throw new Error('Struktur file backup iStock tidak dikenali');
    }
    // Verify balance sheet integrity of imported data
    const tempEngine = new IStockEngine(candidate);
    const bs = tempEngine.getBalanceSheet('9999-12-31');
    if (bs.selisihNeraca !== 0) {
      throw new Error(`File backup ditolak: neraca tidak seimbang (selisih Rp${bs.selisihNeraca})`);
    }
    this.state = structuredClone(candidate);
    this.normalizeState();
    this._logAudit('IMPORT_BACKUP', 'system', this.state.business.id, null, {
      units: this.state.inventoryUnits.length,
      sales: this.state.sales.length,
      journals: this.state.journalEntries.length,
    });
    this._notify();
    return this.state;
  }
}
