-- FIBO Smart Space — Approval Workflow & Multi-Day Recurring Bookings Migration
-- Run in Supabase Dashboard > SQL Editor (idempotent)

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS batch_id uuid,
  ADD COLUMN IF NOT EXISTS requester_level text NOT NULL DEFAULT 'bachelor',
  ADD COLUMN IF NOT EXISTS purpose_type text NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS course_name text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS need_aircon boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recurrence_type text NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS recurrence_summary text,
  ADD COLUMN IF NOT EXISTS original_room_id text,
  ADD COLUMN IF NOT EXISTS moved_note text,
  ADD COLUMN IF NOT EXISTS admin_note text,
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS gcal_event_id text;

CREATE INDEX IF NOT EXISTS idx_bookings_batch_id ON public.bookings(batch_id);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON public.bookings(date);
