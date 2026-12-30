import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createEmptyState, IStockEngine } from '../src/services/engine.js';
import { createCleanSettingsState, createDemoState } from '../src/services/demoSeed.js';
import { buildWhatsAppUrl, formatIDRInput, normalizeWhatsAppPhone } from '../src/utils/format.js';
import { buildJpegPdfBytes, buildPaymentReceiptData, formatReceiptWhatsAppText } from '../src/components/receipt.js';
import {
  generateFullReportPDF,
  generateResellerFinancePDF,
  generateResellerReportPDF,
  generateTokoFinancePDF,
} from '../src/components/reportPdf.js';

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

  it('2. Enforces 4-digit IMEI format & leading zeros while allowing duplicate 4-digit IMEIs', () => {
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

    // Valid 4-digit IMEI with leading zeros
    const u1 = engine.receiveUnit({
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
    assert.equal(u1.imei1, '0001');

    // Duplicate 4-digit IMEI across different units is allowed without error
    const u2 = engine.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15',
      storage: '256 GB',
      color: 'Pink',
      imei1: '0001',
      imei2: '0002',
      storeId: storeA.id,
      purchasePrice: 5_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });
    assert.equal(u2.imei1, '0001');
    assert.notEqual(u1.id, u2.id);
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

  it('16. Reseller shipping split, Harga Modal, Sampai Toko + BC/IMEI lock, Inventory readiness & Customer Sales flow', () => {
    const { engine } = createBasicBusiness();

    // 1. Input 5 HP in 1 shipment with Rp100.000 Biaya Pengiriman -> Rp20.000 / HP!
    const batch = engine.createResellerBatch({
      batchMeta: {
        namaTipper: 'Fajar Cargo',
        pj: 'Raka PJ',
        namaSeller: 'Supplier KL',
        tanggalKirim: '2026-12-10',
        biayaPengirimanTotal: 100_000,
        isSupplierDebt: true,
        isPjDebt: true,
        arrivedAtStore: false,
      },
      items: [
        { tipeHp: 'iPhone 16 Pro Max', kapasitas: '256 GB', warna: 'Desert Titanium', hargaBeli: 18_000_000, pajak: 1_000_000 },
        { tipeHp: 'iPhone 16 Pro', kapasitas: '256 GB', warna: 'Black Titanium', hargaBeli: 15_000_000, pajak: 900_000 },
        { tipeHp: 'iPhone 16', kapasitas: '128 GB', warna: 'Pink', hargaBeli: 11_000_000, pajak: 700_000 },
        { tipeHp: 'iPhone 15 Pro', kapasitas: '256 GB', warna: 'Natural Titanium', hargaBeli: 13_000_000, pajak: 800_000 },
        { tipeHp: 'iPhone 15', kapasitas: '128 GB', warna: 'Blue', hargaBeli: 9_000_000, pajak: 600_000 },
      ],
    });

    assert.equal(batch.length, 5);
    for (const u of batch) {
      assert.equal(u.biayaPengiriman, 20_000);
      assert.equal(u.hargaModal, u.hargaBeli + u.pajak + 20_000);
      assert.equal(u.arrivedAtStore, false);
      assert.equal(u.readinessStatus, 'OTW');
      assert.equal(u.imei1, '');
      assert.equal(u.isBc, false);
    }
    assert.equal(batch[0].hargaModal, 19_020_000);

    // 2. While OTW: cannot set IMEI, cannot set BC, cannot change readiness, cannot sell!
    assert.throws(() => engine.updateResellerOrder(batch[0].id, { imei1: '1234' }), /Sampai Toko/i);
    assert.throws(() => engine.updateResellerOrder(batch[0].id, { isBc: true }), /Sampai Toko/i);
    assert.throws(() => engine.updateResellerReadiness(batch[0].id, 'AVAILABLE'), /Sampai Toko/i);
    assert.throws(
      () => engine.sellResellerUnit(batch[0].id, { customerName: 'Budi', tanggalJual: '2026-12-12', hargaJual: 21_000_000 }),
      /OTW|Sampai Toko/i
    );

    // 3. Check Sampai Toko per unit -> unlocks BC/Non-BC, IMEI 1/2, and readiness statuses
    const u0 = engine.markResellerUnitArrived(batch[0].id, {
      arrivedAtStore: true,
      tanggalSampai: '2026-12-12',
      isBc: true,
      imei1: '9001',
      imei2: '9002',
      readinessStatus: 'NOT_READY',
    });
    assert.equal(u0.arrivedAtStore, true);
    assert.equal(u0.isBc, true);
    assert.equal(u0.imei1, '9001');
    assert.equal(u0.imei2, '9002');
    assert.equal(u0.readinessStatus, 'NOT_READY');

    // Cannot sell while Belum Siap Jual or Maintenance
    assert.throws(
      () => engine.sellResellerUnit(u0.id, { customerName: 'Budi', tanggalJual: '2026-12-13', hargaJual: 21_000_000 }),
      /Siap Jual/i
    );
    engine.updateResellerReadiness(u0.id, 'MAINTENANCE');
    assert.equal(engine.state.resellerOrders.find((x) => x.id === u0.id).readinessStatus, 'MAINTENANCE');
    assert.throws(
      () => engine.sellResellerUnit(u0.id, { customerName: 'Budi', tanggalJual: '2026-12-13', hargaJual: 21_000_000 }),
      /Siap Jual/i
    );

    // Switch to AVAILABLE (Siap Jual) -> Sell to Customer with partial payment + installment!
    engine.updateResellerReadiness(u0.id, 'AVAILABLE');
    const soldU0 = engine.sellResellerUnit(u0.id, {
      customerName: 'Budi Santoso',
      customerPhone: '08123456789',
      customerAddress: 'Jakarta Selatan',
      tanggalJual: '2026-12-13',
      hargaJual: 21_020_000,
      salePaymentMethod: 'Transfer Bank',
      salePaidAmount: 15_000_000,
      saleNotes: 'DP Transfer BCA',
    });
    assert.equal(soldU0.sold, true);
    assert.equal(soldU0.readinessStatus, 'SOLD');
    assert.equal(soldU0.hargaJual - soldU0.hargaModal, 2_000_000);
    assert.equal(soldU0.salePaidAmount, 15_000_000);

    // Add remaining customer payment
    engine.addResellerSalePayment(u0.id, {
      paymentDate: '2026-12-14',
      amount: 6_020_000,
      method: 'Transfer Bank',
      notes: 'Pelunasan',
    });
    assert.equal(engine.state.resellerOrders.find((x) => x.id === u0.id).salePaidAmount, 21_020_000);

    // Update batch shipping cost (Rp150.000 / 5 = Rp30.000 per HP)
    engine.updateResellerBatchShipping(batch[0].batchCode, 150_000);
    assert.equal(engine.state.resellerOrders.find((x) => x.id === batch[1].id).biayaPengiriman, 30_000);
    assert.equal(engine.state.resellerOrders.find((x) => x.id === batch[1].id).hargaModal, 15_930_000);

    // Cancel sale -> reverts cleanly to Siap Jual keeping BC & IMEI intact
    engine.cancelResellerSale(u0.id);
    const reverted = engine.state.resellerOrders.find((x) => x.id === u0.id);
    assert.equal(reverted.sold, false);
    assert.equal(reverted.readinessStatus, 'AVAILABLE');
    assert.equal(reverted.imei1, '9001');
    assert.equal(reverted.isBc, true);

    // Reseller PDF generates without NaN and without removed LANDING label
    const pdfRes = generateResellerReportPDF({ engine, rows: engine.state.resellerOrders });
    const pdfText = new TextDecoder().decode(pdfRes.bytes);
    assert.ok(pdfText.startsWith('%PDF-1.4'));
    assert.ok(!pdfText.includes('NaN'));
    assert.ok(!pdfText.includes('LANDING'));
    assert.ok(pdfText.includes('HARGA MODAL'));
  });

  it('17. Reseller automatic debts (Supplier Take & PJ Pajak), multi-card No. Resi join/new, per-resi arrival & balanced Neraca', () => {
    const { engine } = createBasicBusiness();

    // 1. Multi-card submission:
    //    Card 1: New Resi RESI-001 (Supplier A, PJ Raka, 2 HP, Ongkir Rp100.000)
    //    Card 2: Joins RESI-001 from Card 1 (Supplier B, PJ Raka, 3 HP -> total 5 HP in RESI-001 -> Rp20.000/HP!)
    //    Card 3: New Resi RESI-002 (Supplier A, PJ Dina, 2 HP, Ongkir Rp60.000 -> Rp30.000/HP!)
    const created = engine.createResellerShipments([
      {
        noResi: 'RESI-001',
        namaTipper: 'Tipper 1',
        pj: 'Raka',
        namaSeller: 'Supplier A',
        tanggalKirim: '2026-12-10',
        biayaPengirimanTotal: 100_000,
        items: [
          { tipeHp: 'iPhone 16 Pro', kapasitas: '256 GB', warna: 'Black Titanium', hargaBeli: 12_000_000, pajak: 900_000 },
          { tipeHp: 'iPhone 15', kapasitas: '128 GB', warna: 'Pink', hargaBeli: 8_000_000, pajak: 600_000 },
        ],
      },
      {
        noResi: 'RESI-001',
        namaTipper: 'Tipper 1',
        pj: 'Raka',
        namaSeller: 'Supplier B',
        tanggalKirim: '2026-12-10',
        biayaPengirimanTotal: 0,
        items: [
          { tipeHp: 'iPhone 15', kapasitas: '256 GB', warna: 'Blue', hargaBeli: 10_000_000, pajak: 500_000 },
          { tipeHp: 'iPhone 14', kapasitas: '128 GB', warna: 'Midnight', hargaBeli: 7_000_000, pajak: 400_000 },
          { tipeHp: 'iPhone 14', kapasitas: '256 GB', warna: 'Starlight', hargaBeli: 7_500_000, pajak: 450_000 },
        ],
      },
      {
        noResi: 'RESI-002',
        namaTipper: 'Tipper 2',
        pj: 'Dina',
        namaSeller: 'Supplier A',
        tanggalKirim: '2026-12-11',
        biayaPengirimanTotal: 60_000,
        items: [
          { tipeHp: 'iPhone 16', kapasitas: '128 GB', warna: 'Teal', hargaBeli: 11_000_000, pajak: 700_000 },
          { tipeHp: 'iPhone 16', kapasitas: '256 GB', warna: 'Ultramarine', hargaBeli: 12_500_000, pajak: 800_000 },
        ],
      },
    ]);

    assert.equal(created.length, 7);
    const resi1Units = engine.state.resellerOrders.filter((r) => r.noResi === 'RESI-001');
    const resi2Units = engine.state.resellerOrders.filter((r) => r.noResi === 'RESI-002');
    assert.equal(resi1Units.length, 5);
    assert.equal(resi2Units.length, 2);
    for (const u of resi1Units) {
      assert.equal(u.biayaPengiriman, 20_000);
      assert.equal(u.hargaModal, u.hargaBeli + u.pajak + 20_000);
      assert.equal(u.readinessStatus, 'OTW');
    }
    for (const u of resi2Units) {
      assert.equal(u.biayaPengiriman, 30_000);
      assert.equal(u.hargaModal, u.hargaBeli + u.pajak + 30_000);
    }

    // 2. Automatic debt accumulation (no checkboxes needed!)
    let sum = engine.getResellerDebtSummary();
    const supA = sum.suppliers.find((x) => x.partyName === 'Supplier A');
    const supB = sum.suppliers.find((x) => x.partyName === 'Supplier B');
    const pjRaka = sum.pjs.find((x) => x.partyName === 'Raka');
    const pjDina = sum.pjs.find((x) => x.partyName === 'Dina');
    assert.equal(supA.totalUtang, 43_500_000); // 12M + 8M + 11M + 12.5M
    assert.equal(supB.totalUtang, 24_500_000); // 10M + 7M + 7.5M
    assert.equal(pjRaka.totalUtang, 2_850_000); // 900k + 600k + 500k + 400k + 450k
    assert.equal(pjDina.totalUtang, 1_500_000); // 700k + 800k

    // Neraca at OTW stage must balance to exact Rp0!
    let bs = engine.getResellerBalanceSheet('2026-12-31');
    assert.equal(bs.selisihNeraca, 0);
    assert.equal(bs.ekuitas.modalTalangan, 160_000); // 100k + 60k shipping fronted
    assert.equal(bs.ekuitas.akumulasiKeuntungan, 0);

    // 3. Per-No. Resi arrival check + arrival date + BC + IMEI 1/2
    engine.markResellerResiArrived({
      resiKey: 'RESI-001',
      tanggalSampai: '2026-12-12',
      units: resi1Units.map((u, idx) => ({
        id: u.id,
        arrivedAtStore: true,
        isBc: idx % 2 === 0,
        imei1: `510${idx}`,
        imei2: `610${idx}`,
        readinessStatus: idx === 0 ? 'AVAILABLE' : idx === 1 ? 'MAINTENANCE' : 'NOT_READY',
      })),
    });
    const arrived0 = engine.state.resellerOrders.find((r) => r.id === resi1Units[0].id);
    assert.equal(arrived0.tanggalSampai, '2026-12-12');
    assert.equal(arrived0.isBc, true);
    assert.equal(arrived0.imei1, '5100');
    assert.equal(arrived0.readinessStatus, 'AVAILABLE');

    // 4. Sell unit 0 (Modal 12_920_000) for 15_420_000 (Keuntungan = +2_500_000!) with partial payment (10M paid, 5.42M piutang)
    engine.sellResellerUnit(arrived0.id, {
      customerName: 'Andi Customer',
      tanggalJual: '2026-12-13',
      hargaJual: 15_420_000,
      salePaymentMethod: 'Transfer Bank',
      salePaidAmount: 10_000_000,
    });

    // 5. Pay Supplier A partial (10M) & PJ Dina full (1.5M) + CRUD edit/delete
    const pSup = engine.recordResellerDebtPayment({
      partyType: 'SUPPLIER',
      partyName: 'Supplier A',
      paymentDate: '2026-12-14',
      amount: 10_000_000,
      paymentMethod: 'Transfer Bank',
      notes: 'Cicil tahap 1',
    });
    engine.recordResellerDebtPayment({
      partyType: 'PJ',
      partyName: 'Dina',
      paymentDate: '2026-12-14',
      amount: 1_500_000,
      paymentMethod: 'Transfer Bank',
      notes: 'Lunas pajak Dina',
    });

    assert.throws(
      () =>
        engine.recordResellerDebtPayment({
          partyType: 'SUPPLIER',
          partyName: 'Supplier A',
          paymentDate: '2026-12-14',
          amount: 40_000_000,
        }),
      /melebihi sisa utang/i
    );

    // 6. Verify Laba Rugi & Neraca reconcile to exact Rp0!
    const pnl = engine.getResellerProfitLoss({ startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.equal(pnl.unitCount, 1);
    assert.equal(pnl.omzet, 15_420_000);
    assert.equal(pnl.hppTotal, 12_920_000);
    assert.equal(pnl.labaBersih, 2_500_000);

    bs = engine.getResellerBalanceSheet('2026-12-31');
    assert.equal(bs.selisihNeraca, 0);
    assert.equal(bs.aset.piutangCustomer, 5_420_000);
    assert.equal(bs.ekuitas.akumulasiKeuntungan, 2_500_000);
    assert.equal(bs.liabilitas.utangSupplier, 58_000_000); // 43.5M + 24.5M - 10M
    assert.equal(bs.liabilitas.utangPj, 2_850_000); // Raka unpaid, Dina paid

    // Edit & Delete debt payment CRUD still preserves Rp0 Neraca
    engine.updateResellerDebtPayment(pSup.id, { amount: 15_000_000 });
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').selisihNeraca, 0);
    engine.deleteResellerDebtPayment(pSup.id);
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').selisihNeraca, 0);

    // 7. Withdraw net profit (Tarik Keuntungan Rp1.000.000 from Rp2.500.000 -> Sisa = Rp1.500.000, Neraca stays Rp0!)
    const wd = engine.recordResellerWithdrawal({
      withdrawalDate: '2026-12-15',
      amount: 1_000_000,
      paymentMethod: 'Transfer Bank',
      notes: 'Tarik untung pribadi',
    });
    bs = engine.getResellerBalanceSheet('2026-12-31');
    assert.equal(bs.ekuitas.akumulasiKeuntungan, 2_500_000);
    assert.equal(bs.ekuitas.totalDitarik, 1_000_000);
    assert.equal(bs.ekuitas.sisaKeuntunganBisaDitarik, 1_500_000);
    assert.equal(bs.selisihNeraca, 0);

    engine.updateResellerWithdrawal(wd.id, { amount: 500_000 });
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').ekuitas.sisaKeuntunganBisaDitarik, 2_000_000);
    engine.deleteResellerWithdrawal(wd.id);
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').ekuitas.sisaKeuntunganBisaDitarik, 2_500_000);

    // 8. Reseller operational expenses reduce Laba Rugi, Neraca & Keuntungan Bisa Diambil while keeping selisihNeraca === 0
    const exp1 = engine.recordResellerExpense({
      expenseDate: '2026-12-16',
      category: 'Packing & Lakban',
      amount: 300_000,
      paymentMethod: 'Tunai',
      notes: 'Bubble wrap + lakban',
    });
    const pnlAfterExp = engine.getResellerProfitLoss({ startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.equal(pnlAfterExp.labaKotor, 2_500_000);
    assert.equal(pnlAfterExp.totalPengeluaran, 300_000);
    assert.equal(pnlAfterExp.labaBersih, 2_200_000);

    bs = engine.getResellerBalanceSheet('2026-12-31');
    assert.equal(bs.ekuitas.keuntunganPenjualan, 2_500_000);
    assert.equal(bs.ekuitas.totalPengeluaran, 300_000);
    assert.equal(bs.ekuitas.akumulasiKeuntungan, 2_200_000);
    assert.equal(bs.ekuitas.sisaKeuntunganBisaDitarik, 2_200_000);
    assert.equal(bs.selisihNeraca, 0);

    // Withdraw 1_000_000 on top of 300_000 expense -> sisa = 1_200_000
    const wd2 = engine.recordResellerWithdrawal({
      withdrawalDate: '2026-12-17',
      amount: 1_000_000,
      paymentMethod: 'Transfer Bank',
      notes: 'Ambil untung bersih',
    });
    bs = engine.getResellerBalanceSheet('2026-12-31');
    assert.equal(bs.ekuitas.sisaKeuntunganBisaDitarik, 1_200_000);
    assert.equal(bs.selisihNeraca, 0);

    // Generate valid binary PDFs for Reseller Laba Rugi, Reseller Neraca, Toko Laba Rugi & Toko Neraca
    const pdfPnl = generateResellerFinancePDF({ engine, mode: 'pnl', startDate: '2026-12-01', endDate: '2026-12-31' });
    const pdfBal = generateResellerFinancePDF({ engine, mode: 'balance', asOfDate: '2026-12-31' });
    const pdfTokoPnl = generateTokoFinancePDF({ engine, mode: 'pnl', startDate: '2026-12-01', endDate: '2026-12-31' });
    const pdfTokoBal = generateTokoFinancePDF({ engine, mode: 'balance', startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.ok(pdfPnl.bytes.length > 1000 && new TextDecoder().decode(pdfPnl.bytes.slice(0, 8)) === '%PDF-1.4');
    assert.ok(pdfBal.bytes.length > 1000 && new TextDecoder().decode(pdfBal.bytes.slice(0, 8)) === '%PDF-1.4');
    assert.ok(pdfTokoPnl.bytes.length > 1000 && new TextDecoder().decode(pdfTokoPnl.bytes.slice(0, 8)) === '%PDF-1.4');
    assert.ok(pdfTokoBal.bytes.length > 1000 && new TextDecoder().decode(pdfTokoBal.bytes.slice(0, 8)) === '%PDF-1.4');

    // 9. Simple Neraca ("Neraca Bayi"):
    //    - Period profit & withdrawals reset to Rp0 next month (Jan 2027)
    //    - Running Stock, Cash, and Debts carry forward continuously!
    //    - In Toko, ADJUSTMENT_OUT and Store Loans NEVER leak into Prive!
    const rslDec = engine.getResellerSimpleSummary({ startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.equal(rslDec.periodPnl.labaBersih, 2_200_000);
    assert.equal(rslDec.ditarikPeriode, 1_000_000);
    assert.equal(rslDec.sisaKeuntunganPeriode, 1_200_000);
    assert.ok(rslDec.running.persediaanTotal > 0);
    assert.ok(rslDec.running.totalUtangPembelian > 0);

    const rslJan = engine.getResellerSimpleSummary({ startDate: '2027-01-01', endDate: '2027-01-31' });
    assert.equal(rslJan.periodPnl.labaBersih, 0);
    assert.equal(rslJan.ditarikPeriode, 0);
    assert.equal(rslJan.sisaKeuntunganPeriode, 0);
    assert.equal(rslJan.running.persediaanTotal, rslDec.running.persediaanTotal);
    assert.equal(rslJan.running.totalUtangPembelian, rslDec.running.totalUtangPembelian);

    // Toko pure Prive check (ADJUSTMENT_OUT Rp964.000 & Store Loan must NOT show up as Prive!)
    const { engine: tokoEng, storeA, pmTransfer, accMain, pltDirect } = createBasicBusiness();
    const uToko = tokoEng.receiveUnit({
      receivedDate: '2026-12-02',
      modelName: 'iPhone 15 Pro',
      storage: '256 GB',
      color: 'Black Titanium',
      imei1: '8822',
      storeId: storeA.id,
      purchasePrice: 10_000_000,
      purchaseMethodId: pmTransfer.id,
      purchaseAccountId: accMain.id,
    });
    tokoEng.createSale({
      unitId: uToko.id,
      saleDate: '2026-12-05',
      customerName: 'Budi',
      salePrice: 15_000_000, // profit 5_000_000
      platformId: pltDirect.id,
      initialPaymentAmount: 15_000_000,
      paymentMethodId: pmTransfer.id,
      targetAccountId: accMain.id,
    });
    // Record ADJUSTMENT_OUT 964_000 + Store Loan 2_000_000 + pure Prive 1_000_000
    tokoEng.recordCapitalTransaction({
      accountId: accMain.id,
      txType: 'ADJUSTMENT_OUT',
      txDate: '2026-12-06',
      amount: 964_000,
      notes: 'Penyesuaian saldo bank',
    });
    tokoEng.recordCapitalTransaction({
      accountId: accMain.id,
      txType: 'DRAWING',
      txDate: '2026-12-07',
      amount: 2_000_000,
      isLoan: true,
      borrowerName: 'Niko',
      notes: 'Pinjam saldo toko',
    });
    tokoEng.recordCapitalTransaction({
      accountId: accMain.id,
      txType: 'DRAWING',
      txDate: '2026-12-08',
      amount: 1_000_000,
      isLoan: false,
      notes: 'Tarik untung Desember',
    });

    const tokoDec = tokoEng.getTokoSimpleSummary({ startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.equal(tokoDec.unitCount, 1);
    assert.equal(tokoDec.periodPnl.labaBersih, 5_000_000);
    assert.equal(tokoDec.privePeriode, 1_000_000); // Pure Prive ONLY, NOT 1_964_000!
    assert.equal(tokoDec.sisaKeuntunganPeriode, 4_000_000);
    assert.equal(tokoDec.running.remainingLoan, 2_000_000);
    assert.equal(tokoDec.running.totalStockCount, 0);
    // Safe withdrawal guardrail: default safeCashReserve = 5_000_000, cash is plenty -> batasAmanAmbil = full 4_000_000
    assert.equal(tokoDec.safeWithdraw.cadanganKasToko, 5_000_000);
    assert.equal(tokoDec.safeWithdraw.batasAmanAmbil, 4_000_000);
    assert.equal(tokoDec.safeWithdraw.untungNyangkutDiStok, 0);
    // If reserve is raised above cash - 1_500_000, batasAmanAmbil caps cleanly so shop real cash never empties!
    const customReserve = tokoDec.running.kasDanRekening - 1_500_000;
    tokoEng.updateBusiness({ safeCashReserve: customReserve });
    const tokoCapped = tokoEng.getTokoSimpleSummary({ startDate: '2026-12-01', endDate: '2026-12-31' });
    assert.equal(tokoCapped.safeWithdraw.batasAmanAmbil, 1_500_000);
    assert.equal(tokoCapped.safeWithdraw.sisaKasSetelahTarikAman, customReserve);
    assert.equal(
      tokoCapped.safeWithdraw.batasAmanAmbil +
        tokoCapped.safeWithdraw.untungDitahanUntukPegangan +
        tokoCapped.safeWithdraw.untungNyangkutDiStok,
      tokoCapped.sisaKeuntunganPeriode
    );
    tokoEng.updateBusiness({ safeCashReserve: 5_000_000 });

    const tokoAll = tokoEng.getTokoSimpleSummary({ startDate: '', endDate: '' });
    assert.equal(tokoAll.periodPnl.labaBersih, 5_000_000);
    assert.equal(tokoAll.privePeriode, 1_000_000);
    assert.equal(tokoAll.sisaKeuntunganPeriode, 4_000_000);
    const pdfTokoBalAll = generateTokoFinancePDF({ engine: tokoEng, mode: 'balance', startDate: '', endDate: '' });
    assert.ok(pdfTokoBalAll.bytes.length > 1000 && new TextDecoder().decode(pdfTokoBalAll.bytes.slice(0, 8)) === '%PDF-1.4');

    const tokoJan = tokoEng.getTokoSimpleSummary({ startDate: '2027-01-01', endDate: '2027-01-31' });
    assert.equal(tokoJan.periodPnl.labaBersih, 0);
    assert.equal(tokoJan.privePeriode, 0);
    assert.equal(tokoJan.sisaKeuntunganPeriode, 0);
    assert.equal(tokoJan.running.kasDanRekening, tokoDec.running.kasDanRekening);
    assert.equal(tokoJan.running.remainingLoan, 2_000_000);

    // 10. Reseller Stock Opname (SO): loads arrived unsold units, scans IMEI, logs extra, syncs physical status on finalize
    const rso = engine.createResellerStockOpname({
      opnameDate: '2026-12-18',
      auditorName: 'Nando',
      notes: 'SO Mingguan Reseller',
    });
    assert.ok(rso.soNumber.startsWith('SOR-20261218-'));
    // In RESI-001: 5 arrived, 1 sold -> 4 arrived unsold units loaded (OTW units from RESI-002 excluded!)
    assert.equal(rso.items.length, 4);

    const scanOk = engine.scanResellerOpnameImei(rso.id, '5101');
    assert.equal(scanOk.result, 'FOUND');
    assert.equal(scanOk.item.checkStatus, 'FOUND');

    // Change physical status of found unit from MAINTENANCE -> AVAILABLE
    engine.checkResellerOpnameItem(rso.id, scanOk.item.unitId, { physicalStatus: 'AVAILABLE', notes: 'Sudah normal' });

    // Scan unknown IMEI -> logged as extra item
    const scanExtra = engine.scanResellerOpnameImei(rso.id, '9999');
    assert.equal(scanExtra.result, 'EXTRA');
    assert.equal(rso.extraItems.length, 1);

    // Finalize -> unchecked becomes MISSING, physical status syncs back to resellerOrders!
    engine.finalizeResellerStockOpname(rso.id, { markUncheckedAsMissing: true, syncPhysicalStatus: true });
    assert.equal(rso.status, 'COMPLETED');
    assert.equal(rso.items.filter((i) => i.checkStatus === 'MISSING').length, 3);
    const syncedOrder = engine.state.resellerOrders.find((r) => r.id === scanOk.item.unitId);
    assert.equal(syncedOrder.readinessStatus, 'AVAILABLE');

    engine.reopenResellerStockOpname(rso.id);
    assert.equal(rso.status, 'DRAFT');
    engine.deleteResellerStockOpname(rso.id);
    assert.equal(engine.state.resellerStockOpnames.length, 0);

    // Update & Delete expense CRUD
    engine.updateResellerExpense(exp1.id, { amount: 200_000, category: 'Operasional Toko' });
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').ekuitas.sisaKeuntunganBisaDitarik, 1_300_000);
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').selisihNeraca, 0);
    engine.deleteResellerExpense(exp1.id);
    engine.deleteResellerWithdrawal(wd2.id);
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').ekuitas.sisaKeuntunganBisaDitarik, 2_500_000);
    assert.equal(engine.getResellerBalanceSheet('2026-12-31').selisihNeraca, 0);
  });

  it('18. Reseller separate Kas & Rekening, Mutasi Saldo & Modal/Pinjaman are 100% isolated from Toko finances', () => {
    const { engine } = createBasicBusiness();
    const tokoCashBefore = engine.getTotalCashBalance('2026-12-31');
    const tokoAccountsBefore = engine.state.accounts.length;
    const tokoTransfersBefore = engine.state.transfers.length;
    const tokoCapBefore = engine.state.capitalTransactions.length;

    // 1. Add 2 Reseller-only accounts
    const rBca = engine.addResellerAccount({
      name: 'BCA Reseller',
      type: 'main_bank',
      openingBalance: 50_000_000,
      openingDate: '2026-12-01',
    });
    const rKas = engine.addResellerAccount({
      name: 'Kas Tunai Reseller',
      type: 'cash',
      openingBalance: 5_000_000,
      openingDate: '2026-12-01',
    });
    assert.equal(engine.getResellerAccountBalance(rBca.id), 50_000_000);
    assert.equal(engine.getResellerAccountBalance(rKas.id), 5_000_000);
    assert.equal(engine.getResellerTotalCashBalance(), 55_000_000);

    // 2. Reseller transfer (Mutasi Saldo) 10M from BCA -> Kas with 5k admin fee
    const rTrf = engine.transferResellerBalance({
      transferDate: '2026-12-05',
      sourceAccountId: rBca.id,
      destinationAccountId: rKas.id,
      amount: 10_000_000,
      fee: 5_000,
      notes: 'Tarik tunai reseller',
    });
    assert.equal(engine.getResellerAccountBalance(rBca.id), 39_995_000);
    assert.equal(engine.getResellerAccountBalance(rKas.id), 15_000_000);

    // 3. Reseller Store Loan (3M) -> blocks regular capital injection without repayment checkbox -> repay full
    engine.recordResellerCapitalTransaction({
      accountId: rKas.id,
      txType: 'DRAWING',
      txDate: '2026-12-06',
      amount: 3_000_000,
      isLoan: true,
      borrowerName: 'Nando',
      notes: 'Pinjam saldo reseller',
    });
    assert.equal(engine.getResellerLoanSummary().remainingLoan, 3_000_000);
    assert.throws(
      () =>
        engine.recordResellerCapitalTransaction({
          accountId: rKas.id,
          txType: 'INJECTION',
          txDate: '2026-12-07',
          amount: 1_000_000,
          isLoanRepayment: false,
          notes: 'Setor tanpa balikin',
        }),
      /Balikin Pinjaman/i
    );
    engine.recordResellerCapitalTransaction({
      accountId: rKas.id,
      txType: 'INJECTION',
      txDate: '2026-12-07',
      amount: 3_000_000,
      isLoanRepayment: true,
      notes: 'Balikin lunas',
    });
    assert.equal(engine.getResellerLoanSummary().remainingLoan, 0);
    assert.equal(engine.getResellerAccountBalance(rKas.id), 15_000_000);

    // 4. Reseller expense (500k from Kas) & statement check
    engine.recordResellerExpense({
      expenseDate: '2026-12-08',
      category: 'Packing & Lakban',
      amount: 500_000,
      paymentMethod: 'Tunai',
      accountId: rKas.id,
      notes: 'Lakban reseller',
    });
    assert.equal(engine.getResellerAccountBalance(rKas.id), 14_500_000);
    const stmt = engine.getResellerAccountStatement(rKas.id, '2026-12-01', '2026-12-31');
    assert.equal(stmt.closingBalance, 14_500_000);
    assert.ok(stmt.rows.length >= 4);

    // 5. Reseller Shipping Payments (direct on shipment input + deferred payment + edit/delete CRUD)
    engine.createResellerShipments([
      {
        noResi: 'RESI-DIRECT-01',
        namaTipper: 'Tipper A',
        pj: 'PJ A',
        namaSeller: 'Sup A',
        tanggalKirim: '2026-12-09',
        biayaPengirimanTotal: 100_000,
        shippingAccountId: rKas.id,
        items: [
          { tipeHp: 'iPhone 15', kapasitas: '128 GB', warna: 'Black', hargaBeli: 8_000_000, pajak: 500_000 },
          { tipeHp: 'iPhone 15', kapasitas: '256 GB', warna: 'Blue', hargaBeli: 9_000_000, pajak: 500_000 },
        ],
      },
      {
        noResi: 'RESI-LATER-02',
        namaTipper: 'Tipper B',
        pj: 'PJ B',
        namaSeller: 'Sup B',
        tanggalKirim: '2026-12-09',
        biayaPengirimanTotal: 150_000,
        items: [
          { tipeHp: 'iPhone 16', kapasitas: '128 GB', warna: 'Teal', hargaBeli: 11_000_000, pajak: 600_000 },
        ],
      },
    ]);
    // Direct shipping (100k) deducted immediately from Kas -> 14_400_000
    assert.equal(engine.getResellerAccountBalance(rKas.id), 14_400_000);
    let shipSum = engine.getResellerShippingSummary();
    assert.equal(shipSum.totals.totalOngkirAll, 250_000);
    assert.equal(shipSum.totals.totalDibayarAll, 100_000);
    assert.equal(shipSum.totals.sisaBelumBayarAll, 150_000);
    assert.equal(shipSum.totals.unpaidResiCount, 1);

    // Pay deferred shipping (150k) partially then update -> full, verify statement contains BIAYA_ONGKIR
    const sp1 = engine.recordResellerShippingPayment({
      noResi: 'RESI-LATER-02',
      paymentDate: '2026-12-10',
      amount: 100_000,
      accountId: rKas.id,
      paymentMethod: 'Tunai',
      notes: 'DP ongkir',
    });
    assert.equal(engine.getResellerAccountBalance(rKas.id), 14_300_000);
    assert.throws(
      () =>
        engine.recordResellerShippingPayment({
          noResi: 'RESI-LATER-02',
          paymentDate: '2026-12-10',
          amount: 80_000,
          accountId: rKas.id,
        }),
      /melebihi sisa ongkir/i
    );
    engine.updateResellerShippingPayment(sp1.id, { amount: 150_000, notes: 'Lunas ongkir' });
    assert.equal(engine.getResellerAccountBalance(rKas.id), 14_250_000);
    shipSum = engine.getResellerShippingSummary();
    assert.equal(shipSum.totals.sisaBelumBayarAll, 0);
    assert.equal(shipSum.totals.unpaidResiCount, 0);

    const stmtAfterShip = engine.getResellerAccountStatement(rKas.id, '2026-12-01', '2026-12-31');
    assert.ok(stmtAfterShip.rows.some((r) => r.sourceType === 'BIAYA_ONGKIR'));

    // Delete shipping payment restores Kas balance cleanly
    engine.deleteResellerShippingPayment(sp1.id);
    assert.equal(engine.getResellerAccountBalance(rKas.id), 14_400_000);
    assert.equal(engine.getResellerShippingSummary().totals.sisaBelumBayarAll, 150_000);

    // 6. Reseller transfer update & delete CRUD
    engine.updateResellerTransfer(rTrf.id, { amount: 8_000_000, fee: 0 });
    assert.equal(engine.getResellerAccountBalance(rBca.id), 42_000_000);
    engine.deleteResellerTransfer(rTrf.id);
    assert.equal(engine.getResellerAccountBalance(rBca.id), 50_000_000);

    // 7. Account deletion guard if account has history; clean delete for empty account
    assert.throws(() => engine.deleteResellerAccount(rBca.id), /riwayat transaksi/i);
    const rEmpty = engine.addResellerAccount({ name: 'OVO Sementara', type: 'ewallet', openingBalance: 0 });
    engine.deleteResellerAccount(rEmpty.id);

    // 8. 100% ISOLATION GUARANTEE: Toko finances must remain completely untouched!
    assert.equal(engine.getTotalCashBalance('2026-12-31'), tokoCashBefore);
    assert.equal(engine.state.accounts.length, tokoAccountsBefore);
    assert.equal(engine.state.transfers.length, tokoTransfersBefore);
    assert.equal(engine.state.capitalTransactions.length, tokoCapBefore);
    assert.equal(engine.getBalanceSheet('2026-12-31').selisihNeraca, 0);
  });
});
