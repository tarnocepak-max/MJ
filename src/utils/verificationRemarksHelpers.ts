export type WoVerificationActionType = 'VERIFIED' | 'APPROVED' | 'REVISION_REQUESTED';

export interface MandatoryRemarksValidationResult {
  valid: boolean;
  trimmed: string;
  error?: string;
}

export const MANDATORY_REMARKS_PLACEHOLDER =
  'Masukkan alasan atau keterangan verifikasi/approval WO...';

export function validateMandatoryRemarks(raw: unknown): MandatoryRemarksValidationResult {
  if (raw === null || raw === undefined || typeof raw !== 'string') {
    return {
      valid: false,
      trimmed: '',
      error: 'Remarks wajib diisi sebelum melanjutkan tindakan verifikasi atau approval WO.'
    };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      trimmed: '',
      error: 'Remarks wajib diisi dan tidak boleh kosong atau hanya berisi spasi.'
    };
  }
  return {
    valid: true,
    trimmed
  };
}

export function extractMandatoryRemarksFromBody(body: any): MandatoryRemarksValidationResult {
  if (!body || typeof body !== 'object') {
    return validateMandatoryRemarks(undefined);
  }
  const raw =
    body.remarks !== undefined
      ? body.remarks
      : body.notes !== undefined
      ? body.notes
      : body.reason;
  return validateMandatoryRemarks(raw);
}
