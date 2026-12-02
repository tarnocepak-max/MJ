import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createExpressApp, SERVER_SESSIONS, db } from '../server.ts';
import { hashPasswordWithBcrypt } from '../server/customAuthService.ts';
import {
  createInstallerTrackingSession,
  endInstallerTrackingSession,
  rebindVerifiedTrackingSessionId
} from '../server/installerGpsTrackingService.ts';
import { installerGpsTracker } from '../src/services/installerGpsTrackingService.ts';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf8');

test('Scenario 1 & 2 & 3: Role detection, 3D GPS button design, status badges, and zero auto GPS prompt on login load', () => {
  const loginSrc = read('src/components/auth/StaffLoginPortal.tsx');
  const buttonSrc = read('src/components/auth/InstallerGpsActivationButton.tsx');
  const cssSrc = read('src/index.css');
  const trackerSrc = read('src/services/installerGpsTrackingService.ts');

  // Pre-login role detection hooks into auth session + identity lookup + remembered identifier
  assert.match(loginSrc, /\/api\/auth\/session/);
  assert.match(loginSrc, /\/api\/auth\/resolve-identity/);
  assert.match(loginSrc, /morajaws_remembered_identifier/);

  // 3D button is strictly gated on detected role === 'installer'
  assert.match(loginSrc, /const isInstallerDetected = detectedAccount\?\.role === 'installer'/);
  assert.match(loginSrc, /visible=\{isInstallerDetected\}/);
  assert.match(buttonSrc, /if \(!visible\) return null;/);

  // Zero automatic geolocation prompts inside useEffect on login initialization
  const effectSlice = loginSrc.slice(
    loginSrc.indexOf('initializeLoginIdentityAndSession'),
    loginSrc.indexOf('handleActivateInstallerGps')
  );
  assert.equal(effectSlice.includes('getCurrentPosition'), false);
  assert.equal(effectSlice.includes('captureDeviceGpsPosition'), false);

  // User-gesture GPS activation triggers captureDeviceGpsPosition -> navigator.geolocation.getCurrentPosition
  assert.match(loginSrc, /handleActivateInstallerGps[\s\S]*captureDeviceGpsPosition\(\)/);
  assert.match(trackerSrc, /captureDeviceGpsPosition\(\)[\s\S]*maximumAge:\s*0/);

  // Exact 3D design tokens, icons, and required 4 status badges
  assert.match(buttonSrc, /Crosshair/);
  assert.match(buttonSrc, /ArrowRight/);
  assert.match(buttonSrc, /Aktifkan GPS/);
  for (const badge of ['GPS INACTIVE', 'REQUESTING', 'GPS ACTIVE', 'GPS FAILED']) {
    assert.ok(buttonSrc.includes(badge), `Button must include status badge ${badge}`);
  }
  assert.match(cssSrc, /\.mj-gps-3d-btn/);
  assert.match(cssSrc, /linear-gradient\(/);
  assert.match(cssSrc, /\.mj-gps-3d-btn:hover:not\(:disabled\)/);
  assert.match(cssSrc, /\.mj-gps-3d-btn:active:not\(:disabled\)/);
  assert.match(cssSrc, /\.mj-gps-3d-btn\.is-requesting/);
});

test('Scenario 3b: captureDeviceGpsPosition validates permission denial, Null Island, and live coords', async () => {
  const prevNav = (globalThis as any).navigator;
  try {
    // 1. Permission denied returns PERMISSION_DENIED failure
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: true,
        geolocation: {
          getCurrentPosition: (_ok: any, err: any) => err({ code: 1, message: 'User denied Geolocation' })
        }
      }
    });
    const denied = await installerGpsTracker.captureDeviceGpsPosition();
    assert.equal(denied.ok, false);
    assert.equal(denied.reason, 'PERMISSION_DENIED');

    // 2. Null Island (0, 0) rejected
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: true,
        geolocation: {
          getCurrentPosition: (ok: any) =>
            ok({
              coords: { latitude: 0, longitude: 0, accuracy: 5, speed: null, heading: null },
              timestamp: Date.now()
            })
        }
      }
    });
    const nullIsland = await installerGpsTracker.captureDeviceGpsPosition();
    assert.equal(nullIsland.ok, false);
    assert.equal(nullIsland.reason, 'GPS_UNAVAILABLE');

    // 3. Valid live coordinates accepted cleanly
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: true,
        geolocation: {
          getCurrentPosition: (ok: any) =>
            ok({
              coords: { latitude: -6.2087634, longitude: 106.845599, accuracy: 14.4, speed: 0, heading: 90 },
              timestamp: Date.now()
            })
        }
      }
    });
    const okRes = await installerGpsTracker.captureDeviceGpsPosition();
    assert.equal(okRes.ok, true);
    assert.equal(okRes.latitude, -6.2087634);
    assert.equal(okRes.longitude, 106.845599);
    assert.equal(okRes.accuracyMeters, 14);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: prevNav
    });
  }
});

test('Scenario 5: StaffLoginPortal strictly blocks Installer login when GPS FAILED or inactive', () => {
  const loginSrc = read('src/components/auth/StaffLoginPortal.tsx');
  assert.match(loginSrc, /if \(isInstallerDetected\)[\s\S]*gpsBadgeStatus === 'GPS FAILED'[\s\S]*return;/);
  assert.match(
    loginSrc,
    /gpsBadgeStatus === 'GPS INACTIVE' && !capturedPositionRef\.current[\s\S]*return;/
  );
  assert.match(loginSrc, /if \(isGpsGateError\)[\s\S]*setGpsBadgeStatus\('GPS FAILED'\)/);
});

test('Scenarios 1, 2, 4, & 6: End-to-end role detection, atomic login + Monitoring Maps sync, and zero duplicate sessions on refresh', async () => {
  const dataFile = path.resolve('data/morajaws_database.json');
  const hadDataFile = fs.existsSync(dataFile);
  const originalDataBytes = hadDataFile ? fs.readFileSync(dataFile) : null;
  const prevSupabaseUrl = process.env.SUPABASE_URL;
  const prevSupabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.ALLOW_LOCAL_JSON_MODE = 'true';

  const app = await createExpressApp({ skipVite: true, apiOnly: true });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const pwPlain = 'MoraTest!99';
  const pwHash = await hashPasswordWithBcrypt(pwPlain);
  const instId = `inst-btn-${crypto.randomBytes(4).toString('hex')}`;
  const dispId = `disp-btn-${crypto.randomBytes(4).toString('hex')}`;
  const instUsername = `inst_btn_${crypto.randomBytes(3).toString('hex')}`;
  const dispUsername = `disp_btn_${crypto.randomBytes(3).toString('hex')}`;

  db.users.push(
    {
      id: instId,
      name: 'Installer Tombol 3D',
      username: instUsername,
      email: `${instUsername}@morajaws.test`,
      role: 'installer',
      contractor: 'Mitra Test-01',
      area: 'Jakarta',
      active: true,
      sessionVersion: 1,
      passwordHash: pwHash,
      createdAt: new Date().toISOString()
    },
    {
      id: dispId,
      name: 'Dispatch Non-GPS',
      username: dispUsername,
      email: `${dispUsername}@morajaws.test`,
      role: 'dispatch',
      contractor: 'Moratelindo',
      area: 'Jakarta',
      active: true,
      sessionVersion: 1,
      passwordHash: pwHash,
      createdAt: new Date().toISOString()
    }
  );

  const createdSessionIds: string[] = [];

  try {
    // 1 & 2: Pre-login identity role resolution distinguishes installer vs non-installer safely
    const instLookup = await fetch(`${baseUrl}/api/auth/resolve-identity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: instUsername })
    }).then(r => r.json());
    assert.equal(instLookup.success, true);
    assert.equal(instLookup.user.role, 'installer');
    assert.equal(instLookup.user.passwordHash, undefined);

    const dispLookup = await fetch(`${baseUrl}/api/auth/resolve-identity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: dispUsername })
    }).then(r => r.json());
    assert.equal(dispLookup.success, true);
    assert.equal(dispLookup.user.role, 'dispatch');

    // 4: Installer login with captured live coordinates creates tracking session + syncs Monitoring Maps immediately
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: instUsername,
        password: pwPlain,
        gpsLocation: {
          latitude: -6.21462,
          longitude: 106.84513,
          accuracy: 11,
          timestamp: new Date().toISOString()
        }
      })
    });
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.equal(loginJson.success, true);
    assert.ok(loginJson.sessionId);
    createdSessionIds.push(loginJson.sessionId);
    assert.equal(loginJson.trackingLocation?.locationStatus, 'Location Fresh');
    assert.equal(loginJson.trackingLocation?.latitude, -6.21462);
    assert.equal(loginJson.trackingLocation?.longitude, 106.84513);

    const setCookieHeader = loginRes.headers.get('set-cookie') || '';
    const tokenCookie = setCookieHeader
      .split(',')
      .map(s => s.trim())
      .find(s => s.startsWith('mora_access_token='))
      ?.split(';')[0];
    assert.ok(tokenCookie, 'Login should issue mora_access_token cookie');

    // Verify /api/installer-tracking/session/status returns verified coordinates on refresh
    const statusRes = await fetch(`${baseUrl}/api/installer-tracking/session/status`, {
      headers: { Cookie: tokenCookie! }
    }).then(r => r.json());
    assert.equal(statusRes.gpsVerified, true);
    assert.equal(statusRes.locationStatus, 'Location Fresh');
    assert.equal(statusRes.latitude, -6.21462);
    assert.equal(statusRes.longitude, 106.84513);

    // 6a: Idempotency check - calling createInstallerTrackingSession again for same sessionId does NOT insert duplicate row
    await createInstallerTrackingSession({
      installer: { id: instId, name: 'Installer Tombol 3D', username: instUsername },
      sessionId: loginJson.sessionId
    });
    const sessionsBeforeRelogin = ((db as any).installerSessions as any[]).filter(
      s => s.installerId === instId && s.sessionStatus === 'active'
    );
    assert.equal(sessionsBeforeRelogin.length, 1);

    // 6b: Re-login / refresh carrying active cookie rebinds existing verified tracking session (NO duplicate row!)
    const reloginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tokenCookie!
      },
      body: JSON.stringify({
        identifier: instUsername,
        password: pwPlain
      })
    });
    const reloginJson = await reloginRes.json();
    assert.equal(reloginRes.status, 200);
    assert.equal(reloginJson.success, true);
    createdSessionIds.push(reloginJson.sessionId);
    assert.equal(reloginJson.trackingLocation?.locationStatus, 'Location Fresh');

    const sessionsAfterRelogin = ((db as any).installerSessions as any[]).filter(
      s => s.installerId === instId && s.sessionStatus === 'active'
    );
    assert.equal(sessionsAfterRelogin.length, 1, 'Page refresh / re-login must not duplicate active tracking session');
    assert.equal(sessionsAfterRelogin[0].sessionId, reloginJson.sessionId);

    // 6c: Direct rebindVerifiedTrackingSessionId preserves Location Fresh without creating duplicate rows
    const rotatedId = `sess_rebound_${crypto.randomBytes(4).toString('hex')}`;
    const rebound = await rebindVerifiedTrackingSessionId({
      installerId: instId,
      previousSessionId: reloginJson.sessionId,
      newSessionId: rotatedId
    });
    assert.ok(rebound);
    assert.equal(rebound!.sessionId, rotatedId);
    assert.equal(rebound!.locationStatus, 'Location Fresh');
    createdSessionIds.push(rotatedId);
    const sessionsAfterRebind = ((db as any).installerSessions as any[]).filter(
      s => s.installerId === instId && s.sessionStatus === 'active'
    );
    assert.equal(sessionsAfterRebind.length, 1);

    // 4b: Verify Monitoring Maps live endpoint sees the synchronized Installer coordinates
    const dispLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: dispUsername, password: pwPlain })
    }).then(r => r.json());
    assert.equal(dispLoginRes.success, true);

    const liveMapRes = await fetch(`${baseUrl}/api/installer-tracking/live`, {
      headers: { Authorization: `Bearer ${dispLoginRes.tokens.accessToken}` }
    }).then(r => r.json());
    const liveEntry = (liveMapRes.installers || []).find((row: any) => row.installerId === instId);
    assert.ok(liveEntry, 'Installer should appear on Monitoring Maps live feed');
    assert.equal(liveEntry.locationStatus, 'Location Fresh');
    assert.equal(liveEntry.latitude, -6.21462);
    assert.equal(liveEntry.longitude, 106.84513);
  } finally {
    for (const sid of createdSessionIds) {
      await endInstallerTrackingSession({ installerId: instId, sessionId: sid });
    }
    for (let i = SERVER_SESSIONS.length - 1; i >= 0; i--) {
      if (SERVER_SESSIONS[i].userId === instId || SERVER_SESSIONS[i].userId === dispId) {
        SERVER_SESSIONS.splice(i, 1);
      }
    }
    for (let i = db.users.length - 1; i >= 0; i--) {
      if (db.users[i].id === instId || db.users[i].id === dispId) {
        db.users.splice(i, 1);
      }
    }
    await new Promise<void>(resolve => server.close(() => resolve()));
    if (prevSupabaseUrl !== undefined) process.env.SUPABASE_URL = prevSupabaseUrl;
    if (prevSupabaseKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupabaseKey;
    if (hadDataFile && originalDataBytes) {
      fs.writeFileSync(dataFile, originalDataBytes);
    } else if (!hadDataFile && fs.existsSync(dataFile)) {
      fs.unlinkSync(dataFile);
    }
  }
});
