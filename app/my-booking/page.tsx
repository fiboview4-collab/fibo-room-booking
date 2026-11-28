"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  PURPOSE_TYPE_LABELS,
  PurposeType,
  REQUESTER_LEVEL_SHORT,
  RequesterLevel,
  approveBookings,
  autoReleaseExpiredBookings,
  formatBatchDurationSummary,
  rejectBookings,
} from "@/lib/booking";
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
  Search,
  Download,
  Table2,
  LayoutGrid,
  X,
  RefreshCw,
  AlertTriangle,
  Phone,
  Wind,
  ChevronDown,
  ChevronUp,
  ArrowRightLeft,
  GraduationCap,
  BookOpen,
} from "lucide-react";

interface BookingItem {
  id: string;
  batch_id?: string | null;
  room_id: string;
  original_room_id?: string | null;
  moved_note?: string | null;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  duration_hours: number;
  people: number;
  booked_by: string;
  email: string;
  status: string;
  requester_level?: RequesterLevel | string | null;
  purpose_type?: PurposeType | string | null;
  course_name?: string | null;
  contact_phone?: string | null;
  need_aircon?: boolean | null;
  recurrence_type?: string | null;
  recurrence_summary?: string | null;
  admin_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

interface BatchGroup {
  batchKey: string;
  items: BookingItem[];
  primary: BookingItem;
  totalDays: number;
  spanLabel: string;
  totalHours: number;
  uniqueRooms: string[];
  movedItems: BookingItem[];
  pendingIds: string[];
  approvedIds: string[];
  activeIds: string[];
  rejectedCount: number;
  completedCount: number;
  cancelledCount: number;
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

function formatThaiDateShort(dateStr: string): string {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "2-digit",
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
  const [viewMode, setViewMode] = useState<"batches" | "table">("batches");
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});
  const [actionLoadingKey, setActionLoadingKey] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<{
    ids: string[];
    label: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");

  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{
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
        .order("created_at", { ascending: false })
        .order("start_time", { ascending: true });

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

  const baseFilteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (roomFilter !== "all" && b.room_id !== roomFilter) return false;
      if (dateFilter && b.date !== dateFilter) return false;
      if (!q) return true;

      return (
        b.room_id?.toLowerCase().includes(q) ||
        b.title?.toLowerCase().includes(q) ||
        b.course_name?.toLowerCase().includes(q) ||
        b.booked_by?.toLowerCase().includes(q) ||
        b.email?.toLowerCase().includes(q) ||
        b.contact_phone?.toLowerCase().includes(q) ||
        b.id?.toLowerCase().includes(q)
      );
    });
  }, [bookings, searchQuery, roomFilter, dateFilter]);

  const statusCounts = useMemo(() => {
    const approvedCount = baseFilteredBookings.filter(
      (b) => b.status === "approved" || b.status === "checked_in"
    ).length;
    return {
      all: baseFilteredBookings.length,
      pending: baseFilteredBookings.filter((b) => b.status === "pending").length,
      approved: approvedCount,
      rejected: baseFilteredBookings.filter((b) => b.status === "rejected").length,
      completed: baseFilteredBookings.filter((b) => b.status === "completed").length,
      cancelled: baseFilteredBookings.filter((b) => b.status === "cancelled").length,
    };
  }, [baseFilteredBookings]);

  const filteredBookings = useMemo(() => {
    if (statusFilter === "all") return baseFilteredBookings;
    if (statusFilter === "approved") {
      return baseFilteredBookings.filter(
        (b) => b.status === "approved" || b.status === "checked_in"
      );
    }
    if (statusFilter === "ended") {
      return baseFilteredBookings.filter(
        (b) => b.status === "completed" || b.status === "cancelled" || b.status === "rejected"
      );
    }
    return baseFilteredBookings.filter((b) => b.status === statusFilter);
  }, [baseFilteredBookings, statusFilter]);

  const batchGroups = useMemo<BatchGroup[]>(() => {
    const map = new Map<string, BookingItem[]>();
    for (const item of filteredBookings) {
      const key = item.batch_id || item.id;
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }

    const groups: BatchGroup[] = [];
    for (const [batchKey, rawItems] of map.entries()) {
      const items = [...rawItems].sort((a, b) =>
        `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`)
      );
      const primary = items[0];
      const summary = formatBatchDurationSummary(
        items.map((i) => ({
          date: i.date,
          durationHours: Number(i.duration_hours) || 0,
        }))
      );
      const uniqueRoomsInBatch = Array.from(new Set(items.map((i) => i.room_id)));
      const movedItems = items.filter(
        (i) => (i.original_room_id && i.original_room_id !== i.room_id) || Boolean(i.moved_note)
      );
      const pendingIds = items.filter((i) => i.status === "pending").map((i) => i.id);
      const approvedIds = items
        .filter((i) => i.status === "approved" || i.status === "checked_in")
        .map((i) => i.id);
      const activeIds = [...pendingIds, ...approvedIds];

      groups.push({
        batchKey,
        items,
        primary,
        totalDays: summary.totalDays,
        spanLabel: summary.spanLabel,
        totalHours: summary.totalHours,
        uniqueRooms: uniqueRoomsInBatch,
        movedItems,
        pendingIds,
        approvedIds,
        activeIds,
        rejectedCount: items.filter((i) => i.status === "rejected").length,
        completedCount: items.filter((i) => i.status === "completed").length,
        cancelledCount: items.filter((i) => i.status === "cancelled").length,
      });
    }

    // Sort pending-containing batches first, then newest created_at
    return groups.sort((a, b) => {
      const aPend = a.pendingIds.length > 0 ? 1 : 0;
      const bPend = b.pendingIds.length > 0 ? 1 : 0;
      if (aPend !== bPend) return bPend - aPend;
      return new Date(b.primary.created_at).getTime() - new Date(a.primary.created_at).getTime();
    });
  }, [filteredBookings]);

  const historySummary = useMemo(() => {
    const completed = bookings.filter((b) => b.status === "completed").length;
    const cancelled = bookings.filter((b) => b.status === "cancelled").length;
    const rejected = bookings.filter((b) => b.status === "rejected").length;
    return {
      completed,
      cancelled,
      rejected,
      total: completed + cancelled + rejected,
    };
  }, [bookings]);

  const handleApproveIds = async (ids: string[], label: string, key: string) => {
    if (!isAdmin || ids.length === 0) return;
    setActionLoadingKey(key);
    setBannerMsg(null);
    try {
      await approveBookings(ids, userEmail);
      setBannerMsg({
        type: "success",
        text: `อนุมัติคำขอ (${label}) เรียบร้อยแล้ว`,
      });
      await fetchBookingsData();
    } catch (err: any) {
      setBannerMsg({
        type: "error",
        text: "ไม่สามารถอนุมัติได้: " + err.message,
      });
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !rejectTarget) return;
    setActionLoadingKey("reject-modal");
    setBannerMsg(null);
    try {
      await rejectBookings(rejectTarget.ids, userEmail, rejectReason);
      setBannerMsg({
        type: "success",
        text: `ปฏิเสธคำขอ (${rejectTarget.label}) เรียบร้อยแล้ว`,
      });
      setRejectTarget(null);
      setRejectReason("");
      await fetchBookingsData();
    } catch (err: any) {
      setBannerMsg({
        type: "error",
        text: "ไม่สามารถปฏิเสธคำขอได้: " + err.message,
      });
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleCancelIds = async (ids: string[], label: string, key: string) => {
    if (ids.length === 0) return;
    if (!confirm(`ยืนยันยกเลิกการจอง "${label}" ใช่หรือไม่?`)) return;

    setActionLoadingKey(key);
    setBannerMsg(null);
    try {
      const { error } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .in("id", ids);
      if (error) throw error;

      setBannerMsg({
        type: "success",
        text: `ยกเลิก "${label}" เรียบร้อยแล้ว`,
      });
      await fetchBookingsData();
    } catch (err: any) {
      setBannerMsg({
        type: "error",
        text: "ไม่สามารถยกเลิกได้: " + err.message,
      });
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleClearHistory = async () => {
    if (historySummary.total === 0 || isClearingHistory) return;
    setIsClearingHistory(true);
    setBannerMsg(null);

    try {
      let query = supabase
        .from("bookings")
        .delete()
        .in("status", ["completed", "cancelled", "rejected"]);

      if (!isAdmin) {
        query = query.eq("email", userEmail);
      }

      const { data: deletedRows, error } = await query.select("id");
      if (error) throw error;

      const deletedCount = deletedRows?.length ?? 0;
      setShowClearModal(false);
      setBannerMsg(
        deletedCount === 0
          ? {
              type: "error",
              text: "ไม่สามารถลบประวัติในฐานข้อมูลได้ (อาจติดสิทธิ์ Delete Policy ใน Supabase)",
            }
          : {
              type: "success",
              text: `เคลียร์ประวัติที่เสร็จสิ้น/ยกเลิก/ไม่อนุมัติแล้วเรียบร้อย (${deletedCount} รายการ)`,
            }
      );
      await fetchBookingsData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "เกิดข้อผิดพลาดไม่ทราบสาเหตุ";
      setShowClearModal(false);
      setBannerMsg({
        type: "error",
        text: `เคลียร์ประวัติไม่สำเร็จ: ${msg}`,
      });
    } finally {
      setIsClearingHistory(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredBookings.length === 0) return;

    const escapeCsv = (val: string | number | boolean | null | undefined) => {
      const str = String(val ?? "").replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      "Booking ID",
      "Batch ID",
      "Room",
      "Original Room",
      "Moved Note",
      "Status",
      "Requester Level",
      "Purpose Type",
      "Course / Detail",
      "Title",
      "Contact Phone",
      "Need Aircon",
      "Recurrence Summary",
      "Date",
      "Start Time",
      "End Time",
      "Duration (hrs)",
      "People",
      "Booked By",
      "Email",
      "Admin Note",
      "Reviewed By",
      "Created At",
    ];

    const rows = filteredBookings.map((b) => [
      b.id,
      b.batch_id || "",
      b.room_id,
      b.original_room_id || "",
      b.moved_note || "",
      b.status,
      REQUESTER_LEVEL_SHORT[(b.requester_level as RequesterLevel) || "bachelor"] || b.requester_level || "",
      PURPOSE_TYPE_LABELS[(b.purpose_type as PurposeType) || "other"] || b.purpose_type || "",
      b.course_name || "",
      b.title,
      b.contact_phone || "",
      b.need_aircon ? "Yes" : "No",
      b.recurrence_summary || "",
      b.date,
      formatTimeBangkok(b.start_time),
      formatTimeBangkok(b.end_time),
      b.duration_hours,
      b.people,
      b.booked_by || "",
      b.email || "",
      b.admin_note || "",
      b.reviewed_by || "",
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
      case "approved":
      case "checked_in":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> อนุมัติแล้ว
          </span>
        );
      case "pending":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> รออนุมัติ
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
            <XCircle className="w-3.5 h-3.5 text-rose-600" /> ไม่อนุมัติ
          </span>
        );
      case "completed":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            เสร็จสิ้นแล้ว
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap">
            ยกเลิกแล้ว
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

  const renderBatchStatusBadge = (group: BatchGroup) => {
    const total = group.items.length;
    if (group.pendingIds.length === total) {
      return renderStatusBadge("pending");
    }
    if (group.approvedIds.length === total) {
      return renderStatusBadge("approved");
    }
    if (group.rejectedCount === total) {
      return renderStatusBadge("rejected");
    }
    if (group.completedCount === total) {
      return renderStatusBadge("completed");
    }
    if (group.cancelledCount === total) {
      return renderStatusBadge("cancelled");
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
        อนุมัติ {group.approvedIds.length} / รอ {group.pendingIds.length} (จาก {total} วัน)
      </span>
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
                {isAdmin ? "ADMIN APPROVAL CENTER" : "MY ROOM REQUESTS"}
              </span>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5" /> สิทธิ์ผู้ดูแลระบบ
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {isAdmin
                ? "อนุมัติคำขอและจัดการการจองทั้งหมด"
                : "My Bookings — สถานะคำขอใช้ห้องของฉัน"}
            </h1>
            <p className="text-xs text-slate-300">
              {isAdmin
                ? "ดูสรุปจำนวนวัน/เดือน/ชั่วโมง ระดับผู้ขอ รายวิชา เบอร์ติดต่อ ขอใช้แอร์ และกดอนุมัติหรือปฏิเสธทั้งชุดหรือรายวันได้"
                : `แสดงคำขอและประวัติการจองทั้งหมดที่ผูกกับบัญชี ${userEmail}`}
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
              title="ลบประวัติเฉพาะรายการที่เสร็จสิ้น/ยกเลิก/ไม่อนุมัติแล้ว"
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

        {bannerMsg && (
          <div
            className={`fibo-fade-up rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold ${
              bannerMsg.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerMsg.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{bannerMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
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
              <p className="text-[11px] font-bold text-amber-600 uppercase">รออนุมัติ</p>
              <p className="text-2xl font-black text-amber-600 mt-0.5">{statusCounts.pending}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("approved")}
            className={`fibo-glass-card text-left rounded-2xl p-4 flex items-center justify-between cursor-pointer ${
              statusFilter === "approved" ? "ring-2 ring-emerald-500" : ""
            }`}
          >
            <div>
              <p className="text-[11px] font-bold text-emerald-600 uppercase">อนุมัติแล้ว</p>
              <p className="text-2xl font-black text-emerald-600 mt-0.5">{statusCounts.approved}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("rejected")}
            className={`fibo-glass-card text-left rounded-2xl p-4 flex items-center justify-between cursor-pointer ${
              statusFilter === "rejected" ? "ring-2 ring-rose-500" : ""
            }`}
          >
            <div>
              <p className="text-[11px] font-bold text-rose-600 uppercase">ไม่อนุมัติ</p>
              <p className="text-2xl font-black text-rose-600 mt-0.5">{statusCounts.rejected}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
              <XCircle className="w-5 h-5" />
            </div>
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="fibo-fade-up bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาห้อง, ชื่อผู้จอง, รายวิชา, เบอร์โทร, อีเมล..."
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "all", label: "ทั้งหมด", count: statusCounts.all },
                { id: "pending", label: "รออนุมัติ", count: statusCounts.pending },
                { id: "approved", label: "อนุมัติแล้ว", count: statusCounts.approved },
                { id: "rejected", label: "ไม่อนุมัติ", count: statusCounts.rejected },
                {
                  id: "ended",
                  label: "เสร็จสิ้น/ยกเลิก",
                  count: statusCounts.completed + statusCounts.cancelled + statusCounts.rejected,
                },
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

            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode("batches")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "batches"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                การ์ดสรุปชุดคำขอ ({batchGroups.length})
              </button>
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
                ตารางรายวัน ({filteredBookings.length})
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-32 rounded-2xl fibo-shimmer border border-slate-200"
              />
            ))}
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="fibo-glass-card rounded-3xl p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Calendar className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700">
              ไม่พบรายการคำขอจองตามเงื่อนไขที่เลือก
            </p>
            <p className="text-xs text-slate-400">
              ลองล้างตัวกรองหรือเปลี่ยนคำค้นหาใหม่อีกครั้ง
            </p>
          </div>
        ) : viewMode === "batches" ? (
          <div className="space-y-4">
            {batchGroups.map((group) => {
              const p = group.primary;
              const isExpanded = Boolean(expandedBatches[group.batchKey]);
              const isBusy = actionLoadingKey === group.batchKey;
              const levelLabel =
                REQUESTER_LEVEL_SHORT[(p.requester_level as RequesterLevel) || "bachelor"] ||
                p.requester_level ||
                "ป.ตรี";
              const purposeLabel =
                PURPOSE_TYPE_LABELS[(p.purpose_type as PurposeType) || "other"] ||
                p.purpose_type ||
                "อื่นๆ";

              const firstDate = group.items[0]?.date;
              const lastDate = group.items[group.items.length - 1]?.date;

              return (
                <div
                  key={group.batchKey}
                  className="fibo-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
                >
                  {/* Top Row: Rooms + Status + Batch ID */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl font-black text-slate-900 uppercase">
                          {group.uniqueRooms.join(", ")}
                        </span>
                        {renderBatchStatusBadge(group)}
                        {group.movedItems.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            <ArrowRightLeft className="w-3 h-3" /> ย้ายห้อง {group.movedItems.length} วัน
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            p.need_aircon
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}
                        >
                          <Wind className="w-3 h-3" />
                          {p.need_aircon ? "ขอใช้แอร์" : "ไม่ใช้แอร์"}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-800">
                        {p.title}
                      </h3>
                    </div>

                    <div className="text-right text-[11px] text-slate-400 font-mono">
                      <span className="block font-bold text-slate-500">
                        #{group.batchKey.slice(0, 8).toUpperCase()}
                      </span>
                      <span>ส่งเมื่อ {formatCreatedAtBangkok(p.created_at)}</span>
                    </div>
                  </div>

                  {/* Summary Strip (Days / Weeks-Months / Hours / Date Span) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-900 text-white rounded-2xl p-3.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">จำนวนวันทั้งหมด</span>
                      <span className="font-black text-sm text-orange-400">
                        {group.totalDays} วัน
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">ช่วงระยะเวลา</span>
                      <span className="font-black text-sm text-white">{group.spanLabel}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">รวมชั่วโมงใช้งาน</span>
                      <span className="font-black text-sm text-emerald-400">
                        {group.totalHours} ชม.
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">ช่วงวันที่</span>
                      <span className="font-bold text-xs text-slate-200">
                        {firstDate === lastDate
                          ? formatThaiDateShort(firstDate)
                          : `${formatThaiDateShort(firstDate)} – ${formatThaiDateShort(lastDate)}`}
                      </span>
                    </div>
                  </div>

                  {/* Requester & Purpose Details */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-extrabold text-slate-900">
                          <User className="w-3.5 h-3.5 text-orange-500" />
                          {p.booked_by || "ผู้ใช้งาน"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded-md">
                          <GraduationCap className="w-3 h-3 text-orange-400" />
                          {levelLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          {p.email}
                        </span>
                        {p.contact_phone && (
                          <a
                            href={`tel:${p.contact_phone}`}
                            className="inline-flex items-center gap-1 font-bold text-orange-700 hover:underline"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            {p.contact_phone}
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                          <BookOpen className="w-3.5 h-3.5 text-orange-500" />
                          {purposeLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-600 font-semibold">
                          <Users className="w-3.5 h-3.5 text-orange-500" />
                          {p.people} คน
                        </span>
                      </div>
                      <p className="text-slate-700 font-semibold">
                        {p.course_name
                          ? `รายวิชา/โครงการ: ${p.course_name}`
                          : "ใช้ตามหัวข้อที่ระบุ"}
                      </p>
                    </div>
                  </div>

                  {/* Moved Dates Callout */}
                  {group.movedItems.length > 0 && (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1.5">
                      <p className="font-black text-amber-900 flex items-center gap-1.5">
                        <ArrowRightLeft className="w-4 h-4 text-amber-600" />
                        วันที่มีการย้ายห้องหรือปรับเวลาเนื่องจากชนตาราง ({group.movedItems.length} วัน)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {group.movedItems.map((m) => (
                          <span
                            key={m.id}
                            className="bg-white border border-amber-200 text-amber-950 px-2.5 py-1 rounded-xl text-[11px] font-semibold"
                          >
                            {formatThaiDateShort(m.date)}: {m.original_room_id || m.room_id} →{" "}
                            <strong className="text-orange-700">{m.room_id}</strong> (
                            {formatTimeBangkok(m.start_time)}–{formatTimeBangkok(m.end_time)})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Admin Note Callout */}
                  {p.admin_note && (
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 font-semibold">
                      หมายเหตุจากแอดมิน: {p.admin_note}
                    </div>
                  )}

                  {/* Action Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBatches((prev) => ({
                          ...prev,
                          [group.batchKey]: !prev[group.batchKey],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                      <span>
                        {isExpanded
                          ? "ซ่อนรายละเอียดรายวัน"
                          : `ดูรายละเอียดรายวัน (${group.items.length} วัน)`}
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {isAdmin && group.pendingIds.length > 0 && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApproveIds(
                                group.pendingIds,
                                `${p.booked_by || p.email} • ${group.pendingIds.length} วัน`,
                                group.batchKey
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            อนุมัติทั้งชุด ({group.pendingIds.length} วัน)
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectReason("");
                              setRejectTarget({
                                ids: group.pendingIds,
                                label: `${p.booked_by || p.email} • ${group.pendingIds.length} วัน`,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            ไม่อนุมัติทั้งชุด
                          </button>
                        </>
                      )}

                      {group.activeIds.length > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleCancelIds(
                              group.activeIds,
                              `${p.title} (${group.activeIds.length} วัน)`,
                              group.batchKey
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          ยกเลิกชุดนี้
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Per-Day Drawer */}
                  {isExpanded && (
                    <div className="pt-2 space-y-2 border-t border-slate-100">
                      {group.items.map((item) => {
                        const rowBusy = actionLoadingKey === item.id;
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-bold text-slate-900">
                                {formatThaiDateShort(item.date)}
                              </span>
                              <span className="font-mono font-bold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                                {item.room_id}
                              </span>
                              <span className="text-slate-600 font-medium">
                                {formatTimeBangkok(item.start_time)}–
                                {formatTimeBangkok(item.end_time)} น. ({item.duration_hours} ชม.)
                              </span>
                              {item.original_room_id && item.original_room_id !== item.room_id && (
                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                                  ย้ายจาก {item.original_room_id}
                                </span>
                              )}
                              {renderStatusBadge(item.status)}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {isAdmin && item.status === "pending" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() =>
                                      handleApproveIds(
                                        [item.id],
                                        `${item.room_id} วันที่ ${item.date}`,
                                        item.id
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    อนุมัติ
                                  </button>
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => {
                                      setRejectReason("");
                                      setRejectTarget({
                                        ids: [item.id],
                                        label: `${item.room_id} วันที่ ${item.date}`,
                                      });
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    ไม่อนุมัติ
                                  </button>
                                </>
                              )}

                              {(item.status === "pending" ||
                                item.status === "approved" ||
                                item.status === "checked_in") && (
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() =>
                                    handleCancelIds(
                                      [item.id],
                                      `${item.room_id} วันที่ ${item.date}`,
                                      item.id
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-bold cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Desktop / Flat Table View */
          <div className="fibo-fade-up bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">ห้อง</th>
                  <th className="py-3.5 px-4">สถานะ</th>
                  <th className="py-3.5 px-4">หัวข้อ / รายวิชา</th>
                  <th className="py-3.5 px-4">วันและเวลา</th>
                  <th className="py-3.5 px-4">ผู้ขอ / เบอร์โทร</th>
                  <th className="py-3.5 px-4 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-orange-50/30 transition-colors">
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-black text-sm text-slate-900 uppercase">
                        {b.room_id}
                      </div>
                      {b.original_room_id && b.original_room_id !== b.room_id && (
                        <span className="text-[10px] font-bold text-amber-700 block">
                          ย้ายจาก {b.original_room_id}
                        </span>
                      )}
                      {b.need_aircon && (
                        <span className="text-[10px] font-bold text-sky-700 block">
                          ขอใช้แอร์
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {renderStatusBadge(b.status)}
                      {b.admin_note && (
                        <p className="text-[10px] text-rose-600 mt-1 max-w-[160px]">
                          {b.admin_note}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top max-w-[240px]">
                      <p className="font-bold text-slate-800 break-words">{b.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {PURPOSE_TYPE_LABELS[(b.purpose_type as PurposeType) || "other"] || ""}
                        {b.course_name ? ` • ${b.course_name}` : ""}
                      </p>
                    </td>

                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <div className="font-bold text-slate-800">{b.date}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatTimeBangkok(b.start_time)}–{formatTimeBangkok(b.end_time)} น. (
                        {b.duration_hours} ชม.)
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-bold text-slate-800">
                        {b.booked_by || "ผู้ใช้งาน"}{" "}
                        <span className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                          {REQUESTER_LEVEL_SHORT[(b.requester_level as RequesterLevel) || "bachelor"] ||
                            "ป.ตรี"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">{b.email}</div>
                      {b.contact_phone && (
                        <div className="text-[11px] font-bold text-orange-700">
                          {b.contact_phone}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="flex justify-end gap-1.5">
                        {isAdmin && b.status === "pending" && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleApproveIds([b.id], `${b.room_id} ${b.date}`, b.id)
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              อนุมัติ
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectReason("");
                                setRejectTarget({
                                  ids: [b.id],
                                  label: `${b.room_id} ${b.date}`,
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              ไม่อนุมัติ
                            </button>
                          </>
                        )}
                        {(b.status === "pending" ||
                          b.status === "approved" ||
                          b.status === "checked_in") && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCancelIds([b.id], `${b.room_id} ${b.date}`, b.id)
                            }
                            className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 font-bold text-[11px] cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reject Reason Modal (Admin) */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-black text-slate-900">ระบุเหตุผลที่ไม่อนุมัติ</h3>
                <p className="text-xs text-slate-500 mt-0.5">{rejectTarget.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                "ช่วงเวลามีการใช้ห้องสำหรับการเรียนการสอน",
                "ห้องปิดปรับปรุง / ซ่อมบำรุง",
                "กรุณาระบุรายละเอียดและวัตถุประสงค์เพิ่มเติม",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectReason(preset)}
                  className="text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="พิมพ์เหตุผลที่ไม่อนุมัติให้ผู้ขอทราบ..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:border-rose-500"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={actionLoadingKey === "reject-modal"}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {actionLoadingKey === "reject-modal" ? "กำลังบันทึก..." : "ยืนยันไม่อนุมัติ"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clear History Modal */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4"
          onClick={() => !isClearingHistory && setShowClearModal(false)}
          role="dialog"
          aria-modal="true"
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
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-start gap-3 pr-8">
                <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    ยืนยันเคลียร์ประวัติการใช้งาน
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ลบเฉพาะรายการที่เสร็จสิ้น ยกเลิก หรือไม่อนุมัติแล้ว
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-700">
                  <span>เสร็จสิ้นแล้ว (Completed)</span>
                  <span className="font-extrabold text-slate-900">
                    {historySummary.completed} รายการ
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>ไม่อนุมัติ / ยกเลิกแล้ว</span>
                  <span className="font-extrabold text-rose-600">
                    {historySummary.rejected + historySummary.cancelled} รายการ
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
                  รายการที่ <strong>รออนุมัติ</strong> และ <strong>อนุมัติแล้ว</strong>{" "}
                  จะยังคงอยู่ตามเดิมไม่ถูกลบ
                </span>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredBookings.length === 0 || isClearingHistory}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer mr-auto"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  Export CSV ก่อน
                </button>

                <button
                  type="button"
                  disabled={isClearingHistory}
                  onClick={() => setShowClearModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  ยกเลิก
                </button>

                <button
                  type="button"
                  disabled={isClearingHistory || historySummary.total === 0}
                  onClick={handleClearHistory}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-sm cursor-pointer"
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
