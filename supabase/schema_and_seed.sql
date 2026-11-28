-- FIBO Smart Space — Supabase PostgreSQL Schema & Initial Rooms Seed
-- Run this script in Supabase Dashboard > SQL Editor when setting up a fresh project.
-- Idempotent: safe to run multiple times without overwriting existing rooms.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rooms (
  id text PRIMARY KEY,
  name text,
  floor integer NOT NULL DEFAULT 3,
  capacity integer NOT NULL DEFAULT 8,
  status text NOT NULL DEFAULT 'available',
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_url text,
  type text NOT NULL DEFAULT 'Meeting Room',
  description text,
  next_available text DEFAULT 'Now',
  amenities jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  role text NOT NULL DEFAULT 'user',
  daily_quota_hours numeric NOT NULL DEFAULT 4,
  remaining_quota numeric NOT NULL DEFAULT 20,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text NOT NULL REFERENCES public.rooms(id) ON UPDATE CASCADE ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'การใช้งานห้อง',
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  attendees integer NOT NULL DEFAULT 1,
  people integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending',
  booked_by text,
  email text,
  date text,
  duration_hours numeric,
  check_in_deadline timestamptz,
  checked_in_at timestamptz,
  expires_at timestamptz,
  batch_id uuid,
  requester_level text NOT NULL DEFAULT 'bachelor',
  purpose_type text NOT NULL DEFAULT 'other',
  course_name text,
  contact_phone text,
  need_aircon boolean NOT NULL DEFAULT false,
  recurrence_type text NOT NULL DEFAULT 'single',
  recurrence_summary text,
  original_room_id text,
  moved_note text,
  admin_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  gcal_event_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_bookings_room_id ON public.bookings(room_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON public.bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_start_time ON public.bookings(start_time);
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON public.bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_batch_id ON public.bookings(batch_id);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON public.bookings(date);

-- ============================================================================
-- 3. Row Level Security (RLS)
-- Note: Public SELECT on rooms and bookings is required for the unauthenticated
-- schedule preview on /login. Write policies below allow authenticated users to
-- match current app behavior; tighten to admin-only writes if required later.
-- ============================================================================

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- rooms policies
DROP POLICY IF EXISTS "rooms_select_public" ON public.rooms;
CREATE POLICY "rooms_select_public"
  ON public.rooms FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "rooms_insert_authenticated" ON public.rooms;
CREATE POLICY "rooms_insert_authenticated"
  ON public.rooms FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "rooms_update_authenticated" ON public.rooms;
CREATE POLICY "rooms_update_authenticated"
  ON public.rooms FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "rooms_delete_authenticated" ON public.rooms;
CREATE POLICY "rooms_delete_authenticated"
  ON public.rooms FOR DELETE
  TO authenticated
  USING (true);

-- bookings policies
DROP POLICY IF EXISTS "bookings_select_public" ON public.bookings;
CREATE POLICY "bookings_select_public"
  ON public.bookings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "bookings_insert_authenticated" ON public.bookings;
CREATE POLICY "bookings_insert_authenticated"
  ON public.bookings FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "bookings_update_authenticated" ON public.bookings;
CREATE POLICY "bookings_update_authenticated"
  ON public.bookings FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "bookings_delete_authenticated" ON public.bookings;
CREATE POLICY "bookings_delete_authenticated"
  ON public.bookings FOR DELETE
  TO authenticated
  USING (true);

-- profiles policies
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ============================================================================
-- 4. Initial Rooms Seed (16 rooms)
-- ============================================================================

INSERT INTO public.rooms (id, name, floor, capacity, status, features, image_url, type, description, next_available, amenities)
VALUES
  ('FB201', 'FB201', 2, 40, 'available', '[]'::jsonb, NULL, 'Lecture Room', 'ห้องบรรยายขนาดกลาง พร้อมโปรเจกเตอร์', 'Now', '[]'::jsonb),
  ('FB202', 'FB202', 2, 50, 'available', '[]'::jsonb, NULL, 'Lecture Room', 'ห้องเรียนบรรยายขนาดใหญ่ เหมาะสำหรับการสอนและสัมมนา', 'Now', '[]'::jsonb),
  ('FB302', 'FB302', 3, 8, 'available', '[]'::jsonb, NULL, 'Meeting Room', 'ห้องประชุมกลุ่มย่อย สำหรับระดมสมอง', 'Now', '[]'::jsonb),
  ('FB303', 'FB303', 3, 8, 'available', '[]'::jsonb, NULL, 'Meeting Room', 'ห้องประชุมกลุ่มย่อย พร้อมจอทีวีและไวท์บอร์ด', 'Now', '[]'::jsonb),
  ('FB304', 'FB304', 3, 10, 'available', '[]'::jsonb, NULL, 'Meeting Room', 'ห้องประชุมขนาดกลาง เหมาะสำหรับพูดคุยงานกลุ่มและโครงงาน', 'Now', '[]'::jsonb),
  ('FB305', 'FB305', 3, 12, 'available', '[]'::jsonb, NULL, 'Meeting Room', 'ห้องประชุมพร้อมระบบเสียง เหมาะสำหรับการนำเสนอ', 'Now', '[]'::jsonb),
  ('FB306', 'FB306', 3, 6, 'available', '[]'::jsonb, NULL, 'Study Room', 'ห้องค้นคว้ากลุ่มย่อย พร้อมคอมพิวเตอร์ประจำห้อง', 'Now', '[]'::jsonb),
  ('FB401', 'FB401', 4, 15, 'available', '[]'::jsonb, NULL, 'Lab/Workshop', 'ห้องปฏิบัติการและเวิร์กช็อปหุ่นยนต์', 'Now', '[]'::jsonb),
  ('FB403', 'FB403', 4, 8, 'available', '[]'::jsonb, NULL, 'Study Room', 'ห้องค้นคว้าและออกแบบ', 'Now', '[]'::jsonb),
  ('FIBO-301', 'ห้องประชุมกลุ่มย่อย FIBO-301', 3, 8, 'available', '[]'::jsonb, NULL, 'Meeting Room', 'ห้องประชุมกลุ่มย่อย พร้อมไวท์บอร์ด', 'Now', '["Whiteboard","Monitor","WiFi"]'::jsonb),
  ('FIBO-302', 'ห้องศึกษาค้นคว้า FIBO-302', 3, 4, 'available', '[]'::jsonb, NULL, 'Study Room', 'ห้องศึกษาค้นคว้ากลุ่มย่อย', 'Now', '["Whiteboard","Power Outlets"]'::jsonb),
  ('FIBO-401', 'ห้องสัมมนา FIBO-401', 4, 12, 'available', '[]'::jsonb, NULL, 'Conference Room', 'ห้องสัมมนาและประชุมขนาดกลาง', 'Now', '["Projector","Sound System","Whiteboard"]'::jsonb),
  ('FIBO-402', 'FIBO-402', 4, 12, 'available', '[]'::jsonb, NULL, 'Meeting Room', 'ห้องประชุมโปรเจกต์กลุ่ม ชั้น 4', 'Now', '[]'::jsonb),
  ('FIBO-501', 'Co-Working Space FIBO-501', 5, 10, 'available', '[]'::jsonb, NULL, 'Co-Working Space', 'พื้นที่ทำงานร่วมและระดมสมอง', 'Now', '["Whiteboard","Movable Desks"]'::jsonb),
  ('FIBO-505', 'FIBO-505', 5, 20, 'available', '[]'::jsonb, NULL, 'Conference Room', 'ห้องประชุมใหญ่ชั้น 5 สำหรับสัมมนา', 'Now', '[]'::jsonb),
  ('FIBO-601', 'ห้องปฏิบัติการ FIBO-601', 6, 6, 'available', '[]'::jsonb, NULL, 'Lab Space', 'ห้องปฏิบัติการวิจัยและพัฒนา', 'Now', '["Monitor","High-Speed LAN"]'::jsonb)
ON CONFLICT (id) DO NOTHING;
