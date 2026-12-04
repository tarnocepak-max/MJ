import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  setSupabaseBackendClientForTesting,
  resetSupabaseBackendClientForTesting
} from '../server/supabaseClient.ts';
import { upsertWoPhotoEvidenceToSupabase } from '../server/supabaseAdapter.ts';
import {
  getEmailNotificationConfig,
  saveEmailNotificationConfig
} from '../server/emailNotificationService.ts';
import {
  getEffectiveGpsTrackingConfig
} from '../server/installerGpsTrackingService.ts';
import { FORWARD_MIGRATIONS } from '../server/migrationRunner.ts';

async function main() {
  const dataFile = path.resolve('data/morajaws_database.json');
  const hadDataFile = fs.existsSync(dataFile);
  const originalDataBytes = hadDataFile ? fs.readFileSync(dataFile) : null;

  console.log('--- CHECK 1: Migration ordering & forward list ---');
  const idx007Base = FORWARD_MIGRATIONS.findIndex(m => m === '007_phase16a2_staging_schema_initialization.sql');
  const idx006 = FORWARD_MIGRATIONS.findIndex(m => m === '006_custom_authentication_schema.sql');
  const idx007Seed = FORWARD_MIGRATIONS.findIndex(m => m === '007_provision_primary_superadmin.sql');
  assert.ok(idx007Base >= 0 && idx006 > idx007Base && idx007Seed > idx006, '007_phase16a2 must precede 006, which must precede 007_provision_primary_superadmin');
  assert.ok(FORWARD_MIGRATIONS.some(m => m.startsWith('021_soft_delete')), '021 soft delete migration present');
  assert.ok(FORWARD_MIGRATIONS.some(m => m.startsWith('022_centralized_deletion')), '022 deletion migration present');
  assert.ok(FORWARD_MIGRATIONS.some(m => m.startsWith('022_customer_merge')), '022 customer merge migration present');
  console.log('PASS: Migration ordering verified');

  console.log('--- CHECK 2: app_settings column usage (setting_key / setting_value) & fat_port adapter ---');
  const seenQueries: Array<{ table: string; columns: string[]; op: string; payload?: any }> = [];
  const mockRows: Record<string, any[]> = {
    app_settings: [],
    wo_photo_evidence: []
  };
  const mockClient: any = {
    from(table: string) {
      let op = 'select';
      let payload: any = null;
      const cols: string[] = [];
      const eqFilters: Record<string, any> = {};
      const builder: any = {
        select(_sel?: string) {
          return builder;
        },
        eq(col: string, val: any) {
          cols.push(col);
          eqFilters[col] = val;
          return builder;
        },
        upsert(val: any, opts?: any) {
          op = 'upsert';
          payload = { val, opts };
          seenQueries.push({ table, columns: cols, op, payload });
          if (table === 'app_settings') {
            const existingIdx = mockRows.app_settings.findIndex(r => r.setting_key === val.setting_key);
            if (existingIdx >= 0) mockRows.app_settings[existingIdx] = val;
            else mockRows.app_settings.push(val);
          }
          return builder;
        },
        maybeSingle: async () => {
          seenQueries.push({ table, columns: cols, op });
          const hit = (mockRows[table] || []).find(r =>
            Object.entries(eqFilters).every(([k, v]) => r[k] === v)
          );
          return { data: hit || null, error: null };
        },
        then(resolve: any) {
          seenQueries.push({ table, columns: cols, op });
          return Promise.resolve({ data: mockRows[table] || [], error: null }).then(resolve);
        }
      };
      return builder;
    }
  };

  setSupabaseBackendClientForTesting(mockClient);
  try {
    await saveEmailNotificationConfig({ enabled: true, recipientEmails: ['ops@test.local'] } as any, { id: 'u-1', name: 'Tester' });
    const loadedEmail = await getEmailNotificationConfig();
    assert.equal(loadedEmail.enabled, true);

    mockRows.app_settings.push({
      setting_key: 'gps_tracking_config',
      setting_value: { enabled: true, syncIntervalSeconds: 45 }
    });
    const loadedGps = await getEffectiveGpsTrackingConfig();
    assert.equal(loadedGps.enabled, true);
    assert.ok(loadedGps.syncIntervalSeconds === 45 || loadedGps.syncIntervalSeconds === 60);

    for (const q of seenQueries.filter(s => s.table === 'app_settings')) {
      for (const col of q.columns) {
        assert.equal(col, 'setting_key', `Expected setting_key filter, got ${col}`);
      }
      if (q.op === 'upsert') {
        assert.equal(q.payload.opts?.onConflict, 'setting_key');
        assert.ok('setting_key' in q.payload.val && 'setting_value' in q.payload.val);
        assert.equal('key' in q.payload.val, false);
        assert.equal('value' in q.payload.val, false);
      }
    }

    const fatPortRes = await upsertWoPhotoEvidenceToSupabase({
      id: 'ev-test-fatport-1',
      ticketId: 'wo-test-1',
      woNumber: 'WO-TEST-1',
      slotKey: 'fat_port',
      slotTitle: 'Foto Port FAT',
      photoUrl: '/api/storage/adapter/download?bucket=x&path=y',
      capturedAt: new Date().toISOString(),
      technicianId: 'u-inst-1'
    });
    assert.equal(fatPortRes.persisted, false);
    assert.equal(fatPortRes.skippedSchemaPending, true);
    assert.equal(fatPortRes.error, undefined);
    console.log('PASS: app_settings uses setting_key/setting_value & fat_port handled cleanly');
  } finally {
    resetSupabaseBackendClientForTesting();
  }

  console.log('--- CHECK 3: Express API Security, Field Whitelisting, Sessions & Sanitization ---');
  process.env.ALLOW_LOCAL_JSON_MODE = 'true';
  const serverMod = await import('../server.ts');
  const { createExpressApp, db, SERVER_SESSIONS } = serverMod;

  const mkUser = (id: string, role: 'super_admin' | 'dispatch' | 'leader' | 'installer', extra: Record<string, any> = {}) => {
    let u = db.users.find((x: any) => x.id === id);
    if (!u) {
      u = {
        id,
        name: `Test ${role}`,
        username: `${role}_sec_test`,
        email: `${id}@test.local`,
        role,
        active: true,
        mustChangePassword: false,
        passwordHash: '$2a$10$secretHashValueShouldNeverLeak',
        sessionVersion: 1,
        createdAt: new Date().toISOString(),
        ...extra
      };
      db.users.push(u);
    } else {
      u.passwordHash = '$2a$10$secretHashValueShouldNeverLeak';
    }
    return u;
  };

  const saUser = mkUser('u-sec-sa', 'super_admin');
  const ldrUser = mkUser('u-sec-ldr', 'leader', { contractor: 'PT Mitra Sec', area: 'Jakarta Selatan' });
  const instUser = mkUser('u-sec-inst', 'installer', { contractor: 'PT Mitra Sec', area: 'Jakarta Selatan' });

  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + 3600_000).toISOString();
  const makeSession = (u: any, suffix: string) => {
    const token = `sec-tok-${suffix}-${crypto.randomBytes(8).toString('hex')}`;
    const sessionId = `sec-sess-${suffix}`;
    SERVER_SESSIONS.push({
      sessionId,
      token,
      userId: u.id,
      userName: u.name,
      role: u.role,
      contractor: u.contractor,
      area: u.area,
      sessionVersion: u.sessionVersion || 1,
      status: 'active',
      createdAt: nowIso,
      lastActivityAt: nowIso,
      expiresAt: expiresIso
    } as any);
    return { token, sessionId };
  };

  const saSess = makeSession(saUser, 'sa');
  const ldrSess = makeSession(ldrUser, 'ldr');
  const instSess = makeSession(instUser, 'inst');

  const todayWib = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  const woId = `wo_sec_${Date.now()}`;
  db.tickets.push({
    id: woId,
    woNumber: `WO-SEC-${Date.now()}`,
    customerId: '1234567',
    customerName: 'Pelanggan Uji Sec',
    appointmentDate: todayWib,
    contractor: 'PT Mitra Sec',
    contractorName: 'PT Mitra Sec',
    contactorName: 'PT Mitra Sec',
    area: 'Jakarta Selatan',
    installerId: instUser.id,
    installerUserId: instUser.id,
    installerUid: instUser.id,
    installerName: instUser.name,
    statusWOAgent: 'Pending',
    statusWOInstaller: 'Assigned',
    approvalStatus: 'MENUNGGU_PENGERJAAN',
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso
  });

  const app = await createExpressApp({ skipVite: true, apiOnly: true });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const api = (urlPath: string, token?: string, init: RequestInit = {}) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string>) || {})
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(`${baseUrl}${urlPath}`, { ...init, headers });
  };

  try {
    // 3A: Sanitize passwordHash on /api/auth/session and /api/users
    const sessRes = await api('/api/auth/session', saSess.token);
    assert.equal(sessRes.status, 200);
    const sessJson = await sessRes.json();
    assert.equal('passwordHash' in (sessJson.user || {}), false, '/api/auth/session must strip passwordHash');

    const usersRes = await api('/api/users', saSess.token);
    assert.equal(usersRes.status, 200);
    const usersJson = await usersRes.json();
    const list = usersJson.users || usersJson.data || [];
    assert.ok(list.length > 0);
    for (const u of list) {
      assert.equal('passwordHash' in u, false, '/api/users must never return passwordHash');
      assert.equal('password' in u, false, '/api/users must never return password');
    }

    // 3B: Installer privilege escalation blocks on PATCH /api/tickets/:id
    const instEsc1 = await api(`/api/tickets/${encodeURIComponent(woId)}`, instSess.token, {
      method: 'PATCH',
      body: JSON.stringify({ approvalStatus: 'APPROVED', ticketResult: 'SUCCESS' })
    });
    assert.equal(instEsc1.status, 403, 'Installer must get 403 when mutating approvalStatus');

    const instEsc2 = await api(`/api/tickets/${encodeURIComponent(woId)}`, instSess.token, {
      method: 'PATCH',
      body: JSON.stringify({ installerUserId: 'u-other-inst' })
    });
    assert.equal(instEsc2.status, 403, 'Installer must get 403 when reassigning installerUserId');

    // Full-object echo from Installer with an allowed field (chatCategory) must strip immutable fields & succeed
    const instOk = await api(`/api/tickets/${encodeURIComponent(woId)}`, instSess.token, {
      method: 'PATCH',
      body: JSON.stringify({
        woNumber: 'HACKED-WO-NUM',
        contractor: 'HACKED-CONTRACTOR',
        chatCategory: 'PROGRESS',
        remarks: 'Update teknisi valid'
      })
    });
    assert.equal(instOk.status, 200, 'Installer valid field update should succeed');
    const updatedWo = db.tickets.find((t: any) => t.id === woId);
    assert.notEqual(updatedWo.woNumber, 'HACKED-WO-NUM', 'woNumber must remain untouched');
    assert.equal(updatedWo.contractor, 'PT Mitra Sec', 'contractor must remain untouched');
    assert.equal(updatedWo.chatCategory, 'PROGRESS');

    // 3C: Leader privilege escalation blocks
    const ldrEsc = await api(`/api/tickets/${encodeURIComponent(woId)}`, ldrSess.token, {
      method: 'PATCH',
      body: JSON.stringify({ approvalStatus: 'APPROVED' })
    });
    assert.equal(ldrEsc.status, 403, 'Leader must get 403 when mutating approvalStatus');

    // Leader role escalation block on PATCH /api/supabase/users/:id (also revokes target active sessions)
    const ldrUserEsc = await api(`/api/supabase/users/${encodeURIComponent(instUser.id)}`, ldrSess.token, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'super_admin', phone: '08111222333' })
    });
    assert.equal(ldrUserEsc.status, 200);
    assert.equal(instUser.role, 'installer', 'Leader PATCH /api/supabase/users/:id must NOT escalate role');
    assert.equal(instUser.phone, '08111222333', 'Allowed field phone should update cleanly');

    // Verify PATCH /api/supabase/users/:id invalidated existing installer session
    const instRevokedByPatch = await api('/api/auth/session', instSess.token);
    assert.equal(instRevokedByPatch.status, 401, 'Existing installer session must be revoked after user update');

    // Mint fresh installer session for session management RBAC checks
    const instSess2 = makeSession(instUser, 'inst2');

    // 3D: Sessions listing & revocation RBAC
    const ldrListSess = await api('/api/sessions', ldrSess.token);
    assert.equal(ldrListSess.status, 403, 'Non-admin must get 403 on GET /api/sessions');

    const saListSess = await api('/api/sessions', saSess.token);
    assert.equal(saListSess.status, 200);
    const saListJson = await saListSess.json();
    assert.ok((saListJson.sessions || []).length >= 3);

    const instRevokeSa = await api('/api/sessions/revoke', instSess2.token, {
      method: 'POST',
      body: JSON.stringify({ sessionId: saSess.sessionId })
    });
    assert.equal(instRevokeSa.status, 403, 'Installer must NOT revoke another user session');

    const saRevokeInst = await api('/api/sessions/revoke', saSess.token, {
      method: 'POST',
      body: JSON.stringify({ sessionId: instSess2.sessionId })
    });
    assert.equal(saRevokeInst.status, 200);
    const instPostRevoke = await api('/api/auth/session', instSess2.token);
    assert.equal(instPostRevoke.status, 401, 'Revoked installer session must fail auth');

    // 3E: Google Sheets status & Sync endpoints persistence
    const gsStatus = await api('/api/integrations/google-sheets/status', saSess.token);
    assert.equal(gsStatus.status, 200);
    const gsStatusJson = await gsStatus.json();
    assert.ok('enabled' in gsStatusJson || 'spreadsheetId' in gsStatusJson || 'connected' in gsStatusJson);

    const syncStatus = await api('/api/sync/status', saSess.token);
    assert.equal(syncStatus.status, 200);
    const syncStatusJson = await syncStatus.json();
    assert.ok(typeof syncStatusJson.totalRecordsRead === 'number');

    const syncHist = await api('/api/sync/history', saSess.token);
    assert.equal(syncHist.status, 200);
    const syncHistJson = await syncHist.json();
    assert.ok(Array.isArray(syncHistJson.history));

    // 3F: Vercel bundle sanity
    const bundledMod = await import('../api/_server.mjs');
    assert.equal(typeof bundledMod.default, 'function', 'api/_server.mjs must export default Vercel handler');

    console.log('PASS: Security, whitelisting, sessions, sheets/sync endpoints, and Vercel bundle checks passed');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    if (hadDataFile && originalDataBytes) {
      fs.writeFileSync(dataFile, originalDataBytes);
    } else if (!hadDataFile && fs.existsSync(dataFile)) {
      fs.unlinkSync(dataFile);
    }
  }
}

main().catch(err => {
  console.error('INFRA_VERIFY_FAILED:', err);
  process.exit(1);
});
