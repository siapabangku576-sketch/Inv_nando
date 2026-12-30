// Automatic Relational Table Mirror for Supabase PostgreSQL
// Mirrors live iStock state into ALL 22 relational Supabase tables so every store, account,
// model, color, dropdown, unit, movement, sale, barter, payment, reseller order, expense,
// transfer, stock opname, journal entry, and audit log is directly visible & queryable in
// Supabase Table Editor - while `istock_cloud_state` stays the atomic transactional source.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function adminHeaders(sbSecret, extra = {}) {
  return {
    apikey: sbSecret,
    Authorization: `Bearer ${sbSecret}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function safeDate(val, fallback = null) {
  const s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return fallback;
}

function safeInt(val, min = null) {
  const n = Math.trunc(Number(val || 0));
  if (!Number.isFinite(n)) return min !== null ? min : 0;
  if (min !== null && n < min) return min;
  return n;
}

function safeUuid(val, validAuthIds) {
  const s = String(val || '').trim();
  if (!UUID_RE.test(s)) return null;
  if (validAuthIds && validAuthIds.size > 0 && !validAuthIds.has(s)) return null;
  return s;
}

function slugId(prefix, text) {
  const clean = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${prefix}_${clean || 'item'}`;
}

async function upsertBatch(sbUrl, sbSecret, table, rows, onConflict = 'id') {
  if (!Array.isArray(rows) || rows.length === 0) return { table, upserted: 0, ok: true };
  // PostgREST upsert in chunks of 200 rows
  let total = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const res = await fetch(`${sbUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
      method: 'POST',
      headers: adminHeaders(sbSecret, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { table, upserted: total, ok: false, status: res.status, error: txt.slice(0, 220) };
    }
    total += chunk.length;
  }
  return { table, upserted: total, ok: true };
}

async function pruneRemovedRows(sbUrl, sbSecret, table, keepIds) {
  try {
    const res = await fetch(`${sbUrl}/rest/v1/${table}?select=id&limit=2000`, {
      headers: adminHeaders(sbSecret),
    });
    if (!res.ok) return;
    const existing = await res.json().catch(() => []);
    if (!Array.isArray(existing)) return;
    const keepSet = new Set(keepIds);
    const toDelete = existing.map((r) => r.id).filter((id) => id && !keepSet.has(id));
    if (toDelete.length === 0) return;
    for (let i = 0; i < toDelete.length; i += 100) {
      const batch = toDelete.slice(i, i + 100).map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
      await fetch(`${sbUrl}/rest/v1/${table}?id=in.(${encodeURIComponent(batch)})`, {
        method: 'DELETE',
        headers: adminHeaders(sbSecret),
      }).catch(() => {});
    }
  } catch {
    // non-fatal prune
  }
}

export async function syncStateToRelationalTables(sbUrl, sbSecret, state) {
  if (!sbUrl || !sbSecret || !state || typeof state !== 'object') return { ok: false, results: [] };

  const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const results = [];

  // Load valid auth user UUIDs so created_by FK never fails
  const validAuthIds = new Set();
  try {
    const rProf = await fetch(`${sbUrl}/rest/v1/app_user_profiles?select=id&limit=500`, {
      headers: adminHeaders(sbSecret),
    });
    if (rProf.ok) {
      const profs = await rProf.json().catch(() => []);
      for (const p of profs || []) if (p?.id) validAuthIds.add(p.id);
    }
  } catch {
    // ignore
  }

  // 1. Master parent tables (strict FK order)
  const stores = (state.stores || []).map((s) => ({
    id: s.id,
    name: String(s.name || s.id).trim(),
    code: String(s.code || '').trim(),
    address: String(s.address || '').trim(),
    phone: String(s.phone || '').trim(),
    is_active: s.isActive !== false,
    updated_at: new Date().toISOString(),
  }));
  const storeIds = new Set(stores.map((s) => s.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'stores', stores, 'id'));

  const productModels = (state.productModels || []).map((m) => ({
    id: m.id,
    name: String(m.name || m.id).trim(),
    is_active: m.isActive !== false,
  }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'product_models', productModels, 'name'));

  const iphoneColors = (state.iphoneColors || []).map((c) => ({
    id: c.id || slugId('clr', c.name),
    name: String(c.name || '').trim(),
    hex: String(c.hex || '#64748B').trim(),
    is_active: c.isActive !== false,
  })).filter((c) => c.name);
  results.push(await upsertBatch(sbUrl, sbSecret, 'iphone_colors', iphoneColors, 'id'));

  const unitOrigins = [...new Set((state.unitOrigins || []).map((x) => String(x || '').trim()).filter(Boolean))].map(
    (name) => ({
      id: slugId('org', name),
      name,
      is_active: true,
    })
  );
  results.push(await upsertBatch(sbUrl, sbSecret, 'unit_origins', unitOrigins, 'name'));

  const storageOptions = [...new Set((state.storageOptions || []).map((x) => String(x || '').trim()).filter(Boolean))].map(
    (name, idx) => ({
      id: slugId('stg', name),
      name,
      sort_order: idx + 1,
      is_active: true,
    })
  );
  results.push(await upsertBatch(sbUrl, sbSecret, 'storage_options', storageOptions, 'name'));

  const dropdownItems = [];
  for (const name of [...new Set((state.resellerPjs || []).map((x) => String(x || '').trim()).filter(Boolean))]) {
    dropdownItems.push({ id: slugId('dd_pj', name), category: 'pj', name, is_active: true });
  }
  for (const name of [...new Set((state.resellerTippers || []).map((x) => String(x || '').trim()).filter(Boolean))]) {
    dropdownItems.push({ id: slugId('dd_tip', name), category: 'tipper', name, is_active: true });
  }
  for (const name of [...new Set((state.resellerSuppliers || []).map((x) => String(x || '').trim()).filter(Boolean))]) {
    dropdownItems.push({ id: slugId('dd_sup', name), category: 'supplier', name, is_active: true });
  }
  results.push(await upsertBatch(sbUrl, sbSecret, 'master_dropdown_items', dropdownItems, 'category,name'));

  const paymentMethods = (state.paymentMethods || []).map((m) => ({
    id: m.id,
    name: String(m.name || m.id).trim(),
    is_active: m.isActive !== false,
  }));
  const methodIds = new Set(paymentMethods.map((m) => m.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'payment_methods', paymentMethods, 'id'));

  const platforms = (state.platforms || []).map((p) => ({
    id: p.id,
    name: String(p.name || p.id).trim(),
    requires_settlement: Boolean(p.requiresSettlement),
    settlement_days: safeInt(p.settlementDays, 0),
    is_active: p.isActive !== false,
  }));
  const platformIds = new Set(platforms.map((p) => p.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'platforms', platforms, 'id'));

  const settlementRules = (state.settlementRules || [])
    .filter((r) => platformIds.has(r.platformId) && methodIds.has(r.paymentMethodId))
    .map((r) => ({
      id: r.id,
      platform_id: r.platformId,
      payment_method_id: r.paymentMethodId,
      requires_settlement: Boolean(r.requiresSettlement),
      settlement_days: safeInt(r.settlementDays, 0),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'settlement_rules', settlementRules, 'id'));

  const validAccTypes = new Set(['cash', 'bank', 'main_bank', 'ewallet', 'other']);
  const accounts = (state.accounts || []).map((a) => ({
    id: a.id,
    name: String(a.name || a.id).trim(),
    type: validAccTypes.has(a.type) ? a.type : 'other',
    store_id: a.storeId && storeIds.has(a.storeId) ? a.storeId : null,
    opening_balance: safeInt(a.openingBalance),
    opening_date: safeDate(a.openingDate, today),
    is_active: a.isActive !== false,
    updated_at: new Date().toISOString(),
  }));
  const accountIds = new Set(accounts.map((a) => a.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'accounts', accounts, 'id'));

  const expenseCategories = (state.expenseCategories || []).map((c) => ({
    id: c.id,
    name: String(c.name || c.id).trim(),
    is_active: c.isActive !== false,
  }));
  const categoryIds = new Set(expenseCategories.map((c) => c.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'expense_categories', expenseCategories, 'id'));

  // 2. Inventory Units & Movements
  const validUnitStatus = new Set(['AVAILABLE', 'MAINTENANCE', 'NOT_READY', 'SOLD', 'RETURNED_DAMAGED']);
  const units = (state.inventoryUnits || [])
    .filter((u) => u?.id && /^[0-9]{4}$/.test(String(u.imei1 || '')))
    .map((u) => {
      const imei2Str = /^[0-9]{4}$/.test(String(u.imei2 || '')) ? String(u.imei2) : '';
      const bhNum = u.batteryHealth === null || u.batteryHealth === undefined || u.batteryHealth === '' ? null : safeInt(u.batteryHealth);
      return {
        id: u.id,
        received_date: safeDate(u.receivedDate, today),
        model_name: String(u.modelName || '').trim() || 'iPhone',
        storage: String(u.storage || '').trim() || '128 GB',
        color: String(u.color || '').trim() || '-',
        origin_type: String(u.originType || '').trim(),
        imei1: String(u.imei1),
        imei2: imei2Str,
        serial_number: String(u.serialNumber || '').trim(),
        purchase_store_id: u.purchaseStoreId && storeIds.has(u.purchaseStoreId) ? u.purchaseStoreId : null,
        current_store_id: u.currentStoreId && storeIds.has(u.currentStoreId) ? u.currentStoreId : null,
        purchase_price: safeInt(u.purchasePrice, 0),
        purchase_method_id: u.purchaseMethodId && methodIds.has(u.purchaseMethodId) ? u.purchaseMethodId : null,
        purchase_account_id: u.purchaseAccountId && accountIds.has(u.purchaseAccountId) ? u.purchaseAccountId : null,
        supplier_name: String(u.supplierName || '').trim(),
        purchase_invoice: String(u.purchaseInvoice || '').trim(),
        condition_grade: String(u.conditionGrade || '').trim(),
        battery_health: bhNum !== null && bhNum >= 0 && bhNum <= 100 ? bhNum : null,
        description: String(u.description || '').trim(),
        photo_data_url: String(u.photoDataUrl || ''),
        status: validUnitStatus.has(u.status) ? u.status : 'AVAILABLE',
        acquired_via: u.sourceSaleId ? 'BARTER' : 'PURCHASE',
        source_sale_id: u.sourceSaleId || null,
        idempotency_key: u.idempotencyKey || null,
        created_by: safeUuid(u.createdBy, validAuthIds),
        created_at: u.createdAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    });
  const unitIds = new Set(units.map((u) => u.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'inventory_units', units, 'id'));

  const movements = (state.stockMovements || [])
    .filter((m) => m?.id && unitIds.has(m.unitId))
    .map((m) => ({
      id: m.id,
      unit_id: m.unitId,
      from_store_id: m.fromStoreId && storeIds.has(m.fromStoreId) ? m.fromStoreId : null,
      to_store_id: m.toStoreId && storeIds.has(m.toStoreId) ? m.toStoreId : null,
      moved_date: safeDate(m.movedDate, today),
      notes: String(m.notes || '').trim(),
      created_by: safeUuid(m.createdBy, validAuthIds),
      created_by_name: String(m.createdByName || '').trim(),
      created_at: m.createdAt || new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'stock_movements', movements, 'id'));

  // 3. Sales, Barters & Payments
  const validSaleStatus = new Set(['ACTIVE', 'DRAFT', 'ARCHIVED', 'REVERSED']);
  const sales = (state.sales || [])
    .filter((s) => s?.id && s.saleNumber)
    .map((s) => ({
      id: s.id,
      sale_number: String(s.saleNumber),
      sale_date: safeDate(s.saleDate, today),
      store_id: s.storeId && storeIds.has(s.storeId) ? s.storeId : null,
      unit_id: s.unitId && unitIds.has(s.unitId) ? s.unitId : null,
      customer_name: String(s.customerName || '').trim(),
      customer_phone: String(s.customerPhone || '').trim(),
      platform_id: s.platformId && platformIds.has(s.platformId) ? s.platformId : null,
      sale_price: safeInt(s.salePrice, 0),
      cost_price: safeInt(s.cogs ?? s.costPrice, 0),
      is_barter: Boolean(s.isBarter),
      trade_in_unit_id: s.tradeInUnitId && unitIds.has(s.tradeInUnitId) ? s.tradeInUnitId : null,
      trade_in_value: safeInt(s.tradeInValue, 0),
      status: validSaleStatus.has(s.status) ? s.status : 'ACTIVE',
      notes: String(s.notes || '').trim(),
      created_by: safeUuid(s.createdBy, validAuthIds),
      created_at: s.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
  const saleIds = new Set(sales.map((s) => s.id));
  results.push(await upsertBatch(sbUrl, sbSecret, 'sales', sales, 'id'));

  const validBarterStatus = new Set(['DRAFT', 'FINALIZED', 'ARCHIVED', 'REVERSED']);
  const barters = [...(state.barters || []), ...(state.draftTransactions || [])]
    .filter((b) => b?.id && (b.barterNumber || b.number))
    .map((b) => ({
      id: b.id,
      barter_number: String(b.barterNumber || b.number),
      mode: b.mode === 'SALE' ? 'SALE' : 'BARTER',
      status: validBarterStatus.has(b.status) ? b.status : 'DRAFT',
      sale_date: safeDate(b.saleDate, today),
      customer_name: String(b.customerName || '').trim(),
      customer_phone: String(b.customerPhone || '').trim(),
      outgoing_unit_id: b.outgoingUnitId || b.unitId || null,
      agreed_outgoing_price: safeInt(b.agreedOutgoingPrice ?? b.salePrice, 0),
      agreed_trade_in_value: safeInt(b.agreedTradeInValue ?? b.tradeInValue, 0),
      barter_direction: String(b.barterDirection || 'NONE'),
      net_difference: safeInt(b.netDifference, 0),
      trade_in_spec: b.tradeInSpec || b.tradeIn || null,
      payment_draft: b.paymentDraft || null,
      linked_sale_id: b.linkedSaleId || null,
      notes: String(b.notes || ''),
      created_at: b.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'barter_transactions', barters, 'id'));

  const payments = (state.payments || [])
    .filter((p) => p?.id)
    .map((p) => {
      const mappedStatus = p.status === 'PENDING' ? 'PENDING' : p.status === 'REVERSED' ? 'REVERSED' : 'SETTLED';
      return {
        id: p.id,
        receipt_number: String(p.receiptNumber || `RCP-${p.id}`),
        sale_id: p.saleId && saleIds.has(p.saleId) ? p.saleId : null,
        payment_date: safeDate(p.paymentDate, today),
        amount: safeInt(p.grossAmount ?? p.amount, 0),
        method_id: p.paymentMethodId && methodIds.has(p.paymentMethodId) ? p.paymentMethodId : null,
        platform_id: p.platformId && platformIds.has(p.platformId) ? p.platformId : null,
        target_account_id: p.targetAccountId && accountIds.has(p.targetAccountId) ? p.targetAccountId : null,
        settled_account_id: p.settledAccountId && accountIds.has(p.settledAccountId) ? p.settledAccountId : null,
        status: mappedStatus,
        expected_settlement_date: safeDate(p.expectedSettlementDate, null),
        settled_date: safeDate(p.settledDate, null),
        platform_fee: safeInt(p.platformFee, 0),
        notes: String(p.notes || '').trim(),
        created_at: p.createdAt || new Date().toISOString(),
      };
    });
  results.push(await upsertBatch(sbUrl, sbSecret, 'payments', payments, 'id'));

  // 4. Reseller Orders (NOTE: omit generated column harga_total = harga_beli + pajak + fee!)
  const resellerOrders = (state.resellerOrders || [])
    .filter((r) => r?.id)
    .map((r) => ({
      id: r.id,
      order_code: String(r.orderCode || `RSL-${r.id}`),
      batch_code: String(r.batchCode || 'BATCH-1'),
      entry_mode: r.arrivedAtStore ? 'LANDING' : 'PO',
      tanggal_kirim: safeDate(r.tanggalKirim, null),
      nama_seller: String(r.namaSeller || '').trim(),
      customer_name: String(r.customerName || '').trim(),
      customer_phone: String(r.customerPhone || '').trim(),
      tipe_hp: String(r.tipeHp || 'iPhone').trim(),
      kapasitas: String(r.kapasitas || ''),
      warna: String(r.warna || ''),
      imei1: String(r.imei1 || ''),
      imei2: String(r.imei2 || ''),
      harga_beli: safeInt(r.hargaBeli, 0),
      tanggal_landing: safeDate(r.tanggalSampai || r.tanggalLanding, null),
      status_landing: String(r.readinessStatus || (r.sold ? 'SOLD' : r.arrivedAtStore ? 'AVAILABLE' : 'OTW')),
      pj: String(r.pj || ''),
      nama_tipper: String(r.namaTipper || ''),
      no_resi: String(r.noResi || ''),
      resi_lalamove: String(r.resiLalamove || ''),
      pajak: safeInt(r.pajak, 0),
      fee: safeInt(r.biayaPengiriman ?? r.fee, 0),
      tanggal_jual: safeDate(r.tanggalJual, null),
      harga_jual: safeInt(r.hargaJual, 0),
      sold: Boolean(r.sold),
      keterangan: String(r.keterangan || ''),
      created_at: r.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'reseller_orders', resellerOrders, 'id'));

  // 5. Expenses, Transfers, Stock Opnames, Journals & Audit Logs
  const expenses = (state.expenses || [])
    .filter((e) => e?.id && safeInt(e.amount) > 0)
    .map((e) => ({
      id: e.id,
      store_id: e.storeId && storeIds.has(e.storeId) ? e.storeId : null,
      category_id: e.categoryId && categoryIds.has(e.categoryId) ? e.categoryId : null,
      account_id: e.accountId && accountIds.has(e.accountId) ? e.accountId : null,
      expense_date: safeDate(e.expenseDate, today),
      amount: safeInt(e.amount, 1),
      notes: String(e.notes || '').trim(),
      created_by: safeUuid(e.createdBy, validAuthIds),
      created_at: e.createdAt || new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'expenses', expenses, 'id'));

  const transfers = (state.transfers || [])
    .filter((t) => t?.id && safeInt(t.amount) > 0)
    .map((t) => ({
      id: t.id,
      source_account_id: t.sourceAccountId && accountIds.has(t.sourceAccountId) ? t.sourceAccountId : null,
      destination_account_id: t.destinationAccountId && accountIds.has(t.destinationAccountId) ? t.destinationAccountId : null,
      transfer_date: safeDate(t.transferDate, today),
      amount: safeInt(t.amount, 1),
      transfer_fee: safeInt(t.fee ?? t.transferFee, 0),
      notes: String(t.notes || '').trim(),
      created_by: safeUuid(t.createdBy, validAuthIds),
      created_at: t.createdAt || new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'transfers', transfers, 'id'));

  const stockOpnames = (state.stockOpnames || [])
    .filter((o) => o?.id && o.soNumber)
    .map((o) => ({
      id: o.id,
      opname_number: String(o.soNumber),
      store_id: o.storeId && storeIds.has(o.storeId) ? o.storeId : null,
      opname_date: safeDate(o.opnameDate, today),
      auditor_name: String(o.auditorName || '').trim(),
      status: o.status === 'COMPLETED' || o.status === 'FINALIZED' ? 'FINALIZED' : 'DRAFT',
      summary_json: {
        total: o.items?.length || 0,
        found: (o.items || []).filter((i) => i.checkStatus === 'FOUND').length,
        missing: (o.items || []).filter((i) => i.checkStatus === 'MISSING').length,
        extra: o.extraItems?.length || 0,
      },
      items_json: o.items || [],
      notes: String(o.notes || '').trim(),
      created_at: o.createdAt || new Date().toISOString(),
      finalized_at: o.completedAt || null,
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'stock_opnames', stockOpnames, 'id'));

  const journals = (state.journalEntries || [])
    .filter((j) => j?.id)
    .map((j) => ({
      id: j.id,
      entry_date: safeDate(j.entryDate, today),
      source_type: String(j.sourceType || 'GENERAL'),
      source_id: String(j.sourceId || ''),
      description: String(j.description || ''),
      lines_json: j.lines || [],
      created_at: j.createdAt || new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'journal_entries', journals, 'id'));

  const audits = (state.auditLogs || [])
    .slice(0, 300)
    .filter((a) => a?.id)
    .map((a) => ({
      id: a.id,
      user_id: a.userId ? String(a.userId) : null,
      user_name: String(a.userName || '').trim(),
      action: String(a.action || ''),
      entity_type: String(a.entityType || ''),
      entity_id: a.entityId ? String(a.entityId) : null,
      before_data: a.beforeData || null,
      after_data: a.afterData || null,
      created_at: a.createdAt || new Date().toISOString(),
    }));
  results.push(await upsertBatch(sbUrl, sbSecret, 'audit_logs', audits, 'id'));

  // Prune deleted operational records so relational tables mirror exact active state
  await Promise.all([
    pruneRemovedRows(sbUrl, sbSecret, 'payments', payments.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'sales', sales.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'barter_transactions', barters.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'stock_movements', movements.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'inventory_units', units.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'reseller_orders', resellerOrders.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'expenses', expenses.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'transfers', transfers.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'stock_opnames', stockOpnames.map((x) => x.id)),
    pruneRemovedRows(sbUrl, sbSecret, 'journal_entries', journals.map((x) => x.id)),
  ]);

  const failures = results.filter((r) => !r.ok);
  return { ok: failures.length === 0, results, failures };
}
