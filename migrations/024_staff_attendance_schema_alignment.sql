-- =============================================================================
-- MORAJAWS MIGRATION 024: STAFF ATTENDANCE SCHEMA ALIGNMENT
-- Non-destructive additive alignment for public.staff_attendance based on
-- full-stack source code audit (server/staffAttendanceService.ts &
-- src/types/attendance.ts).
--
-- Scope:
--   ONLY modifies public.staff_attendance.
--   Does NOT modify Auth, Work Order, GPS workflow, or public.staff_presence.
--   Does NOT drop any existing data, tables, buckets, policies, or columns.
-- =============================================================================

BEGIN;

-- 1. Add missing selfie metadata & timestamp columns used by INSERT / SELECT
ALTER TABLE public.staff_attendance
  ADD COLUMN IF NOT EXISTS selfie_mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  ADD COLUMN IF NOT EXISTS selfie_size_bytes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Ensure defaults remain present even if columns were previously created manually
ALTER TABLE public.staff_attendance
  ALTER COLUMN selfie_mime_type SET DEFAULT 'image/jpeg',
  ALTER COLUMN selfie_size_bytes SET DEFAULT 0,
  ALTER COLUMN updated_at SET DEFAULT now();

-- 2. Align gps_accuracy nullability with normalizeGpsAccuracy() -> number | null
--    (Browser geolocation or fallback flows may legitimately omit accuracy / pass NULL)
ALTER TABLE public.staff_attendance
  ALTER COLUMN gps_accuracy DROP NOT NULL;

-- 3. Add non-destructive validation constraints if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_staff_attendance_selfie_mime_type'
      AND conrelid = 'public.staff_attendance'::regclass
  ) THEN
    ALTER TABLE public.staff_attendance
      ADD CONSTRAINT chk_staff_attendance_selfie_mime_type
      CHECK (selfie_mime_type IS NULL OR btrim(selfie_mime_type) <> '');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_staff_attendance_selfie_size_bytes'
      AND conrelid = 'public.staff_attendance'::regclass
  ) THEN
    ALTER TABLE public.staff_attendance
      ADD CONSTRAINT chk_staff_attendance_selfie_size_bytes
      CHECK (selfie_size_bytes IS NULL OR selfie_size_bytes >= 0);
  END IF;
END $$;

-- 4. Attach updated_at trigger if morajaws_set_updated_at() exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc WHERE proname = 'morajaws_set_updated_at'
  ) THEN
    DROP TRIGGER IF EXISTS trg_staff_attendance_updated_at ON public.staff_attendance;
    CREATE TRIGGER trg_staff_attendance_updated_at
      BEFORE UPDATE ON public.staff_attendance
      FOR EACH ROW
      EXECUTE FUNCTION public.morajaws_set_updated_at();
  END IF;
END $$;

-- 5. Force PostgREST schema cache reload so new/altered columns are immediately visible
NOTIFY pgrst, 'reload schema';

COMMIT;
