import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBackupSyncApi } from '../cloudflare/backupHandler.js';

function makePopulatedState({ bizId = 'biz_live_prod', rev = 15, unitCount = 59, saleCount = 27 } = {}) {
  return {
    schemaVersion: 4,
    syncRevision: rev,
    business: { id: bizId, name: 'iPhone Home' },
    stores: [{ id: 'str_1', name: 'Pusat', code: 'PST', isActive: true }],
    inventoryUnits: Array.from({ length: unitCount }, (_, i) => ({ id: `unit_${i + 1}`, imei: `100000000000${i}` })),
    sales: Array.from({ length: saleCount }, (_, i) => ({ id: `sale_${i + 1}`, totalAmount: 1000000 })),
    payments: [],
    expenses: [],
    transfers: [],
    capitalTransactions: [],
    stockOpnames: [],
    resellerOrders: [],
    barters: [],
    journalEntries: Array.from({ length: unitCount + saleCount }, (_, i) => ({ id: `jrn_${i + 1}` })),
    auditLogs: [],
  };
}

function withMockSupabase(initialRows = {}) {
  const rows = new Map(Object.entries(initialRows));
  const origFetch = globalThis.fetch;

  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const method = (opts.method || 'GET').toUpperCase();

    // Auth verifyCaller
    if (u.includes('/auth/v1/user')) {
      return new Response(
        JSON.stringify({ id: 'owner-uuid-1', email: 'master@iphonehome.store', user_metadata: { role: 'owner', display_name: 'Master' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/app_user_profiles')) {
      return new Response(
        JSON.stringify([{ id: 'owner-uuid-1', email: 'master@iphonehome.store', display_name: 'Master', role: 'owner', is_active: true }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/istock_cloud_state')) {
      if (method === 'GET') {
        const m = u.match(/workspace_key=eq\.([^&]+)/);
        if (m) {
          const key = decodeURIComponent(m[1]);
          const row = rows.get(key);
          return new Response(JSON.stringify(row ? [row] : []), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(JSON.stringify([...rows.values()]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (method === 'POST') {
        const body = JSON.parse(opts.body || '{}');
        rows.set(body.workspace_key, body);
        return new Response('', { status: 201 });
      }
      if (method === 'DELETE') {
        const m = u.match(/workspace_key=eq\.([^&]+)/);
        if (m) rows.delete(decodeURIComponent(m[1]));
        return new Response('', { status: 204 });
      }
    }
    // Any relational sync calls -> succeed silently in mock
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  return {
    rows,
    restore() {
      globalThis.fetch = origFetch;
    },
  };
}

const CALL_BASE = {
  method: 'POST',
  urlPath: '/api/supabase/sync-push',
  authHeader: 'Bearer mock-jwt',
  sbUrl: 'https://mock.supabase.co',
  sbPub: 'sb_publishable_mock',
  sbSecret: 'sb_secret_mock',
};

test('New-device wipe protections in handleBackupSyncApi', async (t) => {
  await t.test('1. Blocks unhydrated new-device empty template (even from Owner)', async () => {
    const live = makePopulatedState();
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const freshDevice = makePopulatedState({ bizId: 'biz_unhydrated_abc', rev: 0, unitCount: 0, saleCount: 0 });
      freshDevice.isUnhydratedTemplate = true;

      const res = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: freshDevice, expectedRevision: null, allowEmptyOverwrite: true },
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'UNHYDRATED_TEMPLATE');
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 59);
    } finally {
      mock.restore();
    }
  });

  await t.test('2. Blocks unhydrated new device even if user added 1 item (expectedRevision: null)', async () => {
    const live = makePopulatedState();
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const newDeviceWith1Unit = makePopulatedState({ bizId: 'biz_new_device', rev: 0, unitCount: 1, saleCount: 0 });
      const res = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: newDeviceWith1Unit, expectedRevision: null, explicitMutation: true },
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'UNHYDRATED_CLIENT');
      assert.equal(res.data.remoteState.inventoryUnits.length, 59);
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 59);
    } finally {
      mock.restore();
    }
  });

  await t.test('3. Blocks initialSeedOnly when cloud default already exists', async () => {
    const live = makePopulatedState();
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const emptySeed = makePopulatedState({ bizId: 'biz_new', rev: 0, unitCount: 0, saleCount: 0 });
      const res = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: emptySeed, expectedRevision: null, initialSeedOnly: true },
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'INITIAL_SEED_CONFLICT');
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 59);
    } finally {
      mock.restore();
    }
  });

  await t.test('4. Blocks workspace ID mismatch even with matching revision', async () => {
    const live = makePopulatedState({ bizId: 'biz_live_prod', rev: 15 });
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const alien = makePopulatedState({ bizId: 'biz_other_device', rev: 15, unitCount: 59, saleCount: 27 });
      const res = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: alien, expectedRevision: 15, explicitMutation: true },
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'WORKSPACE_MISMATCH');
      assert.equal(mock.rows.get('default').state_json.business.id, 'biz_live_prod');
    } finally {
      mock.restore();
    }
  });

  await t.test('5. Blocks sudden massive drop in operational records (59 -> 5 units)', async () => {
    const live = makePopulatedState({ bizId: 'biz_live_prod', rev: 15, unitCount: 59, saleCount: 27 });
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const dropped = makePopulatedState({ bizId: 'biz_live_prod', rev: 15, unitCount: 5, saleCount: 2 });
      const res = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: dropped, expectedRevision: 15, explicitMutation: true },
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'BLOCKED_MASS_DROP');
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 59);
    } finally {
      mock.restore();
    }
  });

  await t.test('6. Allows legitimate synced user CRUD (+1 unit and -1 unit) and saves auto-backup', async () => {
    const live = makePopulatedState({ bizId: 'biz_live_prod', rev: 15, unitCount: 59, saleCount: 27 });
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const added = makePopulatedState({ bizId: 'biz_live_prod', rev: 15, unitCount: 60, saleCount: 27 });
      const res1 = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: added, expectedRevision: 15, explicitMutation: true },
      });
      assert.equal(res1.status, 200);
      assert.equal(res1.data.syncRevision, 16);
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 60);

      const deleted1 = makePopulatedState({ bizId: 'biz_live_prod', rev: 16, unitCount: 59, saleCount: 27 });
      const res2 = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: deleted1, expectedRevision: 16, explicitMutation: true },
      });
      assert.equal(res2.status, 200);
      assert.equal(res2.data.syncRevision, 17);
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 59);
    } finally {
      mock.restore();
    }
  });

  await t.test('7. Blocks empty overwrite without explicitResetConfirm even if allowEmptyOverwrite=true', async () => {
    const live = makePopulatedState({ bizId: 'biz_live_prod', rev: 15, unitCount: 59, saleCount: 27 });
    const mock = withMockSupabase({
      default: { workspace_key: 'default', state_json: live, updated_by: 'owner-uuid-1', updated_at: '2026-12-16T15:00:00Z' },
    });
    try {
      const empty = makePopulatedState({ bizId: 'biz_live_prod', rev: 15, unitCount: 0, saleCount: 0 });
      const res = await handleBackupSyncApi({
        ...CALL_BASE,
        body: { state: empty, expectedRevision: 15, allowEmptyOverwrite: true },
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'BLOCKED_EMPTY_OVERWRITE');
      assert.equal(mock.rows.get('default').state_json.inventoryUnits.length, 59);
    } finally {
      mock.restore();
    }
  });
});
