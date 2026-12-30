// Shared Server-Side Protected Cloud Sync & Automatic Rolling Backup Handler
// Used by BOTH Cloudflare Worker (cloudflare/worker.js) and local server (server.mjs).
// Guarantees:
// 1. Anti-Empty Overwrite Lock: blocks any empty/stale browser from wiping a non-empty cloud DB.
// 2. Anti-Stale Revision Lock: blocks an outdated browser tab from overwriting newer commits.
// 3. Automatic Daily Snapshots (__snap_daily_YYYY-MM-DD, up to 14 days retained).
// 4. Automatic Rolling Pre-Change Snapshots (__snap_auto_*, up to 10 snapshots retained).
// 5. Master Manual Cloud Backups (__snap_manual_*) & Pre-Restore Safety Snapshots (__snap_prerestore_*).
// 6. 1-Click Cloud Snapshot Download (JSON) & 1-Click Cloud Snapshot Restore (with auto pre-restore backup).

import { verifyCaller, verifyMaster } from './approvalHandler.js';
import { syncStateToRelationalTables } from './relationalSync.js';

const WORKSPACE_KEY = 'default';
const SNAP_PREFIX = '__snap_';
const MAX_AUTO_SNAPS = 10;
const MAX_DAILY_SNAPS = 14;

function adminHeaders(sbSecret) {
  return {
    apikey: sbSecret,
    Authorization: `Bearer ${sbSecret}`,
    'Content-Type': 'application/json',
  };
}

function todayWIB() {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

function snapTimestampId() {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
}

export function countOperationalRecords(state) {
  if (!state || typeof state !== 'object') return 0;
  return (
    (state.inventoryUnits?.length || 0) +
    (state.sales?.length || 0) +
    (state.payments?.length || 0) +
    (state.expenses?.length || 0) +
    (state.transfers?.length || 0) +
    (state.capitalTransactions?.length || 0) +
    (state.stockOpnames?.length || 0) +
    (state.resellerOrders?.length || 0) +
    (state.resellerDebtPayments?.length || 0) +
    (state.resellerShippingPayments?.length || 0) +
    (state.resellerWithdrawals?.length || 0) +
    (state.resellerExpenses?.length || 0) +
    (state.resellerStockOpnames?.length || 0) +
    (state.resellerTransfers?.length || 0) +
    (state.resellerCapitalTransactions?.length || 0) +
    (state.barters?.length || 0) +
    (state.journalEntries?.length || 0)
  );
}

function summarizeState(state) {
  if (!state || typeof state !== 'object') {
    return { units: 0, sales: 0, reseller: 0, journals: 0, expenses: 0, so: 0, stores: 0, users: 0, totalOps: 0 };
  }
  return {
    units: state.inventoryUnits?.length || 0,
    sales: state.sales?.length || 0,
    reseller: state.resellerOrders?.length || 0,
    journals: state.journalEntries?.length || 0,
    expenses: state.expenses?.length || 0,
    so: state.stockOpnames?.length || 0,
    stores: state.stores?.length || 0,
    users: state.users?.length || 0,
    totalOps: countOperationalRecords(state),
  };
}

async function fetchRow(sbUrl, sbSecret, workspaceKey) {
  const res = await fetch(
    `${sbUrl}/rest/v1/istock_cloud_state?workspace_key=eq.${encodeURIComponent(workspaceKey)}&select=workspace_key,business_name,schema_version,state_json,updated_by,updated_at&limit=1`,
    { headers: adminHeaders(sbSecret) }
  );
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function upsertRow(sbUrl, sbSecret, { workspaceKey, businessName, schemaVersion = 4, stateJson, updatedBy = null, updatedAt = null }) {
  const res = await fetch(`${sbUrl}/rest/v1/istock_cloud_state?on_conflict=workspace_key`, {
    method: 'POST',
    headers: {
      ...adminHeaders(sbSecret),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      workspace_key: workspaceKey,
      business_name: businessName || 'iStock Store',
      schema_version: schemaVersion,
      state_json: stateJson,
      updated_by: updatedBy || null,
      updated_at: updatedAt || new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Gagal menyimpan ke Supabase (${res.status}): ${txt}`);
  }
}

async function deleteRow(sbUrl, sbSecret, workspaceKey) {
  await fetch(
    `${sbUrl}/rest/v1/istock_cloud_state?workspace_key=eq.${encodeURIComponent(workspaceKey)}`,
    {
      method: 'DELETE',
      headers: adminHeaders(sbSecret),
    }
  ).catch(() => {});
}

async function listSnapshotMetaRows(sbUrl, sbSecret) {
  const res = await fetch(
    `${sbUrl}/rest/v1/istock_cloud_state?workspace_key=like.${encodeURIComponent(SNAP_PREFIX + '*')}&select=workspace_key,business_name,updated_at,state_json&order=updated_at.desc&limit=60`,
    { headers: adminHeaders(sbSecret) }
  );
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

function parseSnapshotKind(key) {
  if (key.startsWith('__snap_daily_')) return 'DAILY';
  if (key.startsWith('__snap_manual_')) return 'MANUAL';
  if (key.startsWith('__snap_prerestore_')) return 'PRE_RESTORE';
  if (key.startsWith('__snap_prereset_')) return 'PRE_RESET';
  return 'AUTO';
}

function formatSnapshotRecord(row) {
  const payload = row.state_json || {};
  const isWrapped = Boolean(payload && payload._snapshotMeta && payload.data);
  const meta = isWrapped ? payload._snapshotMeta : {};
  const data = isWrapped ? payload.data : payload;
  const kind = meta.kind || parseSnapshotKind(row.workspace_key);
  return {
    key: row.workspace_key,
    kind,
    label:
      meta.label ||
      (kind === 'DAILY'
        ? `Backup Otomatis Harian (${row.workspace_key.replace('__snap_daily_', '')})`
        : kind === 'MANUAL'
          ? 'Backup Cloud Manual'
          : kind === 'PRE_RESTORE'
            ? 'Cadangan Otomatis Sebelum Restore'
            : kind === 'PRE_RESET'
              ? 'Cadangan Otomatis Sebelum Reset DB'
              : 'Cadangan Otomatis Sebelum Perubahan'),
    createdBy: meta.createdBy || '',
    createdAt: meta.createdAt || row.updated_at || new Date().toISOString(),
    syncRevision: Number(data?.syncRevision || 0),
    businessName: data?.business?.name || row.business_name || 'iStock',
    summary: meta.summary || summarizeState(data),
  };
}

function extractSnapshotData(row) {
  const payload = row?.state_json || null;
  if (!payload || typeof payload !== 'object') return null;
  if (payload._snapshotMeta && payload.data) return payload.data;
  return payload;
}

async function writeSnapshot(sbUrl, sbSecret, { key, kind, label, stateData, actor }) {
  const now = new Date().toISOString();
  const wrapped = {
    _snapshotMeta: {
      kind,
      label,
      createdBy: actor?.displayName || actor?.email || 'Sistem',
      createdAt: now,
      summary: summarizeState(stateData),
    },
    data: stateData,
  };
  await upsertRow(sbUrl, sbSecret, {
    workspaceKey: key,
    businessName: label || stateData?.business?.name || 'iStock Snapshot',
    schemaVersion: stateData?.schemaVersion || 4,
    stateJson: wrapped,
    updatedBy: actor?.id || null,
    updatedAt: now,
  });
  return { key, kind, label, createdAt: now, summary: wrapped._snapshotMeta.summary };
}

async function pruneOldSnapshots(sbUrl, sbSecret) {
  try {
    const res = await fetch(
      `${sbUrl}/rest/v1/istock_cloud_state?workspace_key=like.${encodeURIComponent(SNAP_PREFIX + '*')}&select=workspace_key,updated_at&order=updated_at.desc&limit=80`,
      { headers: adminHeaders(sbSecret) }
    );
    if (!res.ok) return;
    const rows = await res.json().catch(() => []);
    if (!Array.isArray(rows)) return;

    const autoRows = rows.filter((r) => r.workspace_key.startsWith('__snap_auto_'));
    if (autoRows.length > MAX_AUTO_SNAPS) {
      for (const old of autoRows.slice(MAX_AUTO_SNAPS)) {
        await deleteRow(sbUrl, sbSecret, old.workspace_key);
      }
    }

    const dailyRows = rows.filter((r) => r.workspace_key.startsWith('__snap_daily_'));
    if (dailyRows.length > MAX_DAILY_SNAPS) {
      for (const old of dailyRows.slice(MAX_DAILY_SNAPS)) {
        await deleteRow(sbUrl, sbSecret, old.workspace_key);
      }
    }
  } catch {
    // non-fatal cleanup
  }
}

export async function handleBackupSyncApi({
  method,
  urlPath,
  authHeader = '',
  body = null,
  query = null,
  sbUrl,
  sbPub,
  sbSecret,
  waitUntil = null,
}) {
  // 0. Server-Side Cloud Sync Pull (Authenticated users; immune to browser RLS/cache quirks)
  if (method === 'GET' && urlPath === '/api/supabase/sync-pull') {
    const auth = await verifyCaller(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const row = await fetchRow(sbUrl, sbSecret, WORKSPACE_KEY);
    if (!row || !row.state_json) {
      return { status: 200, data: { ok: true, exists: false, state: null, updatedAt: null, syncRevision: 0 } };
    }
    return {
      status: 200,
      data: {
        ok: true,
        exists: true,
        state: row.state_json,
        updatedAt: row.updated_at,
        syncRevision: Number(row.state_json?.syncRevision || 0),
      },
    };
  }

  // 1. Protected Cloud Sync Push (Authenticated users; enforces Anti-Empty & Anti-Stale locks + Auto-Snapshots)
  if (method === 'POST' && urlPath === '/api/supabase/sync-push') {
    const auth = await verifyCaller(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const incomingState = body?.state;
    if (!incomingState || typeof incomingState !== 'object' || !incomingState.business || !Array.isArray(incomingState.journalEntries)) {
      return { status: 400, data: { error: 'Struktur state tidak valid untuk disimpan ke cloud.' } };
    }

    const expectedRevision =
      typeof body?.expectedRevision === 'number' && Number.isFinite(body.expectedRevision) ? body.expectedRevision : null;
    const isInitialSeedOnly = Boolean(body?.initialSeedOnly);
    const isExplicitMasterReset =
      auth.user.role === 'owner' &&
      Boolean(body?.allowEmptyOverwrite) &&
      body?.explicitResetConfirm === 'RESET_DB';
    const forceOverwrite = Boolean(body?.force) && auth.user.role === 'owner';

    const remoteRow = await fetchRow(sbUrl, sbSecret, WORKSPACE_KEY);
    const remoteState = remoteRow?.state_json || null;
    const remoteRevision = Number(remoteState?.syncRevision || 0);
    const remoteCount = countOperationalRecords(remoteState);
    const localCount = countOperationalRecords(incomingState);

    const isSameWorkspace = Boolean(
      remoteState?.business?.id && incomingState?.business?.id && remoteState.business.id === incomingState.business.id
    );
    const isSyncedRevision = expectedRevision !== null && expectedRevision === remoteRevision;
    const isIntentionalLastDelete =
      Boolean(body?.explicitMutation) && isSameWorkspace && isSyncedRevision && remoteCount <= 10;

    // LOCK 0A: NEVER allow an unhydrated brand-new device template to overwrite an existing cloud DB
    if (remoteState && incomingState.isUnhydratedTemplate === true && !isExplicitMasterReset && !forceOverwrite) {
      return {
        status: 409,
        data: {
          code: 'UNHYDRATED_TEMPLATE',
          error: 'Perangkat baru belum selesai menarik data cloud. Sinkronisasi diblokir demi melindungi database.',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // LOCK 0B: NEVER allow an initial-seed call to overwrite an existing cloud DB
    if (remoteState && isInitialSeedOnly) {
      return {
        status: 409,
        data: {
          code: 'INITIAL_SEED_CONFLICT',
          error: 'Database cloud sudah tersedia. Menarik data terbaru dari cloud...',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // LOCK 0C: MANDATORY REVISION - any device that has never hydrated (expectedRevision null/0) CANNOT write over an existing cloud DB
    if (
      remoteState &&
      (remoteRevision > 0 || remoteCount > 0) &&
      (expectedRevision === null || expectedRevision <= 0) &&
      !forceOverwrite &&
      !isExplicitMasterReset
    ) {
      return {
        status: 409,
        data: {
          code: 'UNHYDRATED_CLIENT',
          error: 'Perangkat belum tersinkron dengan versi cloud terbaru. Menarik data cloud terlebih dahulu...',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // LOCK 1: Never let an empty/stale browser wipe a non-empty cloud database
    // (Allows ONLY explicit Master Reset with confirmation OR an already-synced user intentionally deleting their last remaining records)
    if (remoteState && remoteCount > 0 && localCount === 0 && !isExplicitMasterReset && !isIntentionalLastDelete) {
      return {
        status: 409,
        data: {
          code: 'BLOCKED_EMPTY_OVERWRITE',
          error: 'Sinkronisasi diblokir untuk melindungi database cloud agar tidak tertimpa data kosong.',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // LOCK 2: Workspace identity lock - a brand-new local workspace ID can NEVER overwrite a populated cloud workspace
    if (
      remoteState &&
      remoteCount > 0 &&
      remoteState.business?.id &&
      incomingState.business?.id &&
      remoteState.business.id !== incomingState.business.id &&
      !forceOverwrite &&
      !isExplicitMasterReset
    ) {
      return {
        status: 409,
        data: {
          code: 'WORKSPACE_MISMATCH',
          error: 'ID workspace lokal berbeda dengan database cloud aktif. Menarik data cloud resmi...',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // LOCK 3: Anti-Mass-Drop Guard - block any sudden massive drop in operational records in a single sync-push
    const dropAmount = remoteCount - localCount;
    const isMassDrop =
      remoteState &&
      remoteCount >= 6 &&
      (dropAmount > 8 || localCount < Math.floor(remoteCount * 0.5));
    if (isMassDrop && !forceOverwrite && !isExplicitMasterReset) {
      return {
        status: 409,
        data: {
          code: 'BLOCKED_MASS_DROP',
          error: 'Perubahan mencurigakan (penurunan drastis jumlah data) diblokir otomatis untuk melindungi database cloud.',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // LOCK 4: Never let an older browser tab from another user/device overwrite newer commits
    const isSameUser = Boolean(remoteRow?.updated_by && auth.user?.id && remoteRow.updated_by === auth.user.id);
    if (
      remoteState &&
      remoteRevision > 0 &&
      expectedRevision !== null &&
      expectedRevision < remoteRevision &&
      !forceOverwrite &&
      (!isSameUser || localCount < remoteCount || remoteRevision - expectedRevision > 2)
    ) {
      return {
        status: 409,
        data: {
          code: 'STALE_REVISION',
          error: 'Ada data lebih baru di cloud dari perangkat lain. Menarik data terbaru terlebih dahulu...',
          remoteRevision,
          remoteUpdatedAt: remoteRow.updated_at,
          remoteState,
        },
      };
    }

    // Strip unhydrated template marker before persisting authoritative state
    delete incomingState.isUnhydratedTemplate;
    if (isExplicitMasterReset || forceOverwrite) {
      incomingState._allowMasterReset = true;
    } else {
      delete incomingState._allowMasterReset;
    }

    // AUTO-BACKUP: Preserve pre-reset snapshot if Master explicitly clears DB
    if (remoteState && remoteCount > 0 && isExplicitMasterReset && localCount === 0) {
      await writeSnapshot(sbUrl, sbSecret, {
        key: `__snap_prereset_${snapTimestampId()}`,
        kind: 'PRE_RESET',
        label: `Cadangan Otomatis Sebelum Reset DB (${todayWIB()})`,
        stateData: remoteState,
        actor: auth.user,
      }).catch(() => {});
    } else if (remoteState && remoteCount > 0) {
      // AUTO-BACKUP DAILY (1x per WIB day)
      const dailyKey = `__snap_daily_${todayWIB()}`;
      const existingDaily = await fetchRow(sbUrl, sbSecret, dailyKey);
      if (!existingDaily) {
        await writeSnapshot(sbUrl, sbSecret, {
          key: dailyKey,
          kind: 'DAILY',
          label: `Backup Otomatis Harian (${todayWIB()})`,
          stateData: remoteState,
          actor: auth.user,
        }).catch(() => {});
      }

      // AUTO-BACKUP ROLLING whenever record count changes (or >= 15 min since last auto snap)
      const shouldAutoSnap =
        remoteCount !== localCount ||
        !remoteState._lastAutoSnapAt ||
        Date.now() - new Date(remoteState._lastAutoSnapAt).getTime() >= 15 * 60 * 1000;
      if (shouldAutoSnap) {
        await writeSnapshot(sbUrl, sbSecret, {
          key: `__snap_auto_${snapTimestampId()}`,
          kind: 'AUTO',
          label: `Cadangan Otomatis (Rev #${remoteRevision || 1})`,
          stateData: remoteState,
          actor: auth.user,
        }).catch(() => {});
        incomingState._lastAutoSnapAt = new Date().toISOString();
        await pruneOldSnapshots(sbUrl, sbSecret);
      }
    }

    const nextRevision = Math.max(remoteRevision, expectedRevision || 0, Number(incomingState.syncRevision || 0)) + 1;
    const now = new Date().toISOString();
    incomingState.syncRevision = nextRevision;

    await upsertRow(sbUrl, sbSecret, {
      workspaceKey: WORKSPACE_KEY,
      businessName: incomingState.business?.name || 'iStock Store',
      schemaVersion: incomingState.schemaVersion || 4,
      stateJson: incomingState,
      updatedBy: auth.user.id,
      updatedAt: now,
    });

    // Also keep today's daily backup updated if DB just went from empty -> non-empty
    if (localCount > 0) {
      const dailyKey = `__snap_daily_${todayWIB()}`;
      const existingDaily = await fetchRow(sbUrl, sbSecret, dailyKey);
      if (!existingDaily) {
        await writeSnapshot(sbUrl, sbSecret, {
          key: dailyKey,
          kind: 'DAILY',
          label: `Backup Otomatis Harian (${todayWIB()})`,
          stateData: incomingState,
          actor: auth.user,
        }).catch(() => {});
      }
    }

    // Mirror live state to all 22 relational Supabase SQL tables (non-blocking via waitUntil on Workers)
    const relSyncPromise = syncStateToRelationalTables(sbUrl, sbSecret, incomingState).catch(() => {});
    if (typeof waitUntil === 'function') {
      waitUntil(relSyncPromise);
    } else {
      await relSyncPromise;
    }

    return {
      status: 200,
      data: {
        ok: true,
        syncRevision: nextRevision,
        updatedAt: now,
      },
    };
  }

  // 2. List Cloud Backup Snapshots (Master only)
  if (method === 'GET' && urlPath === '/api/supabase/backups') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const [defaultRow, snapRows] = await Promise.all([
      fetchRow(sbUrl, sbSecret, WORKSPACE_KEY),
      listSnapshotMetaRows(sbUrl, sbSecret),
    ]);

    const currentState = defaultRow?.state_json || null;
    const snapshots = snapRows.map(formatSnapshotRecord);

    return {
      status: 200,
      data: {
        ok: true,
        current: currentState
          ? {
              syncRevision: Number(currentState.syncRevision || 0),
              updatedAt: defaultRow.updated_at,
              summary: summarizeState(currentState),
            }
          : null,
        snapshots,
      },
    };
  }

  // 3. Create Manual Cloud Backup Snapshot Now (Master only)
  if (method === 'POST' && urlPath === '/api/supabase/backups/create') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const label = String(body?.label || '').trim().slice(0, 120) || `Backup Manual (${todayWIB()})`;
    const providedState = body?.state && body.state.business ? body.state : null;
    const defaultRow = await fetchRow(sbUrl, sbSecret, WORKSPACE_KEY);
    const stateToSave = providedState || defaultRow?.state_json;

    if (!stateToSave) {
      return { status: 400, data: { error: 'Belum ada data database untuk di-backup.' } };
    }

    const snapKey = `__snap_manual_${snapTimestampId()}`;
    const saved = await writeSnapshot(sbUrl, sbSecret, {
      key: snapKey,
      kind: 'MANUAL',
      label,
      stateData: stateToSave,
      actor: auth.user,
    });

    return {
      status: 200,
      data: {
        ok: true,
        snapshot: saved,
        message: `Backup cloud "${label}" berhasil disimpan di Supabase.`,
      },
    };
  }

  // 4. Download Specific Cloud Backup Snapshot as JSON (Master only)
  if (method === 'GET' && urlPath === '/api/supabase/backups/download') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const key = String(query?.get?.('key') || '').trim();
    if (!key || !key.startsWith(SNAP_PREFIX)) {
      return { status: 400, data: { error: 'Kunci snapshot backup tidak valid.' } };
    }

    const row = await fetchRow(sbUrl, sbSecret, key);
    const data = extractSnapshotData(row);
    if (!data) {
      return { status: 404, data: { error: 'Snapshot backup tidak ditemukan.' } };
    }

    return {
      status: 200,
      data: {
        ok: true,
        meta: formatSnapshotRecord(row),
        backupPayload: {
          exportedAt: new Date().toISOString(),
          version: data.schemaVersion || 4,
          sourceSnapshot: key,
          data,
        },
      },
    };
  }

  // 5. Restore Cloud Backup Snapshot (Master only; ALWAYS saves pre-restore safety snapshot first!)
  if (method === 'POST' && urlPath === '/api/supabase/backups/restore') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const key = String(body?.key || '').trim();
    if (!key || !key.startsWith(SNAP_PREFIX)) {
      return { status: 400, data: { error: 'Kunci snapshot backup tidak valid.' } };
    }

    const snapRow = await fetchRow(sbUrl, sbSecret, key);
    const restoredData = extractSnapshotData(snapRow);
    if (!restoredData || !restoredData.business || !Array.isArray(restoredData.journalEntries)) {
      return { status: 404, data: { error: 'Data snapshot tidak ditemukan atau tidak valid.' } };
    }

    const currentRow = await fetchRow(sbUrl, sbSecret, WORKSPACE_KEY);
    const currentState = currentRow?.state_json || null;
    const currentRev = Number(currentState?.syncRevision || 0);

    // Always preserve current state before restoring so restore itself is 100% reversible!
    if (currentState) {
      await writeSnapshot(sbUrl, sbSecret, {
        key: `__snap_prerestore_${snapTimestampId()}`,
        kind: 'PRE_RESTORE',
        label: `Cadangan Otomatis Sebelum Restore (${todayWIB()})`,
        stateData: currentState,
        actor: auth.user,
      }).catch(() => {});
    }

    const nextRevision = Math.max(currentRev, Number(restoredData.syncRevision || 0)) + 1;
    restoredData.syncRevision = nextRevision;
    delete restoredData.isUnhydratedTemplate;
    restoredData._allowMasterReset = true;
    const now = new Date().toISOString();

    await upsertRow(sbUrl, sbSecret, {
      workspaceKey: WORKSPACE_KEY,
      businessName: restoredData.business?.name || 'iStock Store',
      schemaVersion: restoredData.schemaVersion || 4,
      stateJson: restoredData,
      updatedBy: auth.user.id,
      updatedAt: now,
    });

    const relRestorePromise = syncStateToRelationalTables(sbUrl, sbSecret, restoredData).catch(() => {});
    if (typeof waitUntil === 'function') {
      waitUntil(relRestorePromise);
    } else {
      await relRestorePromise;
    }

    return {
      status: 200,
      data: {
        ok: true,
        syncRevision: nextRevision,
        updatedAt: now,
        restoredState: restoredData,
        message: 'Database berhasil dipulihkan dari snapshot cloud! Versi sebelumnya juga otomatis dicadangkan.',
      },
    };
  }

  // 6. Delete a Manual/Old Snapshot (Master only)
  if (method === 'POST' && urlPath === '/api/supabase/backups/delete') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const key = String(body?.key || '').trim();
    if (!key || !key.startsWith(SNAP_PREFIX)) {
      return { status: 400, data: { error: 'Kunci snapshot backup tidak valid.' } };
    }

    await deleteRow(sbUrl, sbSecret, key);
    return { status: 200, data: { ok: true } };
  }

  return null;
}
