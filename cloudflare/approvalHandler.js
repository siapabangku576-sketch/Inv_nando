// Shared Server-Side Master Approval Handler for both Cloudflare Worker & local server.mjs
// Handles:
// - GET  /api/auth/public-policy
// - POST /api/auth/request-registration
// - POST /api/auth/request-password-change
// - GET  /api/supabase/approvals           (Master Bearer token required)
// - POST /api/supabase/approval-policy     (Master Bearer token required)
// - POST /api/supabase/approvals/review    (Master Bearer token required)

const APPROVALS_WORKSPACE_KEY = '__auth_approvals__';

function defaultApprovalStore() {
  return {
    policy: {
      registrationEnabled: true,
      requirePasswordApproval: true,
      updatedAt: null,
      updatedBy: '',
    },
    requests: [],
  };
}

function sanitizeRequest(r) {
  if (!r) return null;
  const { requestedPassword, ...rest } = r;
  return {
    ...rest,
    hasPassword: Boolean(requestedPassword),
  };
}

function adminHeaders(sbSecret) {
  return {
    apikey: sbSecret,
    Authorization: `Bearer ${sbSecret}`,
    'Content-Type': 'application/json',
  };
}

async function listAuthUsers(sbUrl, sbSecret) {
  const r = await fetch(`${sbUrl}/auth/v1/admin/users?page=1&per_page=500`, {
    headers: adminHeaders(sbSecret),
  });
  if (!r.ok) return [];
  const json = await r.json().catch(() => ({}));
  return Array.isArray(json.users) ? json.users : [];
}

async function findAuthUserByEmail(sbUrl, sbSecret, email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return null;
  const users = await listAuthUsers(sbUrl, sbSecret);
  return users.find((u) => String(u.email || '').toLowerCase() === clean) || null;
}

export async function verifyCaller(authHeader, sbUrl, sbPub, sbSecret) {
  const raw = String(authHeader || '').trim();
  const match = raw.match(/^Bearer\s+(.+)$/i);
  if (!match) return { ok: false, status: 401, error: 'Sesi login Master diperlukan.' };
  const token = match[1].trim();
  if (!token) return { ok: false, status: 401, error: 'Token sesi tidak valid.' };

  const userRes = await fetch(`${sbUrl}/auth/v1/user`, {
    headers: {
      apikey: sbPub || sbSecret,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'Sesi login telah berakhir. Silakan login ulang.' };
  }
  const authUser = await userRes.json().catch(() => null);
  if (!authUser?.id) {
    return { ok: false, status: 401, error: 'Identitas akun tidak ditemukan.' };
  }

  // Check role from app_user_profiles first, then fallback to auth user_metadata
  let role = authUser.user_metadata?.role === 'owner' ? 'owner' : 'staff';
  let displayName = authUser.user_metadata?.display_name || authUser.email || 'Pengguna';
  try {
    const profRes = await fetch(
      `${sbUrl}/rest/v1/app_user_profiles?id=eq.${encodeURIComponent(authUser.id)}&select=role,display_name&limit=1`,
      { headers: adminHeaders(sbSecret) }
    );
    if (profRes.ok) {
      const rows = await profRes.json().catch(() => []);
      if (Array.isArray(rows) && rows[0]) {
        role = rows[0].role === 'owner' ? 'owner' : 'staff';
        if (rows[0].display_name) displayName = rows[0].display_name;
      }
    }
  } catch {
    // keep metadata role
  }

  return {
    ok: true,
    user: {
      id: authUser.id,
      email: String(authUser.email || '').toLowerCase(),
      displayName,
      role,
    },
  };
}

export async function verifyMaster(authHeader, sbUrl, sbPub, sbSecret) {
  const caller = await verifyCaller(authHeader, sbUrl, sbPub, sbSecret);
  if (!caller.ok) return caller;
  if (caller.user.role !== 'owner') {
    return { ok: false, status: 403, error: 'Hanya akun Master yang berwenang mengatur persetujuan akun.' };
  }
  return caller;
}

async function loadApprovalStore(sbUrl, sbSecret) {
  const res = await fetch(
    `${sbUrl}/rest/v1/istock_cloud_state?workspace_key=eq.${APPROVALS_WORKSPACE_KEY}&select=state_json&limit=1`,
    { headers: adminHeaders(sbSecret) }
  );
  if (!res.ok) return defaultApprovalStore();
  const rows = await res.json().catch(() => []);
  const raw = Array.isArray(rows) && rows[0]?.state_json ? rows[0].state_json : null;
  if (!raw || typeof raw !== 'object') return defaultApprovalStore();
  const def = defaultApprovalStore();
  return {
    policy: {
      ...def.policy,
      ...(raw.policy || {}),
      registrationEnabled:
        raw.policy && typeof raw.policy.registrationEnabled === 'boolean'
          ? raw.policy.registrationEnabled
          : def.policy.registrationEnabled,
      requirePasswordApproval:
        raw.policy && typeof raw.policy.requirePasswordApproval === 'boolean'
          ? raw.policy.requirePasswordApproval
          : def.policy.requirePasswordApproval,
    },
    requests: Array.isArray(raw.requests) ? raw.requests : [],
  };
}

async function saveApprovalStore(sbUrl, sbSecret, store, updatedBy = null) {
  const payload = {
    workspace_key: APPROVALS_WORKSPACE_KEY,
    business_name: 'iStock Approvals',
    schema_version: 4,
    state_json: store,
    updated_by: updatedBy || null,
    updated_at: new Date().toISOString(),
  };
  const res = await fetch(`${sbUrl}/rest/v1/istock_cloud_state?on_conflict=workspace_key`, {
    method: 'POST',
    headers: {
      ...adminHeaders(sbSecret),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Gagal menyimpan data persetujuan ke server (${res.status}): ${txt}`);
  }
}

async function mirrorPolicyToRelational(sbUrl, sbSecret, policy, masterUser = null) {
  try {
    await fetch(`${sbUrl}/rest/v1/account_approval_settings?on_conflict=policy_key`, {
      method: 'POST',
      headers: {
        ...adminHeaders(sbSecret),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        policy_key: 'default',
        registration_enabled: Boolean(policy.registrationEnabled),
        require_password_approval: Boolean(policy.requirePasswordApproval),
        updated_by: masterUser?.id || null,
        updated_by_name: masterUser?.displayName || policy.updatedBy || '',
        updated_at: policy.updatedAt || new Date().toISOString(),
      }),
    });
  } catch {
    // Optional mirror; table may not exist yet before user runs SQL
  }
}

async function mirrorRequestToRelational(sbUrl, sbSecret, req) {
  try {
    await fetch(`${sbUrl}/rest/v1/account_requests?on_conflict=id`, {
      method: 'POST',
      headers: {
        ...adminHeaders(sbSecret),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        id: req.id,
        request_type: req.type,
        status: req.status,
        display_name: req.displayName || '',
        email: req.email || '',
        reason: req.reason || '',
        source: req.source || 'login',
        assigned_role: req.assignedRole === 'owner' ? 'owner' : 'staff',
        assigned_store_ids: Array.isArray(req.assignedStoreIds) ? req.assignedStoreIds : [],
        reviewed_by: req.reviewedBy || null,
        reviewed_by_name: req.reviewedByName || '',
        review_note: req.reviewNote || '',
        created_at: req.createdAt || new Date().toISOString(),
        reviewed_at: req.reviewedAt || null,
      }),
    });
  } catch {
    // Optional mirror; table may not exist yet before user runs SQL
  }
}

export async function handleApprovalApi({ method, urlPath, authHeader = '', body = null, sbUrl, sbPub, sbSecret }) {
  // 1. Public Policy (safe for login screen — returns ON/OFF booleans + non-sensitive cloud readiness indicator)
  if (method === 'GET' && urlPath === '/api/auth/public-policy') {
    const [store, defaultMetaRes] = await Promise.all([
      loadApprovalStore(sbUrl, sbSecret),
      fetch(
        `${sbUrl}/rest/v1/istock_cloud_state?workspace_key=eq.default&select=business_name,updated_at,state_json->syncRevision&limit=1`,
        { headers: adminHeaders(sbSecret) }
      ).catch(() => null),
    ]);
    let businessName = '';
    let hasCloudData = false;
    let cloudRevision = 0;
    let cloudUpdatedAt = null;
    if (defaultMetaRes && defaultMetaRes.ok) {
      const rows = await defaultMetaRes.json().catch(() => []);
      if (Array.isArray(rows) && rows[0]) {
        hasCloudData = true;
        businessName = String(rows[0].business_name || '').trim();
        cloudUpdatedAt = rows[0].updated_at || null;
        cloudRevision = Number(rows[0].syncRevision || 0);
      }
    }
    return {
      status: 200,
      data: {
        ok: true,
        registrationEnabled: Boolean(store.policy.registrationEnabled),
        requirePasswordApproval: Boolean(store.policy.requirePasswordApproval),
        hasCloudData,
        businessName,
        cloudRevision,
        cloudUpdatedAt,
      },
    };
  }

  // 2. Public Registration Request (subject to Master ON/OFF & Master approval)
  if (method === 'POST' && urlPath === '/api/auth/request-registration') {
    const store = await loadApprovalStore(sbUrl, sbSecret);
    if (!store.policy.registrationEnabled) {
      return {
        status: 403,
        data: { error: 'Pendaftaran akun baru sedang ditutup oleh Master. Silakan hubungi Master.' },
      };
    }

    const displayName = String(body?.displayName || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const reason = String(body?.reason || '').trim().slice(0, 300);

    if (displayName.length < 2) {
      return { status: 400, data: { error: 'Nama lengkap minimal 2 karakter.' } };
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { status: 400, data: { error: 'Format alamat email tidak valid.' } };
    }
    if (password.length < 6) {
      return { status: 400, data: { error: 'Password minimal harus terdiri dari 6 karakter.' } };
    }

    const existingAuth = await findAuthUserByEmail(sbUrl, sbSecret, email);
    if (existingAuth) {
      return { status: 409, data: { error: 'Email ini sudah terdaftar di sistem. Silakan langsung login.' } };
    }

    const dupPending = store.requests.find(
      (r) => r.type === 'REGISTER' && r.status === 'PENDING' && String(r.email || '').toLowerCase() === email
    );
    if (dupPending) {
      return {
        status: 409,
        data: { error: 'Pengajuan akun untuk email ini sudah dikirim dan sedang menunggu persetujuan Master.' },
      };
    }

    const reqItem = {
      id: `req_${crypto.randomUUID()}`,
      type: 'REGISTER',
      status: 'PENDING',
      displayName,
      email,
      requestedPassword: password,
      reason,
      source: 'login',
      assignedRole: 'staff',
      assignedStoreIds: [],
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      reviewedBy: null,
      reviewedByName: '',
      reviewNote: '',
    };

    store.requests.unshift(reqItem);
    store.requests = store.requests.slice(0, 200);
    await saveApprovalStore(sbUrl, sbSecret, store);
    await mirrorRequestToRelational(sbUrl, sbSecret, reqItem);

    return {
      status: 200,
      data: {
        ok: true,
        pending: true,
        requestId: reqItem.id,
        message: 'Pengajuan akun berhasil dikirim! Akun akan aktif setelah disetujui oleh Master.',
      },
    };
  }

  // 3. Password Change / Forgot Password Request (subject to Master approval toggle)
  if (method === 'POST' && urlPath === '/api/auth/request-password-change') {
    const email = String(body?.email || '').trim().toLowerCase();
    const newPassword = String(body?.newPassword || '').trim();
    const reason = String(body?.reason || '').trim().slice(0, 300);
    const source = body?.source === 'profile' ? 'profile' : 'login';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { status: 400, data: { error: 'Masukkan alamat email akun yang valid.' } };
    }
    if (newPassword.length < 6) {
      return { status: 400, data: { error: 'Password baru minimal harus terdiri dari 6 karakter.' } };
    }

    const targetAuth = await findAuthUserByEmail(sbUrl, sbSecret, email);
    if (!targetAuth) {
      return { status: 404, data: { error: 'Email akun tidak ditemukan di sistem.' } };
    }

    const store = await loadApprovalStore(sbUrl, sbSecret);

    // Security guard: ONLY an already-authenticated user changing their OWN password can apply immediately!
    // Unauthenticated "Lupa Password" from the login page MUST ALWAYS go through Master approval so no attacker can hijack any account.
    let isAuthenticatedSelf = false;
    let isMasterSelf = false;
    if (authHeader) {
      const caller = await verifyCaller(authHeader, sbUrl, sbPub, sbSecret);
      if (caller.ok && caller.user.email === email) {
        isAuthenticatedSelf = true;
        if (caller.user.role === 'owner') isMasterSelf = true;
      }
    }

    if (isMasterSelf || (isAuthenticatedSelf && !store.policy.requirePasswordApproval)) {
      const updRes = await fetch(`${sbUrl}/auth/v1/admin/users/${targetAuth.id}`, {
        method: 'PUT',
        headers: adminHeaders(sbSecret),
        body: JSON.stringify({ password: newPassword, email_confirm: true }),
      });
      const updated = await updRes.json().catch(() => ({}));
      if (!updRes.ok) {
        return {
          status: updRes.status,
          data: { error: updated.msg || updated.message || 'Gagal memperbarui password akun.' },
        };
      }
      return {
        status: 200,
        data: {
          ok: true,
          pending: false,
          message: 'Password akun berhasil diperbarui.',
        },
      };
    }

    // Queue password change request for Master approval
    const targetName =
      targetAuth.user_metadata?.display_name || String(body?.displayName || '').trim() || email.split('@')[0];
    const existingPending = store.requests.find(
      (r) => r.type === 'PASSWORD_CHANGE' && r.status === 'PENDING' && String(r.email || '').toLowerCase() === email
    );

    let reqItem;
    if (existingPending) {
      existingPending.requestedPassword = newPassword;
      existingPending.reason = reason || existingPending.reason;
      existingPending.source = source;
      existingPending.displayName = targetName;
      existingPending.createdAt = new Date().toISOString();
      reqItem = existingPending;
    } else {
      reqItem = {
        id: `req_${crypto.randomUUID()}`,
        type: 'PASSWORD_CHANGE',
        status: 'PENDING',
        displayName: targetName,
        email,
        requestedPassword: newPassword,
        reason,
        source,
        assignedRole: targetAuth.user_metadata?.role === 'owner' ? 'owner' : 'staff',
        assignedStoreIds: [],
        createdAt: new Date().toISOString(),
        reviewedAt: null,
        reviewedBy: null,
        reviewedByName: '',
        reviewNote: '',
      };
      store.requests.unshift(reqItem);
      store.requests = store.requests.slice(0, 200);
    }

    await saveApprovalStore(sbUrl, sbSecret, store);
    await mirrorRequestToRelational(sbUrl, sbSecret, reqItem);

    return {
      status: 200,
      data: {
        ok: true,
        pending: true,
        requestId: reqItem.id,
        message: 'Pengajuan ganti password berhasil dikirim! Password baru akan aktif setelah disetujui oleh Master.',
      },
    };
  }

  // 4. Master Fetch Approval Settings & Requests
  if (method === 'GET' && urlPath === '/api/supabase/approvals') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const store = await loadApprovalStore(sbUrl, sbSecret);
    const sanitized = store.requests.map(sanitizeRequest);
    const pendingCount = sanitized.filter((r) => r.status === 'PENDING').length;

    return {
      status: 200,
      data: {
        ok: true,
        policy: store.policy,
        pendingCount,
        requests: sanitized,
      },
    };
  }

  // 5. Master Toggle Approval Policy ON/OFF
  if (method === 'POST' && urlPath === '/api/supabase/approval-policy') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const store = await loadApprovalStore(sbUrl, sbSecret);
    if (typeof body?.registrationEnabled === 'boolean') {
      store.policy.registrationEnabled = body.registrationEnabled;
    }
    if (typeof body?.requirePasswordApproval === 'boolean') {
      store.policy.requirePasswordApproval = body.requirePasswordApproval;
    }
    store.policy.updatedAt = new Date().toISOString();
    store.policy.updatedBy = auth.user.displayName;

    await saveApprovalStore(sbUrl, sbSecret, store, auth.user.id);
    await mirrorPolicyToRelational(sbUrl, sbSecret, store.policy, auth.user);

    return {
      status: 200,
      data: {
        ok: true,
        policy: store.policy,
      },
    };
  }

  // 6. Master Approve / Reject Request
  if (method === 'POST' && urlPath === '/api/supabase/approvals/review') {
    const auth = await verifyMaster(authHeader, sbUrl, sbPub, sbSecret);
    if (!auth.ok) return { status: auth.status, data: { error: auth.error } };

    const reqId = String(body?.id || '').trim();
    const action = String(body?.action || '').trim().toUpperCase();
    const reviewNote = String(body?.reviewNote || '').trim().slice(0, 300);

    if (!reqId || (action !== 'APPROVE' && action !== 'REJECT')) {
      return { status: 400, data: { error: 'ID pengajuan dan aksi (APPROVE/REJECT) wajib diisi.' } };
    }

    const store = await loadApprovalStore(sbUrl, sbSecret);
    const reqItem = store.requests.find((r) => r.id === reqId);
    if (!reqItem) {
      return { status: 404, data: { error: 'Data pengajuan tidak ditemukan.' } };
    }
    if (reqItem.status !== 'PENDING') {
      return { status: 400, data: { error: `Pengajuan ini sudah diproses sebelumnya (${reqItem.status}).` } };
    }

    const now = new Date().toISOString();

    if (action === 'REJECT') {
      reqItem.status = 'REJECTED';
      reqItem.requestedPassword = '';
      reqItem.reviewedAt = now;
      reqItem.reviewedBy = auth.user.id;
      reqItem.reviewedByName = auth.user.displayName;
      reqItem.reviewNote = reviewNote;

      await saveApprovalStore(sbUrl, sbSecret, store, auth.user.id);
      await mirrorRequestToRelational(sbUrl, sbSecret, reqItem);

      return {
        status: 200,
        data: {
          ok: true,
          request: sanitizeRequest(reqItem),
        },
      };
    }

    // APPROVE flow
    if (reqItem.type === 'REGISTER') {
      const finalName = String(body?.displayName || reqItem.displayName || '').trim() || reqItem.email.split('@')[0];
      const finalRole = body?.role === 'owner' ? 'owner' : 'staff';
      const finalStoreIds = finalRole === 'owner' ? [] : Array.isArray(body?.storeIds) ? body.storeIds : [];
      const finalPassword = String(reqItem.requestedPassword || '').trim();

      if (finalPassword.length < 6) {
        return { status: 400, data: { error: 'Password pengajuan tidak tersedia atau terlalu pendek.' } };
      }

      const existing = await findAuthUserByEmail(sbUrl, sbSecret, reqItem.email);
      let authUserId = existing?.id || '';

      if (existing) {
        const updRes = await fetch(`${sbUrl}/auth/v1/admin/users/${existing.id}`, {
          method: 'PUT',
          headers: adminHeaders(sbSecret),
          body: JSON.stringify({
            password: finalPassword,
            email_confirm: true,
            user_metadata: { display_name: finalName, role: finalRole, store_ids: finalStoreIds },
          }),
        });
        const updJson = await updRes.json().catch(() => ({}));
        if (!updRes.ok) {
          return {
            status: updRes.status,
            data: { error: updJson.msg || updJson.message || 'Gagal mengaktifkan akun di Supabase Auth.' },
          };
        }
        authUserId = updJson.id || existing.id;
      } else {
        const createRes = await fetch(`${sbUrl}/auth/v1/admin/users`, {
          method: 'POST',
          headers: adminHeaders(sbSecret),
          body: JSON.stringify({
            email: reqItem.email,
            password: finalPassword,
            email_confirm: true,
            user_metadata: { display_name: finalName, role: finalRole, store_ids: finalStoreIds },
          }),
        });
        const created = await createRes.json().catch(() => ({}));
        if (!createRes.ok) {
          return {
            status: createRes.status,
            data: { error: created.msg || created.message || 'Gagal membuat akun di Supabase Auth.' },
          };
        }
        authUserId = created.id;
      }

      reqItem.status = 'APPROVED';
      reqItem.displayName = finalName;
      reqItem.assignedRole = finalRole;
      reqItem.assignedStoreIds = finalStoreIds;
      reqItem.requestedPassword = '';
      reqItem.reviewedAt = now;
      reqItem.reviewedBy = auth.user.id;
      reqItem.reviewedByName = auth.user.displayName;
      reqItem.reviewNote = reviewNote;

      await saveApprovalStore(sbUrl, sbSecret, store, auth.user.id);
      await mirrorRequestToRelational(sbUrl, sbSecret, reqItem);

      return {
        status: 200,
        data: {
          ok: true,
          request: sanitizeRequest(reqItem),
          createdUser: {
            id: authUserId,
            email: reqItem.email,
            displayName: finalName,
            role: finalRole,
            storeIds: finalStoreIds,
          },
        },
      };
    }

    if (reqItem.type === 'PASSWORD_CHANGE') {
      const finalPassword = String(reqItem.requestedPassword || '').trim();
      if (finalPassword.length < 6) {
        return { status: 400, data: { error: 'Password baru pada pengajuan tidak tersedia atau terlalu pendek.' } };
      }

      const targetAuth = await findAuthUserByEmail(sbUrl, sbSecret, reqItem.email);
      if (!targetAuth) {
        return { status: 404, data: { error: 'Akun pengguna tidak ditemukan di Supabase Auth.' } };
      }

      const updRes = await fetch(`${sbUrl}/auth/v1/admin/users/${targetAuth.id}`, {
        method: 'PUT',
        headers: adminHeaders(sbSecret),
        body: JSON.stringify({ password: finalPassword, email_confirm: true }),
      });
      const updated = await updRes.json().catch(() => ({}));
      if (!updRes.ok) {
        return {
          status: updRes.status,
          data: { error: updated.msg || updated.message || 'Gagal menerapkan password baru ke Supabase Auth.' },
        };
      }

      reqItem.status = 'APPROVED';
      reqItem.requestedPassword = '';
      reqItem.reviewedAt = now;
      reqItem.reviewedBy = auth.user.id;
      reqItem.reviewedByName = auth.user.displayName;
      reqItem.reviewNote = reviewNote;

      await saveApprovalStore(sbUrl, sbSecret, store, auth.user.id);
      await mirrorRequestToRelational(sbUrl, sbSecret, reqItem);

      return {
        status: 200,
        data: {
          ok: true,
          request: sanitizeRequest(reqItem),
          updatedEmail: reqItem.email,
        },
      };
    }

    return { status: 400, data: { error: 'Jenis pengajuan tidak dikenali.' } };
  }

  return null;
}
