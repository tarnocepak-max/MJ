import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  __resetModalStackForTests,
  registerModalLayer,
  shouldHideBottomNavigation,
  getLayerZIndex,
  getHighestActiveLayerZIndex,
  getDynamicPopoverZIndex,
  getOpenModalCount
} from '../src/utils/modalStack.ts';
import {
  isEditableElement,
  detectSoftKeyboardOpen,
  shouldHideBottomNavWithState
} from '../src/hooks/useModalLayer.ts';
import { normalizeToastMessage } from '../src/context/ToastContext.tsx';
import {
  upsertFloatingAction,
  removeFloatingActionByKey,
  resolveActiveFloatingAction,
  computeFloatingLoadingPlacement,
  type FloatingLoadingEntry
} from '../src/context/AnimationContext.tsx';

test('modalStack coordinates nested drawer/modal/camera layers and deterministic z-index ordering', () => {
  __resetModalStackForTests();
  assert.equal(getOpenModalCount(), 0);
  assert.equal(shouldHideBottomNavigation(), false);
  assert.equal(getDynamicPopoverZIndex(), 55);

  const unregisterDrawer = registerModalLayer('mobile-drawer', {
    tier: 'drawer',
    hidesBottomNav: true,
    lockScroll: true
  });
  assert.equal(getOpenModalCount(), 1);
  assert.equal(shouldHideBottomNavigation(), true);
  assert.equal(getLayerZIndex('mobile-drawer', 'drawer'), 60);

  const unregisterModal = registerModalLayer('wo-modal', {
    tier: 'modal',
    hidesBottomNav: true,
    lockScroll: true
  });
  const unregisterCamera = registerModalLayer('camera-capture', {
    tier: 'nested',
    hidesBottomNav: true,
    lockScroll: true
  });

  assert.equal(getOpenModalCount(), 3);
  assert.ok(getLayerZIndex('wo-modal', 'modal') > getLayerZIndex('mobile-drawer', 'drawer'));
  assert.ok(getLayerZIndex('camera-capture', 'nested') > getLayerZIndex('wo-modal', 'modal'));
  assert.equal(getHighestActiveLayerZIndex(), getLayerZIndex('camera-capture', 'nested'));
  assert.ok(getDynamicPopoverZIndex() >= 120);

  // Closing inner camera keeps bottom nav hidden because modal + drawer are still active
  unregisterCamera();
  assert.equal(getOpenModalCount(), 2);
  assert.equal(shouldHideBottomNavigation(), true);

  // Closing modal still keeps drawer open
  unregisterModal();
  assert.equal(getOpenModalCount(), 1);
  assert.equal(shouldHideBottomNavigation(), true);

  // Closing final overlay restores bottom nav visibility
  unregisterDrawer();
  assert.equal(getOpenModalCount(), 0);
  assert.equal(shouldHideBottomNavigation(), false);
  assert.equal(getDynamicPopoverZIndex(), 55);
});

test('isEditableElement, detectSoftKeyboardOpen, and shouldHideBottomNavWithState detect mobile keyboard & overlay hiding accurately', () => {
  assert.equal(isEditableElement(null), false);
  assert.equal(isEditableElement({ tagName: 'TEXTAREA' } as unknown as Element), true);
  assert.equal(isEditableElement({ tagName: 'SELECT' } as unknown as Element), true);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'text' } as unknown as Element), true);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'search' } as unknown as Element), true);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'checkbox' } as unknown as Element), false);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'file' } as unknown as Element), false);
  assert.equal(
    isEditableElement({ tagName: 'DIV', isContentEditable: true } as unknown as Element),
    true
  );

  // Mobile portrait with keyboard open (> 110px height reduction while editable focused)
  assert.equal(
    detectSoftKeyboardOpen({
      visualViewportHeight: 500,
      baselineHeight: 844,
      windowInnerWidth: 390,
      isEditableFocused: true
    }),
    true
  );

  // Desktop viewport (>= 1024) never flags virtual soft keyboard
  assert.equal(
    detectSoftKeyboardOpen({
      visualViewportHeight: 500,
      baselineHeight: 900,
      windowInnerWidth: 1440,
      isEditableFocused: true
    }),
    false
  );

  // Minor browser address bar resize (< 110px) does not falsely hide bottom nav
  assert.equal(
    detectSoftKeyboardOpen({
      visualViewportHeight: 780,
      baselineHeight: 844,
      windowInnerWidth: 390,
      isEditableFocused: true
    }),
    false
  );

  assert.equal(shouldHideBottomNavWithState({ hasOverlayHidingNav: false, isKeyboardOpen: false }), false);
  assert.equal(shouldHideBottomNavWithState({ hasOverlayHidingNav: true, isKeyboardOpen: false }), true);
  assert.equal(shouldHideBottomNavWithState({ hasOverlayHidingNav: false, isKeyboardOpen: true }), true);
});

test('normalizeToastMessage collapses whitespace so duplicate toasts deduplicate reliably', () => {
  assert.equal(normalizeToastMessage('  Data   berhasil\n  disimpan  '), 'Data berhasil disimpan');
  assert.equal(normalizeToastMessage('   '), '');
  assert.equal(
    normalizeToastMessage('WO   berhasil  diperbarui'),
    normalizeToastMessage('WO berhasil diperbarui')
  );
});

test('Floating loading ref-counted queue & placement helpers handle concurrent operations and keyboard avoidance', () => {
  let queue: FloatingLoadingEntry[] = [];

  queue = upsertFloatingAction(queue, 'assign_wo', 'Menugaskan teknisi...', 1000);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 1);
  assert.equal(resolveActiveFloatingAction(queue)?.key, 'assign_wo');

  // Re-entering same key increments ref-count instead of duplicating entries
  queue = upsertFloatingAction(queue, 'assign_wo', 'Menugaskan teknisi...', 1050);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 2);

  // Concurrent second operation becomes top active label (LIFO)
  queue = upsertFloatingAction(queue, 'sync_wo', 'Menyinkronkan data...', 1100);
  assert.equal(queue.length, 2);
  assert.equal(resolveActiveFloatingAction(queue)?.key, 'sync_wo');

  // Completing sync removes it and cleanly falls back to remaining assign_wo
  queue = removeFloatingActionByKey(queue, 'sync_wo');
  assert.equal(queue.length, 1);
  assert.equal(resolveActiveFloatingAction(queue)?.key, 'assign_wo');

  // First decrement leaves ref-count at 1; second removes entry cleanly
  queue = removeFloatingActionByKey(queue, 'assign_wo');
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 1);

  queue = removeFloatingActionByKey(queue, 'assign_wo');
  assert.equal(queue.length, 0);
  assert.equal(resolveActiveFloatingAction(queue), null);

  // Placement avoids BottomNav when visible, moves to top-center when keyboard open on mobile
  assert.equal(
    computeFloatingLoadingPlacement({
      isBottomNavHidden: false,
      isKeyboardOpen: false,
      isCompactViewport: true
    }),
    'bottom-above-nav'
  );
  assert.equal(
    computeFloatingLoadingPlacement({
      isBottomNavHidden: true,
      isKeyboardOpen: true,
      isCompactViewport: true
    }),
    'top-center'
  );
  assert.equal(
    computeFloatingLoadingPlacement({
      isBottomNavHidden: true,
      isKeyboardOpen: false,
      isCompactViewport: true
    }),
    'bottom-edge'
  );
  assert.equal(
    computeFloatingLoadingPlacement({
      isBottomNavHidden: false,
      isKeyboardOpen: false,
      isCompactViewport: false
    }),
    'bottom-edge'
  );
});

test('UI optimization invariants are wired across BottomNav, camera/drawer overlays, and action loading guards', () => {
  const root = process.cwd();
  const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf8');

  // All 3 mobile BottomNavs + floating GPS widget coordinate through useBottomNavVisibility & inert
  for (const navPath of [
    'src/components/layout/AndroidBottomNav.tsx',
    'src/components/layout/InstallerBottomNav.tsx',
    'src/components/layout/LeaderBottomNav.tsx'
  ]) {
    const src = read(navPath);
    assert.match(src, /useBottomNavVisibility/);
    assert.match(src, /\.inert\s*=/);
    assert.match(src, /aria-hidden=\{isHidden\}/);
  }
  assert.match(read('src/components/maps/InstallerGpsSyncWidget.tsx'), /useBottomNavVisibility/);

  // Camera, scanner, drawer, notification & auth modals register with modalStack
  for (const overlayPath of [
    'src/components/layout/sidebar/MobileNavigationDrawer.tsx',
    'src/components/camera/GeoTagCameraModal.tsx',
    'src/components/camera/GeoTagCameraCheckInModal.tsx',
    'src/components/camera/BarcodeScannerModal.tsx',
    'src/components/notification/NotificationDrawer.tsx',
    'src/components/notification/NotificationModal.tsx',
    'src/components/SidebarFilters.tsx',
    'src/components/contact/ContactTicketDetailDrawer.tsx',
    'src/components/sla/SlaActionModals.tsx',
    'src/components/sla/SlaConfigModal.tsx',
    'src/components/auth/ChangePasswordModal.tsx',
    'src/components/auth/ForcePasswordChangeModal.tsx',
    'src/components/common/GlobalErrorAlert.tsx'
  ]) {
    const src = read(overlayPath);
    assert.match(src, /useModalLayer/, `${overlayPath} must register with useModalLayer`);
  }

  // Scoped loading + double-click guards in operational flows
  assert.match(read('src/components/whatsapp/WhatsAppSendModal.tsx'), /inFlightRef/);
  assert.match(read('src/components/whatsapp/WhatsAppSendModal.tsx'), /withFloatingLoading/);
  assert.match(read('src/components/tickets/OverdueWorkOrdersView.tsx'), /rescheduleInFlightRef/);
  assert.match(read('src/components/tickets/OverdueWorkOrdersView.tsx'), /withFloatingLoading/);
  assert.match(read('src/components/tickets/TechnicalReportForm.tsx'), /submitInFlightRef/);
  assert.match(read('src/components/tickets/TechnicalReportForm.tsx'), /withFloatingLoading/);
  assert.match(read('src/components/database/DatabaseManagementView.tsx'), /saveEditInFlightRef/);
  assert.match(read('src/components/database/DatabaseManagementView.tsx'), /archiveInFlightRef/);
  assert.match(read('src/components/users/UserManagementView.tsx'), /statusInFlightRef/);
  assert.match(read('src/components/portals/LeaderPortal.tsx'), /assignInFlightRef/);
  assert.match(read('src/components/textToTable/TextToTableImporter.tsx'), /importInFlightRef/);
  assert.match(read('src/components/portals/InstallerTicketFullview.tsx'), /startFloatingLoading/);
});
