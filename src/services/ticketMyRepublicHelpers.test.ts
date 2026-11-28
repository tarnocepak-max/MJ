import test from 'node:test';
import assert from 'node:assert/strict';
import { Ticket } from '../types/index.ts';
import {
  MIN_REOPEN_REASON_LENGTH,
  computeTicketMyRepublicSummary,
  evaluateTicketMyRepublicStatus,
  getDispatchApprovalHistoryList,
  isEligibleForVerificationQueue,
  validateReopenReason
} from './ticketMyRepublicHelpers';

function makeBaseTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'ticket-1',
    woNumber: 'WO-20261128-001',
    idCustomer: '1234567',
    customerName: 'Budi Santoso',
    customerPhone: '081234567890',
    streetName: 'Jl. Melati No. 10',
    area: 'Jakarta Selatan',
    contactorName: 'PT Fiber Nusantara',
    appointmentDate: '2026-11-28',
    slotTime: '09:00 - 11:00 WIB',
    statusWOAgent: 'In Progress',
    statusWOInstaller: 'SUBMITTED',
    statusWhatsApp: 'confirmed',
    approvalStatus: 'BUTUH APPROVAL',
    ticketResult: 'Open',
    createdAt: '2026-11-28T01:00:00.000Z',
    updatedAt: '2026-11-28T02:00:00.000Z',
    ...overrides
  } as Ticket;
}

test('validateReopenReason enforces minimum non-whitespace length', () => {
  assert.equal(validateReopenReason('').valid, false);
  assert.equal(validateReopenReason('         ').valid, false);
  assert.equal(validateReopenReason('pendek').valid, false);
  assert.equal(validateReopenReason('  123456789  ').valid, false);

  const ok = validateReopenReason('   Redaman OPM -29 dBm melewati batas toleransi   ');
  assert.equal(ok.valid, true);
  assert.ok(ok.trimmed.length >= MIN_REOPEN_REASON_LENGTH);
  assert.equal(ok.trimmed, 'Redaman OPM -29 dBm melewati batas toleransi');
});

test('isEligibleForVerificationQueue strictly excludes APPROVED and closed tickets', () => {
  const pendingApproval = makeBaseTicket({ approvalStatus: 'BUTUH APPROVAL' });
  const revision = makeBaseTicket({ id: 't-rev', approvalStatus: 'REVISI' });
  const approved = makeBaseTicket({
    id: 't-app',
    approvalStatus: 'APPROVED',
    dispatchApprovalStatus: 'Approved - Done',
    statusWOAgent: 'Done',
    ticketResult: 'Closed',
    approvedAt: '2026-11-28T04:00:00.000Z'
  });
  const closedAgent = makeBaseTicket({
    id: 't-closed',
    approvalStatus: 'NONE',
    statusWOAgent: 'Closed',
    ticketResult: 'Closed'
  });
  const reopened = makeBaseTicket({
    id: 't-reopen',
    approvalStatus: 'BUTUH APPROVAL',
    statusWOAgent: 'In Progress',
    ticketResult: 'Open',
    reopenCount: 1,
    reopenReason: 'Perlu foto ulang rumah pelanggan'
  });

  assert.equal(isEligibleForVerificationQueue(pendingApproval), true);
  assert.equal(isEligibleForVerificationQueue(revision), true);
  assert.equal(isEligibleForVerificationQueue(approved), false);
  assert.equal(isEligibleForVerificationQueue(closedAgent), false);
  assert.equal(isEligibleForVerificationQueue(reopened), true);
});

test('evaluateTicketMyRepublicStatus enforces RBAC and prevents double re-open while preserving approval history', () => {
  const approvedTicket = makeBaseTicket({
    id: 't-app-1',
    woNumber: 'WO-APP-001',
    approvalStatus: 'APPROVED',
    dispatchApprovalStatus: 'Approved - Done',
    statusWOAgent: 'Done',
    ticketResult: 'Closed',
    approvedAt: '2026-11-28T05:15:00.000Z',
    approvedBy: 'Dina Dispatch',
    approvalNotes: 'Foto dan OPM valid -19 dBm'
  });

  const dispatchEval = evaluateTicketMyRepublicStatus(approvedTicket, 'dispatch');
  assert.equal(dispatchEval.includeInTicketMyRepublic, true);
  assert.equal(dispatchEval.hasDispatchApprovalData, true);
  assert.equal(dispatchEval.isCurrentlyApproved, true);
  assert.equal(dispatchEval.isEligibleForReopen, true);
  assert.equal(dispatchEval.canActorReopen, true);
  assert.equal(dispatchEval.latestApproval?.approvedBy, 'Dina Dispatch');

  const leaderEval = evaluateTicketMyRepublicStatus(approvedTicket, 'leader');
  assert.equal(leaderEval.includeInTicketMyRepublic, true);
  assert.equal(leaderEval.isEligibleForReopen, true);
  assert.equal(leaderEval.canActorReopen, false);
  assert.ok(leaderEval.ineligibleReason?.includes('Dispatch'));

  const reopenedTicket = makeBaseTicket({
    id: 't-reopened-1',
    woNumber: 'WO-REOPEN-001',
    approvalStatus: 'BUTUH APPROVAL',
    statusWOAgent: 'In Progress',
    ticketResult: 'Open',
    reopenCount: 1,
    reopenedAt: '2026-11-28T06:00:00.000Z',
    reopenedBy: 'Dina Dispatch',
    reopenReason: 'SN ONT berbeda dengan label kemasan',
    approvalHistory: [
      {
        id: 'app_hist_1',
        timestamp: '2026-11-28T05:00:00.000Z',
        approvedBy: 'Dina Dispatch',
        approvalStatus: 'APPROVED',
        dispatchApprovalStatus: 'Approved - Done',
        woAgentStatus: 'Done',
        ticketResult: 'Closed',
        approvalNotes: 'Initial approval'
      }
    ],
    reopenHistory: [
      {
        id: 'reopen_hist_1',
        timestamp: '2026-11-28T06:00:00.000Z',
        performedBy: 'Dina Dispatch',
        performedByRole: 'dispatch',
        reason: 'SN ONT berbeda dengan label kemasan',
        previousApprovalStatus: 'APPROVED',
        previousDispatchApprovalStatus: 'Approved - Done',
        newApprovalStatus: 'BUTUH APPROVAL',
        newWoAgentStatus: 'In Progress',
        newTicketResult: 'Open'
      }
    ]
  });

  const reopenedEval = evaluateTicketMyRepublicStatus(reopenedTicket, 'super_admin');
  assert.equal(reopenedEval.includeInTicketMyRepublic, true);
  assert.equal(reopenedEval.hasDispatchApprovalData, true);
  assert.equal(reopenedEval.isCurrentlyApproved, false);
  assert.equal(reopenedEval.isCurrentlyReopened, true);
  assert.equal(reopenedEval.isEligibleForReopen, false);
  assert.equal(reopenedEval.canActorReopen, false);
  assert.equal(getDispatchApprovalHistoryList(reopenedTicket).length, 1);

  const summary = computeTicketMyRepublicSummary(
    [makeBaseTicket({ id: 't-open' }), approvedTicket, reopenedTicket],
    '2026-11-28',
    'dispatch'
  );
  assert.equal(summary.totalInCenter, 2);
  assert.equal(summary.totalApproved, 1);
  assert.equal(summary.totalEligibleForReopen, 1);
  assert.equal(summary.totalAlreadyReopened, 1);
  assert.equal(summary.approvedTodayWIB, 2);
  assert.equal(summary.reopenedTodayWIB, 1);
});
