"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  PURPOSE_TYPE_LABELS,
  PurposeType,
  REQUESTER_LEVEL_LABELS,
  RequesterLevel,
  formatBatchDurationSummary,
} from "@/lib/booking";
import Link from "next/link";
import {
  Calendar,
  Clock,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Phone,
  Wind,
  ArrowRightLeft,
  GraduationCap,
} from "lucide-react";

export default function BookingConfirmedPage() {
  const [items, setItems] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchLatestBatch = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.user?.email) {
          setIsLoading(false);
          return;
        }

        const params = new URLSearchParams(window.location.search);
        const batchIdParam = params.get("batchId");

        if (batchIdParam) {
          const { data } = await supabase
            .from("bookings")
            .select("*")
            .eq("email", session.user.email)
            .eq("batch_id", batchIdParam)
            .order("date", { ascending: true });
          if (data && data.length > 0) {
            setItems(data);
            setIsLoading(false);
            return;
          }
        }

        const { data: latest } = await supabase
          .from("bookings")
          .select("*")
          .eq("email", session.user.email)
          .order("created_at", { ascending: false })
          .limit(1)
          .single();

        if (latest) {
          if (latest.batch_id) {
            const { data: batchRows } = await supabase
              .from("bookings")
              .select("*")
              .eq("batch_id", latest.batch_id)
              .order("date", { ascending: true });
            setItems(batchRows && batchRows.length > 0 ? batchRows : [latest]);
          } else {
            setItems([latest]);
          }
        }
      } catch (err) {
        console.error("Fetch latest booking batch error:", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchLatestBatch();
  }, []);

  const formatDisplayTime = (isoOrTime: string) => {
    if (!isoOrTime) return "--:--";
    if (isoOrTime.includes("T")) {
      const d = new Date(isoOrTime);
      return d.toLocaleTimeString("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    }
    return isoOrTime;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6 text-slate-500 font-bold text-xs">
        กำลังโหลดสรุปคำขอจองห้อง...
      </div>
    );
  }

  const primary = items[0];
  const summary = formatBatchDurationSummary(
    items.map((i) => ({ date: i.date, durationHours: Number(i.duration_hours) || 0 }))
  );
  const uniqueRooms = Array.from(new Set(items.map((i) => i.room_id)));
  const movedItems = items.filter(
    (i) => i.original_room_id && i.original_room_id !== i.room_id
  );
  const passCode = (primary?.batch_id || primary?.id || "REQ-LIVE")
    .slice(0, 8)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 font-sans">
      <div className="max-w-2xl w-full bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden">
        {/* Header Pass */}
        <div className="bg-gradient-to-r from-slate-900 to-orange-600 px-6 sm:px-8 py-5 flex items-center justify-between text-white">
          <span className="text-xs sm:text-sm font-black tracking-wider uppercase flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> FIBO ROOM REQUEST SUBMITTED
          </span>
          <span className="text-xs font-mono font-bold bg-white/20 px-3 py-1 rounded-full">
            #{passCode}
          </span>
        </div>

        {/* Content */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap justify-between items-start gap-3">
            <div>
              <span className="text-xs font-bold text-amber-600 uppercase tracking-wider block">
                ส่งคำขอเรียบร้อย • รออนุมัติจากแอดมิน
              </span>
              <h2 className="text-3xl sm:text-4xl font-black text-slate-900 mt-1">
                {uniqueRooms.length > 0 ? uniqueRooms.join(", ") : "FB201"}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 mt-1">
                {primary?.title || "การขอใช้งานห้อง"}
                {primary?.course_name ? ` (${primary.course_name})` : ""}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 bg-amber-100 text-amber-900 text-xs font-black px-3 py-1.5 rounded-full">
              <Clock className="w-3.5 h-3.5" /> รออนุมัติ (Pending)
            </span>
          </div>

          {/* Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 flex items-center gap-3">
              <Calendar className="w-5 h-5 text-orange-600 shrink-0" />
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">จำนวนวัน & ระยะเวลา</p>
                <p className="text-xs font-bold text-slate-800">
                  {summary.totalDays} วัน ({summary.spanLabel})
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 flex items-center gap-3">
              <Clock className="w-5 h-5 text-orange-600 shrink-0" />
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">ช่วงเวลา & ชั่วโมงรวม</p>
                <p className="text-xs font-bold text-slate-800">
                  {primary
                    ? `${formatDisplayTime(primary.start_time)}–${formatDisplayTime(primary.end_time)} น. (${summary.totalHours} ชม.)`
                    : "--"}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 flex items-center gap-3">
              <Wind className="w-5 h-5 text-sky-600 shrink-0" />
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">เครื่องปรับอากาศ</p>
                <p className="text-xs font-bold text-slate-800">
                  {primary?.need_aircon ? "ขอใช้แอร์" : "ไม่ใช้แอร์"}
                </p>
              </div>
            </div>
          </div>

          {/* Extra requester details */}
          {primary && (
            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-700">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <GraduationCap className="w-4 h-4 text-orange-500" />
                {REQUESTER_LEVEL_LABELS[(primary.requester_level as RequesterLevel) || "bachelor"] ||
                  "นักศึกษา"}
              </span>
              <span className="font-semibold">
                ประเภท: {PURPOSE_TYPE_LABELS[(primary.purpose_type as PurposeType) || "other"] || ""}
              </span>
              {primary.contact_phone && (
                <span className="inline-flex items-center gap-1.5 font-bold text-orange-700">
                  <Phone className="w-3.5 h-3.5" />
                  {primary.contact_phone}
                </span>
              )}
            </div>
          )}

          {movedItems.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-1.5">
              <p className="font-black flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-amber-600" />
                วันที่มีการย้ายไปห้องสำรองเนื่องจากชนตาราง ({movedItems.length} วัน)
              </p>
              <ul className="space-y-0.5 text-[11px]">
                {movedItems.map((m) => (
                  <li key={m.id}>
                    • {m.date}: ย้ายจาก {m.original_room_id} →{" "}
                    <strong>{m.room_id}</strong> ({formatDisplayTime(m.start_time)}–
                    {formatDisplayTime(m.end_time)} น.)
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 text-sky-900 text-xs space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              ขั้นตอนถัดไป (Admin Approval):
            </p>
            <p className="text-sky-800 leading-relaxed text-[11px]">
              คำขอของคุณถูกส่งไปยังผู้ดูแลระบบเรียบร้อยแล้ว ช่วงเวลาดังกล่าวถูกล็อกชั่วคราวให้คุณ และสามารถติดตามผลอนุมัติได้แบบ Real-time ในหน้า รายการจองของฉัน
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href="/"
              className="flex-1 py-3 px-4 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs text-center transition-colors flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> กลับหน้าหลัก
            </Link>

            <Link
              href="/my-booking"
              className="flex-1 py-3 px-4 rounded-xl bg-[#EA580C] hover:bg-orange-700 text-white font-bold text-xs text-center shadow-md shadow-orange-600/20 transition-all flex items-center justify-center gap-2"
            >
              <ClipboardCheck className="w-4 h-4" /> ติดตามสถานะคำขอ
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
