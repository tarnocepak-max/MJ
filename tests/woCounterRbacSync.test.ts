import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { Ticket, User } from '../src/types/index.ts';
import {
  buildTicketMyRepublicWoAssignedPayload,
  computeWoAssignedSyncSignature
} from '../src/services/ticketMyRepublicHelpers.ts';
import {
  countLeaderUnsignWorkOrders,
  filterLeaderUnsignWorkOrders,
  formatLeaderUnsignBadge
} from '../src/services/assignmentClientHelpers.ts';
import { canAccessVerificationDesk, hasPermission } from '../src/services/authService.ts';
import { buildAndroidBottomNavItems } from '../src/components/layout/AndroidBottomNav.tsx';
import { LeaderBottomNav } from '../src/components/layout/LeaderBottomNav.tsx';
import { DynamicCurvedBottomNav } from '../src/components/layout/DynamicCurvedBottomNav.tsx';
import { canRoleNavigateToTab } from '../src/components/notification/useNotificationCenter.ts';

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: overrides.id || 'wo-id-1',
    woNumber: overrides.woNumber || 'WO-20261201-001',
    ticketDate: '2026-12-01',
    appointmentDate: '2026-12-01',
    date: '2026-12-01',
    customerName: 'Budi Santoso',
    customerPhone: '08123456789',
    idCustomer: 'CUST-1001',
    customerId: 'CUST-1001',
    streetName: 'Jl. Kemang Raya No. 10',
    area: 'Jakarta Selatan',
    clusterName: 'Kemang',
    slotTime: '09:00 - 11:00',
    ticketCategory: 'New Installation',
    contractorId: 'ctr-alpha',
    contractorName: 'PT Alpha Fiber',
    contactorName: 'PT Alpha Fiber',
    statusWOAgent: 'Pending',
    statusWOInstaller: 'Unassigned',
    statusWhatsApp: 'ready',
    approvalStatus: 'NONE',
    isDeleted: false,
    isArchived: false,
    createdAt: '2026-12-01T01:00:00.000Z',
    updatedAt: '2026-12-01T01:00:00.000Z',
    ...overrides
  };
}

function makeLeader(overrides: Partial<User> = {}): User {
  return {
    id: 'leader-1',
    username: 'leader_jaksel',
    name: 'Leader Jaksel',
    role: 'leader',
    active: true,
    contractorId: 'ctr-alpha',
    contractor: 'PT Alpha Fiber',
    area: 'Jakarta Selatan',
    ...overrides
  };
}

test('Ticket MyRepublic WO Assigned computes exact aggregate count with unique WO ID dedup and detects updates past index 80', () => {
  const tickets: Ticket[] = [];
  for (let i = 1; i <= 25; i++) {
    tickets.push(
      makeTicket({
        id: `wo-a-${i}`,
        woNumber: `WO-ASSIGN-${i}`,
        installerId: `inst-${(i % 4) + 1}`,
        installerName: `Teknisi ${(i % 4) + 1}`,
        statusWOAgent: 'Assigned',
        statusWOInstaller: 'Assigned'
      })
    );
  }
  // Duplicate WO ID should never double-count
  tickets.push({ ...tickets[0] });
  // Unassigned, deleted, archived must be excluded
  tickets.push(
    makeTicket({ id: 'wo-u-1', statusWOInstaller: 'Unassigned', installerName: '' }),
    makeTicket({ id: 'wo-u-2', statusWOInstaller: 'Assigned', installerName: 'Unassigned' }),
    makeTicket({
      id: 'wo-del-1',
      installerId: 'inst-1',
      installerName: 'Teknisi 1',
      statusWOInstaller: 'Assigned',
      isDeleted: true
    }),
    makeTicket({
      id: 'wo-arch-1',
      installerId: 'inst-1',
      installerName: 'Teknisi 1',
      statusWOInstaller: 'Assigned',
      isArchived: true
    })
  );

  const superPayload = buildTicketMyRepublicWoAssignedPayload(
    tickets,
    { role: 'super_admin', id: 'admin-1' },
    { page: 1, limit: 1 }
  );
  assert.equal(superPayload.totalAssigned, 25);
  assert.equal(superPayload.tickets.length, 1);

  const dispatchPayload = buildTicketMyRepublicWoAssignedPayload(
    tickets,
    { role: 'dispatch', id: 'disp-1' },
    { page: 1, limit: 1 }
  );
  assert.equal(dispatchPayload.totalAssigned, 25);

  // Leader & Installer must have zero WO Assigned payload access
  assert.equal(
    buildTicketMyRepublicWoAssignedPayload(tickets, { role: 'leader', id: 'leader-1' }, {}).totalAssigned,
    0
  );
  assert.equal(
    buildTicketMyRepublicWoAssignedPayload(tickets, { role: 'installer', id: 'inst-1' }, {}).totalAssigned,
    0
  );

  // Full-array sync signature must detect assignment mutations even past index 80
  const largeBatch: Ticket[] = Array.from({ length: 120 }, (_, idx) =>
    makeTicket({
      id: `wo-large-${idx}`,
      woNumber: `WO-L-${idx}`,
      statusWOInstaller: 'Unassigned',
      installerName: ''
    })
  );
  const sigBefore = computeWoAssignedSyncSignature(largeBatch);
  const updatedBatch = largeBatch.map((t, idx) =>
    idx === 105
      ? {
          ...t,
          installerId: 'inst-99',
          installerName: 'Teknisi 99',
          statusWOInstaller: 'Assigned' as const,
          updatedAt: '2026-12-01T10:00:00.000Z'
        }
      : t
  );
  const sigAfter = computeWoAssignedSyncSignature(updatedBatch);
  assert.notEqual(sigBefore, sigAfter);

  const ticketsTableSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/tickets/TicketsTable.tsx'),
    'utf8'
  );
  const woAssignedViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/tickets/WoAssignedTabView.tsx'),
    'utf8'
  );
  assert.equal(ticketsTableSrc.includes('.slice(0, 60)'), false);
  assert.equal(woAssignedViewSrc.includes('.slice(0, 80)'), false);
  assert.match(ticketsTableSrc, /fetchWoAssignedBadgeCount/);
});

test('Leader Unsign counter enforces contractor + area scope, excludes assigned/cancelled/completed/closed, and dedupes by unique WO ID', () => {
  const leader = makeLeader();
  const todayWIB = '2026-12-01';

  const eligible1 = makeTicket({ id: 'u-1', woNumber: 'WO-1' });
  const eligiblePlaceholder = makeTicket({
    id: 'u-2',
    woNumber: 'WO-2',
    installerName: 'Unassigned',
    statusWOInstaller: 'Unassigned'
  });
  const duplicateEligible = { ...eligible1 };

  const assigned = makeTicket({
    id: 'a-1',
    woNumber: 'WO-3',
    installerId: 'inst-1',
    installerName: 'Teknisi Andi',
    statusWOInstaller: 'Assigned'
  });
  const cancelledAgent = makeTicket({
    id: 'c-1',
    woNumber: 'WO-4',
    statusWOAgent: 'Cancelled'
  });
  const cancelledInstaller = makeTicket({
    id: 'c-2',
    woNumber: 'WO-5',
    statusWOInstaller: 'Failed / Cancelled'
  });
  const cancelledWa = makeTicket({
    id: 'c-3',
    woNumber: 'WO-6',
    statusWhatsApp: 'cancelled'
  });
  const closedWo = makeTicket({
    id: 'c-4',
    woNumber: 'WO-7',
    statusWOAgent: 'Closed'
  });
  const completedWo = makeTicket({
    id: 'c-5',
    woNumber: 'WO-8',
    statusWOInstaller: 'Completed'
  });
  const wrongContractor = makeTicket({
    id: 's-1',
    woNumber: 'WO-9',
    contractorId: 'ctr-beta',
    contractorName: 'PT Beta Net',
    contactorName: 'PT Beta Net'
  });
  const wrongArea = makeTicket({
    id: 's-2',
    woNumber: 'WO-10',
    area: 'Jakarta Barat'
  });
  const wrongDate = makeTicket({
    id: 'd-1',
    woNumber: 'WO-11',
    appointmentDate: '2026-11-30'
  });
  const deletedWo = makeTicket({
    id: 'del-1',
    woNumber: 'WO-12',
    isDeleted: true
  });

  const pool = [
    eligible1,
    eligiblePlaceholder,
    duplicateEligible,
    assigned,
    cancelledAgent,
    cancelledInstaller,
    cancelledWa,
    closedWo,
    completedWo,
    wrongContractor,
    wrongArea,
    wrongDate,
    deletedWo
  ];

  const matched = filterLeaderUnsignWorkOrders(pool, leader, todayWIB);
  assert.deepEqual(
    matched.map((t) => t.id),
    ['u-1', 'u-2']
  );
  assert.equal(countLeaderUnsignWorkOrders(pool, leader, todayWIB), 2);
});

test('Leader Assign WO Unsign badge always shows exact full numbers ("1 Unsign" .. "1250 Unsign") with zero 99+ truncation', () => {
  assert.equal(formatLeaderUnsignBadge(0), undefined);
  assert.equal(formatLeaderUnsignBadge(1), '1 Unsign');
  assert.equal(formatLeaderUnsignBadge(9), '9 Unsign');
  assert.equal(formatLeaderUnsignBadge(19), '19 Unsign');
  assert.equal(formatLeaderUnsignBadge(100), '100 Unsign');
  assert.equal(formatLeaderUnsignBadge(1250), '1250 Unsign');

  for (const count of [1, 9, 19, 100, 1250]) {
    const html = renderToStaticMarkup(
      React.createElement(LeaderBottomNav, {
        activeTab: 'wo_assignment',
        onTabChange: () => {},
        unassignedCount: count
      })
    );
    assert.ok(html.includes(`${count} Unsign`), `Expected "${count} Unsign" in LeaderBottomNav HTML`);
    assert.equal(html.includes('99+'), false);
    assert.equal(html.includes('999+'), false);
    assert.equal(html.includes('9+'), false);
  }

  const zeroHtml = renderToStaticMarkup(
    React.createElement(LeaderBottomNav, {
      activeTab: 'progress_dashboard',
      onTabChange: () => {},
      unassignedCount: 0
    })
  );
  assert.equal(zeroHtml.includes('Unsign'), false);
});

test('Bottom Navigation Verifikasi is strictly visible for super_admin and dispatch (with RBAC + permissions), and blocked for leader & installer', () => {
  assert.equal(canAccessVerificationDesk('super_admin', (p) => hasPermission('super_admin', p)), true);
  assert.equal(canAccessVerificationDesk('dispatch', (p) => hasPermission('dispatch', p)), true);
  assert.equal(canAccessVerificationDesk('leader', (p) => hasPermission('leader', p)), false);
  assert.equal(canAccessVerificationDesk('installer', (p) => hasPermission('installer', p)), false);

  // If dispatch loses view_all_wo or edit_technical_report permission, access is revoked simultaneously
  assert.equal(
    canAccessVerificationDesk('dispatch', (p) => p !== 'view_all_wo'),
    false
  );
  assert.equal(
    canAccessVerificationDesk('dispatch', (p) => p !== 'edit_technical_report'),
    false
  );
  // Respects hidden NavigationConfig state
  assert.equal(
    canAccessVerificationDesk('dispatch', (p) => hasPermission('dispatch', p), {
      visible: false,
      roles: ['super_admin', 'dispatch']
    }),
    false
  );

  const superAdminItems = buildAndroidBottomNavItems({
    role: 'super_admin',
    hasPermission: (p) => hasPermission('super_admin', p),
    totalActiveTickets: 12,
    butuhApprovalCount: 4,
    unreadMessages: 2,
    isMenuOpen: false,
    onNavigate: () => {},
    onToggleMenu: () => {}
  });
  const superVerif = superAdminItems.find((i) => i.id === 'verification_desk');
  assert.ok(superVerif);
  assert.equal(superVerif.label, 'Verifikasi');
  assert.equal(superVerif.badge, 4);

  const dispatchItems = buildAndroidBottomNavItems({
    role: 'dispatch',
    hasPermission: (p) => hasPermission('dispatch', p),
    totalActiveTickets: 12,
    butuhApprovalCount: 3,
    unreadMessages: 0,
    isMenuOpen: false,
    onNavigate: () => {},
    onToggleMenu: () => {}
  });
  assert.equal(dispatchItems.some((i) => i.id === 'verification_desk' && i.label === 'Verifikasi'), true);

  // Leader & Installer never see Verifikasi even if AndroidBottomNav builder were called
  for (const blockedRole of ['leader', 'installer'] as const) {
    const blockedItems = buildAndroidBottomNavItems({
      role: blockedRole,
      hasPermission: (p) => hasPermission(blockedRole, p),
      totalActiveTickets: 0,
      butuhApprovalCount: 5,
      unreadMessages: 0,
      isMenuOpen: false,
      onNavigate: () => {},
      onToggleMenu: () => {}
    });
    assert.equal(blockedItems.some((i) => i.id === 'verification_desk'), false);
    assert.equal(canRoleNavigateToTab(blockedRole, 'verification_desk'), false);
  }

  // DynamicCurvedBottomNav renders Verifikasi with active state & curved notch cleanly
  const curvedHtml = renderToStaticMarkup(
    React.createElement(DynamicCurvedBottomNav, {
      items: dispatchItems,
      activeId: 'verification_desk',
      isHidden: false
    })
  );
  assert.ok(curvedHtml.includes('Verifikasi'));
  assert.ok(curvedHtml.includes('data-testid="android-bottom-nav-verifikasi" data-active="true"'));
  assert.ok(curvedHtml.includes('mj-curved-nav-notch-svg'));

  // LeaderBottomNav & InstallerBottomNav remain completely isolated from verification_desk
  const leaderNavSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/LeaderBottomNav.tsx'),
    'utf8'
  );
  const installerNavSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/InstallerBottomNav.tsx'),
    'utf8'
  );
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.equal(leaderNavSrc.includes('verification_desk'), false);
  assert.equal(installerNavSrc.includes('verification_desk'), false);
  assert.match(appSrc, /canAccessVerificationDesk/);
});
