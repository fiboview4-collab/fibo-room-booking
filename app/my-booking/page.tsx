"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { autoReleaseExpiredBookings } from "@/lib/booking";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  ArrowLeft,
  Users,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Mail,
  User,
  Filter,
  Search,
  Download,
  Table2,
  LayoutGrid,
  LogIn,
  LogOut,
  X,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";

interface BookingItem {
  id: string;
  room_id: string;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  duration_hours: number;
  people: number;
  booked_by: string;
  email: string;
  status: string;
  created_at: string;
}

function getBangkokTodayStr(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

function formatTimeBangkok(isoOrTime: string): string {
  if (!isoOrTime) return "--:--";
  if (isoOrTime.includes("T")) {
    return new Date(isoOrTime).toLocaleTimeString("th-TH", {
      timeZone: "Asia/Bangkok",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  return isoOrTime;
}

function formatCreatedAtBangkok(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function BookingsManagementPage() {
  const router = useRouter();
  const todayStr = getBangkokTodayStr();

  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState("");

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [roomFilter, setRoomFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [clearBanner, setClearBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchBookingsData = async () => {
    try {
      setIsLoading(true);
      await autoReleaseExpiredBookings();

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        router.replace("/login");
        return;
      }

      const email = session.user.email || "";
      setUserEmail(email);

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .single();

      const admin =
        email === "admin@fibo.kmutt.ac.th" ||
        profile?.role === "admin" ||
        session.user.user_metadata?.role === "admin";
      setIsAdmin(admin);

      let query = supabase
        .from("bookings")
        .select("*")
        .order("start_time", { ascending: false });

      if (!admin) {
        query = query.eq("email", email);
      }

      const { data, error } = await query;
      if (error) throw error;

      if (data) {
        setBookings(data);
      }
    } catch (err) {
      console.error("Fetch bookings error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBookingsData();

    const channel = supabase
      .channel("bookings-management-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        () => fetchBookingsData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const uniqueRooms = useMemo(() => {
    return Array.from(new Set(bookings.map((b) => b.room_id).filter(Boolean))).sort();
  }, [bookings]);

  // Base filtered (search + room + date) so status counts reflect current search/date/room
  const baseFilteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (roomFilter !== "all" && b.room_id !== roomFilter) return false;
      if (dateFilter && b.date !== dateFilter) return false;
      if (!q) return true;

      return (
        b.room_id?.toLowerCase().includes(q) ||
        b.title?.toLowerCase().includes(q) ||
        b.booked_by?.toLowerCase().includes(q) ||
        b.email?.toLowerCase().includes(q) ||
        b.id?.toLowerCase().includes(q)
      );
    });
  }, [bookings, searchQuery, roomFilter, dateFilter]);

  const statusCounts = useMemo(() => {
    return {
      all: baseFilteredBookings.length,
      pending: baseFilteredBookings.filter((b) => b.status === "pending").length,
      checked_in: baseFilteredBookings.filter((b) => b.status === "checked_in").length,
      completed: baseFilteredBookings.filter((b) => b.status === "completed").length,
      cancelled: baseFilteredBookings.filter((b) => b.status === "cancelled").length,
    };
  }, [baseFilteredBookings]);

  const filteredBookings = useMemo(() => {
    if (statusFilter === "all") return baseFilteredBookings;
    return baseFilteredBookings.filter((b) => b.status === statusFilter);
  }, [baseFilteredBookings, statusFilter]);

  const historySummary = useMemo(() => {
    const completed = bookings.filter((b) => b.status === "completed").length;
    const cancelled = bookings.filter((b) => b.status === "cancelled").length;
    return {
      completed,
      cancelled,
      total: completed + cancelled,
    };
  }, [bookings]);

  // Clear history (completed & cancelled bookings only; never touches pending/checked_in)
  const handleClearHistory = async () => {
    if (historySummary.total === 0 || isClearingHistory) return;
    setIsClearingHistory(true);
    setClearBanner(null);

    try {
      let query = supabase
        .from("bookings")
        .delete()
        .in("status", ["completed", "cancelled"]);

      if (!isAdmin) {
        query = query.eq("email", userEmail);
      }

      const { data: deletedRows, error } = await query.select("id");
      if (error) throw error;

      const deletedCount = deletedRows?.length ?? 0;
      if (deletedCount === 0) {
        setShowClearModal(false);
        setClearBanner({
          type: "error",
          text: "ไม่สามารถลบประวัติในฐานข้อมูลได้ (อาจติดสิทธิ์ Delete Policy ใน Supabase)",
        });
        return;
      }

      setShowClearModal(false);
      setClearBanner({
        type: "success",
        text: `เคลียร์ประวัติที่คืนห้อง/ยกเลิกแล้วเรียบร้อย (${deletedCount} รายการ)`,
      });
      await fetchBookingsData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "เกิดข้อผิดพลาดไม่ทราบสาเหตุ";
      setShowClearModal(false);
      setClearBanner({
        type: "error",
        text: `เคลียร์ประวัติไม่สำเร็จ: ${msg}`,
      });
    } finally {
      setIsClearingHistory(false);
    }
  };

  // Admin: Check-in แทนผู้ใช้
  const handleAdminCheckIn = async (booking: BookingItem) => {
    if (!isAdmin) return;
    if (!confirm(`ยืนยัน Check-In ห้อง ${booking.room_id} ให้คุณ ${booking.booked_by || booking.email} ใช่หรือไม่?`)) {
      return;
    }

    setActionLoadingId(booking.id);
    try {
      const { error: bookingErr } = await supabase
        .from("bookings")
        .update({
          status: "checked_in",
          checked_in_at: new Date().toISOString(),
        })
        .eq("id", booking.id);
      if (bookingErr) throw bookingErr;

      await supabase
        .from("rooms")
        .update({ status: "in_use", next_available: "Occupied" })
        .eq("id", booking.room_id);

      await fetchBookingsData();
    } catch (err: any) {
      alert("ไม่สามารถ Check-In ได้: " + err.message);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Admin: บังคับคืนห้อง
  const handleAdminCheckOut = async (booking: BookingItem) => {
    if (!isAdmin) return;
    if (!confirm(`ยืนยันบังคับคืนห้อง ${booking.room_id} ของคุณ ${booking.booked_by || booking.email} ใช่หรือไม่?`)) {
      return;
    }

    setActionLoadingId(booking.id);
    try {
      const { error: bookingErr } = await supabase
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", booking.id);
      if (bookingErr) throw bookingErr;

      await supabase
        .from("rooms")
        .update({ status: "available", next_available: "Now" })
        .eq("id", booking.room_id);

      await fetchBookingsData();
    } catch (err: any) {
      alert("ไม่สามารถคืนห้องได้: " + err.message);
    } finally {
      setActionLoadingId(null);
    }
  };

  // ยกเลิกการจอง
  const handleCancelBooking = async (booking: BookingItem) => {
    const confirmMsg = isAdmin
      ? `คุณต้องการยกเลิกการจองห้อง ${booking.room_id} ของคุณ ${booking.booked_by || booking.email} ใช่หรือไม่?`
      : `คุณต้องการยกเลิกการจองห้อง ${booking.room_id} ใช่หรือไม่?`;

    if (!confirm(confirmMsg)) return;

    setActionLoadingId(booking.id);
    try {
      const { error: bookingErr } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", booking.id);

      if (bookingErr) throw bookingErr;

      await supabase
        .from("rooms")
        .update({ status: "available", next_available: "Now" })
        .eq("id", booking.room_id);

      await fetchBookingsData();
    } catch (err: any) {
      alert("ไม่สามารถยกเลิกได้: " + err.message);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Export CSV (UTF-8 BOM for Thai support in Excel)
  const handleExportCsv = () => {
    if (filteredBookings.length === 0) return;

    const escapeCsv = (val: string | number | null | undefined) => {
      const str = String(val ?? "").replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      "Booking ID",
      "Room",
      "Status",
      "Title",
      "Date",
      "Start Time",
      "End Time",
      "Duration (hrs)",
      "People",
      "Booked By",
      "Email",
      "Created At",
    ];

    const rows = filteredBookings.map((b) => [
      b.id,
      b.room_id,
      b.status,
      b.title,
      b.date,
      formatTimeBangkok(b.start_time),
      formatTimeBangkok(b.end_time),
      b.duration_hours,
      b.people,
      b.booked_by || "",
      b.email || "",
      formatCreatedAtBangkok(b.created_at),
    ]);

    const csvContent =
      "\uFEFF" +
      [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fibo-bookings-${dateFilter || todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case "checked_in":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> กำลังใช้งาน
          </span>
        );
      case "pending":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> รอเช็คอิน
          </span>
        );
      case "completed":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            คืนห้องแล้ว
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-600 border border-rose-200 whitespace-nowrap">
            <XCircle className="w-3.5 h-3.5 text-rose-500" /> ยกเลิกแล้ว
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 whitespace-nowrap">
            {status}
          </span>
        );
    }
  };

  const renderActionButtons = (b: BookingItem, compact = false) => {
    const isBusy = actionLoadingId === b.id;
    const btnPad = compact ? "px-2.5 py-1.5 text-[11px]" : "px-3.5 py-2 text-xs";

    if (b.status !== "pending" && !(isAdmin && b.status === "checked_in")) {
      return (
        <span className="text-[11px] text-slate-400 font-medium">
          {compact ? "—" : "ดำเนินการเสร็จสิ้นแล้ว"}
        </span>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {isAdmin && b.status === "pending" && (
          <button
            type="button"
            onClick={() => handleAdminCheckIn(b)}
            disabled={isBusy}
            title="Check-In แทนผู้ใช้"
            className={`inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-all disabled:opacity-50 cursor-pointer ${btnPad}`}
          >
            <LogIn className="w-3.5 h-3.5" />
            เช็คอินให้
          </button>
        )}

        {isAdmin && b.status === "checked_in" && (
          <button
            type="button"
            onClick={() => handleAdminCheckOut(b)}
            disabled={isBusy}
            title="บังคับคืนห้อง"
            className={`inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-orange-600 text-white font-bold transition-all disabled:opacity-50 cursor-pointer ${btnPad}`}
          >
            <LogOut className="w-3.5 h-3.5" />
            คืนห้องให้
          </button>
        )}

        {(b.status === "pending" || (isAdmin && b.status === "checked_in")) && (
          <button
            type="button"
            onClick={() => handleCancelBooking(b)}
            disabled={isBusy}
            className={`inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 font-bold transition-all disabled:opacity-50 cursor-pointer ${btnPad}`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {isBusy ? "กำลังจัดการ..." : isAdmin ? "ยกเลิก" : "ยกเลิกการจอง"}
          </button>
        )}
      </div>
    );
  };

  const hasActiveFilters =
    Boolean(searchQuery) || roomFilter !== "all" || Boolean(dateFilter) || statusFilter !== "all";

  return (
    <div translate="no" className="min-h-screen p-4 sm:p-6 lg:p-8 font-sans">
      <div className="max-w-[1440px] mx-auto space-y-5">
        {/* Header */}
        <div className="fibo-fade-up rounded-3xl p-5 sm:p-7 text-white bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950 border border-slate-800 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                  isAdmin
                    ? "bg-purple-500/20 text-purple-300 border-purple-400/30"
                    : "bg-orange-500/20 text-orange-300 border-orange-400/30"
                }`}
              >
                {isAdmin ? "ADMIN OVERVIEW" : "PERSONAL BOOKINGS"}
              </span>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5" /> สิทธิ์ผู้ดูแลระบบ
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {isAdmin
                ? "All Bookings — จัดการการจองทั้งหมด"
                : "My Bookings — รายการจองของฉัน"}
            </h1>
            <p className="text-xs text-slate-300">
              {isAdmin
                ? "ค้นหา กรองสถานะ เช็คอิน/คืนห้องแทนผู้ใช้ และส่งออกรายงานการใช้งานห้องทั้งหมดในระบบ"
                : `แสดงประวัติและรายการจองที่ผูกกับบัญชี ${userEmail}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={fetchBookingsData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
              รีเฟรช
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredBookings.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white shadow-sm transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV ({filteredBookings.length})
            </button>

            <button
              type="button"
              onClick={() => setShowClearModal(true)}
              disabled={historySummary.total === 0 || isClearingHistory}
              title="ลบประวัติเฉพาะรายการที่คืนห้องแล้วและยกเลิกแล้ว"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 disabled:opacity-40 text-xs font-bold text-rose-100 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-300" />
              เคลียร์ประวัติ ({historySummary.total})
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-orange-50 text-slate-900 text-xs font-bold transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> กลับหน้าหลัก
            </Link>
          </div>
        </div>

        {clearBanner && (
          <div
            className={`fibo-fade-up rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold ${
              clearBanner.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {clearBanner.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{clearBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setClearBanner(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 4 Clickable Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`fibo-glass-card text-left rounded-2xl p-4 flex items-center justify-between cursor-pointer ${
              statusFilter === "all" ? "ring-2 ring-slate-900" : ""
            }`}
          >
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">รายการทั้งหมด</p>
              <p className="text-2xl font-black text-slate-900 mt-0.5">{statusCounts.all}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("pending")}
            className={`fibo-glass-card text-left rounded-2xl p-4 flex items-center justify-between cursor-pointer ${
              statusFilter === "pending" ? "ring-2 ring-amber-500" : ""
            }`}
          >
            <div>
              <p className="text-[11px] font-bold text-amber-600 uppercase">รอเช็คอิน</p>
              <p className="text-2xl font-black text-amber-600 mt-0.5">{statusCounts.pending}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("checked_in")}
            className={`fibo-glass-card text-left rounded-2xl p-4 flex items-center justify-between cursor-pointer ${
              statusFilter === "checked_in" ? "ring-2 ring-emerald-500" : ""
            }`}
          >
            <div>
              <p className="text-[11px] font-bold text-emerald-600 uppercase">กำลังใช้งาน</p>
              <p className="text-2xl font-black text-emerald-600 mt-0.5">
                {statusCounts.checked_in}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === "completed" ? "cancelled" : "completed")
            }
            className={`fibo-glass-card text-left rounded-2xl p-4 flex items-center justify-between cursor-pointer ${
              statusFilter === "completed" || statusFilter === "cancelled"
                ? "ring-2 ring-slate-500"
                : ""
            }`}
          >
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">คืนแล้ว / ยกเลิก</p>
              <p className="text-2xl font-black text-slate-700 mt-0.5">
                {statusCounts.completed + statusCounts.cancelled}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <XCircle className="w-5 h-5" />
            </div>
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="fibo-fade-up bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Search Box */}
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาห้อง, ชื่อผู้จอง, อีเมล, หัวข้อ, #ID..."
                className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-orange-500 focus:bg-white transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Room Filter */}
            <div className="md:col-span-3">
              <select
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-orange-500"
              >
                <option value="all">ทุกห้อง ({uniqueRooms.length} ห้อง)</option>
                {uniqueRooms.map((r) => (
                  <option key={r} value={r}>
                    ห้อง {r}
                  </option>
                ))}
              </select>
            </div>

            {/* Date Filter */}
            <div className="md:col-span-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDateFilter(dateFilter === todayStr ? "" : todayStr)}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
                  dateFilter === todayStr
                    ? "bg-orange-500 text-white border-orange-500"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                วันนี้
              </button>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-orange-500"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter("")}
                  title="ล้างวันที่"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Status Pills + Desktop View Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 mr-1">
                <Filter className="w-3.5 h-3.5 text-orange-600" /> สถานะ:
              </span>
              {[
                { id: "all", label: "ทั้งหมด", count: statusCounts.all },
                { id: "pending", label: "รอเช็คอิน", count: statusCounts.pending },
                { id: "checked_in", label: "กำลังใช้งาน", count: statusCounts.checked_in },
                { id: "completed", label: "คืนห้องแล้ว", count: statusCounts.completed },
                { id: "cancelled", label: "ยกเลิกแล้ว", count: statusCounts.cancelled },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === f.id
                      ? "bg-[#EA580C] text-white shadow-sm"
                      : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80"
                  }`}
                >
                  {f.label}{" "}
                  <span
                    className={`ml-1 text-[10px] px-1.5 py-0.2 rounded-full ${
                      statusFilter === f.id
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              ))}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setRoomFilter("all");
                    setDateFilter("");
                    setStatusFilter("all");
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer"
                >
                  ล้างตัวกรอง
                </button>
              )}
            </div>

            {/* View Toggle (Desktop) */}
            <div className="hidden md:inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                ตาราง
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                การ์ด
              </button>
            </div>
          </div>
        </div>

        {/* Bookings List Content */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-20 rounded-2xl fibo-shimmer border border-slate-200"
              />
            ))}
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="fibo-glass-card rounded-3xl p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Calendar className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700">
              ไม่พบรายการจองตามเงื่อนไขที่เลือก
            </p>
            <p className="text-xs text-slate-400">
              ลองล้างตัวกรองหรือเปลี่ยนคำค้นหาใหม่อีกครั้ง
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            {viewMode === "table" && (
              <div className="hidden md:block fibo-fade-up bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4">ห้อง / รหัส</th>
                      <th className="py-3.5 px-4">สถานะ</th>
                      <th className="py-3.5 px-4">หัวข้อการใช้งาน</th>
                      <th className="py-3.5 px-4">วันและเวลา</th>
                      <th className="py-3.5 px-4">ผู้จอง</th>
                      <th className="py-3.5 px-4 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredBookings.map((b) => (
                      <tr
                        key={b.id}
                        className="hover:bg-orange-50/30 transition-colors"
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-black text-sm text-slate-900 uppercase">
                            {b.room_id}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            #{b.id.slice(0, 8).toUpperCase()}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          {renderStatusBadge(b.status)}
                          <div className="text-[10px] text-slate-400 mt-1">
                            จองเมื่อ {formatCreatedAtBangkok(b.created_at)}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top max-w-[260px]">
                          <p className="font-bold text-slate-800 break-words">
                            {b.title}
                          </p>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 mt-1">
                            <Users className="w-3 h-3 text-orange-500" />
                            {b.people} คน
                          </span>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="font-bold text-slate-800 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-orange-500" />
                            {b.date}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {formatTimeBangkok(b.start_time)} –{" "}
                            {formatTimeBangkok(b.end_time)} น. ({b.duration_hours} ชม.)
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="font-bold text-slate-800 flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {b.booked_by || "ผู้ใช้งาน"}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[190px]" title={b.email}>
                              {b.email}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top text-right">
                          <div className="flex justify-end">
                            {renderActionButtons(b, true)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Mobile Cards View (Always shown on mobile, or on desktop when viewMode === "cards") */}
            <div
              className={`grid grid-cols-1 lg:grid-cols-2 gap-3.5 ${
                viewMode === "table" ? "md:hidden" : ""
              }`}
            >
              {filteredBookings.map((b) => (
                <div
                  key={b.id}
                  className="fibo-glass-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black text-slate-900 uppercase">
                          {b.room_id}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md">
                          #{b.id.slice(0, 8).toUpperCase()}
                        </span>
                      </div>
                      {renderStatusBadge(b.status)}
                    </div>

                    <p className="text-sm font-bold text-slate-800">{b.title}</p>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50/90 border border-slate-100 rounded-xl p-3">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Calendar className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        {b.date}
                      </span>
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Users className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        {b.people} คน
                      </span>
                      <span className="col-span-2 flex items-center gap-1.5 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        {formatTimeBangkok(b.start_time)} – {formatTimeBangkok(b.end_time)} น. (
                        {b.duration_hours} ชม.)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="flex items-center gap-1 font-semibold text-slate-700">
                          <User className="w-3 h-3 text-slate-400" />
                          {b.booked_by || "ผู้ใช้งาน"}
                        </span>
                        <span className="flex items-center gap-1">
                          <Mail className="w-3 h-3 text-slate-400" />
                          {b.email}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        จองเมื่อ {formatCreatedAtBangkok(b.created_at)}
                      </span>
                    </div>
                  </div>

                  {(b.status === "pending" || (isAdmin && b.status === "checked_in")) && (
                    <div className="pt-2.5 border-t border-slate-100 flex justify-end">
                      {renderActionButtons(b, false)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Clear History Confirmation Modal */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4"
          onClick={() => !isClearingHistory && setShowClearModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-history-title"
        >
          <div className="min-h-full flex items-center justify-center">
            <div
              className="relative w-full max-w-md bg-white border border-slate-200 rounded-3xl shadow-2xl p-6 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={isClearingHistory}
                onClick={() => setShowClearModal(false)}
                aria-label="ปิดหน้าต่าง"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-start gap-3 pr-8">
                <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h2
                    id="clear-history-title"
                    className="text-lg font-black text-slate-900"
                  >
                    ยืนยันเคลียร์ประวัติการใช้งาน
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isAdmin
                      ? "ลบประวัติที่เสร็จสิ้นแล้วของระบบทั้งหมดออกจากฐานข้อมูลถาวร"
                      : "ลบประวัติที่เสร็จสิ้นแล้วในบัญชีของคุณ"}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-700">
                  <span>คืนห้องแล้ว (Completed)</span>
                  <span className="font-extrabold text-slate-900">
                    {historySummary.completed} รายการ
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>ยกเลิกแล้ว (Cancelled)</span>
                  <span className="font-extrabold text-rose-600">
                    {historySummary.cancelled} รายการ
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-black text-slate-900">
                  <span>รวมที่จะลบทั้งหมด</span>
                  <span className="text-rose-600">{historySummary.total} รายการ</span>
                </div>
              </div>

              <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-[11px] font-semibold text-emerald-800 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  รายการที่ <strong>รอเช็คอิน</strong> และ <strong>กำลังใช้งาน</strong>{" "}
                  จะยังคงอยู่ตามเดิมไม่ถูกลบ
                </span>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredBookings.length === 0 || isClearingHistory}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40 mr-auto"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  Export CSV ก่อน
                </button>

                <button
                  type="button"
                  disabled={isClearingHistory}
                  onClick={() => setShowClearModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40"
                >
                  ยกเลิก
                </button>

                <button
                  type="button"
                  disabled={isClearingHistory || historySummary.total === 0}
                  onClick={handleClearHistory}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isClearingHistory
                    ? "กำลังลบ..."
                    : `ยืนยันลบ (${historySummary.total})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
