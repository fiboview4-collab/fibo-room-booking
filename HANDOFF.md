# คู่มือส่งมอบโปรเจกต์ FIBO Smart Space (ย้ายไปบัญชี FIBO View)

เอกสารนี้สรุปขั้นตอนการย้าย **Database (Supabase)**, **GitHub Repository** และ **Google Calendar OAuth** จากบัญชีส่วนตัวไปยังบัญชี **FIBO View**

---

## 1. ย้าย Supabase Database ไปที่เมล FIBO View

### วิธีที่ 1: Transfer Project (แนะนำ — ง่ายที่สุด ไม่ต้องตั้งค่าใหม่)
1. เข้า Supabase Dashboard ของโปรเจกต์ปัจจุบันด้วยบัญชีเดิม
2. ไปที่ **Organization > Team > Invite** แล้วเชิญเมล **FIBO View** โดยกำหนดสิทธิ์เป็น **Owner**
3. กดยืนยันคำเชิญจากกล่องจดหมายของเมล FIBO View
4. ไปที่ **Project Settings > General > Transfer project** ย้ายโปรเจกต์เข้า Organization ของเมล FIBO View (จากนั้นค่อยลบเมลส่วนตัวออกจาก Team)
   - *ข้อดี:* ข้อมูลห้อง/การจอง, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` และ Microsoft Azure OAuth (`@kmutt.ac.th`) ใช้ต่อได้ทันที

### วิธีที่ 2: สร้างโปรเจกต์ Supabase ใหม่ 100%
1. สมัคร/สร้างโปรเจกต์ใหม่บน Supabase ด้วยเมล **FIBO View**
2. เปิดเมนู **SQL Editor** แล้วนำเนื้อหาทั้งหมดในไฟล์ [`supabase/schema_and_seed.sql`](./supabase/schema_and_seed.sql) มารัน เพื่อสร้างตาราง `rooms`, `bookings`, `profiles`, RLS Policies และข้อมูลห้องเริ่มต้นทั้ง 16 ห้อง
3. ตั้งค่า Login ด้วยบัญชี KMUTT: ไปที่ **Authentication > Providers > Azure** เปิดใช้งานและใส่ Microsoft Tenant / Client credentials รวมถึงเพิ่ม Redirect URL `/auth/callback` (เช่น `http://localhost:3001/auth/callback` และโดเมนจริง)
4. นำ **Project URL** และ **Anon Key** จาก **Project Settings > API** มาใส่ใน `.env.local` (ดูตัวอย่างใน [`.env.example`](./.env.example))

---

## 2. ย้าย GitHub Repository ไปที่บัญชี FIBO View

### วิธีที่ 1: Transfer Ownership (แนะนำ — ประวัติ Commit อยู่ครบและลิงก์เดิม Redirect อัตโนมัติ)
1. เปิด Repository ปัจจุบัน (`taweesap-nakj/fibo-room-booking`) ด้วยบัญชีเดิม
2. ไปที่ **Settings > General > Danger Zone > Transfer ownership**
3. กรอก Username หรือ Organization ของบัญชี **FIBO View** แล้วกดยืนยัน
4. บนเครื่องที่พัฒนา ให้สลับ Git identity (ถ้าต้องการ) และเข้าสู่ระบบ Git ด้วยบัญชีใหม่:
   ```bash
   git config user.name "<FIBO View Name>"
   git config user.email "<fibo-view-email>"
   ```

### วิธีที่ 2: Push ไปที่ Repository ใหม่ของ FIBO View
1. สร้าง Repository ว่าง (ไม่ต้องสร้าง README/.gitignore ซ้ำ) บนบัญชี GitHub ของ **FIBO View**
2. สลับ Remote และ Push ประวัติทั้งหมดขึ้นไป:
   ```bash
   git remote set-url origin <NEW_GITHUB_REPO_URL>
   git push -u origin main
   ```

---

## 3. เปลี่ยนการเชื่อมต่อ Google Calendar เป็นบัญชี FIBO View

ระบบใช้ `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` และ `GOOGLE_REFRESH_TOKEN` สำหรับอ่านตารางเรียน/กิจกรรมจาก Google Calendar (`/api/calendar`)

1. เข้า **Google Cloud Console** ด้วยบัญชี **FIBO View** > สร้างโปรเจกต์ (หรือเลือกโปรเจกต์ที่มีอยู่) แล้วเปิดใช้งาน **Google Calendar API**
2. ไปที่ **APIs & Services > Credentials > Create Credentials > OAuth client ID** (ประเภท Web application)
3. เพิ่ม **Authorized redirect URIs**:
   - `http://localhost:3001/api/google/callback`
   - `https://<production-domain>/api/google/callback` (ถ้ามี deploy จริง)
4. นำ `GOOGLE_CLIENT_ID` และ `GOOGLE_CLIENT_SECRET` ใหม่มาใส่ใน `.env.local`
5. รันเซิร์ฟเวอร์แล้วเปิดเบราว์เซอร์ไปที่ `http://localhost:3001/api/google/auth` จากนั้นล็อกอินด้วยบัญชี **FIBO View** ที่มีสิทธิ์อ่านปฏิทินห้อง
6. คัดลอก `GOOGLE_REFRESH_TOKEN=...` ที่แสดงบนหน้าจอมาวางทับใน `.env.local` และ Environment Variables บนระบบ Hosting (เช่น Vercel)

---

## 4. สิทธิ์ Admin และการรันระบบ

- **สิทธิ์ Admin:** ระบบตรวจสอบจาก `email === "admin@fibo.kmutt.ac.th"` หรือ `profiles.role === "admin"` หรือ `user_metadata.role === "admin"`
- **การติดตั้งและรันระบบ:**
  ```powershell
  npm install
  Copy-Item .env.example .env.local
  # แก้ไขค่าจริงใน .env.local ให้ครบทั้ง 5 ตัวแปร

  npm run build
  ```
- **รัน Development Server บน Windows (เครือข่ายที่มี Proxy / Custom Root CA):**
  ```powershell
  $env:NODE_OPTIONS="--use-system-ca"; npm run dev -- -p 3001
  ```
