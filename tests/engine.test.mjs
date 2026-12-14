import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createEmptyState, IStockEngine } from '../src/services/engine.js';
import { createCleanSettingsState, createDemoState } from '../src/services/demoSeed.js';
import { buildWhatsAppUrl, formatIDRInput, normalizeWhatsAppPhone } from '../src/utils/format.js';
import { buildJpegPdfBytes, buildPaymentReceiptData, formatReceiptWhatsAppText } from '../src/components/receipt.js';
import { generateFullReportPDF } from '../src/components/reportPdf.js';

function createBasicBusiness() {
  const engine = new IStockEngine(createEmptyState({ businessName: 'Test Store', today: '2026-12-01' }));
  const storeA = engine.addStore({ name: 'Cabang Jakarta', code: 'JKT' });
  const storeB = engine.addStore({ name: 'Cabang Bandung', code: 'BDG' });
  const pmCash = engine.addPaymentMethod({ name: 'Tunai' });
  const pmTransfer = engine.addPaymentMethod({ name: 'Transfer Bank' });
  const pmShopeePay = engine.addPaymentMethod({ name: 'ShopeePay' });
  const pltDirect = engine.addPlatform({ name: 'Toko Langsung', requiresSettlement: false, settlementDays: 0 });
  const pltShopee = engine.addPlatform({ name: 'Shopee', requiresSettlement: true, settlementDays: 1 });
  const accMain = engine.addAccount({
    name: 'Rekening Utama',
    type: 'main_bank',
    openingBalance: 20_000_000,
    openingDate: '2026-12-01',
  });
  const accCash = engine.addAccount({
    name: 'Kas Toko',
    type: 'cash',
    storeId: storeA.id,
    openingBalance: 0,
    openingDate: '2026-12-01',
  });
  const catOps = engine.addExpenseCategory({ name: 'Listrik & Internet' });
  return { engine, storeA, storeB, pmCash, pmTransfer, pmShopeePay, pltDirect, pltShopee, accMain, accCash, catOps };
}

describe('iStock Acceptance Criteria & Double-Entry Reconciliation', () => {
  it('1. End-to-End Financial Scenario reconciles to exact rupiah', () => {
    const { engine, storeA, pmTransfer, pmShopeePay, pltShopee, accMain, accCash, catOps } = createBasicBusiness();

    // Stage 1: Modal awal Rp20.000.000
    let bs = engine.getBalanceSheet('2026-12-31');
    assert.equal(bs.aset.kasDanRekening, 20_000_000);
    assert.equal(bs.aset.persediaan, 0);
    assert.equal(bs.aset.danaTertahan, 0);
    assert.equal(bs.ekuitas.totalEkuitas, 20_000_000);
    assert.equal(bs.selisihNeraca, 0);

    // Stage 2: Beli iPhone Rp10.000.000 with 4-digit IMEI preserving leading zeros
    const unit = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15',
      storage: '128 GB',
      color: 'Black',
      imei1: '0123',
      storeId: storeA.id,
      purchasePrice: 10_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });
    assert.equal(unit.imei1, '0123');
    assert.equal(unit.status, 'AVAILABLE');

    bs = engine.getBalanceSheet('2026-12-31');
    assert.equal(bs.aset.kasDanRekening, 10_000_000);
    assert.equal(bs.aset.persediaan, 10_000_000);
    assert.equal(bs.selisihNeraca, 0);
    assert.equal(engine.getProfitLossReport({ startDate: '2026-12-01', endDate: '2026-12-31' }).labaBersih, 0);

    // Stage 3: Jual Rp12.000.000, dibayar platform pending (Shopee)
    const sale = engine.createSale({
      unitId: unit.id,
      saleDate: '2026-12-03',
      customerName: 'Pelanggan Uji',
      salePrice: 12_000_000,
      platformId: pltShopee.id,
      initialPaymentAmount: 12_000_000,
      paymentMethodId: pmShopeePay.id,
      paymentDate: '2026-12-03',
      targetAccountId: accMain.id,
      requiresSettlement: true,
      expectedSettlementDate: '2026-12-04',
    });
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === unit.id).status, 'SOLD');

    // Stage 4: Cair Rp11.700.000, fee Rp300.000
    const pay = engine.state.payments.find((p) => p.saleId === sale.id);
    assert.ok(pay.receiptNumber.startsWith('KWT-'));
    const stl = engine.confirmSettlement({
      paymentId: pay.id,
      receivedDate: '2026-12-05',
      netAmount: 11_700_000,
      accountId: accMain.id,
      verifiedCheckbox: true,
      idempotencyKey: 'stl-key-001',
    });
    const stlRetry = engine.confirmSettlement({
      paymentId: pay.id,
      receivedDate: '2026-12-05',
      netAmount: 11_700_000,
      accountId: accMain.id,
      verifiedCheckbox: true,
      idempotencyKey: 'stl-key-001',
    });
    assert.equal(stl.id, stlRetry.id);

    // Stage 5: Pengeluaran operasional Rp200.000
    engine.recordExpense({
      storeId: storeA.id,
      categoryId: catOps.id,
      accountId: accMain.id,
      expenseDate: '2026-12-06',
      amount: 200_000,
      notes: 'Listrik toko',
    });

    // Stage 6: Transfer internal Rp5.000.000
    engine.transferBalance({
      sourceAccountId: accMain.id,
      destinationAccountId: accCash.id,
      transferDate: '2026-12-07',
      amount: 5_000_000,
      fee: 0,
      notes: 'Isi kas cabang',
    });

    const pnl = engine.getProfitLossReport({ startDate: '2026-12-01', endDate: '2026-12-31' });
    const cf = engine.getCashFlowReport({ startDate: '2026-12-01', endDate: '2026-12-31' });
    bs = engine.getBalanceSheet('2026-12-31');

    assert.equal(pnl.omzet, 12_000_000);
    assert.equal(pnl.hpp, 10_000_000);
    assert.equal(pnl.labaKotor, 2_000_000);
    assert.equal(pnl.biayaPlatform, 300_000);
    assert.equal(pnl.biayaOperasional, 200_000);
    assert.equal(pnl.labaBersih, 1_500_000);
    assert.equal(bs.aset.kasDanRekening, 21_500_000);
    assert.equal(bs.selisihNeraca, 0);
    assert.equal(cf.closingCash, 21_500_000);
  });

  it('2. Enforces 4-digit IMEI validation, leading zeros, and cross-slot uniqueness', () => {
    const { engine, storeA, pmTransfer, accMain } = createBasicBusiness();

    // Non-4 digit rejected (both too short and 15 digits)
    assert.throws(() =>
      engine.receiveUnit({
        receivedDate: '2026-12-02',
        modelName: 'iPhone 15',
        storage: '128 GB',
        color: 'Blue',
        imei1: '123',
        storeId: storeA.id,
        purchasePrice: 5_000_000,
        purchaseMethodId: pmTransfer.id,
        purchaseAccountId: accMain.id,
      })
    );
    assert.throws(() =>
      engine.receiveUnit({
        receivedDate: '2026-12-02',
        modelName: 'iPhone 15',
        storage: '128 GB',
        color: 'Blue',
        imei1: '350000000000001',
        storeId: storeA.id,
        purchasePrice: 5_000_000,
        purchaseMethodId: pmTransfer.id,
        purchaseAccountId: accMain.id,
      })
    );

    // Identical IMEI 1 & 2 rejected
    assert.throws(() =>
      engine.receiveUnit({
        receivedDate: '2026-12-02',
        modelName: 'iPhone 15',
        storage: '128 GB',
        color: 'Blue',
        imei1: '0001',
        imei2: '0001',
        storeId: storeA.id,
        purchasePrice: 5_000_000,
        purchaseMethodId: pmTransfer.id,
        purchaseAccountId: accMain.id,
      })
    );

    // Valid 4-digit IMEI
    engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15',
      storage: '128 GB',
      color: 'Blue',
      imei1: '0001',
      imei2: '0002',
      storeId: storeA.id,
      purchasePrice: 5_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });

    // Cross-slot duplicate rejected
    assert.throws(
      () =>
        engine.receiveUnit({
          receivedDate: '2026-12-02',
          modelName: 'iPhone 15',
          storage: '256 GB',
          color: 'Pink',
          imei1: '0002',
          storeId: storeA.id,
          purchasePrice: 5_000_000,
          purchaseMethodId: pmTransfer.id,
          purchaseAccountId: accMain.id,
        }),
      /sudah terdaftar/
    );
  });

  it('3. Inventory readiness statuses: only Siap Jual (AVAILABLE) can be sold', () => {
    const { engine, storeA, pmTransfer, pltDirect, accMain } = createBasicBusiness();
    const uMaint = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15 Pro',
      storage: '256 GB',
      color: 'Blue',
      imei1: '1111',
      storeId: storeA.id,
      purchasePrice: 10_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
      status: 'MAINTENANCE',
    });
    const uNotReady = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 14',
      storage: '128 GB',
      color: 'Black',
      imei1: '2222',
      storeId: storeA.id,
      purchasePrice: 8_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
      status: 'NOT_READY',
    });

    assert.throws(
      () => engine.createSale({ unitId: uMaint.id, saleDate: '2026-12-03', customerName: 'A', salePrice: 12_000_000, platformId: pltDirect.id }),
      /Siap Jual/
    );
    assert.throws(
      () => engine.createSale({ unitId: uNotReady.id, saleDate: '2026-12-03', customerName: 'A', salePrice: 10_000_000, platformId: pltDirect.id }),
      /Siap Jual/
    );

    // Once switched to AVAILABLE (Siap Jual), sale succeeds
    engine.updateUnitStatus(uMaint.id, 'AVAILABLE');
    const sale = engine.createSale({
      unitId: uMaint.id,
      saleDate: '2026-12-03',
      customerName: 'A',
      salePrice: 12_000_000,
      platformId: pltDirect.id,
    });
    assert.equal(sale.status, 'ACTIVE');
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
  });

  it('4. Auto-settlement automatically settles into planned account when today >= expectedSettlementDate', () => {
    const { engine, storeA, pmTransfer, pmShopeePay, pltShopee, accMain, accCash } = createBasicBusiness();
    const u1 = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15',
      storage: '128 GB',
      color: 'Black',
      imei1: '3101',
      storeId: storeA.id,
      purchasePrice: 9_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });
    const u2 = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15',
      storage: '256 GB',
      color: 'Pink',
      imei1: '3102',
      storeId: storeA.id,
      purchasePrice: 9_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });

    // Due today (2026-12-09) -> planned into accCash
    engine.createSale({
      unitId: u1.id,
      saleDate: '2026-12-08',
      customerName: 'Auto Due',
      salePrice: 11_000_000,
      platformId: pltShopee.id,
      initialPaymentAmount: 11_000_000,
      paymentMethodId: pmShopeePay.id,
      paymentDate: '2026-12-08',
      targetAccountId: accCash.id,
      requiresSettlement: true,
      expectedSettlementDate: '2026-12-09',
    });

    // Due tomorrow (2026-12-10) -> should stay PENDING
    engine.createSale({
      unitId: u2.id,
      saleDate: '2026-12-09',
      customerName: 'Future Due',
      salePrice: 12_000_000,
      platformId: pltShopee.id,
      initialPaymentAmount: 12_000_000,
      paymentMethodId: pmShopeePay.id,
      paymentDate: '2026-12-09',
      targetAccountId: accMain.id,
      requiresSettlement: true,
      expectedSettlementDate: '2026-12-10',
    });

    const settled = engine.processAutoSettlements('2026-12-09');
    assert.equal(settled.length, 1);
    assert.equal(settled[0].isAutoSettled, true);
    assert.equal(engine.getAccountBalance(accCash.id), 11_000_000);

    // Idempotent second call does nothing
    assert.equal(engine.processAutoSettlements('2026-12-09').length, 0);

    // Edit auto-settlement to record Rp200.000 actual platform fee
    engine.updateSettlement(settled[0].id, { netAmount: 10_800_000 });
    assert.equal(engine.getAccountBalance(accCash.id), 10_800_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
  });

  it('5. Barter / Tukar Tambah: Customer Tops Up, Store Tops Up, and Even Trade all reconcile to Rp0', () => {
    const { engine, storeA, pmTransfer, pltDirect, accMain, accCash } = createBasicBusiness();

    // Receive 3 outgoing units
    const uOut1 = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 16 Pro', storage: '256 GB', color: 'Black', imei1: '4001', storeId: storeA.id, purchasePrice: 6_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id });
    const uOut2 = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 13', storage: '128 GB', color: 'White', imei1: '4002', storeId: storeA.id, purchasePrice: 5_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id });
    const uOut3 = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 14', storage: '128 GB', color: 'Blue', imei1: '4003', storeId: storeA.id, purchasePrice: 5_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id });

    // Case A: Customer Nambah (Outgoing 15M, Incoming 10M -> Customer pays 5M in 2 installments)
    const barterA = engine.createSale({
      unitId: uOut1.id,
      saleDate: '2026-12-03',
      customerName: 'Barter Cust Nambah',
      customerPhone: '081234567890',
      salePrice: 15_000_000,
      platformId: pltDirect.id,
      isBarter: true,
      tradeIn: { modelName: 'iPhone 14 Pro', storage: '128 GB', color: 'Purple', imei1: '5001', status: 'NOT_READY', tradeInValue: 10_000_000 },
      initialPaymentAmount: 2_000_000,
      paymentMethodId: pmTransfer.id,
      targetAccountId: accCash.id,
      requiresSettlement: false,
    });
    assert.equal(barterA.barterDirection, 'CUSTOMER_TOPS_UP');
    assert.equal(engine.getSaleSummary(barterA.id).receivable, 3_000_000);
    engine.addPayment({ saleId: barterA.id, paymentDate: '2026-12-04', grossAmount: 3_000_000, methodId: pmTransfer.id, targetAccountId: accCash.id, requiresSettlement: false });
    assert.equal(engine.getSaleSummary(barterA.id).paymentStatus, 'PAID');
    assert.equal(engine.getAccountBalance(accCash.id), 5_000_000);

    // Case B: Store Nambah (Outgoing 7M, Incoming 10M -> Store pays 3M from accCash!)
    const barterB = engine.createSale({
      unitId: uOut2.id,
      saleDate: '2026-12-05',
      customerName: 'Barter Toko Nambah',
      salePrice: 7_000_000,
      platformId: pltDirect.id,
      isBarter: true,
      tradeIn: { modelName: 'iPhone 15', storage: '256 GB', color: 'Pink', imei1: '5002', status: 'MAINTENANCE', tradeInValue: 10_000_000, storeTopUpAccountId: accCash.id },
    });
    assert.equal(barterB.barterDirection, 'STORE_TOPS_UP');
    assert.equal(barterB.storeTopUpAmount, 3_000_000);
    assert.equal(engine.getAccountBalance(accCash.id), 2_000_000);
    assert.equal(engine.getSaleSummary(barterB.id).paymentStatus, 'PAID');

    // Case C: Even Barter (Outgoing 8M, Incoming 8M -> Rp0 cash)
    const barterC = engine.createSale({
      unitId: uOut3.id,
      saleDate: '2026-12-06',
      customerName: 'Barter Impas',
      salePrice: 8_000_000,
      platformId: pltDirect.id,
      isBarter: true,
      tradeIn: { modelName: 'iPhone 14', storage: '256 GB', color: 'Red', imei1: '5003', status: 'AVAILABLE', tradeInValue: 8_000_000 },
    });
    assert.equal(barterC.barterDirection, 'EVEN');
    assert.equal(engine.getSaleSummary(barterC.id).paymentStatus, 'PAID');

    // Verify full balance sheet & cash flow reconciliation!
    const bs = engine.getBalanceSheet('2026-12-31');
    const cf = engine.getCashFlowReport({ startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.equal(bs.selisihNeraca, 0);
    assert.equal(cf.closingCash, bs.aset.kasDanRekening);
    assert.equal(bs.aset.persediaan, 28_000_000); // 10M + 10M + 8M incoming units!
  });

  it('6. Stock Opname (SO) scans 4-digit IMEIs, logs extras, and syncs physical status on finalize', () => {
    const { engine, storeA, pmTransfer, accMain } = createBasicBusiness();
    const u1 = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 15', storage: '128 GB', color: 'Black', imei1: '6001', storeId: storeA.id, purchasePrice: 8_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id, status: 'AVAILABLE' });
    const u2 = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 15', storage: '256 GB', color: 'Blue', imei1: '6002', storeId: storeA.id, purchasePrice: 9_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id, status: 'NOT_READY' });

    const so = engine.createStockOpname({ storeId: storeA.id, opnameDate: '2026-12-05', auditorName: 'Owner' });
    assert.equal(so.items.length, 2);

    const r1 = engine.scanOpnameImei(so.id, '6001');
    assert.equal(r1.result, 'FOUND');
    engine.checkOpnameItem(so.id, u2.id, { checkStatus: 'FOUND', physicalStatus: 'MAINTENANCE', notes: 'Layar retak' });
    const rExtra = engine.scanOpnameImei(so.id, '9999');
    assert.equal(rExtra.result, 'EXTRA');

    engine.finalizeStockOpname(so.id, { syncPhysicalStatus: true });
    assert.equal(so.status, 'COMPLETED');
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === u2.id).status, 'MAINTENANCE');
    assert.equal(u1.status, 'AVAILABLE');
  });

  it('7. Full CRUD on Expenses, Transfers, Units, Payments & Capital preserves zero balance sheet variance', () => {
    const { engine, storeA, pmTransfer, accMain, accCash, catOps } = createBasicBusiness();

    // Expense create -> edit -> delete
    const exp = engine.recordExpense({ storeId: storeA.id, categoryId: catOps.id, accountId: accMain.id, expenseDate: '2026-12-03', amount: 500_000, notes: 'Awal' });
    assert.equal(engine.getAccountBalance(accMain.id), 19_500_000);
    engine.updateExpense(exp.id, { amount: 750_000, notes: 'Revisi' });
    assert.equal(engine.getAccountBalance(accMain.id), 19_250_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
    engine.deleteExpense(exp.id);
    assert.equal(engine.getAccountBalance(accMain.id), 20_000_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);

    // Transfer create -> edit -> delete
    const trf = engine.transferBalance({ sourceAccountId: accMain.id, destinationAccountId: accCash.id, transferDate: '2026-12-04', amount: 4_000_000, fee: 6500 });
    engine.updateTransfer(trf.id, { amount: 6_000_000, fee: 0 });
    assert.equal(engine.getAccountBalance(accCash.id), 6_000_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
    engine.deleteTransfer(trf.id);
    assert.equal(engine.getAccountBalance(accCash.id), 0);
    assert.equal(engine.getAccountBalance(accMain.id), 20_000_000);

    // Unit create -> edit purchase price -> delete
    const u = engine.receiveUnit({ receivedDate: '2026-12-05', modelName: 'iPhone 14', storage: '128 GB', color: 'Red', imei1: '7001', storeId: storeA.id, purchasePrice: 8_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id });
    engine.editAvailableUnit(u.id, { purchasePrice: 8_500_000, status: 'MAINTENANCE' });
    assert.equal(engine.getAccountBalance(accMain.id), 11_500_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
    engine.deleteUnit(u.id);
    assert.equal(engine.getAccountBalance(accMain.id), 20_000_000);

    // Capital create -> edit -> delete
    const cap = engine.recordCapitalTransaction({ accountId: accCash.id, txType: 'INJECTION', txDate: '2026-12-06', amount: 3_000_000, notes: 'Tambahan modal' });
    engine.updateCapitalTransaction(cap.id, { amount: 5_000_000 });
    assert.equal(engine.getAccountBalance(accCash.id), 5_000_000);
    engine.deleteCapitalTransaction(cap.id);
    assert.equal(engine.getAccountBalance(accCash.id), 0);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);

    // WhatsApp phone normalization, IDR input formatter & PDF builder helpers
    assert.equal(normalizeWhatsAppPhone('0812-9000-1122'), '6281290001122');
    assert.ok(buildWhatsAppUrl('0812-9000-1122', 'Halo').startsWith('https://wa.me/6281290001122?text='));
    assert.equal(formatIDRInput('12000'), '12.000');
    assert.equal(formatIDRInput('15000000'), '15.000.000');
    assert.equal(formatIDRInput('0'), '0');

    const samplePdf = buildJpegPdfBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 720, 910);
    const pdfStr = new TextDecoder().decode(samplePdf);
    assert.ok(pdfStr.startsWith('%PDF-1.4'));
    assert.ok(pdfStr.includes('/Filter /DCTDecode'));
    assert.ok(pdfStr.includes('xref'));
    assert.ok(pdfStr.endsWith('%%EOF'));
  });

  it('8. Demo dataset, auto-settlement & JSON backup restore pass full reconciliation', () => {
    const demoState = createDemoState('2026-12-09');
    const engine = new IStockEngine(demoState);

    // Tokopedia sale in demo has expectedSettlementDate = 2026-12-09 -> auto-settles!
    const autoSettled = engine.processAutoSettlements('2026-12-09');
    assert.equal(autoSettled.length, 1);

    const bs = engine.getBalanceSheet('2026-12-31');
    const cf = engine.getCashFlowReport({ startDate: '2026-01-01', endDate: '2026-12-31' });
    assert.equal(bs.selisihNeraca, 0, 'Demo balance sheet must have zero variance');
    assert.equal(cf.closingCash, bs.aset.kasDanRekening, 'Cash flow closing must equal balance sheet cash');

    const json = engine.exportBackupJSON();
    const restored = new IStockEngine(createEmptyState());
    restored.importBackupJSON(json);
    assert.equal(restored.getBalanceSheet('2026-12-31').selisihNeraca, 0);
    assert.equal(restored.state.stockOpnames.length, engine.state.stockOpnames.length);
  });

  it('9. Auth hashing, 2-role Master vs Karyawan access control, and concise PDF WhatsApp caption', () => {
    const { engine, storeA, storeB, pmTransfer, pltDirect, accMain, catOps } = createBasicBusiness();

    // Master creates Karyawan for Cabang Jakarta only
    const staff = engine.addUser({
      displayName: 'Admin JKT',
      email: 'admin.jkt@istock.id',
      password: 'secretpassword',
      role: 'staff',
      storeIds: [storeA.id],
    });
    assert.equal(staff.role, 'staff');
    assert.equal(staff.permissions.viewCost, false);
    assert.equal(staff.permissions.manageExpenses, false);

    // Wrong password rejected; correct password authenticates
    assert.throws(() => engine.authenticateUser('admin.jkt@istock.id', 'wrongpass'), /Password tidak sesuai/);
    const loggedIn = engine.authenticateUser('admin.jkt@istock.id', 'secretpassword');
    assert.equal(loggedIn.id, staff.id);
    assert.equal(engine.isMaster(), false);

    // Karyawan blocked from recording expenses, transfers, settings, or buying stock
    assert.throws(
      () => engine.recordExpense({ storeId: storeA.id, categoryId: catOps.id, accountId: accMain.id, expenseDate: '2026-12-03', amount: 100_000 }),
      /tidak memiliki izin/
    );

    // Switch back to Master to receive 2 units (one in storeA, one in storeB)
    engine.authenticateUser('master@istock.id', 'master123');
    const uA = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 15', storage: '128 GB', color: 'Black', imei1: '8101', storeId: storeA.id, purchasePrice: 9_000_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id });
    const uB = engine.receiveUnit({ receivedDate: '2026-12-02', modelName: 'iPhone 15', storage: '256 GB', color: 'Blue', imei1: '8102', storeId: storeB.id, purchasePrice: 9_500_000, purchaseMethodId: pmTransfer.id, purchaseAccountId: accMain.id });

    // Switch to Karyawan: CAN sell unit in storeA, BLOCKED from selling unit in storeB
    engine.authenticateUser('admin.jkt@istock.id', 'secretpassword');
    assert.throws(
      () => engine.createSale({ unitId: uB.id, saleDate: '2026-12-03', customerName: 'X', salePrice: 11_000_000, platformId: pltDirect.id }),
      /Akses cabang ditolak/
    );
    const sale = engine.createSale({
      unitId: uA.id,
      saleDate: '2026-12-03',
      customerName: 'Budi',
      customerPhone: '08123456789',
      salePrice: 11_000_000,
      platformId: pltDirect.id,
      initialPaymentAmount: 5_000_000,
      paymentMethodId: pmTransfer.id,
      targetAccountId: accMain.id,
      requiresSettlement: false,
    });
    const pay = engine.state.payments.find((p) => p.saleId === sale.id);
    const rcpt = buildPaymentReceiptData(engine, sale.id, pay.id);
    const waText = formatReceiptWhatsAppText(rcpt);
    assert.ok(waText.includes('PDF'));
    assert.ok(!waText.includes('━━━━━━'), 'WhatsApp caption should be concise, not a long text receipt dump');
  });

  it('10. Master Warna, Opening Finance (Neraca = Rp0), Draft & Barter Schema, Account Flow & Direct PDF Report', async () => {
    const { engine, storeA, pmTransfer, pltDirect, accMain, accCash, catOps } = createBasicBusiness();

    // Master Warna CRUD
    const clr = engine.addIphoneColor({ name: 'Cosmic Titanium', hex: '#1257E3' });
    assert.equal(clr.name, 'Cosmic Titanium');
    engine.updateIphoneColor(clr.id, { name: 'Cobalt Titanium', hex: '#0F49BD' });
    assert.equal(engine.state.iphoneColors.find((c) => c.id === clr.id).name, 'Cobalt Titanium');
    engine.deleteIphoneColor(clr.id);
    assert.equal(engine.state.iphoneColors.find((c) => c.id === clr.id), undefined);

    // Opening Financial Balances (re-save twice to ensure zero double-counting & Selisih Neraca = Rp0)
    engine.saveOpeningFinances({
      cutoffDate: '2026-12-01',
      accountBalances: [
        { accountId: accMain.id, amount: 25_000_000 },
        { accountId: accCash.id, amount: 5_000_000 },
      ],
      openingInventoryValue: 15_000_000,
      openingReceivable: 2_000_000,
      openingPayable: 4_000_000,
      notes: 'Saldo Awal Sebelum Sistem',
    });
    engine.saveOpeningFinances({
      cutoffDate: '2026-12-01',
      accountBalances: [
        { accountId: accMain.id, amount: 30_000_000 },
        { accountId: accCash.id, amount: 5_000_000 },
      ],
      openingInventoryValue: 10_000_000,
      openingReceivable: 1_500_000,
      openingPayable: 3_500_000,
      notes: 'Revisi Saldo Awal',
    });
    assert.equal(engine.getAccountBalance(accMain.id), 30_000_000);
    assert.equal(engine.getAccountBalance(accCash.id), 5_000_000);
    let bs = engine.getBalanceSheet('2026-12-31');
    assert.equal(bs.selisihNeraca, 0, 'Opening finance balance sheet must reconcile to Rp0');
    assert.equal(bs.aset.persediaan, 10_000_000);

    // Receive unit, create Draft Barter, edit Draft, then Finalize Draft -> populates dedicated state.barters
    const uOut = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 16 Pro',
      storage: '256 GB',
      color: 'Black Titanium',
      imei1: '9101',
      storeId: storeA.id,
      purchasePrice: 15_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });
    const draft = engine.createDraftTransaction({
      mode: 'BARTER',
      saleDate: '2026-12-03',
      unitId: uOut.id,
      customerName: 'Draft Pelanggan',
      customerPhone: '081200009999',
      salePrice: 18_500_000,
      platformId: pltDirect.id,
      tradeIn: {
        modelName: 'iPhone 14 Pro',
        storage: '128 GB',
        color: 'Deep Purple',
        imei1: '9201',
        status: 'NOT_READY',
        tradeInValue: 11_000_000,
      },
      paymentDraft: {
        initialPaymentAmount: 7_500_000,
        paymentMethodId: pmTransfer.id,
        paymentDate: '2026-12-03',
        targetAccountId: accMain.id,
        requiresSettlement: false,
      },
    });
    assert.equal(draft.status, 'DRAFT');
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === uOut.id).status, 'AVAILABLE');

    engine.updateDraftTransaction(draft.id, { customerName: 'Pelanggan Barter Final' });
    const finalizedSale = engine.finalizeDraftTransaction(draft.id);
    assert.equal(finalizedSale.isBarter, true);
    assert.equal(finalizedSale.customerName, 'Pelanggan Barter Final');
    assert.ok(engine.state.barters.some((b) => b.linkedSaleId === finalizedSale.id && b.status === 'FINALIZED' && b.barterDirection === 'CUSTOMER_TOPS_UP'));
    assert.equal(engine.state.barters.filter((b) => b.status === 'DRAFT').length, 0);
    const sum = engine.getSaleSummary(finalizedSale.id);
    assert.equal(sum.receivable, 0);
    assert.equal(sum.settlementSummary, 'CLEARED');
    bs = engine.getBalanceSheet('2026-12-31');
    assert.equal(bs.selisihNeraca, 0);

    // Account Statement flow direction & channel metadata
    engine.recordExpense({
      storeId: storeA.id,
      categoryId: catOps.id,
      accountId: accMain.id,
      expenseDate: '2026-12-04',
      amount: 400_000,
      notes: 'Internet',
    });
    const stmt = engine.getAccountStatement(accMain.id, '2026-12-01', '2026-12-31');
    assert.ok(stmt.rows.some((r) => r.flowDirection === 'MASUK' && r.channelLabel));
    assert.ok(stmt.rows.some((r) => r.flowDirection === 'KELUAR' && r.channelLabel));

    // Direct binary PDF report generation
    const pdfRes = await generateFullReportPDF({ engine, startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.ok(pdfRes.pageCount >= 1);
    assert.ok(pdfRes.filename.endsWith('.pdf'));
    const pdfText = new TextDecoder().decode(pdfRes.bytes);
    assert.ok(pdfText.startsWith('%PDF-1.4'));
    assert.ok(pdfText.includes('SALDO KAS & BANK'));
    assert.ok(!pdfText.includes('NaN'), 'PDF report must never contain NaN');
    assert.ok(pdfText.trim().endsWith('%%EOF'));
  });

  it('11. Reseller Import Malaysia (Bulk PO & Bulk Barang Datang) computes Harga Total, Assigns Customer & Sold Archive', () => {
    const { engine } = createBasicBusiness();

    // Workflow A: Input Barang Datang Malaysia (2 units bulk) without customer yet
    const landingBatch = engine.createResellerBatch({
      entryMode: 'LANDING',
      batchMeta: {
        tanggalLanding: '2026-12-05',
        namaSeller: 'Ah Chong KL',
        pj: 'Raka',
        namaTipper: 'Tipper Ali',
        resiLalamove: 'LLM-778899',
      },
      items: [
        { tipeHp: 'iPhone 16 Pro Max', kapasitas: '256 GB', warna: 'Desert Titanium', imei1: '7701', imei2: '7702', hargaBeli: 17_000_000, pajak: 1_500_000, fee: 300_000, hargaJual: 20_500_000 },
        { tipeHp: 'iPhone 16 Pro', kapasitas: '128 GB', warna: 'Black Titanium', imei1: '7703', hargaBeli: 14_000_000, pajak: 1_200_000, fee: 250_000, hargaJual: 17_000_000 },
      ],
    });
    assert.equal(landingBatch.length, 2);
    assert.equal(landingBatch[0].hargaTotal, 18_800_000);
    assert.equal(landingBatch[0].statusLanding, 'LANDING');
    assert.equal(landingBatch[0].sold, false);

    // Assign customer & ship to reseller -> mark SOLD
    const updated = engine.updateResellerOrder(landingBatch[0].id, {
      customerName: 'Toko Jaya Cellular',
      tanggalKirim: '2026-12-06',
      sold: true,
    });
    assert.equal(updated.customerName, 'Toko Jaya Cellular');
    assert.equal(updated.sold, true);

    // Workflow B: Input PO Customer first (bulk qty 2)
    const poBatch = engine.createResellerBatch({
      entryMode: 'PO',
      batchMeta: {
        customerName: 'Reseller Surabaya',
        namaSeller: 'Low Yat Supply',
        pj: 'Dina',
      },
      items: [
        { tipeHp: 'iPhone 15 Pro', kapasitas: '256 GB', warna: 'Natural Titanium', hargaBeli: 12_500_000, pajak: 1_000_000, fee: 200_000, hargaJual: 15_000_000 },
        { tipeHp: 'iPhone 15', kapasitas: '128 GB', warna: 'Pink', hargaBeli: 9_000_000, pajak: 800_000, fee: 150_000, hargaJual: 11_200_000 },
      ],
    });
    assert.equal(poBatch.length, 2);
    assert.equal(poBatch[0].statusLanding, 'PO');
    assert.equal(poBatch[0].hargaTotal, 13_700_000);
    assert.equal(engine.state.resellerOrders.length, 4);

    // Delete 1 order cleanly
    engine.deleteResellerOrder(poBatch[1].id);
    assert.equal(engine.state.resellerOrders.length, 3);
  });

  it('12. clearDatabaseKeepSettings empties all transactional tables while preserving all Settings & balanced Rp0 sheet', () => {
    const clean = createCleanSettingsState('2026-12-12');
    const engine = new IStockEngine(clean);

    // All operational / transactional tables must be empty
    assert.equal(engine.state.isDemo, false);
    assert.equal(engine.state.schemaVersion, 4);
    assert.equal(engine.state.inventoryUnits.length, 0);
    assert.equal(engine.state.stockMovements.length, 0);
    assert.equal(engine.state.sales.length, 0);
    assert.equal(engine.state.barters.length, 0);
    assert.equal(engine.state.resellerOrders.length, 0);
    assert.equal(engine.state.payments.length, 0);
    assert.equal(engine.state.settlements.length, 0);
    assert.equal(engine.state.expenses.length, 0);
    assert.equal(engine.state.transfers.length, 0);
    assert.equal(engine.state.stockOpnames.length, 0);
    assert.equal(engine.state.journalEntries.length, 0);
    assert.equal(engine.state.auditLogs.length, 0);

    // All Settings must be preserved
    assert.ok(engine.state.stores.length >= 2);
    assert.ok(engine.state.productModels.length >= 5);
    assert.ok(engine.state.iphoneColors.length >= 5);
    assert.ok(engine.state.paymentMethods.length >= 3);
    assert.ok(engine.state.platforms.length >= 3);
    assert.ok(engine.state.accounts.length >= 3);
    assert.ok(engine.state.expenseCategories.length >= 5);
    assert.ok(engine.state.users.length >= 1);
    assert.ok(!engine.state.business.name.includes('(Demo)'));

    // Balance sheet must reconcile to exact Rp0
    const bs = engine.getBalanceSheet('2026-12-31');
    assert.equal(bs.aset.kasDanRekening, 0);
    assert.equal(bs.aset.persediaan, 0);
    assert.equal(bs.selisihNeraca, 0);
  });

  it('13. Master self-profile/password update, unitOrigins (iBox/Inter/Cukai), storageOptions & full Settings CRUD work cleanly', () => {
    const { engine, storeA, pmTransfer, accMain } = createBasicBusiness();

    // 1. Master changes own display name, email, and password directly
    const updatedMaster = engine.updateOwnProfile({
      displayName: 'Nando Master',
      email: 'nando@istock.id',
      password: 'newpassword2026',
    });
    assert.equal(updatedMaster.displayName, 'Nando Master');
    assert.equal(updatedMaster.email, 'nando@istock.id');
    assert.throws(() => engine.authenticateUser('nando@istock.id', 'master123'), /Password tidak sesuai/);
    const authOk = engine.authenticateUser('nando@istock.id', 'newpassword2026');
    assert.equal(authOk.id, updatedMaster.id);

    // Protect last active Master from being demoted
    assert.throws(() => engine.updateUser(updatedMaster.id, { role: 'staff' }), /Minimal harus ada 1 akun Master aktif/);

    // 2. Unit origin dropdown (iBox, Inter, Cukai) CRUD + Barang Masuk & Edit Unit integration
    assert.deepEqual(engine.state.unitOrigins, ['iBox', 'Inter', 'Cukai']);
    engine.addUnitOrigin('Digimap');
    assert.ok(engine.state.unitOrigins.includes('Digimap'));

    const unit = engine.receiveUnit({
      receivedDate: '2026-12-14',
      modelName: 'iPhone 16 Pro',
      storage: '256 GB',
      color: 'Desert Titanium',
      originType: 'iBox',
      imei1: '7711',
      storeId: storeA.id,
      purchasePrice: 15_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });
    assert.equal(unit.originType, 'iBox');

    // Edit unit origin to Cukai & rename Cukai -> Bea Cukai Resmi (auto-syncs unit!)
    engine.editAvailableUnit(unit.id, { originType: 'Cukai' });
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === unit.id).originType, 'Cukai');
    engine.updateUnitOrigin('Cukai', 'Bea Cukai Resmi');
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === unit.id).originType, 'Bea Cukai Resmi');
    engine.deleteUnitOrigin('Digimap');
    assert.ok(!engine.state.unitOrigins.includes('Digimap'));

    // 3. Storage options CRUD
    engine.addStorageOption('4 TB');
    assert.ok(engine.state.storageOptions.includes('4 TB'));
    engine.updateStorageOption('4 TB', '4 TB Pro');
    assert.ok(engine.state.storageOptions.includes('4 TB Pro'));
    engine.deleteStorageOption('4 TB Pro');
    assert.ok(!engine.state.storageOptions.includes('4 TB Pro'));

    // 4. Settings deleteStore & deleteAccount for unused master items
    const tempStore = engine.addStore({ name: 'Cabang Sementara', code: 'TMP' });
    engine.deleteStore(tempStore.id);
    assert.equal(engine.state.stores.find((s) => s.id === tempStore.id), undefined);

    const tempAcc = engine.addAccount({ name: 'Rekening Sementara', type: 'bank', openingBalance: 0, openingDate: '2026-12-14' });
    engine.deleteAccount(tempAcc.id);
    assert.equal(engine.state.accounts.find((a) => a.id === tempAcc.id), undefined);
  });

  it('14. Store balance loan accumulation, mandatory repayment check on capital injection & Rp0 balance sheet reconciliation', () => {
    const engine = new IStockEngine(createCleanSettingsState());
    const acc = engine.addAccount({
      name: 'BCA Utama',
      type: 'main_bank',
      openingBalance: 20_000_000,
      openingDate: '2026-12-01',
    });

    // 1. Two separate loans from store balance accumulate cleanly
    engine.recordCapitalTransaction({
      accountId: acc.id,
      txType: 'DRAWING',
      txDate: '2026-12-05',
      amount: 3_000_000,
      notes: 'Pinjam keperluan pribadi 1',
      isLoan: true,
      borrowerName: 'Nando',
    });
    engine.recordCapitalTransaction({
      accountId: acc.id,
      txType: 'DRAWING',
      txDate: '2026-12-06',
      amount: 2_000_000,
      notes: 'Pinjam keperluan pribadi 2',
      isLoan: true,
      borrowerName: 'Nando',
    });

    let ls = engine.getLoanSummary();
    assert.equal(ls.totalBorrowed, 5_000_000);
    assert.equal(ls.totalRepaid, 0);
    assert.equal(ls.remainingLoan, 5_000_000);
    assert.equal(ls.loanCount, 2);
    assert.equal(engine.getAccountBalance(acc.id), 15_000_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);

    // 2. Capital injection WITHOUT checking isLoanRepayment must be rejected while loan remains
    assert.throws(
      () =>
        engine.recordCapitalTransaction({
          accountId: acc.id,
          txType: 'INJECTION',
          txDate: '2026-12-07',
          amount: 2_000_000,
          notes: 'Setor modal lupa ceklis',
          isLoanRepayment: false,
        }),
      /Wajib ceklis/i
    );

    // 3. Partial repayment reduces remainingLoan & keeps balance sheet Rp0
    engine.recordCapitalTransaction({
      accountId: acc.id,
      txType: 'INJECTION',
      txDate: '2026-12-08',
      amount: 2_000_000,
      notes: 'Cicil pinjaman tahap 1',
      isLoanRepayment: true,
    });

    ls = engine.getLoanSummary();
    assert.equal(ls.totalBorrowed, 5_000_000);
    assert.equal(ls.totalRepaid, 2_000_000);
    assert.equal(ls.remainingLoan, 3_000_000);
    assert.equal(ls.progressPct, 40);
    assert.equal(engine.getAccountBalance(acc.id), 17_000_000);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);

    // 4. Over-repayment (5jt when remaining is 3jt): pays off 3jt loan + 2jt extra capital
    const payOffTx = engine.recordCapitalTransaction({
      accountId: acc.id,
      txType: 'INJECTION',
      txDate: '2026-12-10',
      amount: 5_000_000,
      notes: 'Lunas pinjaman + tambah modal',
      isLoanRepayment: true,
    });

    assert.equal(payOffTx.loanRepaymentAmount, 3_000_000);
    ls = engine.getLoanSummary();
    assert.equal(ls.totalBorrowed, 5_000_000);
    assert.equal(ls.totalRepaid, 5_000_000);
    assert.equal(ls.remainingLoan, 0);
    assert.equal(ls.progressPct, 100);
    assert.equal(engine.getAccountBalance(acc.id), 22_000_000);

    const bs = engine.getBalanceSheet('2026-12-31');
    assert.equal(bs.selisihNeraca, 0);
    assert.equal(bs.ekuitas.modalDisetor, 22_000_000); // 20jt opening + 2jt extra capital
    assert.equal(bs.ekuitas.prive, 0); // 5jt borrowed - 5jt repaid = 0!
  });

  it('15. Admin/Karyawan can edit & delete Stock Opname, Sales, and branch Units (without accessing purchase cost)', () => {
    const { engine, storeA, pmTransfer, pltDirect, accMain } = createBasicBusiness();
    const staff = engine.addUser({
      displayName: 'Admin Cabang A',
      email: 'admin.a@istock.id',
      password: 'password123',
      role: 'staff',
      storeIds: [storeA.id],
    });
    const u1 = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15 Pro',
      storage: '256 GB',
      color: 'Natural Titanium',
      imei1: '7701',
      storeId: storeA.id,
      purchasePrice: 14_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });

    // Switch to Admin/Karyawan
    engine.authenticateUser('admin.a@istock.id', 'password123');
    assert.equal(engine.isMaster(), false);
    assert.equal(staff.permissions.manageInventory, true);
    assert.equal(staff.permissions.viewCost, false);

    // Admin CANNOT buy/receive new stock (Master only)
    assert.throws(
      () =>
        engine.receiveUnit({
          receivedDate: '2026-12-03',
          modelName: 'iPhone 15',
          storage: '128 GB',
          color: 'Black',
          imei1: '7702',
          storeId: storeA.id,
          purchasePrice: 10_000_000,
          purchaseMethodId: pmTransfer.id,
          purchaseAccountId: accMain.id,
        }),
      /Hanya Master/i
    );

    // Admin CAN edit unit operational details & status (purchasePrice stays protected)
    engine.editAvailableUnit(u1.id, { conditionGrade: 'Like New', purchasePrice: 1_000_000 });
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === u1.id).conditionGrade, 'Like New');
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === u1.id).purchasePrice, 14_000_000);

    // Admin CAN create, finalize, reopen, edit info, and delete Stock Opname
    const so = engine.createStockOpname({ storeId: storeA.id, opnameDate: '2026-12-03', auditorName: 'Admin A' });
    engine.scanOpnameImei(so.id, '7701');
    engine.finalizeStockOpname(so.id);
    engine.reopenStockOpname(so.id);
    engine.updateStockOpname(so.id, { notes: 'Revisi hasil SO' });
    assert.equal(engine.state.stockOpnames.find((x) => x.id === so.id).notes, 'Revisi hasil SO');
    engine.deleteStockOpname(so.id);
    assert.equal(engine.state.stockOpnames.length, 0);

    // Admin CAN create, edit, and delete Sales in their branch
    const sale = engine.createSale({
      unitId: u1.id,
      saleDate: '2026-12-04',
      customerName: 'Pelanggan 1',
      salePrice: 16_000_000,
      platformId: pltDirect.id,
      initialPaymentAmount: 16_000_000,
      paymentMethodId: pmTransfer.id,
      targetAccountId: accMain.id,
      requiresSettlement: false,
    });
    engine.updateSale(sale.id, { customerName: 'Pelanggan 1 Revisi' });
    assert.equal(engine.state.sales.find((s) => s.id === sale.id).customerName, 'Pelanggan 1 Revisi');
    engine.deleteSale(sale.id);
    assert.equal(engine.state.sales.length, 0);
    assert.equal(engine.state.inventoryUnits.find((u) => u.id === u1.id).status, 'AVAILABLE');
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
  });
});
