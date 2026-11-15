# Project Context: FIBO Smart Space (KMUTT Room Reservation System)

## 1. Tech Stack & Architecture
- **Framework:** Next.js (App Router), React, TypeScript
- **Styling:** Tailwind CSS v4, Lucide React icons (Cyber Blueprint & Liquid Glass theme)
- **Backend & DB:** Supabase (PostgreSQL, Auth, Realtime CDC)
- **Deployment:** GitHub (`main` branch) auto-deployed to Vercel

## 2. Database Schema & Logic Rules
- **`rooms` table:** Uses `id` directly as the room code/name (e.g., `FB201`, `FB306`) — there is NO separate `name` column. Other columns: `floor` (number), `capacity` (number), `type` (string), `status`, `next_available`. Always filter out rooms starting with `SB-` or `FIBO-`.
- **`bookings` table:** Links to rooms via `room_id`. Statuses: `pending`, `checked_in`, `completed`, `cancelled`.
- **`profiles` table:** Stores user `role` (`admin` or normal user). Admin privileges apply if `email === "admin@fibo.kmutt.ac.th"` OR `profile.role === "admin"`.
- **Quota Rule:** Each user has a 4-hour daily quota. Early check-out releases the room immediately (`completed`), but does NOT refund used quota hours.

## 3. Completed Features (Current State)
- Full Authentication & Role-Based Access Control (Admin / User).
- Booking modal with 5-minute interval Time Picker, past-time blocking, overlap prevention, and 4-hour quota validation.
- Realtime room status sync via Supabase channels + Auto check-out timeout alert modal.
- FIBO Room Matcher modal (recommends best available room for 2, 4, 8, or 15 people).
- Kiosk / Smart Signage view (`/kiosk`) with Dark HUD & Dynamic QR Code.
- Responsive 2-row Mobile Top Navbar (`app/page.tsx`) and Pinned/Sticky Desktop Sidebar (`components/UserNav.tsx` using `h-screen sticky top-0`).
- Full Admin Room CRUD on Home (`app/page.tsx`): Create room, Edit all room fields (`id`, `floor`, `capacity`, `type` with cascade update to `bookings.room_id`), and Delete room (with cascade delete of all associated `bookings`).

## 4. Strict Technical Constraints (Do Not Break)
- **iOS Safari Crash Prevention:** NEVER use heavy nested `backdrop-blur` filters or 3D tilt animations on mobile viewports—this causes WebKit GPU memory crashes (OOM). Keep mobile UI lightweight.
- **Hydration Safety:** Preserve `translate="no"` protections against mobile browser auto-translate DOM mutations.
- **Responsive Duplication Check:** Navigation bars and action buttons have separate mobile (`lg:hidden` / `sm:hidden`) and desktop (`hidden lg:flex`) blocks. Always update both when modifying UI labels or actions.
- **Build Integrity:** Before finishing any task or pushing to Git, ensure there are zero JSX syntax errors or TypeScript build blockers so Vercel deployment succeeds.

## 5. Collaboration & Workflow Rules
- Respond in **Thai** with clear, concise, practical explanations.
- Work **step-by-step (one feature/issue at a time)**.
- Before making major architectural changes or editing large files, briefly outline the plan and ask **1–2 clarifying questions** to confirm exact requirements first.
