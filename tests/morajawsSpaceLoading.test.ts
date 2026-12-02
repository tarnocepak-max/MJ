import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SPACE_FLIGHT_DURATION,
  SPACE_HEADING,
  computeFlightTrajectory,
  getSpacePalette,
  resolvePhaseLabel
} from '../src/components/common/animations/SpaceScene';
import {
  computeFloatingIndicatorLayout
} from '../src/components/common/FloatingLoadingIndicator';
import {
  removeFloatingActionByKey,
  resolveActiveFloatingAction,
  upsertFloatingAction
} from '../src/context/AnimationContext';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf8');

test('SpaceScene constants, phase labels, and Bezier trajectory converge accurately at center', () => {
  assert.equal(SPACE_FLIGHT_DURATION, 3.8);
  assert.equal(SPACE_HEADING, 0.66);

  // Phases
  assert.equal(resolvePhaseLabel(0.2, 'loading'), 'Fase 1 · Meluncur dari jauh');
  assert.equal(resolvePhaseLabel(2.1, 'loading'), 'Fase 2 · Menuju orbit tengah');
  assert.equal(resolvePhaseLabel(4.2, 'loading'), 'Fase 3 · Terbang di antariksa');
  assert.equal(resolvePhaseLabel(4.2, 'done'), 'Selesai');

  // Trajectory starts bottom-left and settles at exact hero center (cx, cy) at q=1
  const start = computeFlightTrajectory(0, 1280, 800, 'hero');
  const end = computeFlightTrajectory(1, 1280, 800, 'hero');
  assert.ok(start.x < start.cx, 'Rocket should enter from left side');
  assert.ok(start.y > start.cy, 'Rocket should enter from bottom side');
  assert.ok(Math.abs(end.x - end.cx) < 0.001, 'Rocket must converge on horizontal center');
  assert.ok(Math.abs(end.y - end.cy) < 0.001, 'Rocket must converge on vertical hero target');

  // Mini & micro modes center vertically in canvas
  const miniEnd = computeFlightTrajectory(1, 360, 200, 'mini');
  assert.equal(miniEnd.cx, 180);
  assert.equal(miniEnd.cy, 100);
  const microEnd = computeFlightTrajectory(1, 48, 48, 'micro');
  assert.equal(microEnd.cx, 24);
  assert.equal(microEnd.cy, 24);
});

test('SpaceScene adaptive Light Mode and Dark Mode palettes enforce contrast & compositing rules', () => {
  const darkPalette = getSpacePalette({ isDark: true, accent: 'indigo' });
  assert.equal(darkPalette.isDark, true);
  assert.equal(darkPalette.composite, 'lighter');
  assert.deepEqual(darkPalette.bgStops, ['#09031C', '#1B0A47', '#10062F']);

  const lightPalette = getSpacePalette({ isDark: false, accent: 'indigo' });
  assert.equal(lightPalette.isDark, false);
  assert.equal(lightPalette.composite, 'source-over');
  // Must use crisp lavender/blue stops (never dark #09031C) and deep amethyst star glow instead of invisible white-on-white
  assert.notEqual(lightPalette.bgStops[0], '#09031C');
  assert.equal(lightPalette.glowRgb.white, '109,40,217');

  // All 5 Light accents map cleanly
  for (const accent of ['indigo', 'blue', 'emerald', 'slate', 'violet'] as const) {
    const p = getSpacePalette({ isDark: false, accent });
    assert.equal(p.composite, 'source-over');
    assert.equal(p.bgStops.length, 3);
  }
});

test('FloatingIndicator layout avoids Bottom Nav, soft keyboard, and InstallerGpsSyncWidget', () => {
  const desktopDefault = computeFloatingIndicatorLayout({
    isBottomNavHidden: true,
    isKeyboardOpen: false,
    isCompactViewport: false,
    hasBottomRightGpsWidget: false
  });
  assert.equal(desktopDefault.mode, 'bottom-right');

  const desktopInstaller = computeFloatingIndicatorLayout({
    isBottomNavHidden: true,
    isKeyboardOpen: false,
    isCompactViewport: false,
    hasBottomRightGpsWidget: true
  });
  assert.equal(desktopInstaller.mode, 'above-gps');

  const mobileNav = computeFloatingIndicatorLayout({
    isBottomNavHidden: false,
    isKeyboardOpen: false,
    isCompactViewport: true,
    hasBottomRightGpsWidget: false
  });
  assert.equal(mobileNav.mode, 'above-nav');

  const mobileKeyboard = computeFloatingIndicatorLayout({
    isBottomNavHidden: true,
    isKeyboardOpen: true,
    isCompactViewport: true,
    hasBottomRightGpsWidget: false
  });
  assert.equal(mobileKeyboard.mode, 'top-right');
});

test('AnimationContext ref-counted floating actions & window.MoraJaws public API integrity', () => {
  let queue = upsertFloatingAction([], 'save_wo', 'Saving changes…', 100);
  queue = upsertFloatingAction(queue, 'save_wo', 'Saving changes…', 105);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 2);

  queue = upsertFloatingAction(queue, 'upload_photo', 'Uploading photo…', 110);
  assert.equal(resolveActiveFloatingAction(queue)?.key, 'upload_photo');

  queue = removeFloatingActionByKey(queue, 'save_wo');
  assert.equal(queue[0].count, 1);
  queue = removeFloatingActionByKey(queue, 'save_wo');
  assert.equal(queue.length, 1);
  assert.equal(resolveActiveFloatingAction(queue)?.key, 'upload_photo');

  const animCtxSrc = read('src/context/AnimationContext.tsx');
  assert.match(animCtxSrc, /window\.MoraJaws\s*=\s*api/);
  assert.match(animCtxSrc, /loading:\s*\{[\s\S]*show:[\s\S]*finish:[\s\S]*hide:[\s\S]*setProgress:[\s\S]*setStatus:/);
  assert.match(animCtxSrc, /refresh:\s*\{[\s\S]*show:[\s\S]*hide:/);
  assert.match(animCtxSrc, /floating:\s*\{[\s\S]*show:[\s\S]*setProgress:[\s\S]*done:[\s\S]*hide:/);
});

test('All three Space Loading components & CSS tokens support Light/Dark themes and non-blocking banner pointer-events', () => {
  const spaceSrc = read('src/components/common/animations/SpaceScene.ts');
  assert.match(spaceSrc, /MutationObserver/);
  assert.match(spaceSrc, /data-mj-theme-mode/);
  assert.match(spaceSrc, /data-mj-accent/);
  assert.match(spaceSrc, /visibilitychange/);
  assert.match(spaceSrc, /prefers-reduced-motion: reduce/);
  assert.match(spaceSrc, /dispose\(\)/);

  const cssSrc = read('src/index.css');
  assert.match(cssSrc, /--mj-load-bg-0:\s*#f6f1ff/i);
  assert.match(cssSrc, /html\.dark\s*\{[\s\S]*--mj-load-bg-0:\s*#09031c/i);
  assert.match(cssSrc, /\.mj-global-refresh\.banner\s*\{[\s\S]*pointer-events:\s*none/);
  assert.match(cssSrc, /\.mj-global-refresh\.banner\s+\.mj-r-card\s*\{[\s\S]*pointer-events:\s*auto/);
  assert.match(cssSrc, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

  const globalSrc = read('src/components/common/GlobalLoadingAnimation.tsx');
  assert.match(globalSrc, /clipPath\s*=\s*`inset\(0 \$\{100 - p\}% 0 0 round 99px\)`/);
  assert.match(globalSrc, /(?:sceneRef\.current|scene)\.boost\s*=\s*0/);

  const refreshSrc = read('src/components/common/GlobalRefreshAnimation.tsx');
  assert.match(refreshSrc, /new SpaceScene\(canvas,\s*'mini'\)/);
  assert.match(refreshSrc, /Data diperbarui/);

  const floatSrc = read('src/components/common/FloatingLoadingIndicator.tsx');
  assert.match(floatSrc, /mj-itoast/);
  assert.match(floatSrc, /mj-it-ring/);
  assert.match(floatSrc, /mj-it-bars/);
  assert.match(floatSrc, /mj-it-pct/);
  assert.match(floatSrc, /Selesai/);
});

test('App boot & module refresh triggers integrate Global Loading, Overlay Refresh, Banner Refresh, and Floating Indicator', () => {
  const appSrc = read('src/App.tsx');
  assert.match(appSrc, /bootLoaderTriggeredRef/);
  assert.match(appSrc, /startLoading\([\s\S]*fullScreen:\s*true/);

  const headerSrc = read('src/components/layout/Header.tsx');
  assert.match(headerSrc, /triggerRefresh\([\s\S]*\{\s*mode:\s*'overlay'\s*\}/);

  const bannerConsumers = [
    'src/components/dashboard/StitchOpsCommandCenter.tsx',
    'src/components/dashboard/OpsCommandHero.tsx',
    'src/components/dashboard/StitchDispatchWorkspace.tsx',
    'src/components/dashboard/DispatchVerificationDesk.tsx',
    'src/components/portals/InstallerDashboardView.tsx',
    'src/components/portals/LeaderProgressDashboardView.tsx',
    'src/components/portals/StitchLeaderCommandHub.tsx',
    'src/components/sla/SlaTelemetryDashboardView.tsx',
    'src/components/contact/ContactCentreView.tsx',
    'src/components/sheets/GoogleSheetsSyncView.tsx',
    'src/components/setup/SetupHubView.tsx'
  ];

  for (const rel of bannerConsumers) {
    const src = read(rel);
    assert.match(src, /triggerRefresh\([\s\S]*mode:\s*'banner'/, `${rel} must trigger non-blocking banner refresh`);
  }
});
