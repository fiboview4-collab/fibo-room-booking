"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { GoogleCalendarEventItem } from "@/lib/google-calendar";
import { ACTIVE_BOOKING_STATUSES } from "@/lib/booking";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  DoorOpen,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  X,
} from "lucide-react";

const LEFT_TAGS = [
  { label: "RoboticsLab", rotate: "-rotate-6", offset: "translate-x-4 lg:translate-x-8", delay: "fibo-float-d1", pop: "fibo-delay-3" },
  { label: "MultiDayBooking", rotate: "rotate-2", offset: "-translate-x-1 lg:-translate-x-2", delay: "fibo-float-d2", pop: "fibo-delay-4" },
  { label: "KMUTT", rotate: "-rotate-3", offset: "translate-x-6 lg:translate-x-10", delay: "fibo-float-d3", pop: "fibo-delay-5" },
];

const RIGHT_TAGS = [
  { label: "AdminApproval", rotate: "rotate-6", offset: "-translate-x-4 lg:-translate-x-8", delay: "fibo-float-d2", pop: "fibo-delay-3" },
  { label: "GoogleCalendar", rotate: "-rotate-3", offset: "translate-x-1 lg:translate-x-2", delay: "fibo-float-d3", pop: "fibo-delay-4" },
  { label: "RealTimeRoom", rotate: "rotate-3", offset: "-translate-x-6 lg:-translate-x-10", delay: "fibo-float-d1", pop: "fibo-delay-5" },
];

const ALL_TAGS = ["RoboticsLab", "MultiDayBooking", "AdminApproval", "GoogleCalendar", "KMUTT"];

const FEATURES = [
  {
    icon: MousePointerClick,
    title: "Multi-Day Booking",
    desc: "ขอใช้ห้องได้ทั้งรายวัน รายสัปดาห์ หรือต่อเนื่องหลายวัน พร้อมเลือกห้องสำรองเฉพาะวันที่ชนตาราง",
    gradient: "from-[#ff6b00] to-amber-400",
    glow: "shadow-orange-500/30",
  },
  {
    icon: CalendarDays,
    title: "Real-Time Schedule",
    desc: "ซิงค์ตารางสอนจาก Google Calendar แบบเรียลไทม์ เห็นช่วงว่างของทุกห้องในหน้าเดียว",
    gradient: "from-sky-500 to-indigo-500",
    glow: "shadow-sky-500/30",
  },
  {
    icon: ClipboardCheck,
    title: "Admin Approval Flow",
    desc: "ส่งคำขอพร้อมรายละเอียดรายวิชา งานแข่ง หรือวิจัย ให้แอดมินตรวจสอบและอนุมัติได้ทันที",
    gradient: "from-slate-800 to-slate-600",
    glow: "shadow-slate-900/25",
  },
];

const TIMELINE_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const TIMELINE_START = 8;
const TIMELINE_END = 21;
const TIMELINE_SPAN = TIMELINE_END - TIMELINE_START;

interface PublicRoom {
  id: string;
  name: string;
  floor: number;
  capacity: number;
  type: string;
  status: string;
}

interface PublicBookingSlot {
  id: string;
  roomId: string;
  title: string;
  date: string;
  startHour: number;
  endHour: number;
  startTimeStr: string;
  endTimeStr: string;
  status: string;
  people: number;
}

function getBangkokDateStr(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

function formatThaiTodayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("th-TH", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatBangkokTimeParts(date: Date): { hourDecimal: number; timeStr: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const normalizedHour = hour === 24 ? 0 : hour;

  return {
    hourDecimal: normalizedHour + minute / 60,
    timeStr: `${String(normalizedHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export default function LoginPage() {
  const router = useRouter();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [currentTime, setCurrentTime] = useState("");
  const [nowDecimal, setNowDecimal] = useState<number | null>(null);

  // Today's live schedule state (displayed below Features section)
  const [todayStr] = useState<string>(() => getBangkokDateStr());
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [todayBookings, setTodayBookings] = useState<PublicBookingSlot[]>([]);
  const [gcalEvents, setGcalEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState<boolean>(true);
  const [floorFilter, setFloorFilter] = useState<number | "all">("all");

  useEffect(() => {
    const updateTime = () => {
      const parts = formatBangkokTimeParts(new Date());
      setCurrentTime(parts.timeStr);
      setNowDecimal(parts.hourDecimal);
    };
    updateTime();
    const timer = setInterval(updateTime, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) {
        router.replace("/");
      }
    };
    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) {
          router.replace("/");
        }
      }
    );
    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [router]);

  // Scroll-reveal for static section wrappers
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".fibo-reveal"));
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const loadTodaySchedule = useCallback(async () => {
    setScheduleLoading(true);
    try {
      const [roomsRes, bookingsRes, calendarRes] = await Promise.all([
        supabase.from("rooms").select("*").order("id", { ascending: true }),
        supabase
          .from("bookings")
          .select("id, room_id, title, start_time, end_time, status, people, attendees")
          .in("status", [...ACTIVE_BOOKING_STATUSES])
          .order("start_time", { ascending: true }),
        fetch(`/api/calendar?date=${encodeURIComponent(todayStr)}`, {
          cache: "no-store",
        })
          .then((r) => r.json())
          .catch(() => ({ events: [] })),
      ]);

      if (roomsRes.data && roomsRes.data.length > 0) {
        const cleaned = roomsRes.data
          .filter((r: Record<string, unknown>) => {
            const upper = String(r.id || "").toUpperCase();
            return !upper.startsWith("SB-") && !upper.startsWith("FIBO-");
          })
          .map((r: Record<string, unknown>) => ({
            id: String(r.id),
            name: String(r.name || String(r.id).toUpperCase()),
            floor:
              Number(r.floor) ||
              Number(String(r.id).replace(/\D/g, "")[0]) ||
              3,
            capacity: Number(r.capacity) || 8,
            type: String(r.type || "Room"),
            status: String(r.status || "available"),
          }));
        setRooms(cleaned);
      } else {
        setRooms([
          { id: "FB201", name: "FB201", floor: 2, capacity: 40, type: "Lecture Room", status: "available" },
          { id: "FB202", name: "FB202", floor: 2, capacity: 50, type: "Training Room", status: "available" },
          { id: "FB304", name: "FB304", floor: 3, capacity: 10, type: "Studio", status: "available" },
          { id: "FB306", name: "FB306", floor: 3, capacity: 6, type: "Computer Room", status: "available" },
        ]);
      }

      if (bookingsRes.data) {
        const nowMs = Date.now();
        const mapped: PublicBookingSlot[] = bookingsRes.data
          .map((b: Record<string, unknown>) => {
            const start = new Date(String(b.start_time));
            const end = new Date(String(b.end_time));
            const bDateStr = start.toLocaleDateString("en-CA", {
              timeZone: "Asia/Bangkok",
            });
            const sParts = formatBangkokTimeParts(start);
            const eParts = formatBangkokTimeParts(end);
            return {
              id: String(b.id),
              roomId: String(b.room_id || "").toUpperCase(),
              title: String(b.title || "จองใช้งานห้อง"),
              date: bDateStr,
              startHour: sParts.hourDecimal,
              endHour: eParts.hourDecimal,
              startTimeStr: sParts.timeStr,
              endTimeStr: eParts.timeStr,
              status: String(b.status || "pending"),
              people: Number(b.people ?? b.attendees) || 1,
              endMs: end.getTime(),
            };
          })
          .filter((b) => b.date === todayStr && b.endMs > nowMs - 3600000);

        setTodayBookings(mapped);
      }

      setGcalEvents(
        Array.isArray(calendarRes?.events) ? calendarRes.events : []
      );
    } catch (err) {
      console.error("Failed to load public schedule:", err);
    } finally {
      setScheduleLoading(false);
    }
  }, [todayStr]);

  useEffect(() => {
    loadTodaySchedule();
  }, [loadTodaySchedule]);

  useEffect(() => {
    if (!showAuthModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAuthModal(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showAuthModal]);

  const openModal = (initialMode: "login" | "register" = "login") => {
    setMode(initialMode);
    setErrorMsg("");
    setSuccessMsg("");
    setShowAuthModal(true);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleMicrosoftLogin = async () => {
    setErrorMsg("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "azure",
        options: {
          scopes: "email openid profile",
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "ไม่สามารถเชื่อมต่อ Microsoft SSO ได้";
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      window.location.href = "/";
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
      setErrorMsg(
        msg.includes("Invalid login credentials")
          ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง"
          : msg
      );
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const cleanName = fullName.trim();
      const cleanEmail = email.trim();
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
          },
        },
      });
      if (error) throw error;

      if (data.user) {
        await supabase.from("profiles").upsert({
          id: data.user.id,
          email: cleanEmail,
          full_name: cleanName,
          role: "user",
        });
      }

      if (data.session) {
        window.location.href = "/";
        return;
      }

      setSuccessMsg(
        "สมัครสมาชิกสำเร็จ! กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชี หรือลองเข้าสู่ระบบ"
      );
      setMode("login");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "ไม่สามารถสมัครสมาชิกได้";
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const uniqueFloors = Array.from(new Set(rooms.map((r) => r.floor))).sort(
    (a, b) => a - b
  );
  const visibleRooms =
    floorFilter === "all"
      ? rooms
      : rooms.filter((r) => r.floor === floorFilter);

  const isRoomBusyNow = (roomId: string): boolean => {
    if (nowDecimal === null) return false;
    const upper = roomId.toUpperCase();
    const bookingBusy = todayBookings.some(
      (b) => b.roomId === upper && b.startHour <= nowDecimal && nowDecimal < b.endHour
    );
    if (bookingBusy) return true;
    return gcalEvents.some(
      (ev) =>
        ev.roomIds?.some((rid) => rid.toUpperCase() === upper) &&
        (ev.isAllDay || (ev.startHour <= nowDecimal && nowDecimal < ev.endHour))
    );
  };

  const busyNowCount = rooms.filter((r) => isRoomBusyNow(r.id)).length;
  const availableNowCount = rooms.length - busyNowCount;
  const todayQueueCount =
    todayBookings.length +
    gcalEvents.filter((ev) => (ev.roomIds?.length ?? 0) > 0).length;
  const statsReady = !scheduleLoading || rooms.length > 0;
  const currentHourInt = nowDecimal === null ? -1 : Math.floor(nowDecimal);

  return (
    <div
      translate="no"
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col overflow-x-hidden selection:bg-orange-200 selection:text-orange-950"
    >
      {/* ================= HERO ================= */}
      <section className="relative min-h-[100svh] flex flex-col overflow-hidden bg-white">
        {/* Background: FIBO building with cinematic zoom + soft color orbs */}
        <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
          <img
            src="/fibo-building.jpg"
            alt="อาคารสถาบันวิทยาการหุ่นยนต์ภาคสนาม (FIBO) มจธ."
            className="fibo-kenburns w-full h-full object-cover object-[50%_28%]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-sky-200/30 via-white/45 to-white" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_52%,rgba(255,255,255,0.88)_0%,rgba(255,255,255,0.5)_42%,rgba(255,255,255,0)_72%)]" />
          <div
            className="fibo-blob w-[38rem] h-[38rem] -left-40 top-1/3 opacity-60"
            style={{ background: "radial-gradient(circle, rgba(255,107,0,0.22) 0%, rgba(255,107,0,0) 65%)" }}
          />
          <div
            className="fibo-blob w-[34rem] h-[34rem] -right-32 top-10 opacity-60"
            style={{ background: "radial-gradient(circle, rgba(56,189,248,0.25) 0%, rgba(56,189,248,0) 65%)", animationDelay: "-6s" }}
          />
          <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-slate-50 via-slate-50/80 to-transparent" />
        </div>

        {/* Floating Liquid Glass Header */}
        <header className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 fibo-rise">
          <div className="fibo-liquid rounded-full flex items-center justify-between gap-3 pl-2 pr-2 py-2">
            <div className="flex items-center gap-2.5 pl-1">
              <div className="w-10 h-10 rounded-full bg-white border border-orange-200/80 flex items-center justify-center shadow-sm p-1.5">
                <img src="/logo.svg" alt="FIBO" className="w-full h-full object-contain rounded-full" />
              </div>
              <div className="leading-tight">
                <span className="block font-extrabold text-sm sm:text-base tracking-tight text-slate-900">
                  FIBO Smart Space
                </span>
                <span className="hidden sm:block text-[11px] font-semibold text-slate-500">
                  Room Reservation • KMUTT
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {currentTime && (
                <div className="hidden sm:flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold text-slate-700 bg-white/70 border border-white">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 fibo-live-dot" />
                  <Clock className="w-3.5 h-3.5 text-orange-500" />
                  <span>{currentTime} น.</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => openModal("login")}
                className="fibo-shine inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-full px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold shadow-lg shadow-slate-900/20 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-orange-300" />
                <span>เข้าสู่ระบบ</span>
              </button>
            </div>
          </div>
        </header>

        {/* Hero Stage (vertically centered within the viewport) */}
        <div className="relative z-10 flex-1 flex items-center w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-14">
          {/* Left Floating Tag Cluster (Tablet & Desktop, crisp white pills like reference) */}
          <div className="hidden md:flex flex-col items-start gap-3 lg:gap-4 absolute left-2 lg:left-6 xl:left-10 top-[36%] lg:top-[52%] -translate-y-1/2 pointer-events-none select-none z-10">
            {LEFT_TAGS.map((tag) => (
              <div key={tag.label} className={`fibo-pop ${tag.pop}`}>
                <div className={`fibo-float ${tag.delay}`}>
                  <div
                    className={`${tag.rotate} ${tag.offset} bg-white/95 border border-white shadow-lg shadow-slate-900/10 rounded-full px-3.5 py-1.5 lg:px-4 lg:py-2 text-[11px] lg:text-xs font-bold text-slate-800 whitespace-nowrap`}
                  >
                    <span className="text-[#ff6b00] mr-0.5">#</span>
                    {tag.label}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Right Floating Tag Cluster (Tablet & Desktop, crisp white pills like reference) */}
          <div className="hidden md:flex flex-col items-end gap-3 lg:gap-4 absolute right-2 lg:right-6 xl:right-10 top-[36%] lg:top-[52%] -translate-y-1/2 pointer-events-none select-none z-10">
            {RIGHT_TAGS.map((tag) => (
              <div key={tag.label} className={`fibo-pop ${tag.pop}`}>
                <div className={`fibo-float ${tag.delay}`}>
                  <div
                    className={`${tag.rotate} ${tag.offset} bg-white/95 border border-white shadow-lg shadow-slate-900/10 rounded-full px-3.5 py-1.5 lg:px-4 lg:py-2 text-[11px] lg:text-xs font-bold text-slate-800 whitespace-nowrap`}
                  >
                    <span className="text-[#ff6b00] mr-0.5">#</span>
                    {tag.label}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="relative w-full md:max-w-xl lg:max-w-2xl xl:max-w-3xl mx-auto flex flex-col items-center text-center">
            {/* Emblem with halo */}
            <div className="fibo-rise fibo-delay-1 relative w-16 h-16 sm:w-20 sm:h-20 lg:w-24 lg:h-24 mb-4 sm:mb-6">
              <div className="fibo-halo absolute inset-0 rounded-full" />
              <div className="fibo-liquid relative w-full h-full rounded-full flex items-center justify-center p-3 sm:p-4">
                <img src="/logo.svg" alt="FIBO Smart Space Emblem" className="w-full h-full object-contain" />
              </div>
            </div>

            <div className="fibo-rise fibo-delay-2 inline-flex items-center gap-2 rounded-full fibo-liquid px-3.5 py-1 sm:px-4 sm:py-1.5 text-[11px] sm:text-xs font-bold text-slate-700 mb-3 sm:mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-[#ff6b00] fibo-live-dot" />
              <span>Institute of Field Robotics • KMUTT</span>
            </div>

            <h1 className="fibo-rise fibo-delay-2 text-[2.45rem] leading-[1.06] sm:text-5xl lg:text-7xl xl:text-[5rem] font-black tracking-tight text-slate-900 max-w-4xl">
              FIBO <span className="fibo-gradient-text">Smart Space</span>
            </h1>

            <p className="fibo-rise fibo-delay-3 mt-3 sm:mt-5 text-sm sm:text-base lg:text-lg text-slate-600 max-w-md sm:max-w-xl lg:max-w-2xl leading-relaxed font-medium px-2">
              ระบบจองห้องปฏิบัติการและห้องประชุมอัจฉริยะ
              <br className="hidden sm:block" />
              สถาบันวิทยาการหุ่นยนต์ภาคสนาม มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี
            </p>

            <div className="fibo-rise fibo-delay-4 mt-6 sm:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3.5 w-full max-w-xs sm:max-w-none sm:w-auto">
              <button
                type="button"
                onClick={() => openModal("login")}
                className="fibo-shine group inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 bg-gradient-to-r from-[#ff6b00] to-[#ff8a3d] text-white font-bold text-sm lg:text-base px-6 lg:px-8 py-3.5 rounded-full shadow-xl shadow-orange-500/35 hover:shadow-orange-500/50 hover:-translate-y-0.5 transition-all cursor-pointer"
              >
                <span>เริ่มต้นใช้งาน / เข้าสู่ระบบ</span>
                <ArrowRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-1" />
              </button>

              <button
                type="button"
                onClick={() => scrollToSection("today-schedule")}
                className="fibo-liquid group inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 text-slate-800 font-bold text-sm lg:text-base px-6 lg:px-7 py-3.5 rounded-full hover:-translate-y-0.5 transition-all cursor-pointer"
              >
                <CalendarDays className="w-4 h-4 shrink-0 text-[#ff6b00] transition-transform group-hover:scale-110" />
                <span>ดูตารางห้องวันนี้</span>
              </button>
            </div>

            {/* Live stats glass strip */}
            <div className="fibo-rise fibo-delay-5 mt-7 sm:mt-9 fibo-liquid rounded-3xl grid grid-cols-3 divide-x divide-slate-200/70 w-full max-w-sm sm:max-w-lg">
              {[
                { label: "ห้องทั้งหมด", value: rooms.length, color: "text-slate-900" },
                { label: "ว่างตอนนี้", value: availableNowCount, color: "text-emerald-600" },
                { label: "คิววันนี้", value: todayQueueCount, color: "text-[#ff6b00]" },
              ].map((s) => (
                <div key={s.label} className="px-2 sm:px-4 py-3 sm:py-4">
                  <div key={`${s.label}-${statsReady ? s.value : "x"}`} className={`fibo-pop text-xl sm:text-3xl font-black ${s.color}`}>
                    {statsReady ? s.value : "–"}
                  </div>
                  <div className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-500">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Mobile tags (tilted white pills) */}
            <div className="flex md:hidden flex-wrap items-center justify-center gap-2 mt-6 pb-4 max-w-xs">
              {ALL_TAGS.map((tag, i) => (
                <span
                  key={tag}
                  className={`fibo-pop bg-white/95 border border-white shadow-md shadow-slate-900/8 rounded-full px-3 py-1 text-[11px] font-bold text-slate-800 ${
                    i % 2 === 0 ? "-rotate-2" : "rotate-2"
                  }`}
                  style={{ animationDelay: `${0.45 + i * 0.08}s` }}
                >
                  <span className="text-[#ff6b00]">#</span>
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Scroll cue */}
        <button
          type="button"
          onClick={() => scrollToSection("features")}
          aria-label="เลื่อนลงดูรายละเอียด"
          className="relative z-10 mx-auto mb-6 hidden sm:flex flex-col items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#ff6b00] transition-colors cursor-pointer"
        >
          <span>เลื่อนลง</span>
          <ChevronDown className="w-5 h-5 fibo-scroll-cue" />
        </button>
      </section>

      {/* ================= FEATURES ================= */}
      <section id="features" className="relative bg-slate-50 overflow-hidden scroll-mt-4">
        <div
          className="fibo-blob w-[30rem] h-[30rem] -right-40 top-0 opacity-70"
          style={{ background: "radial-gradient(circle, rgba(255,107,0,0.12) 0%, rgba(255,107,0,0) 65%)" }}
        />
        <div
          className="fibo-blob w-[28rem] h-[28rem] -left-32 bottom-0 opacity-70"
          style={{ background: "radial-gradient(circle, rgba(99,102,241,0.12) 0%, rgba(99,102,241,0) 65%)", animationDelay: "-8s" }}
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
          <div className="fibo-reveal text-center max-w-2xl mx-auto">
            <span className="inline-flex items-center gap-2 rounded-full bg-orange-50 border border-orange-200/80 px-3.5 py-1 text-xs font-bold text-[#ea580c]">
              <Sparkles className="w-3.5 h-3.5" />
              WHY FIBO SMART SPACE
            </span>
            <h2 className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-900 leading-tight">
              Why choose <span className="fibo-gradient-text">FIBO Smart Space?</span>
            </h2>
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              เชื่อมต่อตารางเรียน ตารางห้องประชุม และการเช็คอินหน้าห้องไว้ในที่เดียว
              เพื่อให้นักศึกษาและบุคลากรใช้พื้นที่ FIBO ได้คล่องตัวที่สุด
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-7">
            {FEATURES.map((f, i) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className={`fibo-reveal fibo-reveal-d${i + 1}`}>
                  <div className="fibo-feature fibo-liquid h-full rounded-[1.75rem] p-7 lg:p-8 hover:-translate-y-2 transition-[translate,box-shadow] duration-500 hover:shadow-2xl">
                    <div
                      className={`fibo-feature-icon w-14 h-14 rounded-2xl bg-gradient-to-br ${f.gradient} text-white shadow-lg ${f.glow} flex items-center justify-center`}
                    >
                      <Icon className="w-7 h-7" />
                    </div>
                    <h3 className="mt-6 text-lg lg:text-xl font-extrabold text-slate-900">{f.title}</h3>
                    <p className="mt-2 text-sm lg:text-[15px] text-slate-600 leading-relaxed">{f.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="fibo-reveal mt-10 flex justify-center">
            <button
              type="button"
              onClick={() => openModal("register")}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#ff6b00] hover:text-[#ea580c] cursor-pointer group"
            >
              <span>ยังไม่มีบัญชี? สมัครด้วยอีเมล</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>
      </section>

      {/* ================= TODAY SCHEDULE ================= */}
      <section id="today-schedule" className="relative flex-1 bg-gradient-to-b from-slate-50 to-white scroll-mt-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20">
          <div className="fibo-reveal fibo-liquid rounded-[2rem] p-5 sm:p-7 lg:p-8">
            {/* Header & Controls */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-6">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 border border-orange-200/80 px-3 py-1 text-xs font-bold text-[#ea580c] mb-3">
                  <span className="w-2 h-2 rounded-full bg-[#ff6b00] fibo-live-dot" />
                  <span>LIVE TODAY SCHEDULE</span>
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-slate-900">
                  ตารางการใช้ห้องวันนี้
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  {formatThaiTodayLabel(todayStr)} • ข้อมูลจากระบบจองห้องและ Google Calendar
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-full">
                  <button
                    type="button"
                    onClick={() => setFloorFilter("all")}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      floorFilter === "all" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    ทุกชั้น ({rooms.length})
                  </button>
                  {uniqueFloors.map((fl) => (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => setFloorFilter(fl)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        floorFilter === fl ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      ชั้น {fl}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={loadTodaySchedule}
                  disabled={scheduleLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#ff6b00] ${scheduleLoading ? "animate-spin" : ""}`} />
                  <span>รีเฟรช</span>
                </button>

                <button
                  type="button"
                  onClick={() => openModal("login")}
                  className="fibo-shine inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white shadow-sm transition-all cursor-pointer"
                >
                  <span>เข้าสู่ระบบเพื่อจองห้อง</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-600 mb-5">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-indigo-500 inline-block" />
                <span>ตารางสอน / กิจกรรม (Google Calendar)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#ff6b00] inline-block" />
                <span>อนุมัติแล้ว / กำลังใช้งาน</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-400 inline-block" />
                <span>รออนุมัติ</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded border border-slate-300 bg-white inline-block" />
                <span>ว่าง</span>
              </div>
            </div>

            {/* Desktop Timeline (08:00 - 20:00) */}
            <div className="hidden lg:block rounded-2xl border border-slate-200/80 bg-white/70 overflow-hidden">
              <div className="grid grid-cols-[200px_1fr] border-b border-slate-200 bg-slate-50/80">
                <div className="px-4 py-3 text-xs font-extrabold text-slate-500 uppercase tracking-wider border-r border-slate-200">
                  ห้อง
                </div>
                <div className="grid" style={{ gridTemplateColumns: `repeat(${TIMELINE_SPAN}, minmax(0, 1fr))` }}>
                  {TIMELINE_HOURS.map((hr) => (
                    <div
                      key={hr}
                      className={`py-3 text-center text-[11px] font-bold border-r border-slate-100 last:border-r-0 transition-colors ${
                        hr === currentHourInt ? "bg-orange-50 text-[#ff6b00]" : "text-slate-500"
                      }`}
                    >
                      {String(hr).padStart(2, "0")}:00
                    </div>
                  ))}
                </div>
              </div>

              {scheduleLoading && rooms.length === 0 ? (
                <div className="p-4 space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="fibo-shimmer h-12 rounded-xl" />
                  ))}
                </div>
              ) : visibleRooms.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">ไม่พบห้องในหมวดที่เลือก</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {visibleRooms.map((room, rowIdx) => {
                    const roomUpper = room.id.toUpperCase();
                    const roomBookings = todayBookings.filter((b) => b.roomId === roomUpper);
                    const roomGcal = gcalEvents.filter((ev) =>
                      ev.roomIds?.some((rid) => rid.toUpperCase() === roomUpper)
                    );
                    const busyNow = isRoomBusyNow(room.id);

                    return (
                      <div
                        key={room.id}
                        className="fibo-fade-up grid grid-cols-[200px_1fr] hover:bg-orange-50/30 transition-colors"
                        style={{ animationDelay: `${Math.min(rowIdx, 10) * 0.04}s` }}
                      >
                        <div className="px-4 py-3 border-r border-slate-200 flex flex-col justify-center">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-sm text-slate-900">{room.name}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                busyNow ? "bg-orange-50 text-[#ea580c]" : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {busyNow ? "ไม่ว่าง" : "ว่าง"}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                            <span>ชั้น {room.floor}</span>
                            <span className="truncate">• {room.type}</span>
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              <Users className="w-3 h-3" />
                              {room.capacity}
                            </span>
                          </div>
                        </div>

                        <div className="relative h-16">
                          <div
                            className="absolute inset-0 grid pointer-events-none"
                            style={{ gridTemplateColumns: `repeat(${TIMELINE_SPAN}, minmax(0, 1fr))` }}
                          >
                            {TIMELINE_HOURS.map((hr) => (
                              <div
                                key={hr}
                                className={`border-r border-slate-100 last:border-r-0 ${
                                  hr === currentHourInt ? "bg-orange-50/50" : ""
                                }`}
                              />
                            ))}
                          </div>

                          {roomGcal.map((ev) => {
                            const s = ev.isAllDay ? TIMELINE_START : Math.max(TIMELINE_START, ev.startHour);
                            const e = ev.isAllDay ? TIMELINE_END : Math.min(TIMELINE_END, ev.endHour);
                            if (e <= s) return null;
                            const leftPct = ((s - TIMELINE_START) / TIMELINE_SPAN) * 100;
                            const widthPct = ((e - s) / TIMELINE_SPAN) * 100;
                            return (
                              <div
                                key={`gcal-${room.id}-${ev.id}`}
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                title={`${ev.title} (${ev.isAllDay ? "ทั้งวัน" : `${ev.startTimeStr}-${ev.endTimeStr}`})`}
                                className="fibo-bar-grow fibo-event-bar absolute top-2 bottom-2 px-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/20 flex flex-col justify-center overflow-hidden"
                              >
                                <span className="text-[11px] font-bold truncate leading-tight">{ev.title}</span>
                                <span className="text-[10px] text-indigo-100 truncate">
                                  {ev.isAllDay ? "ทั้งวัน" : `${ev.startTimeStr} - ${ev.endTimeStr}`}
                                </span>
                              </div>
                            );
                          })}

                          {roomBookings.map((b) => {
                            const s = Math.max(TIMELINE_START, b.startHour);
                            const e = Math.min(TIMELINE_END, b.endHour);
                            if (e <= s) return null;
                            const leftPct = ((s - TIMELINE_START) / TIMELINE_SPAN) * 100;
                            const widthPct = ((e - s) / TIMELINE_SPAN) * 100;
                            const isApproved = b.status === "approved" || b.status === "checked_in";
                            return (
                              <div
                                key={`bk-${b.id}`}
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                title={`${b.title} (${b.startTimeStr}-${b.endTimeStr})`}
                                className={`fibo-bar-grow fibo-event-bar absolute top-2 bottom-2 px-2.5 rounded-xl shadow-md flex flex-col justify-center overflow-hidden ${
                                  isApproved
                                    ? "bg-gradient-to-r from-[#ff6b00] to-[#ff8a3d] text-white shadow-orange-500/25"
                                    : "bg-gradient-to-r from-amber-300 to-amber-400 text-slate-900 shadow-amber-400/25"
                                }`}
                              >
                                <span className="text-[11px] font-bold truncate leading-tight">{b.title}</span>
                                <span className={`text-[10px] truncate ${isApproved ? "text-orange-100" : "text-amber-950"}`}>
                                  {b.startTimeStr} - {b.endTimeStr}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mobile / Tablet Room Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden">
              {scheduleLoading && rooms.length === 0
                ? [0, 1, 2, 3].map((i) => <div key={i} className="fibo-shimmer h-24 rounded-2xl" />)
                : visibleRooms.map((room, idx) => {
                    const roomUpper = room.id.toUpperCase();
                    const roomBookings = todayBookings.filter((b) => b.roomId === roomUpper);
                    const roomGcal = gcalEvents.filter((ev) =>
                      ev.roomIds?.some((rid) => rid.toUpperCase() === roomUpper)
                    );
                    const totalBusy = roomBookings.length + roomGcal.length;
                    const busyNow = isRoomBusyNow(room.id);

                    return (
                      <div
                        key={room.id}
                        className="fibo-fade-up rounded-2xl border border-slate-200/80 bg-white/80 p-4 flex flex-col gap-3"
                        style={{ animationDelay: `${Math.min(idx, 10) * 0.04}s` }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                busyNow ? "bg-orange-50 text-[#ff6b00]" : "bg-emerald-50 text-emerald-600"
                              }`}
                            >
                              <DoorOpen className="w-5 h-5" />
                            </div>
                            <div>
                              <h3 className="font-extrabold text-base text-slate-900 leading-tight">{room.name}</h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                ชั้น {room.floor} • {room.type} • {room.capacity} คน
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                              busyNow
                                ? "bg-orange-50 text-[#ea580c] border-orange-200"
                                : totalBusy === 0
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-sky-50 text-sky-700 border-sky-200"
                            }`}
                          >
                            {busyNow ? "ไม่ว่างตอนนี้" : totalBusy === 0 ? "ว่างตลอดวัน" : `ว่างตอนนี้ • ${totalBusy} คิว`}
                          </span>
                        </div>

                        {totalBusy > 0 && (
                          <div className="space-y-1.5">
                            {roomGcal.map((ev) => (
                              <div
                                key={`m-gcal-${room.id}-${ev.id}`}
                                className="rounded-xl bg-indigo-50 border border-indigo-200/80 px-3 py-2 text-xs"
                              >
                                <div className="font-bold text-indigo-950 truncate">{ev.title}</div>
                                <div className="text-indigo-700 text-[11px]">
                                  {ev.isAllDay ? "ทั้งวัน (Google Calendar)" : `${ev.startTimeStr} - ${ev.endTimeStr} น.`}
                                </div>
                              </div>
                            ))}
                            {roomBookings.map((b) => (
                              <div
                                key={`m-bk-${b.id}`}
                                className={`rounded-xl px-3 py-2 text-xs border ${
                                  b.status === "approved" || b.status === "checked_in"
                                    ? "bg-orange-50 border-orange-200 text-orange-950"
                                    : "bg-amber-50 border-amber-200 text-amber-950"
                                }`}
                              >
                                <div className="font-bold truncate">{b.title}</div>
                                <div className="text-[11px] opacity-80">
                                  {b.startTimeStr} - {b.endTimeStr} น. •{" "}
                                  {b.status === "approved" || b.status === "checked_in"
                                    ? "อนุมัติแล้ว"
                                    : "รออนุมัติ"}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t border-slate-200/80 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#ff6b00]" />
              <span>รองรับบัญชี Microsoft KMUTT (@kmutt.ac.th) และบัญชีอีเมลระบบภายใน</span>
            </div>
            <span>FIBO Smart Building • KMUTT</span>
          </div>
        </footer>
      </section>

      {/* ================= AUTH POPUP ================= */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 p-3 sm:p-4"
          onClick={() => setShowAuthModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="min-h-full flex items-center justify-center">
            <div
              className="relative w-full max-w-md bg-white/95 border border-white rounded-[2rem] shadow-2xl shadow-slate-900/30 p-5 sm:p-7 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Decorative glow clipped cleanly inside modal */}
              <div
                className="absolute -top-24 -right-24 w-56 h-56 rounded-full pointer-events-none"
                style={{ background: "radial-gradient(circle, rgba(255,107,0,0.18) 0%, rgba(255,107,0,0) 70%)" }}
              />

              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                aria-label="ปิดหน้าต่างเข้าสู่ระบบ"
                className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 hover:rotate-90 text-slate-600 flex items-center justify-center transition-all duration-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="relative flex items-center gap-3 mb-4 pr-8">
                <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/80 flex items-center justify-center p-1.5 shadow-sm">
                  <img src="/logo.svg" alt="FIBO" className="w-full h-full object-contain rounded-xl" />
                </div>
                <div>
                  <h2 id="auth-modal-title" className="text-lg font-extrabold text-slate-900 leading-tight">
                    {mode === "login" ? "เข้าสู่ระบบ FIBO Space" : "สร้างบัญชีผู้ใช้งานใหม่"}
                  </h2>
                  <p className="text-xs text-slate-500">สถาบันวิทยาการหุ่นยนต์ภาคสนาม (KMUTT)</p>
                </div>
              </div>

              {/* Mode Tabs with sliding indicator */}
              <div className="relative grid grid-cols-2 bg-slate-100 p-1 rounded-2xl mb-4">
                <div
                  className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-white shadow-sm transition-transform duration-300 ease-out ${
                    mode === "register" ? "translate-x-full" : "translate-x-0"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setErrorMsg("");
                    setSuccessMsg("");
                  }}
                  className={`relative z-10 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    mode === "login" ? "text-slate-900" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  เข้าสู่ระบบ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setErrorMsg("");
                    setSuccessMsg("");
                  }}
                  className={`relative z-10 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    mode === "register" ? "text-slate-900" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  สมัครสมาชิก
                </button>
              </div>

              {errorMsg && (
                <div className="fibo-fade-up mb-3.5 rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {errorMsg}
                </div>
              )}
              {successMsg && (
                <div className="fibo-fade-up mb-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-700 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{successMsg}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleMicrosoftLogin}
                disabled={loading}
                className="fibo-shine w-full flex items-center justify-center gap-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm py-3 px-4 rounded-2xl shadow-lg shadow-slate-900/20 transition-all cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21" fill="none">
                  <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                  <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                </svg>
                <span>เข้าสู่ระบบด้วย Microsoft (@kmutt.ac.th)</span>
              </button>

              <div className="relative my-4 flex items-center">
                <div className="flex-1 border-t border-slate-200" />
                <span className="px-3 text-[11px] font-semibold text-slate-400">หรือใช้อีเมลและรหัสผ่าน</span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              <form onSubmit={mode === "login" ? handleEmailLogin : handleRegister} className="space-y-3">
                {mode === "register" && (
                  <div className="fibo-fade-up">
                    <label className="block text-xs font-bold text-slate-700 mb-1">ชื่อ - นามสกุล</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="เช่น ทวีทรัพย์ นาคจีน"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#ff6b00] focus:ring-4 focus:ring-orange-500/10 outline-none text-sm text-slate-900 transition-all"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">อีเมล</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@kmutt.ac.th"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#ff6b00] focus:ring-4 focus:ring-orange-500/10 outline-none text-sm text-slate-900 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">รหัสผ่าน</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="อย่างน้อย 6 ตัวอักษร"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#ff6b00] focus:ring-4 focus:ring-orange-500/10 outline-none text-sm text-slate-900 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="fibo-shine w-full mt-1 inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#ff6b00] to-[#ff8a3d] disabled:opacity-60 text-white font-bold text-sm py-3 px-4 rounded-2xl shadow-lg shadow-orange-500/30 hover:shadow-orange-500/45 transition-all cursor-pointer"
                >
                  {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                  <span>
                    {loading ? "กำลังดำเนินการ..." : mode === "login" ? "เข้าสู่ระบบด้วยอีเมล" : "ยืนยันสมัครสมาชิก"}
                  </span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
