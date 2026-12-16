// ============================================================================
// iStock — Simulation / Demo Dataset Generator
// Explicitly separated from production empty state.
// Every record is posted through IStockEngine so the double-entry ledger is
// 100% balanced (Selisih Neraca = Rp0).
// ============================================================================

import { addDays, todayWIB } from '../utils/format.js';
import { createEmptyState, IStockEngine } from './engine.js';

export function createDemoState(baseDate = todayWIB()) {
  const d = (offsetDays) => addDays(baseDate, offsetDays);
  const state = createEmptyState({
    businessName: 'iStock Indonesia (Demo)',
    address: 'Jl. Kemang Raya No. 12, Jakarta Selatan',
    contact: '0812-9000-1122',
    ownerName: 'Raka Pratama (Owner)',
    isDemo: true,
    today: d(-20),
  });

  const engine = new IStockEngine(state);

  // 1. Branches
  const jaksel = engine.addStore({
    name: 'Cabang Jakarta Selatan',
    code: 'JKS',
    address: 'Jl. Kemang Raya No. 12, Jakarta Selatan',
    phone: '021-7190011',
  });
  const bandung = engine.addStore({
    name: 'Cabang Bandung',
    code: 'BDG',
    address: 'Jl. LLRE Martadinata No. 45, Bandung',
    phone: '022-4210088',
  });

  // 2. Demo Accounts (2 Clean Roles: Master & Karyawan Penjualan)
  engine.addUser({
    displayName: 'Dina Kusuma (Admin Jaksel)',
    email: 'jaksel@istock.id',
    password: 'karyawan123',
    role: 'staff',
    storeIds: [jaksel.id],
  });
  engine.addUser({
    displayName: 'Budi Santoso (Admin Bandung)',
    email: 'bandung@istock.id',
    password: 'karyawan123',
    role: 'staff',
    storeIds: [bandung.id],
  });

  // 2B. Saved WhatsApp Contacts for Bukti Pembayaran
  engine.addSavedContact({ name: 'Raka Pratama (Owner)', phone: '0812-9000-1122', label: 'Owner / Finance' });
  engine.addSavedContact({ name: 'Hendra Gunawan', phone: '0812-8877-5543', label: 'Pelanggan' });
  engine.addSavedContact({ name: 'Nadia Putri', phone: '0813-4421-8890', label: 'Reseller' });

  // 3. Master Product Models
  [
    'iPhone 16 Pro Max',
    'iPhone 16 Pro',
    'iPhone 15 Pro Max',
    'iPhone 15 Pro',
    'iPhone 15',
    'iPhone 14 Pro',
    'iPhone 13',
  ].forEach((name) => engine.addProductModel({ name }));

  // 4. Payment Methods
  const pmTunai = engine.addPaymentMethod({ name: 'Tunai' });
  const pmTransfer = engine.addPaymentMethod({ name: 'Transfer Bank' });
  const pmQris = engine.addPaymentMethod({ name: 'QRIS' });
  const pmShopeePay = engine.addPaymentMethod({ name: 'ShopeePay' });
  const pmAkulaku = engine.addPaymentMethod({ name: 'Akulaku' });

  // 5. Platforms & Settlement Rules
  const pltToko = engine.addPlatform({ name: 'Toko Langsung', requiresSettlement: false, settlementDays: 0 });
  const pltShopee = engine.addPlatform({ name: 'Shopee', requiresSettlement: true, settlementDays: 1 });
  const pltTokped = engine.addPlatform({ name: 'Tokopedia', requiresSettlement: true, settlementDays: 1 });
  const pltTiktok = engine.addPlatform({ name: 'TikTok Shop', requiresSettlement: true, settlementDays: 2 });
  engine.addPlatform({ name: 'Akulaku PayLater', requiresSettlement: true, settlementDays: 1 });

  engine.setSettlementRule({
    platformId: pltToko.id,
    paymentMethodId: pmAkulaku.id,
    requiresSettlement: true,
    settlementDays: 1,
  });

  // 6. Cash & Bank Accounts with Opening Capital
  const accUtama = engine.addAccount({
    name: 'Rekening Utama BCA',
    type: 'main_bank',
    storeId: null,
    openingBalance: 145_000_000,
    openingDate: d(-20),
  });
  const accKasJks = engine.addAccount({
    name: 'Kas Cabang Jaksel',
    type: 'cash',
    storeId: jaksel.id,
    openingBalance: 12_000_000,
    openingDate: d(-20),
  });
  const accKasBdg = engine.addAccount({
    name: 'Kas Cabang Bandung',
    type: 'cash',
    storeId: bandung.id,
    openingBalance: 8_500_000,
    openingDate: d(-20),
  });
  const accShopeePay = engine.addAccount({
    name: 'Saldo ShopeePay Bisnis',
    type: 'ewallet',
    storeId: null,
    openingBalance: 6_500_000,
    openingDate: d(-20),
  });

  // 7. Expense Categories
  engine.addExpenseCategory({ name: 'Sewa Toko' });
  const catListrik = engine.addExpenseCategory({ name: 'Listrik & Internet' });
  engine.addExpenseCategory({ name: 'Gaji Karyawan' });
  const catPackaging = engine.addExpenseCategory({ name: 'Packaging & Aksesoris' });
  const catIklan = engine.addExpenseCategory({ name: 'Iklan & Promosi' });
  engine.addExpenseCategory({ name: 'Transportasi' });
  engine.addExpenseCategory({ name: 'Maintenance' });
  engine.addExpenseCategory({ name: 'ATK & Lainnya' });

  // 8. Inventory Purchases (Barang Masuk — 4-digit IMEI & Readiness Statuses)
  const u1 = engine.receiveUnit({
    receivedDate: d(-14),
    modelName: 'iPhone 15 Pro Max',
    storage: '256 GB',
    color: 'Natural Titanium',
    imei1: '1001',
    imei2: '1002',
    storeId: jaksel.id,
    purchasePrice: 17_200_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'Distributor Resmi Nusantara',
    conditionGrade: 'iBox Fullset Like New',
    batteryHealth: 98,
    status: 'AVAILABLE',
    description: 'Unit mulus 99%, kelengkapan box + kabel original.',
  });

  const u2 = engine.receiveUnit({
    receivedDate: d(-12),
    modelName: 'iPhone 16 Pro',
    storage: '256 GB',
    color: 'Desert Titanium',
    imei1: '2101',
    imei2: '2102',
    storeId: jaksel.id,
    purchasePrice: 19_500_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'PT Era Mobile Distribusi',
    conditionGrade: 'BNIB Segel',
    batteryHealth: 100,
    status: 'AVAILABLE',
    description: 'Baru segel resmi, siap jual retail atau marketplace.',
  });

  const u3 = engine.receiveUnit({
    receivedDate: d(-10),
    modelName: 'iPhone 15',
    storage: '128 GB',
    color: 'Pink',
    imei1: '3201',
    storeId: bandung.id,
    purchasePrice: 11_400_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'Mitra Gadget Bandung',
    conditionGrade: 'Mulus 98%',
    batteryHealth: 95,
    status: 'AVAILABLE',
    description: 'Fullset original, Face ID & True Tone normal.',
  });

  const u4 = engine.receiveUnit({
    receivedDate: d(-9),
    modelName: 'iPhone 14 Pro',
    storage: '256 GB',
    color: 'Deep Purple',
    imei1: '4301',
    imei2: '4302',
    storeId: jaksel.id,
    purchasePrice: 12_800_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'Distributor Resmi Nusantara',
    conditionGrade: 'Grade A',
    batteryHealth: 91,
    status: 'AVAILABLE',
    description: 'Unit ex-resmi, bodi bersih tanpa dent.',
  });

  // Ready to sell stock
  engine.receiveUnit({
    receivedDate: d(-6),
    modelName: 'iPhone 16 Pro Max',
    storage: '512 GB',
    color: 'Black Titanium',
    imei1: '5401',
    imei2: '5402',
    storeId: jaksel.id,
    purchasePrice: 24_000_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'PT Era Mobile Distribusi',
    conditionGrade: 'BNIB Segel',
    batteryHealth: 100,
    status: 'AVAILABLE',
    description: 'Stok flagship segel resmi, siap jual.',
  });

  const u6 = engine.receiveUnit({
    receivedDate: d(-5),
    modelName: 'iPhone 13',
    storage: '128 GB',
    color: 'Midnight',
    imei1: '6501',
    storeId: bandung.id,
    purchasePrice: 7_800_000,
    purchaseMethodId: pmTunai.id,
    purchaseAccountId: accKasBdg.id,
    supplierName: 'Trade-in Pelanggan',
    conditionGrade: 'Grade A',
    batteryHealth: 89,
    status: 'AVAILABLE',
    description: 'Unit trade-in mulus, sudah lulus QC 24 titik.',
  });

  // Maintenance unit (tidak muncul di dropdown penjualan!)
  engine.receiveUnit({
    receivedDate: d(-3),
    modelName: 'iPhone 15 Pro',
    storage: '256 GB',
    color: 'Blue Titanium',
    imei1: '7601',
    imei2: '7602',
    storeId: jaksel.id,
    purchasePrice: 15_600_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'Distributor Resmi Nusantara',
    conditionGrade: 'Servis Baterai',
    batteryHealth: 81,
    status: 'MAINTENANCE',
    description: 'Sedang penggantian baterai & pembersihan speaker di teknisi.',
  });

  // Not ready unit (belum siap jual — menunggu QC)
  engine.receiveUnit({
    receivedDate: d(-2),
    modelName: 'iPhone 15',
    storage: '256 GB',
    color: 'Black',
    imei1: '0701',
    storeId: bandung.id,
    purchasePrice: 12_900_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'Mitra Gadget Bandung',
    conditionGrade: 'Menunggu QC',
    batteryHealth: 96,
    status: 'NOT_READY',
    description: 'Baru tiba dari supplier, menunggu pengecekan QC & foto produk.',
  });

  // Another Ready unit for barter demo
  const u9 = engine.receiveUnit({
    receivedDate: d(-3),
    modelName: 'iPhone 16 Pro',
    storage: '128 GB',
    color: 'White Titanium',
    imei1: '8801',
    storeId: jaksel.id,
    purchasePrice: 17_800_000,
    purchaseMethodId: pmTransfer.id,
    purchaseAccountId: accUtama.id,
    supplierName: 'PT Era Mobile Distribusi',
    conditionGrade: 'BNIB',
    batteryHealth: 100,
    status: 'AVAILABLE',
    description: 'Siap jual Cabang Jaksel.',
  });

  // 9. Stock Movement (Jaksel -> Bandung for u4)
  engine.moveUnit({
    unitId: u4.id,
    toStoreId: bandung.id,
    movedDate: d(-7),
    notes: 'Permintaan stok iPhone 14 Pro dari Cabang Bandung',
  });

  // 10. Sales, Barter & Settlements
  // Sale 1: Shopee — Cleared with platform fee Rp385.000
  const sale1 = engine.createSale({
    unitId: u1.id,
    saleDate: d(-10),
    customerName: 'Nadia Putri',
    customerPhone: '0813-4421-8890',
    salePrice: 19_250_000,
    transactionType: 'Online',
    platformId: pltShopee.id,
    notes: 'Order Shopee #SHP-99281',
    initialPaymentAmount: 19_250_000,
    paymentMethodId: pmShopeePay.id,
    paymentDate: d(-10),
    targetAccountId: accUtama.id,
    requiresSettlement: true,
    expectedSettlementDate: d(-9),
    paymentReference: 'SHP-99281',
  });
  const pay1 = engine.state.payments.find((p) => p.saleId === sale1.id);
  engine.confirmSettlement({
    paymentId: pay1.id,
    receivedDate: d(-8),
    netAmount: 18_865_000,
    accountId: accUtama.id,
    verifiedCheckbox: true,
    reference: 'STL-SHP-8812',
  });

  // Sale 2: Direct Store Paid Full via Transfer Bank
  engine.createSale({
    unitId: u2.id,
    saleDate: d(-6),
    customerName: 'Andi Wijaya',
    customerPhone: '0811-2233-9901',
    salePrice: 21_500_000,
    transactionType: 'Retail',
    platformId: pltToko.id,
    notes: 'Pembelian langsung walk-in Kemang',
    initialPaymentAmount: 21_500_000,
    paymentMethodId: pmTransfer.id,
    paymentDate: d(-6),
    targetAccountId: accUtama.id,
    requiresSettlement: false,
    paymentReference: 'TRF-BCA-7712',
  });

  // Sale 3: Tokopedia — estimasi cair hari ini d(0) -> akan otomatis cair ke Rekening Utama BCA saat app dibuka!
  engine.createSale({
    unitId: u3.id,
    saleDate: d(-2),
    customerName: 'Siti Rahmawati',
    customerPhone: '0856-7788-1120',
    salePrice: 12_900_000,
    transactionType: 'Online',
    platformId: pltTokped.id,
    notes: 'Order Tokopedia #TKP-44102 (estimasi cair hari ini)',
    initialPaymentAmount: 12_900_000,
    paymentMethodId: pmTransfer.id,
    paymentDate: d(-2),
    targetAccountId: accUtama.id,
    requiresSettlement: true,
    expectedSettlementDate: d(0),
    paymentReference: 'TKP-44102',
  });

  // Sale 4: Multi-payment / Partial Payment (DP Rp6jt + Cicilan Rp3jt -> sisa Rp5,5jt)
  const sale4 = engine.createSale({
    unitId: u4.id,
    saleDate: d(-2),
    customerName: 'Hendra Gunawan',
    customerPhone: '0812-8877-5543',
    salePrice: 14_500_000,
    transactionType: 'Retail',
    platformId: pltToko.id,
    notes: 'DP tunai Rp6 juta + cicilan transfer Rp3 juta, sisa pelunasan minggu depan',
    initialPaymentAmount: 6_000_000,
    paymentMethodId: pmTunai.id,
    paymentDate: d(-2),
    targetAccountId: accKasBdg.id,
    requiresSettlement: false,
    paymentReference: 'DP-BDG-004',
  });
  engine.addPayment({
    saleId: sale4.id,
    paymentDate: d(-1),
    grossAmount: 3_000_000,
    methodId: pmTransfer.id,
    targetAccountId: accUtama.id,
    requiresSettlement: false,
    reference: 'CICIL-2-BCA',
  });

  // Sale 5: TikTok Shop — PENDING (besok cair otomatis: d(1))
  engine.createSale({
    unitId: u6.id,
    saleDate: d(-1),
    customerName: 'Rizky Ramadhan',
    customerPhone: '0878-3344-6621',
    salePrice: 8_950_000,
    transactionType: 'Online',
    platformId: pltTiktok.id,
    notes: 'Order TikTok Shop #TTS-71209',
    initialPaymentAmount: 8_950_000,
    paymentMethodId: pmQris.id,
    paymentDate: d(-1),
    targetAccountId: accUtama.id,
    requiresSettlement: true,
    expectedSettlementDate: d(1),
    paymentReference: 'TTS-71209',
  });

  // Sale 6: Barter / Tukar Tambah (Pelanggan nambah Rp8.500.000)
  engine.createSale({
    unitId: u9.id,
    saleDate: d(-1),
    customerName: 'Dimas Saputra',
    customerPhone: '0819-3344-7788',
    salePrice: 19_500_000,
    platformId: pltToko.id,
    notes: 'Tukar tambah iPhone 14 ke iPhone 16 Pro',
    isBarter: true,
    tradeIn: {
      modelName: 'iPhone 14',
      storage: '128 GB',
      color: 'Starlight',
      imei1: '9901',
      status: 'AVAILABLE',
      tradeInValue: 11_000_000,
      batteryHealth: 90,
      conditionGrade: 'Grade A Mulus',
      description: 'Unit trade-in mulus, sudah lulus QC & siap jual.',
    },
    initialPaymentAmount: 8_500_000,
    paymentMethodId: pmTransfer.id,
    paymentDate: d(-1),
    targetAccountId: accUtama.id,
    requiresSettlement: false,
    paymentReference: 'BARTER-TRF-01',
  });

  // 11. Operational Expenses
  engine.recordExpense({
    storeId: jaksel.id,
    categoryId: catListrik.id,
    accountId: accKasJks.id,
    expenseDate: d(-8),
    amount: 1_250_000,
    notes: 'Tagihan listrik & fiber internet Cabang Jaksel',
  });
  engine.recordExpense({
    storeId: bandung.id,
    categoryId: catPackaging.id,
    accountId: accKasBdg.id,
    expenseDate: d(-5),
    amount: 450_000,
    notes: 'Bubble wrap, dus kirim, dan segel garansi',
  });
  engine.recordExpense({
    storeId: jaksel.id,
    categoryId: catIklan.id,
    accountId: accUtama.id,
    expenseDate: d(-3),
    amount: 1_500_000,
    notes: 'Top-up iklan Instagram & Shopee Ads',
  });

  // 12. Internal Balance Transfer (ShopeePay -> Rekening Utama)
  engine.transferBalance({
    sourceAccountId: accShopeePay.id,
    destinationAccountId: accUtama.id,
    transferDate: d(-4),
    amount: 5_000_000,
    fee: 0,
    reference: 'WD-SHP-01',
    notes: 'Tarik saldo ShopeePay tersedia ke Rekening Utama',
  });

  // 13. Sample Stock Opname (SO) Draft Session for Jaksel
  const so = engine.createStockOpname({
    storeId: jaksel.id,
    opnameDate: d(0),
    auditorName: 'Raka Pratama (Owner)',
    notes: 'SO Mingguan Cabang Jakarta Selatan',
  });
  engine.scanOpnameImei(so.id, '5401');

  // 14. Sample Reseller Orders (Malaysia Import PO & Barang Landing)
  engine.createResellerBatch({
    entryMode: 'LANDING',
    batchMeta: {
      namaSeller: 'KL Mobile Supply (MY)',
      tanggalLanding: d(-2),
      tanggalKirim: d(-1),
      pj: 'Raka Pratama',
      namaTipper: 'Fajar Cargo',
      resiLalamove: 'LLM-8824109',
    },
    items: [
      {
        customerName: 'Nadia Putri',
        customerPhone: '0813-4421-8890',
        tipeHp: 'iPhone 16 Pro Max',
        kapasitas: '256 GB',
        warna: 'Desert Titanium',
        imei1: '8101',
        imei2: '8102',
        hargaBeli: 19_200_000,
        pajak: 650_000,
        fee: 350_000,
        hargaJual: 21_500_000,
        statusLanding: 'SOLD',
        sold: true,
        keterangan: 'Unit sudah diterima reseller, lunas transfer.',
      },
      {
        customerName: '',
        tipeHp: 'iPhone 16 Pro',
        kapasitas: '256 GB',
        warna: 'Natural Titanium',
        imei1: '8201',
        imei2: '8202',
        hargaBeli: 16_800_000,
        pajak: 550_000,
        fee: 300_000,
        hargaJual: 18_900_000,
        statusLanding: 'LANDING',
        sold: false,
        keterangan: 'Stok sudah landing Jakarta, siap pilih customer reseller.',
      },
    ],
  });

  engine.createResellerBatch({
    entryMode: 'PO',
    batchMeta: {
      namaSeller: 'Penang Gadget Hub (MY)',
      customerName: 'Toko Sinar Cellular',
      customerPhone: '0812-3300-7711',
      pj: 'Dina Kusuma',
      namaTipper: 'Bima Jastip',
    },
    items: [
      {
        tipeHp: 'iPhone 15 Pro Max',
        kapasitas: '256 GB',
        warna: 'Black Titanium',
        hargaBeli: 15_400_000,
        pajak: 500_000,
        fee: 250_000,
        hargaJual: 17_200_000,
        statusLanding: 'PO',
        sold: false,
        keterangan: 'PO 1 unit menunggu jadwal landing minggu ini.',
      },
    ],
  });

  return engine.state;
}

/**
 * Clean production-ready initial state:
 * 100% empty operational/transactional database (0 units, 0 sales, 0 barters,
 * 0 reseller orders, 0 expenses, 0 transfers, 0 opnames, Rp0 balance sheet),
 * while keeping all standard Settings (stores, models, colors, payment methods,
 * platforms, accounts, expense categories, master dropdowns & user accounts).
 */
export function createCleanSettingsState(baseDate = todayWIB()) {
  const demo = createDemoState(baseDate);
  const engine = new IStockEngine(demo);
  engine.clearDatabaseKeepSettings({ preserveOpeningFinance: false });
  // Remove synthetic demo people, contacts & addresses so zero hardcoded names remain
  engine.state.business.id = `biz_unhydrated_${Math.random().toString(36).slice(2, 10)}`;
  engine.state.business.name = 'iStock Store';
  engine.state.business.address = '';
  engine.state.business.contact = '';
  engine.state.isUnhydratedTemplate = true;
  engine.state.savedContacts = [];
  engine.state.resellerPjs = [];
  engine.state.resellerTippers = [];
  engine.state.resellerSuppliers = [];
  const primaryOwner = engine.state.users.find((u) => u.role === 'owner');
  if (primaryOwner) {
    primaryOwner.displayName = 'Master';
    engine.state.users = [primaryOwner];
    engine.state.currentUserId = primaryOwner.id;
  }
  return engine.state;
}
