import test from 'node:test';
import assert from 'node:assert/strict';

import type { Ticket } from '../src/types/index.ts';
import {
  buildTimelineEntriesFromTicket,
  createInitialTimelineExpansionState,
  formatHistoryTimestampShortWib,
  reconcileTimelineExpandedState,
  toggleTimelineCardState
} from '../src/utils/historyReportTimelineHelpers.ts';

function makeBaseTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'wo-100',
    woNumber: 'WO-2026-0100',
    idCustomer: '1234567',
    date: '2026-11-29',
    customerName: 'Siti Rahma',
    customerPhone: '08123456789',
    area: 'Jakarta Selatan',
    slotTime: '13:00 - 16:00',
    ticketCategory: 'PSB',
    contactorName: 'PT Mora Mitra',
    installerName: 'Rayshansyah',
    statusWOAgent: 'In Progress',
    statusWOInstaller: 'Pending Technical',
    statusWhatsApp: 'confirmed',
    approvalStatus: 'BUTUH APPROVAL',
    isArchived: false,
    createdAt: '2026-11-29T06:00:00.000Z',
    updatedAt: '2026-11-29T08:20:00.000Z',
    progressReports: [
      {
        id: 'rep-v2',
        ticketId: 'wo-100',
        timestamp: '2026-11-29T08:20:00.000Z', // 15:20 WIB
        submittedBy: 'Rayshansyah',
        installerName: 'Rayshansyah',
        reportStatus: 'PENDING',
        reasonReport: 'Pelanggan Tidak di Lokasi',
        remarksReport: 'Sudah ditelepon 3x belum diangkat, menunggu konfirmasi ulang.',
        approvalStatus: 'BUTUH APPROVAL',
        versionNumber: 2
      },
      {
        id: 'rep-v1',
        ticketId: 'wo-100',
        timestamp: '2026-11-29T04:10:00.000Z', // 11:10 WIB
        submittedBy: 'Rayshansyah',
        installerName: 'Rayshansyah',
        reportStatus: 'RESCHEDULE',
        reasonReport: 'Akses Gedung Tutup',
        remarksReport: 'Satpam minta datang sore hari.',
        approvalStatus: 'REVISI',
        rejectedBy: 'Dina Dispatch',
        rejectedAt: '2026-11-29T05:00:00.000Z',
        rejectionReason: 'Mohon lampirkan foto gerbang terkunci.',
        versionNumber: 1
      }
    ],
    ...overrides
  };
}

test('formatHistoryTimestampShortWib formats UTC timestamps into Asia/Jakarta WIB compact labels', () => {
  assert.equal(formatHistoryTimestampShortWib('2026-11-29T08:20:00.000Z'), '29 Nov, 15.20 WIB');
  assert.equal(formatHistoryTimestampShortWib(''), '-');
  assert.equal(formatHistoryTimestampShortWib('invalid-date'), '-');
});

test('buildTimelineEntriesFromTicket maps versions newest-first with full operational fields', () => {
  const ticket = makeBaseTicket();
  const entries = buildTimelineEntriesFromTicket(ticket);

  assert.equal(entries.length, 2);
  assert.equal(entries[0].versionNumber, 2);
  assert.equal(entries[0].isLatest, true);
  assert.equal(entries[0].stableKey, 'rep-v2');
  assert.equal(entries[0].timestampShortWib, '29 Nov, 15.20 WIB');
  assert.equal(entries[0].installerDisplay, 'Rayshansyah (Installer)');
  assert.equal(entries[0].reportStatus, 'PENDING');
  assert.equal(entries[0].reasonReport, 'Pelanggan Tidak di Lokasi');
  assert.equal(entries[0].hasRemarks, true);
  assert.equal(entries[0].hasPicDispatch, false);
  assert.equal(entries[0].approvalStatus, 'WAITING APPROVAL');
  assert.equal(entries[0].statusWo, 'In Progress');

  assert.equal(entries[1].versionNumber, 1);
  assert.equal(entries[1].isLatest, false);
  assert.equal(entries[1].stableKey, 'rep-v1');
  assert.equal(entries[1].picDispatch, 'Dina Dispatch');
  assert.equal(entries[1].hasPicDispatch, true);
  assert.equal(entries[1].approvalStatus, 'REVISION / REJECTED');
  assert.equal(entries[1].revisionReason, 'Mohon lampirkan foto gerbang terkunci.');
});

test('buildTimelineEntriesFromTicket falls back to legacy technicalReport when progressReports is empty', () => {
  const legacyTicket = makeBaseTicket({
    progressReports: [],
    statusWOInstaller: 'Completed',
    statusWOAgent: 'Done',
    approvalStatus: 'APPROVED',
    approvedBy: 'Rani Dispatch',
    technicalReport: {
      id: 'tr-legacy-1',
      ticketId: 'wo-100',
      workResult: 'COMPLETE',
      technicalDescription: 'Instalasi ONT selesai dengan redaman -18 dBm.',
      correctiveAction: 'Aktivasi sukses',
      submittedBy: 'Budi Teknisi',
      submittedAt: '2026-11-29T07:05:00.000Z'
    }
  });

  const entries = buildTimelineEntriesFromTicket(legacyTicket);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].stableKey, 'tr-legacy-1');
  assert.equal(entries[0].versionNumber, 1);
  assert.equal(entries[0].picDispatch, 'Rani Dispatch');
  assert.equal(entries[0].approvalStatus, 'APPROVED');
  assert.equal(entries[0].statusWo, 'Done');
});

test('initial state expands only latest version and allows independent multi-card toggling', () => {
  const entries = buildTimelineEntriesFromTicket(makeBaseTicket());
  let state = createInitialTimelineExpansionState(entries, 'wo-100');

  assert.equal(state.expandedByKey['rep-v2'], true);
  assert.equal(state.expandedByKey['rep-v1'], false);

  // Expanding v1 leaves v2 expanded
  state = toggleTimelineCardState(state, 'rep-v1');
  assert.equal(state.expandedByKey['rep-v2'], true);
  assert.equal(state.expandedByKey['rep-v1'], true);

  // Collapsing v2 leaves v1 expanded
  state = toggleTimelineCardState(state, 'rep-v2');
  assert.equal(state.expandedByKey['rep-v2'], false);
  assert.equal(state.expandedByKey['rep-v1'], true);
});

test('realtime updates preserve user-toggled states via stableKey and auto-expand brand-new latest version', () => {
  const initialTicket = makeBaseTicket();
  const initialEntries = buildTimelineEntriesFromTicket(initialTicket);
  let state = createInitialTimelineExpansionState(initialEntries, 'wo-100');

  // User flips both: collapses v2, expands v1
  state = toggleTimelineCardState(state, 'rep-v2');
  state = toggleTimelineCardState(state, 'rep-v1');
  assert.equal(state.expandedByKey['rep-v2'], false);
  assert.equal(state.expandedByKey['rep-v1'], true);

  // Realtime update: Dispatch approves v2 (same stableKey rep-v2)
  const updatedTicket = makeBaseTicket({
    approvalStatus: 'APPROVED',
    approvedBy: 'Dina Dispatch',
    statusWOAgent: 'Done',
    progressReports: initialTicket.progressReports?.map((rep, idx) =>
      idx === 0 ? { ...rep, approvalStatus: 'APPROVED', approvedBy: 'Dina Dispatch' } : { ...rep }
    )
  });
  const updatedEntries = buildTimelineEntriesFromTicket(updatedTicket);
  state = reconcileTimelineExpandedState(state, updatedEntries, 'wo-100');

  // User-toggled states remain untouched!
  assert.equal(state.expandedByKey['rep-v2'], false);
  assert.equal(state.expandedByKey['rep-v1'], true);

  // New version v3 arrives via realtime
  const v3Ticket = makeBaseTicket({
    progressReports: [
      {
        id: 'rep-v3',
        ticketId: 'wo-100',
        timestamp: '2026-11-29T09:45:00.000Z',
        submittedBy: 'Rayshansyah',
        reportStatus: 'COMPLETE',
        reasonReport: 'Instalasi Selesai',
        remarksReport: 'Sudah terpasang & test speed OK.',
        versionNumber: 3
      },
      ...(updatedTicket.progressReports || [])
    ]
  });
  const v3Entries = buildTimelineEntriesFromTicket(v3Ticket);
  state = reconcileTimelineExpandedState(state, v3Entries, 'wo-100');

  assert.equal(state.expandedByKey['rep-v3'], true);
  assert.equal(state.expandedByKey['rep-v2'], false);
  assert.equal(state.expandedByKey['rep-v1'], true);

  // Switching to a different WO resets cleanly
  const otherTicket = makeBaseTicket({ id: 'wo-200', woNumber: 'WO-2026-0200' });
  const otherEntries = buildTimelineEntriesFromTicket(otherTicket);
  state = reconcileTimelineExpandedState(state, otherEntries, 'wo-200');
  assert.equal(state.contextKey, 'wo-200');
  assert.equal(state.expandedByKey['rep-v2'], true);
  assert.equal(state.expandedByKey['rep-v1'], false);
});
